#!/usr/bin/env node
/**
 * Agent Visual QA Contact-Sheet CLI (`tools/contact-sheet.mjs`)
 *
 * Usage:
 *   node tools/contact-sheet.mjs --scene campus-overview
 *   node tools/contact-sheet.mjs --scene classroom-5f --views 6 --out /tmp/classroom-sheet.jpg
 *   node tools/contact-sheet.mjs --scene boardwalk-entrance --views 4 --cols 2
 *
 * Spins up an ephemeral local HTTP server for `dist/web/`, opens Headless Chrome via CDP
 * (native Node WebSocket, zero extra npm packages), captures N preset camera views via
 * `window.__gallery`, verifies every tile is non-blank with zero page/console errors,
 * and stitches them into ONE labeled contact-sheet JPEG/PNG using Python Pillow (PIL)
 * so AI agents inspect 6 views in a single `read_image` call.
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildWeb, readGalleryIndex } from './build.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const DIST_WEB = path.join(root, 'dist/web');

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bin': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2',
};

function parseArgs(argv) {
  let scene = null;
  let views = 6;
  let out = null;
  let cols = 3;
  let width = 640;
  let height = 360;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--scene') scene = argv[++i];
    else if (a.startsWith('--scene=')) scene = a.slice('--scene='.length);
    else if (a === '--views') views = Number(argv[++i]);
    else if (a.startsWith('--views=')) views = Number(a.slice('--views='.length));
    else if (a === '--out') out = argv[++i];
    else if (a.startsWith('--out=')) out = a.slice('--out='.length);
    else if (a === '--cols') cols = Number(argv[++i]);
    else if (a.startsWith('--cols=')) cols = Number(a.slice('--cols='.length));
    else if (a === '--width') width = Number(argv[++i]);
    else if (a.startsWith('--width=')) width = Number(a.slice('--width='.length));
    else if (a === '--height') height = Number(argv[++i]);
    else if (a.startsWith('--height=')) height = Number(a.slice('--height='.length));
    else if (!a.startsWith('--') && !scene) scene = a;
    else throw new Error(`Unsupported argument: ${a}`);
  }
  if (!scene) throw new Error('Missing --scene <id>. Usage: node tools/contact-sheet.mjs --scene <id> [--views 6] [--out path]');
  if (!Number.isInteger(views) || views < 1 || views > 24) throw new Error(`Invalid --views "${views}" (1..24).`);
  if (!Number.isInteger(cols) || cols < 1 || cols > 6) throw new Error(`Invalid --cols "${cols}" (1..6).`);
  return {
    scene,
    views,
    cols: Math.min(cols, views),
    width,
    height,
    out: out ? path.resolve(process.cwd(), out) : path.join(root, `dist/contact-sheets/${scene}.jpg`),
  };
}

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  throw new Error('Headless Chrome not found. Set CHROME_BIN to your Chrome/Chromium executable.');
}

function startStaticServer(dir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const cleanPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
        const abs = path.resolve(dir, rel);
        if (!abs.startsWith(dir)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        const data = await fs.readFile(abs);
        const ext = path.extname(abs).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream' });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function launchChromeCDP(chromeBin, width, height, profileDir) {
  const useSoftwareGL =
    process.env.CONTACT_SHEET_SOFTWARE_GL === '1' ||
    (process.platform !== 'darwin' && process.env.CONTACT_SHEET_HARDWARE_GL !== '1');
  const glFlags = useSoftwareGL
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : ['--use-gl=angle', '--use-angle=metal'];

  const proc = spawn(
    chromeBin,
    [
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      ...glFlags,
      '--mute-audio',
      `--window-size=${width},${height}`,
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const wsBrowserUrl = await new Promise((resolve, reject) => {
    let stderrBuf = '';
    const timer = setTimeout(() => reject(new Error(`Timed out starting Chrome. stderr:\n${stderrBuf}`)), 15000);
    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}). stderr:\n${stderrBuf}`));
    });
  });

  // Discover the page target WebSocket via http://<host>:<port>/json/list
  const parsed = new URL(wsBrowserUrl);
  const targets = await (await fetch(`http://${parsed.host}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) || targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error('Could not find Chrome CDP page target.');
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const errors = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`CDP error ${msg.error.code}: ${msg.error.message}`));
      else resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const ex = msg.params?.exceptionDetails;
      errors.push(`PageException: ${ex?.text || ''} ${ex?.exception?.description || ''}`.trim());
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      errors.push(`ConsoleError: ${text}`);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const evalJs = async (expression) => {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  };

  return {
    proc,
    ws,
    errors,
    send,
    evalJs,
    async close() {
      try { ws.close(); } catch { /* ignore */ }
      if (proc.exitCode === null) {
        const exited = new Promise((res) => proc.once('exit', res));
        try { proc.kill('SIGTERM'); } catch { /* ignore */ }
        await Promise.race([
          exited,
          new Promise((res) => setTimeout(() => {
            try { proc.kill('SIGKILL'); } catch { /* ignore */ }
            res();
          }, 2000)),
        ]);
      }
    },
  };
}

