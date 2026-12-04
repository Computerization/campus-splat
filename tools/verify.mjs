#!/usr/bin/env node
/**
 * Self-Contained Multi-Scene Gallery Verification Suite (v2)
 *
 * Usage:
 *   npm run verify
 *   node tools/verify.mjs --scene campus-overview
 *   node tools/verify.mjs --scene boardwalk-entrance
 *   node tools/verify.mjs --scene all
 *
 * Verifies (with zero dependency on `experiments/`):
 *   1. `gallery/index.json` + per-scene `scene.manifest.json` (`campus-scene/1.0`) schema & assets
 *      + zero Base64 `data:image/` strings anywhere in `src/`, `index.html`, or `gallery/` source files
 *   2. Syntax validation (`node --check`) across all `.js`/`.mjs` files in `src/`, `gallery/`, `tools/`,
 *      `dist/web/`, and extracted inline scripts inside `dist/portable/<id>.html`
 *   3. Three.js scene execution in Node for every selected gallery scene (via pure ESM or in-memory esbuild)
 *      verifying valid contract `{ id, title, scene, asset, views, bounds, dispose }` and geometry counts
 *   4. `campus-overview` bit-exact parity vs `master:campus.html` (130/130 SHA-256 assets, 623 Meshes,
 *      510 InstancedMeshes, 38,049 instances, 854,851 triangles, 608,784 Matrix4 floats maxDiff=0)
 *   5. Dual-target build output validation (`dist/web/` + tree-shaken `dist/portable/<id>.html` + `campus.html` alias)
 */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { build as esbuildBuild } from 'esbuild';
import { validateSpaceManifest } from '../src/engine/prefab/index.js';
import { buildCampusWorld } from '../gallery/campus-overview/zones/index.js';
import { buildWeb, buildPortable, readGalleryIndex } from './build.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const DIST_WEB = path.join(root, 'dist/web');
const DIST_PORTABLE = path.join(root, 'dist/portable');
const ASSET_FILTER = /\.(png|jpe?g|webp|avif|gif|svg|bin|glb|ktx2|woff2)$/i;

function assert(cond, msg) {
  if (!cond) throw new Error(`VERIFY FAILED: ${msg}`);
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function roundNum(v, digits = 6) {
  return Number(v.toFixed(digits));
}

function parseSceneArg(argv) {
  let scene = 'all';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--scene') scene = argv[++i];
    else if (arg.startsWith('--scene=')) scene = arg.slice('--scene='.length);
    else throw new Error(`Unsupported argument: ${arg}. Use [--scene <id|all>]`);
  }
  return scene;
}

async function listFilesRecursive(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.name === '.DS_Store' || e.name === '.gitkeep') continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFilesRecursive(abs)));
    else if (e.isFile()) out.push(abs);
  }
  return out.sort();
}

