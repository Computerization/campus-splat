#!/usr/bin/env node
/**
 * Automated Node/Three.js Geometry Audit CLI (`tools/audit-geometry.mjs`)
 *
 * Usage:
 *   node tools/audit-geometry.mjs --scene classroom-5f
 *   node tools/audit-geometry.mjs --scene campus-overview --json
 *   node tools/audit-geometry.mjs --scene boardwalk-entrance
 *
 * Performs four automated audits on any `gallery/<id>/` scene in Node.js:
 *   1. Scene Inventory (Meshes, InstancedMeshes, Draw Calls, Triangles, Materials, GPU Buffers, Bounds)
 *   2. Floor-Contact & Floating Audit (detects floor-level entities hovering 5–80mm above floorY)
 *   3. Semantic Wall-Mount Clearance Audit (projects every vertex of wall-mounted fixtures onto
 *      `scene.manifest.json` wall planes to verify zero floating & zero Z-fighting >= 1.5mm)
 *   4. Coplanar Near-Duplicate Z-Fighting Face Check (same-facing distinct-mesh overlapping faces < 1.5mm apart)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { build as esbuildBuild } from 'esbuild';
import { readGalleryIndex } from './build.mjs';
import { MountResolver, MIN_PROUD_MM } from '../src/engine/prefab/index.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const ASSET_FILTER = /\.(png|jpe?g|webp|avif|gif|svg|bin|glb|ktx2|woff2)$/i;

function parseArgs(argv) {
  let scene = null;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--scene') scene = argv[++i];
    else if (a.startsWith('--scene=')) scene = a.slice('--scene='.length);
    else if (a === '--json') json = true;
    else if (!a.startsWith('--') && !scene) scene = a;
    else throw new Error(`Unsupported argument: ${a}. Usage: node tools/audit-geometry.mjs --scene <id> [--json]`);
  }
  if (!scene) throw new Error('Missing --scene <id>. Usage: node tools/audit-geometry.mjs --scene <id> [--json]');
  return { scene, json };
}

function round(v, d = 4) {
  const f = 10 ** d;
  return Math.round(v * f) / f;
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
  globalThis.fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input?.url;
    if (urlStr && (urlStr.startsWith('./') || urlStr.startsWith('gallery/'))) {
      const abs = path.resolve(root, urlStr);
      const data = await fs.readFile(abs);
      return new Response(data, { status: 200 });
    }
    return prevFetch(input, init);
  };
  THREE.TextureLoader.prototype.load = function patchedLoad(_url, onLoad) {
    const tex = new THREE.Texture();
    tex.image = { width: 64, height: 64 };
    if (typeof onLoad === 'function') onLoad(tex);
    return tex;
  };

  try {
    return await fn();
  } finally {
    THREE.TextureLoader.prototype.load = origLoad;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevImg === undefined) delete globalThis.Image;
    else globalThis.Image = prevImg;
    globalThis.fetch = prevFetch;
  }
}

async function loadGallerySceneInNode(sceneEntry) {
  const tmpFile = path.join(root, `node_modules/.audit-scene-${sceneEntry.id}-${process.pid}.mjs`);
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
        name: 'audit-node-asset-urls',
        setup(b) {
          b.onResolve({ filter: ASSET_FILTER }, (args) => {
            const abs = path.resolve(args.resolveDir, args.path);
            const rel = path.relative(root, abs).split(path.sep).join('/');
            return { path: rel, namespace: 'audit-asset' };
          });
          b.onLoad({ filter: /.*/, namespace: 'audit-asset' }, (args) => ({
            contents: `export default ${JSON.stringify('./' + args.path)};`,
            loader: 'js',
          }));
        },
      },
    ],
  });
  await fs.writeFile(tmpFile, res.outputFiles[0].text, 'utf8');
  return {
    tmpFile,
    async create() {
      const mod = await import(pathToFileURL(tmpFile).href);
      const rendererStub = {
        capabilities: { getMaxAnisotropy: () => 8, maxTextureSize: 4096 },
        shadowMap: { enabled: true, needsUpdate: false },
        clippingPlanes: [],
        transmissionResolutionScale: 1,
        setRenderTarget() {},
        render() {},
        getRenderTarget() { return null; },
      };
      return mod.createGalleryScene(THREE, rendererStub, { requestRender() {} });
    },
    async cleanup() {
      await fs.rm(tmpFile, { force: true });
    },
  };
}