function pickRepresentativeViews(allViews, count) {
  const menuViews = allViews.filter((v) => v.menu !== false);
  const pool = menuViews.length > 0 ? menuViews : allViews;
  if (pool.length <= count) return pool;
  const chosen = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.round((i * (pool.length - 1)) / (count - 1));
    const v = pool[idx];
    if (!chosen.some((c) => c.id === v.id)) chosen.push(v);
  }
  // Fill any rounding collision cleanly
  for (const v of pool) {
    if (chosen.length >= count) break;
    if (!chosen.some((c) => c.id === v.id)) chosen.push(v);
  }
  return chosen.slice(0, count);
}

function stitchWithPillow(metaPath, outPath) {
  const py = `
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageStat

meta = json.load(open(sys.argv[1], 'r', encoding='utf-8'))
out_path = sys.argv[2]
tiles = meta['tiles']
cols = meta['cols']
rows = math.ceil(len(tiles) / cols)
tw, th = meta['width'], meta['height']
pad = 12
header_h = 44
label_h = 28

def load_font(size):
    for fp in [
        '/System/Library/Fonts/PingFang.ttc',
        '/System/Library/Fonts/STHeiti Medium.ttc',
        '/System/Library/Fonts/Supplemental/Arial Unicode.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    ]:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()

font_title = load_font(18)
font_label = load_font(14)

sheet_w = cols * tw + (cols + 1) * pad
sheet_h = header_h + rows * (th + label_h) + (rows + 1) * pad
sheet = Image.new('RGB', (sheet_w, sheet_h), (20, 24, 30))
draw = ImageDraw.Draw(sheet)

header_text = f"{meta['sceneId']}  |  {meta['title']}  |  tier: {meta['lightingTier']}  |  {len(tiles)} views"
draw.text((pad, 11), header_text, fill=(238, 242, 248), font=font_title)

stats = []
for idx, t in enumerate(tiles):
    im = Image.open(t['file']).convert('RGB')
    if im.size != (tw, th):
        im = im.resize((tw, th), Image.Resampling.LANCZOS)
    st = ImageStat.Stat(im)
    avg_std = sum(st.stddev) / 3.0
    if avg_std < 1.5:
        raise RuntimeError(f"Captured tile #{idx+1} ({t['id']}) appears blank/uniform (rgb_std={avg_std:.2f})")
    stats.append(round(avg_std, 2))
    r = idx // cols
    c = idx % cols
    x = pad + c * (tw + pad)
    y = header_h + pad + r * (th + label_h + pad)
    sheet.paste(im, (x, y))
    draw.rectangle([x, y + th, x + tw, y + th + label_h], fill=(32, 38, 48))
    caption = f"#{idx+1}  {t['label']}  [{t['id']}]"
    draw.text((x + 8, y + th + 5), caption, fill=(226, 232, 240), font=font_label)

os.makedirs(os.path.dirname(out_path), exist_ok=True)
ext = os.path.splitext(out_path)[1].lower()
if ext in ('.jpg', '.jpeg'):
    sheet.save(out_path, 'JPEG', quality=90, optimize=True)
else:
    sheet.save(out_path, 'PNG')

print(json.dumps({'width': sheet_w, 'height': sheet_h, 'bytes': os.path.getsize(out_path), 'tileStdDev': stats}))
`;
  const stdout = execFileSync(process.env.PYTHON || 'python3', ['-c', py, metaPath, outPath], { encoding: 'utf8' }).trim();
  return JSON.parse(stdout);
}