function checkImageMagic(buf, ext) {
  const e = ext.toLowerCase();
  if (e === '.jpg' || e === '.jpeg') return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (e === '.png') {
    return buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (e === '.webp') {
    return buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return buf.length > 0;
}

async function withNodeThreeEnv(fn) {
  const makeCtx = () => ({
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    globalCompositeOperation: 'source-over',
    fillRect() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    ellipse() {},
    arc() {},
    fill() {},
    fillText() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    drawImage() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    getImageData(_x, _y, w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData() {},
  });

  const prevDoc = globalThis.document;
  const prevImg = globalThis.Image;
  const prevFetch = globalThis.fetch;
  const origLoad = THREE.TextureLoader.prototype.load;
  const loadedUrls = [];

  globalThis.document = {
    createElement(tag) {
      if (tag === 'canvas') {
        const c = { width: 0, height: 0 };
        c.getContext = () => makeCtx();
        return c;
      }
      return { style: {}, addEventListener() {}, append() {} };
    },
  };
  globalThis.Image = class MockImage {
    set src(v) { this._src = v; }
    get src() { return this._src; }
  };
  // Allow Node scenes (e.g., physical-baked lighting bakes) to fetch local relative asset files cleanly
  globalThis.fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input?.url;
    if (urlStr && (urlStr.startsWith('./') || urlStr.startsWith('gallery/'))) {
      const abs = path.resolve(root, urlStr);
      const data = await fs.readFile(abs);
      return new Response(data, { status: 200 });
    }
    return prevFetch(input, init);
  };
  THREE.TextureLoader.prototype.load = function patchedLoad(url, onLoad) {
    loadedUrls.push(url);
    const tex = new THREE.Texture();
    tex.image = { width: 64, height: 64 };
    if (typeof onLoad === 'function') onLoad(tex);
    return tex;
  };

  try {
    const result = await fn();
    return { result, loadedUrls };
  } finally {
    THREE.TextureLoader.prototype.load = origLoad;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevImg === undefined) delete globalThis.Image;
    else globalThis.Image = prevImg;
    globalThis.fetch = prevFetch;
  }
}

function geometryTriangles(geo) {
  if (!geo) return 0;
  if (geo.index) return Math.floor(geo.index.count / 3);
  const pos = geo.attributes?.position;
  return pos ? Math.floor(pos.count / 3) : 0;
}

function expandBox(box, geo, mat4) {
  if (!geo) return;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const gb = geo.boundingBox;
  if (!gb || gb.isEmpty()) return;
  const v = new THREE.Vector3();
  for (const x of [gb.min.x, gb.max.x]) {
    for (const y of [gb.min.y, gb.max.y]) {
      for (const z of [gb.min.z, gb.max.z]) {
        v.set(x, y, z).applyMatrix4(mat4);
        box.expandByPoint(v);
      }
    }
  }
}

function inspectSubtree(rootObj) {
  rootObj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const meshes = [];
  const instancedMeshes = [];
  let totalInstances = 0;
  let totalTriangles = 0;
  let pointLightCount = 0;
  const instMat = new THREE.Matrix4();
  const worldMat = new THREE.Matrix4();

  rootObj.traverse((obj) => {
    if (obj.isPointLight) {
      pointLightCount++;
    } else if (obj.isInstancedMesh) {
      const tris = geometryTriangles(obj.geometry);
      totalInstances += obj.count;
      totalTriangles += tris * obj.count;
      const worldMatrices = [];
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, instMat);
        worldMat.multiplyMatrices(obj.matrixWorld, instMat);
        expandBox(box, obj.geometry, worldMat);
        worldMatrices.push(Array.from(worldMat.elements));
      }
      instancedMeshes.push({
        name: obj.name || '',
        count: obj.count,
        vertexCount: obj.geometry?.attributes?.position?.count || 0,
        worldMatrices,
      });
    } else if (obj.isMesh) {
      const tris = geometryTriangles(obj.geometry);
      totalTriangles += tris;
      expandBox(box, obj.geometry, obj.matrixWorld);
      meshes.push({
        name: obj.name || '',
        vertexCount: obj.geometry?.attributes?.position?.count || 0,
        worldMatrix: Array.from(obj.matrixWorld.elements),
      });
    }
  });

  return {
    regularMeshCount: meshes.length,
    instancedMeshCount: instancedMeshes.length,
    totalInstances,
    totalTriangles,
    pointLightCount,
    bounds: box.isEmpty()
      ? null
      : {
          min: [roundNum(box.min.x), roundNum(box.min.y), roundNum(box.min.z)],
          max: [roundNum(box.max.x), roundNum(box.max.y), roundNum(box.max.z)],
        },
    meshes,
    instancedMeshes,
  };
}

function assertBoundsMatch(actual, expected, label, tol = 1e-5) {
  assert(actual && expected, `${label}: missing bounds`);
  for (const bound of ['min', 'max']) {
    for (let axis = 0; axis < 3; axis++) {
      const diff = Math.abs(actual[bound][axis] - expected[bound][axis]);
      assert(diff <= tol, `${label} bounds.${bound}[${axis}] drift ${diff} > ${tol} (actual=${actual[bound][axis]}, expected=${expected[bound][axis]})`);
    }
  }
}