function computeInventory(asset) {
  asset.updateMatrixWorld(true);
  let regularMeshCount = 0;
  let instancedMeshCount = 0;
  let totalInstances = 0;
  let drawCalls = 0;
  let totalTriangles = 0;
  const uniqueGeos = new Set();
  const uniqueMats = new Set();
  const bufMap = new Map();
  let gpuBufferBytes = 0;

  const worldBox = new THREE.Box3();
  const v = new THREE.Vector3();
  const instMat = new THREE.Matrix4();
  const worldMat = new THREE.Matrix4();

  const addBuf = (arr) => {
    if (!arr || !arr.buffer) return;
    let set = bufMap.get(arr.buffer);
    if (!set) { set = new Set(); bufMap.set(arr.buffer, set); }
    const key = `${arr.byteOffset}:${arr.byteLength}`;
    if (!set.has(key)) { set.add(key); gpuBufferBytes += arr.byteLength; }
  };

  const expandGeo = (geo, mat4) => {
    if (!geo.boundingBox) geo.computeBoundingBox();
    const gb = geo.boundingBox;
    if (!gb || gb.isEmpty()) return;
    for (const x of [gb.min.x, gb.max.x]) {
      for (const y of [gb.min.y, gb.max.y]) {
        for (const z of [gb.min.z, gb.max.z]) {
          v.set(x, y, z).applyMatrix4(mat4);
          worldBox.expandByPoint(v);
        }
      }
    }
  };

  asset.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const g = obj.geometry;
    uniqueGeos.add(g.uuid);
    const groups = g.groups?.length ? g.groups.length : 1;
    drawCalls += groups;
    const idx = g.getIndex();
    const pos = g.getAttribute('position');
    const tris = idx ? Math.floor(idx.count / 3) : pos ? Math.floor(pos.count / 3) : 0;

    for (const attr of Object.values(g.attributes)) addBuf(attr.array);
    if (idx) addBuf(idx.array);

    if (obj.isInstancedMesh) {
      instancedMeshCount++;
      totalInstances += obj.count;
      totalTriangles += tris * obj.count;
      if (obj.instanceMatrix) addBuf(obj.instanceMatrix.array);
      if (obj.instanceColor) addBuf(obj.instanceColor.array);
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, instMat);
        worldMat.multiplyMatrices(obj.matrixWorld, instMat);
        expandGeo(g, worldMat);
      }
    } else {
      regularMeshCount++;
      totalInstances += 1;
      totalTriangles += tris;
      expandGeo(g, obj.matrixWorld);
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) if (m) uniqueMats.add(m.uuid);
  });

  return {
    regularMeshCount,
    instancedMeshCount,
    totalMeshes: regularMeshCount + instancedMeshCount,
    totalInstances,
    drawCalls,
    totalTriangles,
    uniqueGeometries: uniqueGeos.size,
    uniqueMaterials: uniqueMats.size,
    gpuBufferBytes,
    gpuBufferMB: round(gpuBufferBytes / 1048576, 3),
    worldBounds: worldBox.isEmpty()
      ? null
      : {
          min: worldBox.min.toArray().map((n) => round(n, 4)),
          max: worldBox.max.toArray().map((n) => round(n, 4)),
        },
  };
}

/**
 * Floor-contact & floating audit: checks entity subtrees (named furniture/prop groups or
 * standalone floor-level meshes) whose lowest point lies within [-0.08m, +0.08m] of `floorY`.
 */
function auditFloorContact(asset, floorY = 0) {
  const candidates = [];
  const entityRoots = [];
  const box = new THREE.Box3();

  asset.traverse((obj) => {
    if (obj === asset) return;
    // Prefer semantic entity groups (e.g., desk/chair groups with userData.kind)
    if (obj.isGroup && obj.userData?.kind) {
      entityRoots.push(obj);
    }
  });

  // Fallback to individual meshes near the floor when no semantic entity groups exist
  const inspectTargets = entityRoots.length > 0
    ? entityRoots
    : (() => {
        const list = [];
        asset.traverse((o) => {
          if (o.isMesh && !o.isInstancedMesh && o.geometry) list.push(o);
        });
        return list;
      })();

  let seatedCount = 0;
  let embeddedCount = 0;
  let checkedNearFloor = 0;
  const floatingList = [];

  for (const node of inspectTargets) {
    box.setFromObject(node);
    if (box.isEmpty()) continue;
    const gapM = box.min.y - floorY;
    const gapMm = gapM * 1000;
    // Only evaluate objects near the floor horizon [-50mm, +80mm]
    if (gapMm < -50 || gapMm > 80) continue;
    checkedNearFloor++;
    if (gapMm >= -5 && gapMm <= 5) {
      seatedCount++;
    } else if (gapMm < -5) {
      embeddedCount++;
    } else {
      // 5mm < gapMm <= 80mm -> potential floating floor object
      floatingList.push({
        name: node.name || node.userData?.id || '(unnamed)',
        kind: node.userData?.kind || node.type,
        gapMm: round(gapMm, 2),
        minY: round(box.min.y, 4),
      });
    }
  }

  floatingList.sort((a, b) => b.gapMm - a.gapMm);
  return {
    floorY,
    checkedNearFloor,
    seatedCount,
    embeddedCount,
    floatingCandidateCount: floatingList.length,
    floatingCandidates: floatingList.slice(0, 10),
    candidatesCount: candidates.length,
  };
}

