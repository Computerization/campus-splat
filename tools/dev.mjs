#!/usr/bin/env node
/**
 * Local Multi-Scene Gallery Dev Server for WFLA Campus Modelling (v2)
 *
 * Usage:
 *   npm run dev
 *   node tools/dev.mjs --scene boardwalk-entrance
 *   PORT=4173 node tools/dev.mjs --scene campus-overview
 */
import fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWeb } from './build.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const distWeb = path.join(root, 'dist/web');
const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || '127.0.0.1';

function parseSceneArg(argv) {
  let scene = 'all';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--scene') scene = argv[++i];
    else if (arg.startsWith('--scene=')) scene = arg.slice('--scene='.length);
    else throw new Error(`Unsupported argument: ${arg}. Use [--scene <id>]`);
  }
  return scene;
}

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.bin': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2',
};

const defaultScene = parseSceneArg(process.argv.slice(2));
const initial = await buildWeb({ scene: defaultScene });

let rebuilding = false;
let queued = false;
let debounceTimer = null;

async function triggerRebuild(changedPath) {
  if (rebuilding) {
    queued = true;
    return;
  }
  rebuilding = true;
  try {
    console.log(`[dev] change detected (${changedPath}), rebuilding dist/web/...`);
    await buildWeb({ scene: defaultScene });
  } catch (err) {
    console.error('[dev] rebuild error:', err.message);
  } finally {
    rebuilding = false;
    if (queued) {
      queued = false;
      triggerRebuild('queued');
    }
  }
}

function scheduleRebuild(label) {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => triggerRebuild(label), 80);
}

const watchers = [];
for (const target of ['src', 'gallery', 'index.html']) {
  const full = path.join(root, target);
  try {
    const st = fs.statSync(full);
    watchers.push(
      fs.watch(full, { recursive: st.isDirectory() }, (_ev, filename) => {
        scheduleRebuild(filename ? path.join(target, String(filename)) : target);
      })
    );
  } catch {
    // ignore missing optional watch target
  }
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const abs = path.resolve(distWeb, rel);
  if (!abs.startsWith(distWeb)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const data = await readFile(abs);
    const ext = path.extname(abs).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  } catch {
    res.writeHead(404).end('Not found');
  }
});

server.listen(port, host, () => {
  const query = defaultScene !== 'all' ? `?scene=${defaultScene}` : '';
  console.log(
    `[dev] serving dist/web/ at http://${host}:${port}/${query} (scenes: ${initial.scenes.join(', ')}; watching src/, gallery/, index.html)`
  );
});

function shutdown() {
  for (const w of watchers) w.close();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