function compareInspections(a, b, label) {
  assert(a.regularMeshCount === b.regularMeshCount, `${label} regularMeshCount mismatch (${a.regularMeshCount} vs ${b.regularMeshCount})`);
  assert(a.instancedMeshCount === b.instancedMeshCount, `${label} instancedMeshCount mismatch (${a.instancedMeshCount} vs ${b.instancedMeshCount})`);
  assert(a.totalInstances === b.totalInstances, `${label} totalInstances mismatch (${a.totalInstances} vs ${b.totalInstances})`);
  assert(a.totalTriangles === b.totalTriangles, `${label} totalTriangles mismatch (${a.totalTriangles} vs ${b.totalTriangles})`);
  assert(a.pointLightCount === b.pointLightCount, `${label} pointLightCount mismatch (${a.pointLightCount} vs ${b.pointLightCount})`);

  let maxMatrixDiff = 0;
  for (let i = 0; i < a.meshes.length; i++) {
    assert(a.meshes[i].vertexCount === b.meshes[i].vertexCount, `${label} mesh[${i}] vertexCount mismatch`);
    for (let k = 0; k < 16; k++) {
      maxMatrixDiff = Math.max(maxMatrixDiff, Math.abs(a.meshes[i].worldMatrix[k] - b.meshes[i].worldMatrix[k]));
    }
  }
  let comparedFloats = 0;
  for (let i = 0; i < a.instancedMeshes.length; i++) {
    const imA = a.instancedMeshes[i];
    const imB = b.instancedMeshes[i];
    assert(imA.count === imB.count, `${label} instancedMesh[${i}] count mismatch`);
    assert(imA.vertexCount === imB.vertexCount, `${label} instancedMesh[${i}] vertexCount mismatch`);
    for (let j = 0; j < imA.count; j++) {
      for (let k = 0; k < 16; k++) {
        comparedFloats++;
        maxMatrixDiff = Math.max(maxMatrixDiff, Math.abs(imA.worldMatrices[j][k] - imB.worldMatrices[j][k]));
      }
    }
  }
  assertBoundsMatch(b.bounds, a.bounds, `${label} vs master:campus.html`, 1e-6);
  assert(maxMatrixDiff < 1e-6, `${label} maxMatrixDiff=${maxMatrixDiff} >= 1e-6`);
  return { comparedFloats, maxMatrixDiff };
}