/**
 * Semantic wall-mount clearance audit against `manifest.surfaces.walls`.
 * Checks both authored wall fixture groups (`userData.wall`) and manifest `instances[]`
 * with `mount.type === 'wall'`.
 */
function auditWallMounts(asset, manifest) {
  const walls = manifest?.surfaces?.walls;
  if (!walls || Object.keys(walls).length === 0) {
    return { wallsDefined: 0, fixturesAudited: 0, passed: 0, failed: 0, results: [] };
  }

  const resolver = new MountResolver(manifest.surfaces, { strict: false });
  const results = [];
  const v = new THREE.Vector3();

  // Audit authored wall fixture groups carrying `userData.wall` (e.g., classroom-5f wall-details.js)
  asset.traverse((obj) => {
    const wallId = obj.userData?.wall;
    if (!wallId || !resolver.walls.has(wallId)) return;
    // Skip container groups that only wrap child wall fixtures; inspect leaf fixture groups
    const hasChildWallFixture = obj.children.some((c) => c.userData?.wall);
    if (hasChildWallFixture) return;

    const wall = resolver.getWall(wallId);
    const invBasis = wall.basisMatrix.clone().transpose();
    let minDepthM = Infinity;
    let maxDepthM = -Infinity;
    let minAlongM = Infinity;
    let maxAlongM = -Infinity;
    let minHeightM = Infinity;
    let maxHeightM = -Infinity;
    let verts = 0;

    obj.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const pos = child.geometry.getAttribute('position');
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld).sub(wall.origin).applyMatrix4(invBasis);
        if (v.z < minDepthM) minDepthM = v.z;
        if (v.z > maxDepthM) maxDepthM = v.z;
        if (v.x < minAlongM) minAlongM = v.x;
        if (v.x > maxAlongM) maxAlongM = v.x;
        if (v.y < minHeightM) minHeightM = v.y;
        if (v.y > maxHeightM) maxHeightM = v.y;
        verts++;
      }
    });

    if (verts === 0) return;
    const minDepthMm = minDepthM * 1000;
    const maxDepthMm = maxDepthM * 1000;
    const isSeated = minDepthMm <= 0.05;
    const zeroFloating = isSeated
      ? (minDepthMm <= 0.05 && minDepthMm >= -15.0)
      : (minDepthMm >= MIN_PROUD_MM - 1e-4 && minDepthMm <= 25.0);
    const zeroZFighting = maxDepthMm >= MIN_PROUD_MM - 1e-4;
    let withinWallBounds = true;
    if (wall.width !== null && (minAlongM < -0.02 || maxAlongM > wall.width + 0.02)) withinWallBounds = false;
    if (wall.height !== null && (minHeightM < -0.02 || maxHeightM > wall.height + 0.02)) withinWallBounds = false;

    results.push({
      id: obj.userData.id || obj.name || '(wall-fixture)',
      wallId,
      seatingType: isSeated ? 'seated-3d' : 'proud-standoff',
      minDepthMm: round(minDepthMm, 2),
      maxDepthMm: round(maxDepthMm, 2),
      verticesChecked: verts,
      zeroFloating,
      zeroZFighting,
      withinWallBounds,
      pass: zeroFloating && zeroZFighting && withinWallBounds,
    });
  });

  const passed = results.filter((r) => r.pass).length;
  return {
    wallsDefined: Object.keys(walls).length,
    fixturesAudited: results.length,
    passed,
    failed: results.length - passed,
    results,
  };
}

/**
 * Coplanar near-duplicate Z-fighting face check:
 * Samples planar triangles across distinct opaque meshes, bucketed by quantized unit normal
 * and plane distance (1.5mm tolerance), flagging same-facing overlapping faces from
 * different meshes separated by < 1.5mm with projected 2D overlap > 2 cm^2.
 */
