#!/usr/bin/env node
/**
 * Dual-Target Multi-Scene esbuild Bundler for WFLA Campus Modelling (v2 Gallery)
 *
 * Usage:
 *   node tools/build.mjs                                    # Build dist/web/ (all scenes) + dist/portable/<id>.html (per scene)
 *   node tools/build.mjs --target web [--scene <id|all>]    # Modular code-split web output under dist/web/
 *   node tools/build.mjs --target portable [--scene <id|all>] # Tree-shaken single-file offline HTML under dist/portable/<id>.html
 *                                                             (campus-overview also emits dist/portable/campus.html alias)
 *
 * Supports both `--flag value` and `--flag=value`.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const ASSET_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'svg', 'bin', 'glb', 'ktx2', 'woff2'];
const ASSET_FILTER = new RegExp(`\\.(${ASSET_EXTS.join('|')})$`, 'i');

export async function readGalleryIndex() {
  const indexPath = path.join(root, 'gallery/index.json');
  const raw = JSON.parse(await readFile(indexPath, 'utf8'));
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('gallery/index.json must be a non-empty array');
  }
  return raw.filter((entry) => existsSync(path.join(root, entry.entry)));
}

function parseCliArgs(argv) {
  let target = 'all';
  let scene = 'all';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--web') target = 'web';
    else if (arg === '--portable') target = 'portable';
    else if (arg === '--target') target = argv[++i];
    else if (arg.startsWith('--target=')) target = arg.slice('--target='.length);
    else if (arg === '--scene') scene = argv[++i];
    else if (arg.startsWith('--scene=')) scene = arg.slice('--scene='.length);
    else throw new Error(`Unsupported argument: ${arg}. Use --target web|portable|all --scene <id|all>`);
  }
  if (!['web', 'portable', 'all'].includes(target)) {
    throw new Error(`Invalid --target "${target}". Expected web, portable, or all.`);
  }
  return { target, scene };
}

function replaceMarker(html, marker, value) {
  if (!html.includes(marker)) throw new Error(`Missing HTML template marker: ${marker}`);
  return html.replace(marker, () => value);
}

async function syncDirectoryIncremental(srcDir, dstDir) {
  let copied = 0;
  let skipped = 0;
  if (!existsSync(srcDir)) return { copied, skipped };
  await mkdir(dstDir, { recursive: true });
  const entries = await readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.DS_Store' || entry.name === '.gitkeep') continue;
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      const sub = await syncDirectoryIncremental(srcPath, dstPath);
      copied += sub.copied;
      skipped += sub.skipped;
    } else if (entry.isFile()) {
      const sStat = await stat(srcPath);
      let needsCopy = true;
      try {
        const dStat = await stat(dstPath);
        if (dStat.size === sStat.size && Math.floor(dStat.mtimeMs) >= Math.floor(sStat.mtimeMs)) {
          needsCopy = false;
        }
      } catch {
        needsCopy = true;
      }
      if (needsCopy) {
        await copyFile(srcPath, dstPath);
        copied++;
      } else {
        skipped++;
      }
    }
  }
  return { copied, skipped };
}

function createGalleryVirtualPlugin(scenes, defaultSceneId, { dynamicChunks }) {
  return {
    name: 'virtual-gallery-scenes',
    setup(b) {
      b.onResolve({ filter: /^virtual:gallery-scenes$/ }, () => ({
        path: 'virtual:gallery-scenes',
        namespace: 'virtual-gallery',
      }));
      b.onLoad({ filter: /.*/, namespace: 'virtual-gallery' }, () => {
        if (dynamicChunks) {
          const items = scenes.map((s) => {
            const meta = {
              id: s.id,
              title: s.title,
              subtitle: s.subtitle,
              lightingTier: s.lightingTier,
              defaultView: s.defaultView ?? null,
            };
            const relImport = './' + s.entry.replace(/^\.\//, '');
            return `  { ...${JSON.stringify(meta)}, load: () => import(${JSON.stringify(relImport)}).then(m => m.createGalleryScene) },`;
          });
          return {
            resolveDir: root,
            loader: 'js',
            contents: `export const DEFAULT_SCENE_ID = ${JSON.stringify(defaultSceneId)};\nexport const GALLERY_SCENES = [\n${items.join('\n')}\n];\n`,
          };
        }

        // Single-scene static import so esbuild strictly tree-shakes all other scenes & unused lighting tiers
        const imports = scenes.map((s, idx) => {
          const relImport = './' + s.entry.replace(/^\.\//, '');
          return `import { createGalleryScene as loadScene_${idx} } from ${JSON.stringify(relImport)};`;
        });
        const items = scenes.map((s, idx) => {
          const meta = {
            id: s.id,
            title: s.title,
            subtitle: s.subtitle,
            lightingTier: s.lightingTier,
            defaultView: s.defaultView ?? null,
          };
          return `  { ...${JSON.stringify(meta)}, load: async () => loadScene_${idx} },`;
        });
        return {
          resolveDir: root,
          loader: 'js',
          contents: `${imports.join('\n')}\nexport const DEFAULT_SCENE_ID = ${JSON.stringify(defaultSceneId)};\nexport const GALLERY_SCENES = [\n${items.join('\n')}\n];\n`,
        };
      });
    },
  };
}