async function main() {
  const t0 = performance.now();
  const cfg = parseArgs(process.argv.slice(2));
  const gallery = await readGalleryIndex();
  const entry = gallery.find((s) => s.id === cfg.scene);
  if (!entry) {
    throw new Error(`Unknown scene "${cfg.scene}". Available: ${gallery.map((s) => s.id).join(', ')}`);
  }

  // Ensure dist/web/ is built and includes this scene
  if (!existsSync(path.join(DIST_WEB, 'index.html')) || !existsSync(path.join(DIST_WEB, 'app.js'))) {
    await buildWeb({ scene: 'all' });
  }

  const chromeBin = findChromeBinary();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), `campus-sheet-${cfg.scene}-`));
  const profileDir = path.join(tmpDir, 'chrome-profile');
  await fs.mkdir(profileDir, { recursive: true });

  const { server, port } = await startStaticServer(DIST_WEB);
  let cdp = null;

  try {
    cdp = await launchChromeCDP(chromeBin, cfg.width, cfg.height, profileDir);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: cfg.width,
      height: cfg.height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const url = `http://127.0.0.1:${port}/?scene=${encodeURIComponent(cfg.scene)}`;
    await cdp.send('Page.navigate', { url });

    // Wait for window.__gallery.whenReady
    const readyState = await cdp.evalJs(`
      (async () => {
        const deadline = Date.now() + 60000;
        while (!window.__gallery && Date.now() < deadline) {
          await new Promise(r => setTimeout(r, 50));
        }
        if (!window.__gallery) throw new Error('window.__gallery did not initialize');
        await window.__gallery.whenReady;
        // Hide viewer overlay chrome so contact-sheet tiles show clean unobstructed 3D renders
        const st = document.createElement('style');
        st.textContent = '#scene-bar, #header, #dock, #panel, #lighting-panel, #landmarks, #guide, #loading-badge, #notes, .top-tools, .pad, .hud, header, nav, aside { display: none !important; }';
        document.head.appendChild(st);
        window.dispatchEvent(new Event('resize'));
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        return {
          state: window.__gallery.getState(),
          views: window.__gallery.getViews(),
        };
      })()
    `);

    const chosenViews = pickRepresentativeViews(readyState.views, cfg.views);
    const tiles = [];

    for (let i = 0; i < chosenViews.length; i++) {
      const v = chosenViews[i];
      await cdp.evalJs(`
        (async () => {
          window.__gallery.setView(${JSON.stringify(v.id)});
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          return true;
        })()
      `);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const tilePath = path.join(tmpDir, `tile-${String(i).padStart(2, '0')}.png`);
      await fs.writeFile(tilePath, Buffer.from(shot.data, 'base64'));
      tiles.push({ id: v.id, label: v.label, file: tilePath });
    }

    if (cdp.errors.length > 0) {
      throw new Error(`Browser errors during capture:\n  ${cdp.errors.join('\n  ')}`);
    }

    const metaPath = path.join(tmpDir, 'sheet-meta.json');
    await fs.writeFile(
      metaPath,
      JSON.stringify({
        sceneId: entry.id,
        title: readyState.state.title || entry.title,
        lightingTier: entry.lightingTier,
        cols: cfg.cols,
        width: cfg.width,
        height: cfg.height,
        tiles,
      }),
      'utf8'
    );

    const stitched = stitchWithPillow(metaPath, cfg.out);
    const elapsedMs = (performance.now() - t0).toFixed(0);
    console.log(
      `[contact-sheet] ${cfg.scene} (${tiles.length} views, ${stitched.width}x${stitched.height}, ` +
        `${(stitched.bytes / 1024).toFixed(1)} KiB, rgbStd=[${stitched.tileStdDev.join(',')}], 0 browser errors) -> ${cfg.out} (${elapsedMs}ms)`
    );
  } finally {
    if (cdp) await cdp.close();
    server.closeAllConnections?.();
    await new Promise((res) => server.close(res));
    await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