function auditCoplanarZFighting(asset) {
  const MAX_TRIS_PER_MESH = 1200;
  const MIN_TRI_AREA_M2 = 0.0004; // 4 cm^2
  const GAP_TOL_M = 0.0015;       // 1.5 mm Z-fight threshold
  const MIN_OVERLAP_M2 = 0.0002;  // 2 cm^2 projected overlap

  const buckets = new Map();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  const uAxis = new THREE.Vector3();
  const vAxis = new THREE.Vector3();

  let meshesScanned = 0;
  let facesSampled = 0;

  asset.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || !obj.geometry) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    // Skip transparent glass / lens overlays which intentionally sit over opaque backing
    if (mats.every((m) => m && (m.transparent || m.transmission > 0))) return;

    const g = obj.geometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    const idx = g.getIndex();
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    if (triCount === 0) return;

    meshesScanned++;
    const stride = Math.max(1, Math.ceil(triCount / MAX_TRIS_PER_MESH));
    const meshId = obj.uuid;
    const meshName = obj.name || obj.parent?.name || '(mesh)';

    for (let t = 0; t < triCount; t += stride) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

      a.fromBufferAttribute(pos, i0).applyMatrix4(obj.matrixWorld);
      b.fromBufferAttribute(pos, i1).applyMatrix4(obj.matrixWorld);
      c.fromBufferAttribute(pos, i2).applyMatrix4(obj.matrixWorld);

      ab.subVectors(b, a);
      ac.subVectors(c, a);
      n.crossVectors(ab, ac);
      const area = 0.5 * n.length();
      if (area < MIN_TRI_AREA_M2) continue;
      n.divideScalar(area * 2);

      const d = n.dot(a);
      const qnx = Math.round(n.x * 50);
      const qny = Math.round(n.y * 50);
      const qnz = Math.round(n.z * 50);
      const qd = Math.floor(d / GAP_TOL_M);
      const nKey = `${qnx},${qny},${qnz}`;

      // Project onto stable tangent frame derived from quantized normal
      if (Math.abs(n.y) < 0.9) uAxis.set(0, 1, 0).cross(n).normalize();
      else uAxis.set(1, 0, 0).cross(n).normalize();
      vAxis.crossVectors(n, uAxis);

      const u0 = a.dot(uAxis), u1 = b.dot(uAxis), u2 = c.dot(uAxis);
      const v0 = a.dot(vAxis), v1 = b.dot(vAxis), v2 = c.dot(vAxis);
      const rec = {
        meshId,
        meshName,
        nx: n.x, ny: n.y, nz: n.z, d,
        minU: Math.min(u0, u1, u2), maxU: Math.max(u0, u1, u2),
        minV: Math.min(v0, v1, v2), maxV: Math.max(v0, v1, v2),
      };

      const bKey = `${nKey}|${qd}`;
      let list = buckets.get(bKey);
      if (!list) { list = []; buckets.set(bKey, list); }
      list.push(rec);
      facesSampled++;
    }
  });

  const pairBest = new Map();
  for (const [bKey, list] of buckets.entries()) {
    const [nKey, qdStr] = bKey.split('|');
    const qd = Number(qdStr);
    const neighborLists = [list, buckets.get(`${nKey}|${qd + 1}`)].filter(Boolean);

    for (let i = 0; i < list.length; i++) {
      const fA = list[i];
      for (const otherList of neighborLists) {
        const startJ = otherList === list ? i + 1 : 0;
        for (let j = startJ; j < otherList.length; j++) {
          const fB = otherList[j];
          if (fA.meshId === fB.meshId) continue;
          const dot = fA.nx * fB.nx + fA.ny * fB.ny + fA.nz * fB.nz;
          if (dot < 0.9995) continue; // same-facing coplanar only
          const gapM = Math.abs(fA.d - fB.d);
          if (gapM >= GAP_TOL_M) continue;

          const overlapU = Math.min(fA.maxU, fB.maxU) - Math.max(fA.minU, fB.minU);
          if (overlapU <= 0) continue;
          const overlapV = Math.min(fA.maxV, fB.maxV) - Math.max(fA.minV, fB.minV);
          if (overlapV <= 0) continue;
          const overlapArea = overlapU * overlapV;
          if (overlapArea < MIN_OVERLAP_M2) continue;

          const pairKey = fA.meshId < fB.meshId ? `${fA.meshId}|${fB.meshId}` : `${fB.meshId}|${fA.meshId}`;
          const existing = pairBest.get(pairKey);
          if (!existing || overlapArea > existing.overlapAreaM2) {
            pairBest.set(pairKey, {
              meshA: fA.meshName,
              meshB: fB.meshName,
              gapMm: round(gapM * 1000, 3),
              overlapCm2: round(overlapArea * 10000, 1),
              overlapAreaM2: overlapArea,
            });
          }
        }
      }
    }
  }

  const flaggedPairs = [...pairBest.values()]
    .sort((x, y) => y.overlapAreaM2 - x.overlapAreaM2)
    .slice(0, 12)
    .map(({ overlapAreaM2: _, ...rest }) => rest);

  return {
    meshesScanned,
    facesSampled,
    thresholdMm: round(GAP_TOL_M * 1000, 2),
    coplanarOverlapPairs: pairBest.size,
    topPairs: flaggedPairs,
  };
}