/**
 * Target A: Modular code-split web output under `dist/web/` with Gallery Switcher.
 */
export async function buildWeb({ scene = 'all' } = {}) {
  const t0 = performance.now();
  const allScenes = await readGalleryIndex();
  if (scene !== 'all' && !allScenes.some((s) => s.id === scene)) {
    throw new Error(`Unknown scene "${scene}". Available: ${allScenes.map((s) => s.id).join(', ')}`);
  }
  const defaultSceneId = scene === 'all' ? allScenes[0].id : scene;
  const outDir = path.join(root, 'dist/web');
  await mkdir(outDir, { recursive: true });

  // Clean stale top-level chunk files without touching synced dist/web/gallery/ asset cache
  for (const entry of await readdir(outDir, { withFileTypes: true })) {
    if (entry.isFile() && /\.(js|css)$/.test(entry.name)) {
      await rm(path.join(outDir, entry.name), { force: true });
    }
  }

  const externalAssetsPlugin = {
    name: 'external-asset-urls',
    setup(b) {
      b.onResolve({ filter: ASSET_FILTER }, (args) => {
        const absPath = path.resolve(args.resolveDir, args.path);
        const rel = path.relative(root, absPath).split(path.sep).join('/');
        return { path: rel, namespace: 'external-asset-url' };
      });
      b.onLoad({ filter: /.*/, namespace: 'external-asset-url' }, (args) => ({
        contents: `export default ${JSON.stringify('./' + args.path)};`,
        loader: 'js',
      }));
    },
  };

  const tEsbuild0 = performance.now();
  const result = await build({
    absWorkingDir: root,
    entryPoints: {
      app: 'src/viewer/app.js',
      style: 'src/viewer/style.css',
    },
    outdir: outDir,
    bundle: true,
    splitting: true,
    minify: true,
    platform: 'browser',
    target: 'es2022',
    format: 'esm',
    charset: 'utf8',
    chunkNames: 'chunks/[name]-[hash]',
    legalComments: 'none',
    metafile: true,
    plugins: [
      createGalleryVirtualPlugin(allScenes, defaultSceneId, { dynamicChunks: true }),
      externalAssetsPlugin,
    ],
  });
  const esbuildMs = performance.now() - tEsbuild0;

  let assetsCopied = 0;
  let assetsSkipped = 0;
  for (const s of allScenes) {
    const sceneDir = path.dirname(s.entry);
    const sync = await syncDirectoryIncremental(
      path.join(root, sceneDir, 'assets'),
      path.join(outDir, sceneDir, 'assets')
    );
    assetsCopied += sync.copied;
    assetsSkipped += sync.skipped;
  }

  let html = await readFile(path.join(root, 'index.html'), 'utf8');
  html = replaceMarker(html, '<!-- campus:policy -->', '');
  html = replaceMarker(html, '<link rel="stylesheet" href="./src/viewer/style.css">', '<link rel="stylesheet" href="./style.css">');
  const moduleBlock = html.match(/<!-- campus:modules -->[\s\S]*?<!-- \/campus:modules -->/);
  if (!moduleBlock) throw new Error('Missing <!-- campus:modules --> block in index.html');
  html = replaceMarker(html, moduleBlock[0], '<script type="module" src="./app.js"></script>');
  await writeFile(path.join(outDir, 'index.html'), html, 'utf8');

  const jsStat = await stat(path.join(outDir, 'app.js'));
  const cssStat = await stat(path.join(outDir, 'style.css'));
  const htmlStat = await stat(path.join(outDir, 'index.html'));
  const totalMs = performance.now() - t0;

  console.log(
    '[web] dist/web/ (%d scenes, default=%s) · app.js=%s KiB, style.css=%s KiB, assets(copied=%d, cached=%d) · %sms (esbuild %sms)',
    allScenes.length,
    defaultSceneId,
    (jsStat.size / 1024).toFixed(1),
    (cssStat.size / 1024).toFixed(1),
    assetsCopied,
    assetsSkipped,
    totalMs.toFixed(1),
    esbuildMs.toFixed(1)
  );
  return {
    target: 'web',
    outDir,
    defaultSceneId,
    scenes: allScenes.map((s) => s.id),
    jsBytes: jsStat.size,
    cssBytes: cssStat.size,
    htmlBytes: htmlStat.size,
    assetsCopied,
    assetsSkipped,
    esbuildMs,
    totalMs,
    outputs: Object.keys(result.metafile.outputs),
  };
}