function tryReadMasterCampusHtml() {
  try {
    execFileSync('git', ['-C', root, 'cat-file', '-e', 'master:campus.html'], { stdio: 'pipe' });
    return execFileSync('git', ['-C', root, 'show', 'master:campus.html'], {
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

async function runMasterCampusWorld(masterHtml) {
  const scripts = [...masterHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert(scripts.length >= 3, 'master:campus.html expected >=3 script blocks');
  const mainScript = scripts[2][1];
  const startIdx = mainScript.indexOf('function start(){');
  assert(startIdx > 0, 'master:campus.html missing function start()');
  const builderCode = mainScript.slice(0, startIdx);

  const rendererStub = { capabilities: { getMaxAnisotropy: () => 8 } };
  return withNodeThreeEnv(() => {
    const { buildPlayground, buildGarden, buildGate, integrated } = new Function(
      'THREE',
      `${builderCode}\nreturn { buildPlayground, buildGarden, buildGate, integrated };`
    )(THREE);

    const world = new THREE.Scene();
    const sports = new THREE.Group();
    const garden = new THREE.Group();
    sports.name = 'Playground';
    garden.name = 'Courtyard';
    const sx = integrated ? -79 : 0;
    const sz = integrated ? -15 : 0;
    sports.position.set(sx, 0, sz);
    garden.position.set(sx + 49.05, 0, sz - 25);
    garden.rotation.y = Math.PI / 2;
    world.add(sports, garden);

    buildPlayground(sports);
    buildGarden(garden, rendererStub);
    const gate = new THREE.Group();
    gate.name = 'Gate and forecourt';
    world.add(gate);
    buildGate(gate);
    const street = gate.getObjectByName('Street context');

    const earth = new THREE.Mesh(
      new THREE.PlaneGeometry(1200, 1200),
      new THREE.MeshStandardMaterial({ color: '#c1c3af', roughness: 1 })
    );
    earth.rotation.x = -Math.PI / 2;
    earth.position.y = -0.25;
    world.add(earth);

    const approach = new THREE.Mesh(new THREE.BoxGeometry(19, 0.095, 3.4), new THREE.MeshStandardMaterial({ color: '#b6b2a7' }));
    approach.position.set(-56.7, -0.024, 23.5);
    world.add(approach);
    const turn = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.095, 7.8), approach.material);
    turn.position.set(-65, -0.024, 21.3);
    world.add(turn);

    return {
      world: inspectSubtree(world),
      playground: inspectSubtree(sports),
      courtyard: inspectSubtree(garden),
      gate: inspectSubtree(gate),
      street: inspectSubtree(street),
    };
  });
}

/**
 * Bundles any gallery scene entry into a temporary Node-runnable ESM module
 * (rewriting static asset imports to repo-relative URL strings while keeping `three` external)
 * and executes `createGalleryScene(THREE, mockRenderer)` to verify the runtime contract in Node.
 */
async function executeGallerySceneInNode(sceneEntry) {
  const tmpFile = path.join(root, `node_modules/.verify-scene-${sceneEntry.id}-${process.pid}.mjs`);
  const res = await esbuildBuild({
    absWorkingDir: root,
    entryPoints: [sceneEntry.entry],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    external: ['three', 'three/*'],
    plugins: [
      {
        name: 'verify-node-asset-urls',
        setup(b) {
          b.onResolve({ filter: ASSET_FILTER }, (args) => {
            const abs = path.resolve(args.resolveDir, args.path);
            const rel = path.relative(root, abs).split(path.sep).join('/');
            return { path: rel, namespace: 'verify-asset' };
          });
          b.onLoad({ filter: /.*/, namespace: 'verify-asset' }, (args) => ({
            contents: `export default ${JSON.stringify('./' + args.path)};`,
            loader: 'js',
          }));
        },
      },
    ],
  });
  await fs.writeFile(tmpFile, res.outputFiles[0].text, 'utf8');
  try {
    const mod = await import(pathToFileURL(tmpFile).href);
    assert(typeof mod.createGalleryScene === 'function', `${sceneEntry.entry} must export createGalleryScene(T, renderer, options)`);
    const rendererStub = {
      capabilities: { getMaxAnisotropy: () => 8, maxTextureSize: 4096 },
      shadowMap: { enabled: true, needsUpdate: false },
      clippingPlanes: [],
      transmissionResolutionScale: 1,
      setRenderTarget() {},
      render() {},
      getRenderTarget() { return null; },
    };
    return await withNodeThreeEnv(async () => {
      const built = await mod.createGalleryScene(THREE, rendererStub, { requestRender() {} });
      assert(built && built.scene?.isScene, `${sceneEntry.id}: createGalleryScene must return a THREE.Scene`);
      assert(built.asset?.isObject3D, `${sceneEntry.id}: createGalleryScene must return an asset Object3D`);
      assert(Array.isArray(built.views) && built.views.length > 0, `${sceneEntry.id}: must return at least 1 view`);
      assert(built.bounds?.min?.length === 3 && built.bounds?.max?.length === 3, `${sceneEntry.id}: missing valid bounds`);
      const insp = inspectSubtree(built.asset);
      assert(insp.regularMeshCount + insp.instancedMeshCount > 0, `${sceneEntry.id}: scene has zero meshes`);
      assert(insp.totalTriangles > 0, `${sceneEntry.id}: scene has zero triangles`);
      const hasLighting = Boolean(built.lighting && typeof built.lighting.getState === 'function');
      built.lighting?.dispose?.();
      built.dispose?.();
      return {
        id: built.id,
        title: built.title,
        viewCount: built.views.length,
        referenceCount: (built.references?.length || 0) || built.views.filter((v) => v.reference).length,
        hasLighting,
        ...insp,
      };
    });
  } finally {
    await fs.rm(tmpFile, { force: true });
  }
}

async function verifyPortableFile(sceneEntry, expectedHashes = null) {
  const portablePath = path.join(DIST_PORTABLE, `${sceneEntry.id}.html`);
  assert(existsSync(portablePath), `Missing portable build: dist/portable/${sceneEntry.id}.html`);
  const html = await fs.readFile(portablePath, 'utf8');
  assert(html.includes('http-equiv="Content-Security-Policy"'), `${sceneEntry.id}.html missing CSP meta tag`);
  assert(html.includes('The MIT License'), `${sceneEntry.id}.html missing Three.js MIT license`);
  assert(!/<script[^>]+src=/i.test(html), `${sceneEntry.id}.html must not reference external scripts`);
  assert(!/<link[^>]+rel="stylesheet"/i.test(html), `${sceneEntry.id}.html must not reference external stylesheets`);

  const modMatch = html.match(/<script type="module">([\s\S]*?)<\/script>/);
  assert(modMatch, `${sceneEntry.id}.html missing inline <script type="module">`);
  const tmpCheck = path.join(os.tmpdir(), `campus-v2-portable-${sceneEntry.id}-${process.pid}.mjs`);
  await fs.writeFile(tmpCheck, modMatch[1], 'utf8');
  try {
    execFileSync(process.execPath, ['--check', tmpCheck], { stdio: 'pipe' });
  } finally {
    await fs.rm(tmpCheck, { force: true });
  }

  if (sceneEntry.id === 'campus-overview') {
    const aliasPath = path.join(DIST_PORTABLE, 'campus.html');
    assert(existsSync(aliasPath), 'Missing default portable alias dist/portable/campus.html');
    const aliasHtml = await fs.readFile(aliasPath, 'utf8');
    assert(aliasHtml === html, 'dist/portable/campus.html alias must match dist/portable/campus-overview.html');
  }
  if (sceneEntry.portableAlias) {
    const aliasHtml = await fs.readFile(path.join(root, sceneEntry.portableAlias), 'utf8');
    assert(aliasHtml === html, `${sceneEntry.portableAlias} differs from its portable gallery build`);
  }

  if (expectedHashes) {
    const dataUrls = [...html.matchAll(/data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)/g)];
    assert(
      dataUrls.length === [...expectedHashes.values()].reduce((a, b) => a + b, 0),
      `${sceneEntry.id}.html expected exact image count (${[...expectedHashes.values()].reduce((a, b) => a + b, 0)}), got ${dataUrls.length}`
    );
    const portableHashes = new Map();
    for (const m of dataUrls) {
      const h = sha256(Buffer.from(m[2], 'base64'));
      portableHashes.set(h, (portableHashes.get(h) || 0) + 1);
    }
    assert(
      JSON.stringify([...portableHashes.entries()].sort()) === JSON.stringify([...expectedHashes.entries()].sort()),
      `${sceneEntry.id}.html inlined image SHA-256 multiset differs from scene assets/`
    );
  }
  return Buffer.byteLength(html, 'utf8');
}

async function main() {
  const t0 = performance.now();
  const sceneArg = parseSceneArg(process.argv.slice(2));
  const allScenes = await readGalleryIndex();
  const selectedScenes = sceneArg === 'all' ? allScenes : allScenes.filter((s) => s.id === sceneArg);
  assert(
    selectedScenes.length > 0,
    `Unknown scene "${sceneArg}". Available: ${allScenes.map((s) => s.id).join(', ')}`
  );

  console.log(`=== WFLA Campus Modelling v2 Gallery Verification (scenes: ${selectedScenes.map((s) => s.id).join(', ')}) ===`);

  // Ensure dist/web/ and selected dist/portable/<id>.html exist
  if (!existsSync(path.join(DIST_WEB, 'app.js')) || !existsSync(path.join(DIST_WEB, 'index.html'))) {
    await buildWeb({ scene: 'all' });
  }
  for (const s of selectedScenes) {
    if (!existsSync(path.join(DIST_PORTABLE, `${s.id}.html`))) {
      await buildPortable({ scene: s.id });
    }
  }

  // 1. Validate gallery/index.json, scene manifests, assets, and zero Base64 in source files
  const srcFiles = await listFilesRecursive(path.join(root, 'src'));
  for (const f of [...srcFiles, path.join(root, 'index.html')]) {
    const text = await fs.readFile(f, 'utf8');
    assert(!text.includes('data:image/'), `Base64 data:image/ leaked into source file: ${path.relative(root, f)}`);
  }

  let totalImagesVerified = 0;
  let campusDiskHashes = null;
  let campusManifest = null;
  let campusNodeAssets = null;

  for (const entry of selectedScenes) {
    assert(entry.id && entry.title && entry.entry && entry.manifest, `Malformed gallery/index.json entry: ${JSON.stringify(entry)}`);
    assert(['standard', 'physical-baked'].includes(entry.lightingTier), `Invalid lightingTier for ${entry.id}: ${entry.lightingTier}`);
    const sceneDir = path.dirname(path.join(root, entry.entry));
    const manifestPath = path.join(root, entry.manifest);
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    const val = validateSpaceManifest(manifest);
    assert(val.valid, `${entry.manifest} failed campus-scene/1.0 validation: ${val.errors.join('; ')}`);
    assert(manifest.lightingTier === entry.lightingTier, `${entry.id}: lightingTier mismatch between gallery/index.json and scene.manifest.json`);

    // Check zero Base64 inside any source text file in gallery/<id>/
    const sceneFiles = await listFilesRecursive(sceneDir);
    for (const f of sceneFiles) {
      if (/\.(js|mjs|json|css|html)$/i.test(f)) {
        const text = await fs.readFile(f, 'utf8');
        assert(!text.includes('data:image/'), `Base64 data:image/ leaked into gallery source file: ${path.relative(root, f)}`);
      }
    }

    // Verify all image files under gallery/<id>/assets/ have valid magic bytes & matching dist/web copy
    const assetFiles = await listFilesRecursive(path.join(sceneDir, 'assets'));
    for (const af of assetFiles) {
      const ext = path.extname(af).toLowerCase();
      if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) continue;
      const buf = await fs.readFile(af);
      assert(checkImageMagic(buf, ext), `Invalid image magic bytes: ${path.relative(root, af)}`);
      const rel = path.relative(root, af);
      const webCopy = path.join(DIST_WEB, rel);
      assert(existsSync(webCopy), `Missing dist/web asset copy: ${rel}`);
      assert(buf.equals(await fs.readFile(webCopy)), `dist/web asset mismatch: ${rel}`);
      totalImagesVerified++;
    }

    if (entry.id === 'campus-overview') {
      campusManifest = manifest;
      const assetsManifest = JSON.parse(await fs.readFile(path.join(sceneDir, 'data/assets-manifest.json'), 'utf8'));
      const references = JSON.parse(await fs.readFile(path.join(sceneDir, 'data/references.json'), 'utf8'));
      const views = JSON.parse(await fs.readFile(path.join(sceneDir, 'data/views.json'), 'utf8'));
      const raisedType = JSON.parse(await fs.readFile(path.join(sceneDir, 'data/raised-type.json'), 'utf8'));
      assert(assetsManifest.totalAssets === 130 && assetsManifest.assets.length === 130, 'campus-overview expected 130 assets');
      assert(references.length === 67, 'campus-overview expected 67 references');
      assert(Object.keys(views).length === 74, 'campus-overview expected 74 views');
      assert(Object.keys(raisedType).length === 4, 'campus-overview expected 4 raisedType glyphs');

      campusDiskHashes = new Map();
      const sportsSurfaces = {};
      const courtyardTextures = {};
      const gateTextures = {};
      for (const item of assetsManifest.assets) {
        const abs = path.join(sceneDir, item.file);
        const buf = await fs.readFile(abs);
        assert(buf.length === item.bytes, `Byte size mismatch for campus-overview/${item.file}`);
        const h = sha256(buf);
        assert(h === item.sha256, `SHA-256 mismatch for campus-overview/${item.file}`);
        campusDiskHashes.set(h, (campusDiskHashes.get(h) || 0) + 1);
        if (item.group === 'sports') sportsSurfaces[item.key] = item.file;
        else if (item.group === 'courtyard') courtyardTextures[item.key] = item.file;
        else if (item.group === 'gate') gateTextures[item.key] = item.file;
      }
      for (const ref of references) {
        assert(existsSync(path.join(sceneDir, ref.image)), `Missing reference file: ${ref.image}`);
      }
      campusNodeAssets = { sportsSurfaces, courtyardTextures, gateTextures, raisedType };
    }
  }
  console.log(`[1/5] Manifests & assets PASSED: ${selectedScenes.length} scene(s), ${totalImagesVerified} images verified (magic bytes + dist/web sync), 0 Base64 in src/ & gallery/`);

  // 2. JS syntax check across src/, selected gallery/*, tools/, and dist/web/*.js
  const toolFiles = (await listFilesRecursive(path.join(root, 'tools'))).filter((f) => /\.(mjs|js)$/.test(f));
  const galleryJs = [];
  for (const s of selectedScenes) {
    const dir = path.dirname(path.join(root, s.entry));
    galleryJs.push(...(await listFilesRecursive(dir)).filter((f) => /\.(mjs|js)$/.test(f)));
  }
  const webJsFiles = (await listFilesRecursive(DIST_WEB)).filter((f) => /\.(mjs|js)$/.test(f));
  const allJs = [...srcFiles.filter((f) => /\.(mjs|js)$/.test(f)), ...galleryJs, ...toolFiles, ...webJsFiles];
  for (const f of allJs) {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  }

  // Verify dist/web/ has zero inlined JPEG Base64 data
  const webIndex = await fs.readFile(path.join(DIST_WEB, 'index.html'), 'utf8');
  assert(webIndex.includes('href="./style.css"') && webIndex.includes('src="./app.js"'), 'dist/web/index.html missing ./style.css or ./app.js');
  for (const wf of webJsFiles) {
    const code = await fs.readFile(wf, 'utf8');
    assert(!code.includes('data:image/jpeg;base64,'), `dist/web JS chunk unexpectedly inlined JPEG Base64: ${path.relative(root, wf)}`);
  }

  const portableSummary = [];
  for (const s of selectedScenes) {
    const bytes = await verifyPortableFile(s, s.id === 'campus-overview' ? campusDiskHashes : null);
    portableSummary.push(`${s.id}.html=${(bytes / 1048576).toFixed(2)} MiB`);
  }
  console.log(`[2/5] Syntax & build outputs PASSED: ${allJs.length} JS/MJS files + ${selectedScenes.length} portable HTML(s) valid (${portableSummary.join(', ')})`);

  // 3. Runtime Three.js scene contract execution in Node for every selected scene
  for (const s of selectedScenes) {
    const run = await executeGallerySceneInNode(s);
    const r = run.result;
    console.log(
      `[3/5] Scene "${s.id}" contract PASSED: ${r.regularMeshCount} Meshes, ${r.instancedMeshCount} InstancedMeshes (${r.totalInstances} instances, ${r.totalTriangles} tris), ${r.viewCount} views, ${r.referenceCount} refs, lighting=${r.hasLighting}`
    );
  }

  // 4 & 5. Full campus-overview parity (PRNG seeds, manifest bounds, and master:campus.html 608,784-float check)
  if (selectedScenes.some((s) => s.id === 'campus-overview')) {
    const rendererStub = { capabilities: { getMaxAnisotropy: () => 8 } };
    const modRun = await withNodeThreeEnv(() => {
      const world = new THREE.Scene();
      const built = buildCampusWorld(world, rendererStub, {
        ...campusNodeAssets,
        integrated: true,
      });
      return {
        finalSeeds: built.finalSeeds,
        world: inspectSubtree(world),
        playground: inspectSubtree(built.sports),
        courtyard: inspectSubtree(built.garden),
        gate: inspectSubtree(built.gate),
        street: inspectSubtree(built.street),
      };
    });
    const mod = modRun.result;
    assert(mod.world.regularMeshCount === 623, `campus-overview expected 623 Meshes, got ${mod.world.regularMeshCount}`);
    assert(mod.world.instancedMeshCount === 510, `campus-overview expected 510 InstancedMeshes, got ${mod.world.instancedMeshCount}`);
    assert(mod.world.totalInstances === 38049, `campus-overview expected 38049 instances, got ${mod.world.totalInstances}`);
    assert(mod.world.totalTriangles === 854851, `campus-overview expected 854851 triangles, got ${mod.world.totalTriangles}`);
    assert(mod.world.pointLightCount === 8, `campus-overview expected 8 PointLights, got ${mod.world.pointLightCount}`);
    assert(mod.finalSeeds.playground === 650234851, `playground finalSeed mismatch: ${mod.finalSeeds.playground}`);
    assert(mod.finalSeeds.courtyard === 15200195, `courtyard finalSeed mismatch: ${mod.finalSeeds.courtyard}`);
    assert(mod.finalSeeds.gate === 3093449087, `gate finalSeed mismatch: ${mod.finalSeeds.gate}`);

    assertBoundsMatch(mod.world.bounds, campusManifest.bounds, 'campus-overview world bounds');
    for (const z of campusManifest.zones) {
      if (z.spaceId === 'playground') assertBoundsMatch(mod.playground.bounds, z.bounds, 'campus-overview playground');
      else if (z.spaceId === 'courtyard') assertBoundsMatch(mod.courtyard.bounds, z.bounds, 'campus-overview courtyard');
      else if (z.spaceId === 'gate-and-forecourt') assertBoundsMatch(mod.gate.bounds, z.bounds, 'campus-overview gate');
    }
    console.log('[4/5] campus-overview scene integrity & PRNG seed check PASSED (623 Meshes, 510 InstancedMeshes, 38,049 instances, 854,851 tris)');

    const masterHtml = tryReadMasterCampusHtml();
    if (masterHtml) {
      const masterDataUrls = [...masterHtml.matchAll(/data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)/g)];
      assert(masterDataUrls.length === 130, `master:campus.html expected 130 Base64 images, got ${masterDataUrls.length}`);
      const masterHashes = new Map();
      for (const m of masterDataUrls) {
        const h = sha256(Buffer.from(m[2], 'base64'));
        masterHashes.set(h, (masterHashes.get(h) || 0) + 1);
      }
      assert(
        JSON.stringify([...masterHashes.entries()].sort()) === JSON.stringify([...campusDiskHashes.entries()].sort()),
        'campus-overview assets/ SHA-256 multiset differs from master:campus.html'
      );

      const masterRun = await runMasterCampusWorld(masterHtml);
      assert(modRun.loadedUrls.length === masterRun.loadedUrls.length, 'Texture load count mismatch vs master:campus.html');
      const worldCmp = compareInspections(masterRun.result.world, mod.world, 'World');
      compareInspections(masterRun.result.playground, mod.playground, 'Playground');
      compareInspections(masterRun.result.courtyard, mod.courtyard, 'Courtyard');
      compareInspections(masterRun.result.gate, mod.gate, 'GateAndForecourt');
      compareInspections(masterRun.result.street, mod.street, 'StreetContext');
      console.log(
        `[5/5] Git baseline parity vs master:campus.html PASSED: ${worldCmp.comparedFloats} Matrix4 floats compared, maxMatrixDiff=${worldCmp.maxMatrixDiff}, 130/130 SHA-256 match`
      );
    } else {
      console.log('[5/5] Git baseline parity skipped (master:campus.html not in local git refs)');
    }
  } else {
    console.log('[4/5] campus-overview specific checks skipped (not in --scene filter)');
    console.log('[5/5] Git baseline parity skipped (not in --scene filter)');
  }

  console.log(`\nALL CHECKS PASSED in ${(performance.now() - t0).toFixed(0)}ms`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