async function main() {
  const t0 = performance.now();
  const { scene: sceneId, json } = parseArgs(process.argv.slice(2));
  const gallery = await readGalleryIndex();
  const entry = gallery.find((s) => s.id === sceneId);
  if (!entry) {
    throw new Error(`Unknown scene "${sceneId}". Available: ${gallery.map((s) => s.id).join(', ')}`);
  }

  const manifest = JSON.parse(await fs.readFile(path.join(root, entry.manifest), 'utf8'));
  const loader = await loadGallerySceneInNode(entry);

  let report;
  try {
    report = await withNodeThreeEnv(async () => {
      const built = await loader.create();
      const inventory = computeInventory(built.asset);
      const floorAudit = auditFloorContact(built.asset, manifest.surfaces?.floorY ?? 0);
      const wallMountAudit = auditWallMounts(built.asset, manifest);
      const zFightAudit = auditCoplanarZFighting(built.asset);

      built.lighting?.dispose?.();
      built.dispose?.();

      return {
        sceneId: entry.id,
        title: built.title || entry.title,
        lightingTier: entry.lightingTier,
        auditMs: round(performance.now() - t0, 1),
        inventory,
        floorAudit,
        wallMountAudit,
        zFightAudit,
      };
    });
  } finally {
    await loader.cleanup();
  }

  if (json) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    return;
  }

  const inv = report.inventory;
  console.log(`=== Geometry Audit: ${report.sceneId} (${report.title}) ===`);
  console.log(`Lighting Tier : ${report.lightingTier} | Elapsed: ${report.auditMs} ms`);
  console.log(
    `Inventory     : ${inv.regularMeshCount} Meshes, ${inv.instancedMeshCount} InstancedMeshes ` +
      `(${inv.totalInstances.toLocaleString()} instances, ${inv.drawCalls} draw calls, ${inv.totalTriangles.toLocaleString()} tris)`
  );
  console.log(
    `Resources     : ${inv.uniqueGeometries} geometries, ${inv.uniqueMaterials} materials, ${inv.gpuBufferMB} MiB GPU buffers`
  );
  if (inv.worldBounds) {
    console.log(
      `World Bounds  : min=[${inv.worldBounds.min.join(', ')}] max=[${inv.worldBounds.max.join(', ')}]`
    );
  }
  console.log(
    `Floor Contact : floorY=${report.floorAudit.floorY}m | nearFloor=${report.floorAudit.checkedNearFloor}, ` +
      `seated=${report.floorAudit.seatedCount}, embedded=${report.floorAudit.embeddedCount}, ` +
      `floating(5-80mm)=${report.floorAudit.floatingCandidateCount}`
  );
  for (const f of report.floorAudit.floatingCandidates.slice(0, 5)) {
    console.log(`  - [float?] ${f.name} (${f.kind}): +${f.gapMm} mm above floorY`);
  }

  const wm = report.wallMountAudit;
  console.log(
    `Wall Mounts   : walls=${wm.wallsDefined}, fixturesAudited=${wm.fixturesAudited}, pass=${wm.passed}/${wm.fixturesAudited}`
  );
  for (const r of wm.results) {
    console.log(
      `  - [${r.pass ? 'PASS' : 'WARN'}] ${r.id} on ${r.wallId} (${r.seatingType}): ` +
        `depth=[${r.minDepthMm}mm, ${r.maxDepthMm}mm], zeroFloat=${r.zeroFloating}, zeroZFight=${r.zeroZFighting}, inBounds=${r.withinWallBounds}`
    );
  }

  const zf = report.zFightAudit;
  console.log(
    `Coplanar Check: scanned ${zf.meshesScanned} opaque meshes (${zf.facesSampled.toLocaleString()} planar faces) ` +
      `-> ${zf.coplanarOverlapPairs} distinct-mesh same-facing pair(s) within ${zf.thresholdMm} mm`
  );
  for (const p of zf.topPairs.slice(0, 5)) {
    console.log(`  - [coplanar] "${p.meshA}" <-> "${p.meshB}": gap=${p.gapMm} mm, overlap~${p.overlapCm2} cm^2`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