/**
 * Target B: Strictly tree-shaken single-file offline portable HTML for a single scene.
 */
export async function buildPortableScene(sceneEntry) {
  const t0 = performance.now();
  const result = await build({
    absWorkingDir: root,
    entryPoints: ['src/viewer/app.js', 'src/viewer/style.css'],
    outdir: 'node_modules/.campus-portable-build',
    bundle: true,
    splitting: false,
    minify: true,
    write: false,
    platform: 'browser',
    target: 'es2022',
    format: 'esm',
    charset: 'utf8',
    legalComments: 'inline',
    metafile: true,
    loader: Object.fromEntries(ASSET_EXTS.map((ext) => ['.' + ext, 'dataurl'])),
    plugins: [createGalleryVirtualPlugin([sceneEntry], sceneEntry.id, { dynamicChunks: false })],
  });

  for (const [file, record] of Object.entries(result.metafile.outputs)) {
    if (record.imports.length) {
      throw new Error(`Portable offline bundle must have zero external imports: ${file} / ${JSON.stringify(record.imports)}`);
    }
  }
  if (result.outputFiles.length !== 2) {
    throw new Error(`Expected exactly 2 output files (JS + CSS), got ${result.outputFiles.length}`);
  }

  const js = result.outputFiles.find((x) => x.path.endsWith('.js')).text.replace(/<\/script/gi, '<\\/script');
  const css = result.outputFiles.find((x) => x.path.endsWith('.css')).text.replace(/<\/style/gi, '<\\/style');
  const license = (await readFile(path.join(root, 'node_modules/three/LICENSE'), 'utf8')).trim();
  const csp =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src data: blob:; worker-src blob:; media-src data: blob:; base-uri 'none'; form-action 'none'";

  let html = await readFile(path.join(root, 'index.html'), 'utf8');
  html = replaceMarker(html, '<!-- campus:policy -->', `<meta http-equiv="Content-Security-Policy" content="${csp}">`);
  html = replaceMarker(html, '<link rel="stylesheet" href="./src/viewer/style.css">', `<style>${css}</style>`);
  const moduleBlock = html.match(/<!-- campus:modules -->[\s\S]*?<!-- \/campus:modules -->/);
  if (!moduleBlock) throw new Error('Missing <!-- campus:modules --> block in index.html');
  html = replaceMarker(
    html,
    moduleBlock[0],
    `<!-- Three.js\n${license.replaceAll('--', '—')}\n-->\n<script type="module">${js}</script>`
  );

  const outFile = path.join(root, `dist/portable/${sceneEntry.id}.html`);
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, html, 'utf8');

  let aliasFile = null;
  if (sceneEntry.id === 'campus-overview') {
    aliasFile = path.join(root, 'dist/portable/campus.html');
  } else if (sceneEntry.portableAlias) {
    aliasFile = path.join(root, sceneEntry.portableAlias);
  }
  if (aliasFile) {
    await writeFile(aliasFile, html, 'utf8');
  }

  const bytes = Buffer.byteLength(html, 'utf8');
  const totalMs = performance.now() - t0;
  console.log(
    '[portable] dist/portable/%s.html%s · %s MiB (%d bytes) · single-file offline HTML · %sms',
    sceneEntry.id,
    aliasFile ? ' (+ ' + path.relative(root, aliasFile) + ')' : '',
    (bytes / 1048576).toFixed(2),
    bytes,
    totalMs.toFixed(1)
  );
  return {
    target: 'portable',
    sceneId: sceneEntry.id,
    outFile,
    aliasFile,
    bytes,
    jsBytes: Buffer.byteLength(js, 'utf8'),
    cssBytes: Buffer.byteLength(css, 'utf8'),
    totalMs,
  };
}

export async function buildPortable({ scene = 'all' } = {}) {
  const allScenes = await readGalleryIndex();
  const selected = scene === 'all' ? allScenes : allScenes.filter((s) => s.id === scene);
  if (selected.length === 0) {
    throw new Error(`Unknown scene "${scene}". Available: ${allScenes.map((s) => s.id).join(', ')}`);
  }
  const results = [];
  for (const entry of selected) {
    results.push(await buildPortableScene(entry));
  }
  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { target, scene } = parseCliArgs(process.argv.slice(2));
  if (target === 'web' || target === 'all') await buildWeb({ scene });
  if (target === 'portable' || target === 'all') await buildPortable({ scene });
}
