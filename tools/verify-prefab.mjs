#!/usr/bin/env node
/**
 * Self-Contained Verification Suite for the Generic Entity/Prefab Instancing Engine
 * (`src/engine/prefab/`, `src/prefabs/index.js`, and `src/data/space.manifest.json`).
 *
 * Uses lightweight synthetic Three.js geometry — ZERO dependency on external repos
 * or `experiments/`.
 *
 * Verifies:
 *   1. PrefabRegistry registration, validation, shared material catalog & disposal
 *   2. SceneInstancer multi-part InstancedMesh batching + parametric sub-frames (`computePartTransforms`)
 *   3. Per-instance `setColorAt` (`colorShift` & arbitrary RGB `tint`) + nested `attachments[]`
 *   4. Per-instance `aUvRect` (`atlasMaterial.js` + `gridAtlasUvRect` + r180 GLSL shader hook check)
 *   5. MountResolver semantic mounts (`floor`, `wall`, `ceiling`), `surfaces.walls[id].length` / `width`
 *      compatibility, seated 3D zero-floating audit, flush panel `proudMm >= 1.5mm` auto-clamp & strict rejection
 *   6. Live `src/data/space.manifest.json` + `createCampusPrefabRegistry()` + `mountManifestInstances()`
 *      zero-overhead empty-default path AND non-empty live instantiation path
 *   7. Multi-unit tiling (`tileSpaceManifest`) proving constant O(1) draw calls across 200+ entities
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import {
  PrefabRegistry,
  SceneInstancer,
  MountResolver,
  MIN_PROUD_MM,
  ATLAS_UV_ATTR,
  gridAtlasUvRect,
  evaluateAtlasUv,
  enableInstancedAtlasUv,
  SCHEMA_VERSION,
  createSpaceManifest,
  validateSpaceManifest,
  tileSpaceManifest,
  mountManifestInstances,
} from '../src/engine/prefab/index.js';
import { createCampusPrefabRegistry } from '../src/prefabs/index.js';

const root = fileURLToPath(new URL('../', import.meta.url));

let checksRun = 0;
let failures = 0;

function check(label, pass, detail = '') {
  checksRun++;
  console.log(`  [${pass ? 'PASS' : 'FAIL'}] ${label}${detail ? ' — ' + detail : ''}`);
  if (!pass) failures++;
}

function registerSyntheticPrefabs(registry) {
  const steelMat = registry.registerMaterial(
    'synth_steel',
    new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.42, metalness: 0.35 })
  );
  const atlasTopMat = registry.registerMaterial(
    'synth_atlas_top',
    enableInstancedAtlasUv(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.55,
        map: new THREE.Texture(),
      })
    )
  );
  const tintSlatMat = registry.registerMaterial(
    'synth_tint_slat',
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })
  );
  const tintTrimMat = registry.registerMaterial(
    'synth_tint_trim',
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
  );
  const wallBoxMat = registry.registerMaterial(
    'synth_wall_box',
    new THREE.MeshStandardMaterial({ color: '#45484f', roughness: 0.4 })
  );
  const signMat = registry.registerMaterial(
    'synth_sign',
    new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.5 })
  );

  // 1. Parametric 2-part floor table: `stand` scales Y with height, `top` keeps slab thickness constant & tilts
  const standGeo = new THREE.BoxGeometry(0.68, 0.76, 0.44);
  standGeo.translate(0, 0.38, 0);
  const topGeo = new THREE.BoxGeometry(0.70, 0.03, 0.46);
  topGeo.translate(0, -0.015, 0); // top face at local y = 0

  registry.register({
    id: 'synth-table',
    version: '1.0.0',
    anchor: 'floor',
    nominalBounds: { w: 0.70, h: 0.80, d: 0.46 },
    parts: [
      { partId: 'stand', group: 'stand', geometry: standGeo, material: steelMat },
      { partId: 'top', group: 'top', geometry: topGeo, material: atlasTopMat, uvMode: 'atlas-rect' },
    ],
    computePartTransforms(inst, nominal, T) {
      const p = inst.params ?? {};
      const w = p.width ?? nominal.w;
      const d = p.depth ?? nominal.d;
      const h = p.height ?? nominal.h;
      const tiltX = p.tiltX ?? 0;

      const stand = new T.Matrix4().makeScale(w / nominal.w, h / nominal.h, d / nominal.d);
      const top = new T.Matrix4().compose(
        new T.Vector3(0, h, 0),
        new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), tiltX),
        new T.Vector3(w / nominal.w, 1, d / nominal.d)
      );
      return { stand, top };
    },
    resolvePartUvRect(part, inst) {
      if (part.partId !== 'top') return null;
      return inst.uvRect ?? gridAtlasUvRect(inst.params?.tileId ?? 0, {
        cols: 4,
        rows: 4,
        texW: 1024,
        texH: 1024,
        padX: 4,
        padY: 4,
      });
    },
  });

  // 2. Colorable 2-part bench + small attachment badge
  const benchBaseGeo = new THREE.BoxGeometry(1.4, 0.40, 0.42);
  benchBaseGeo.translate(0, 0.20, 0);
  const benchSlatGeo = new THREE.BoxGeometry(1.5, 0.05, 0.46);
  benchSlatGeo.translate(0, 0.425, 0);
  const benchTrimGeo = new THREE.BoxGeometry(1.5, 0.02, 0.04);
  benchTrimGeo.translate(0, 0.46, -0.21);

  registry.register({
    id: 'synth-bench',
    version: '1.0.0',
    anchor: 'floor',
    parts: [
      { partId: 'legs', geometry: benchBaseGeo, material: steelMat },
      {
        partId: 'slats',
        geometry: benchSlatGeo,
        material: tintSlatMat,
        colorable: true,
        baseColor: '#d49a52',
        tintScale: 1.0,
      },
      {
        partId: 'trim',
        geometry: benchTrimGeo,
        material: tintTrimMat,
        colorable: true,
        baseColor: new THREE.Color('#d49a52').multiplyScalar(0.8),
        tintScale: 0.8,
      },
    ],
  });

  const badgeGeo = new THREE.BoxGeometry(0.18, 0.06, 0.01);
  badgeGeo.translate(0, 0.43, 0.235);
  registry.register({
    id: 'synth-plaque',
    version: '1.0.0',
    anchor: 'floor',
    parts: [{ partId: 'plate', geometry: badgeGeo, material: signMat }],
  });

  // 3. Seated 3D wall housing (back embedded -0.65mm into wall, front +25mm proud)
  const housingGeo = new THREE.BoxGeometry(0.10, 0.10, 0.02565);
  housingGeo.translate(0, 0, 0.02565 / 2 - 0.00065); // local Z in [-0.00065, +0.025]
  registry.register({
    id: 'synth-wall-box',
    version: '1.0.0',
    anchor: 'wall',
    wallSeating: { backEmbedMm: 0.65, frontProudMm: 25.0, visibleMinMm: 2.0 },
    parts: [{ partId: 'housing', geometry: housingGeo, material: wallBoxMat }],
  });

  // 4. Flush thin wall sign (local Z in [0, 0.008]) — requires proudMm >= 1.5mm
  const signGeo = new THREE.BoxGeometry(0.80, 0.50, 0.008);
  signGeo.translate(0, 0, 0.004);
  registry.register({
    id: 'synth-wall-sign',
    version: '1.0.0',
    anchor: 'wall',
    parts: [{ partId: 'panel', geometry: signGeo, material: signMat }],
  });

  // 5. Ceiling fixture (local Y in [-0.08, 0])
  const lampGeo = new THREE.BoxGeometry(0.60, 0.08, 0.60);
  lampGeo.translate(0, -0.04, 0);
  registry.register({
    id: 'synth-ceiling-lamp',
    version: '1.0.0',
    anchor: 'ceiling',
    parts: [{ partId: 'body', geometry: lampGeo, material: signMat }],
  });

  return registry;
}

async function main() {
  console.log('=== Generic Entity/Prefab Instancing Engine Verification ===\n');

  // -------------------------------------------------------------------------
  // 1. PrefabRegistry validation & shared materials
  // -------------------------------------------------------------------------
  console.log('1. PrefabRegistry Contract & Validation');
  const reg = registerSyntheticPrefabs(new PrefabRegistry());
  check('Registered 6 synthetic prefabs & 6 shared materials', reg.list().length === 6 && reg.listMaterials().length === 6);

  let dupRejected = false;
  try {
    reg.register({ id: 'synth-table', anchor: 'floor', parts: reg.get('synth-table').parts });
  } catch {
    dupRejected = true;
  }
  check('Duplicate prefab id rejected', dupRejected);

  let badAnchorRejected = false;
  try {
    reg.register({ id: 'bad-anchor', anchor: 'diagonal', parts: reg.get('synth-table').parts });
  } catch {
    badAnchorRejected = true;
  }
  check('Invalid anchor rejected', badAnchorRejected);

  // -------------------------------------------------------------------------
  // 2. SceneInstancer batching + parametric sub-frames + aUvRect + setColorAt + attachments
  // -------------------------------------------------------------------------
  console.log('\n2. SceneInstancer Multi-Part Batching, Sub-Frames, setColorAt, aUvRect & Attachments');
  const surfaces = {
    floorY: 0,
    ceilingY: 3.2,
    walls: {
      north: {
        origin: [-4, 0, -3],
        right: [1, 0, 0],
        up: [0, 1, 0],
        normal: [0, 0, 1],
        length: 8.0, // blueprint.md §4.2 `length` alias
        height: 3.2,
      },
      east: [[4, 0, -3], [0, 0, 1], [-1, 0, 0]], // compact tuple format
    },
  };

  const tableInstances = Array.from({ length: 12 }, (_, i) => ({
    id: `table-${i}`,
    prefab: 'synth-table',
    mount: { type: 'floor', x: (i % 4) * 1.4 - 2.1, z: Math.floor(i / 4) * 1.2 - 1.2, yaw: (i % 3) * 0.1 },
    params: { width: 0.68 + (i % 3) * 0.02, depth: 0.45, height: 0.76 + (i % 4) * 0.02, tiltX: 0.04 * ((i % 2) ? 1 : -1), tileId: i },
  }));

  const benchInstances = [
    {
      id: 'bench-default',
      prefab: 'synth-bench',
      mount: { type: 'floor', x: -2, z: 3, yaw: 0 },
      colorShift: 0.08,
    },
    {
      id: 'bench-blue',
      prefab: 'synth-bench',
      mount: { type: 'floor', x: 0, z: 3, yaw: Math.PI / 6 },
      tint: '#2563eb',
      attachments: [{ id: 'bench-blue/plaque', prefab: 'synth-plaque' }],
    },
    {
      id: 'bench-green',
      prefab: 'synth-bench',
      mount: { type: 'floor', x: 2, z: 3, yaw: 0 },
      tint: [34, 197, 94],
    },
  ];

  const fixtureInstances = [
    {
      id: 'north-box',
      prefab: 'synth-wall-box',
      mount: { type: 'wall', wallId: 'north', along: 1.5, height: 1.4 },
    },
    {
      id: 'north-sign',
      prefab: 'synth-wall-sign',
      mount: { type: 'wall', wallId: 'north', along: 4.0, height: 1.6, proudMm: 2.0 },
    },
    {
      id: 'east-box',
      prefab: 'synth-wall-box',
      mount: { type: 'wall', wallId: 'east', along: 2.0, height: 1.5 },
    },
    {
      id: 'lamp-01',
      prefab: 'synth-ceiling-lamp',
      mount: { type: 'ceiling', x: 0, z: 0, dropMm: 50 },
    },
  ];

  const manifest = createSpaceManifest({
    spaceId: 'synthetic-verification-room',
    kind: 'interior-room',
    surfaces,
    instances: [...tableInstances, ...benchInstances, ...fixtureInstances],
  });
  const validation = validateSpaceManifest(manifest);
  check('createSpaceManifest produces valid campus-scene/1.0 manifest', validation.valid, validation.errors.join('; '));

  const instancer = new SceneInstancer(reg);
  const compiled = instancer.compile(manifest, { auditMounts: true });

  // 12 tables (2 parts) + 3 benches (3 parts) + 1 plaque (1 part) + 2 wall boxes (1 part) + 1 wall sign (1 part) + 1 lamp (1 part) = 9 batches!
  check(
    '19 entities (+1 attachment) compiled into 9 InstancedMesh batches',
    compiled.stats.batchCount === 9 && compiled.stats.drawCalls === 9 && compiled.stats.totalEntitiesWithAttachments === 20,
    `batches=${compiled.stats.batchCount}, entities=${compiled.stats.totalEntitiesWithAttachments}, materials=${compiled.stats.uniqueMaterialCount}`
  );

  // Verify parametric sub-frame: table-3 has height=0.82, yaw=0, tiltX=+0.04; table-4 has height=0.76, yaw=0.1, tiltX=-0.04
  const topBatch = compiled.batches.get('synth-table::top');
  const m3 = new THREE.Matrix4();
  topBatch.getMatrixAt(3, m3);
  const pos3 = new THREE.Vector3(), quat3 = new THREE.Quaternion(), scl3 = new THREE.Vector3();
  m3.decompose(pos3, quat3, scl3);
  const topNormal3 = new THREE.Vector3(0, 1, 0).applyQuaternion(quat3);
  const expectedNormal3 = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.04);

  const m4 = new THREE.Matrix4();
  topBatch.getMatrixAt(4, m4);
  const pos4 = new THREE.Vector3(), quat4 = new THREE.Quaternion(), scl4 = new THREE.Vector3();
  m4.decompose(pos4, quat4, scl4);
  const topNormal4 = new THREE.Vector3(0, 1, 0).applyQuaternion(quat4);
  const expectedNormal4 = new THREE.Vector3(0, 1, 0)
    .applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.04)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.1);
  const minDot = Math.min(topNormal3.dot(expectedNormal3), topNormal4.dot(expectedNormal4));
  check(
    'Parametric sub-frame preserves non-stretching slab Y=1 and exact yaw+tilt normals',
    Math.abs(pos3.y - 0.82) < 1e-6 &&
      Math.abs(scl3.y - 1.0) < 1e-6 &&
      Math.abs(pos4.y - 0.76) < 1e-6 &&
      Math.abs(scl4.y - 1.0) < 1e-6 &&
      minDot > 0.9999999,
    `y3=${pos3.y.toFixed(4)}, sy3=${scl3.y.toFixed(4)}, minNormalDot=${minDot.toFixed(7)}`
  );

  // Verify aUvRect InstancedBufferAttribute + CPU evaluation + Three.js r180 GLSL chunk patch
  const aUvRect = topBatch.geometry.getAttribute(ATLAS_UV_ATTR);
  const rect5 = [aUvRect.getX(5), aUvRect.getY(5), aUvRect.getZ(5), aUvRect.getW(5)];
  const [uCenter, vCenter] = evaluateAtlasUv(0.5, 0.5, rect5);
  const expectedU = ((1 * 256 + 4) + 0.5 * 248) / 1024;
  const expectedV = 1.0 - ((1 * 256 + 4) + 0.5 * 248) / 1024;
  const fakeShader = {
    vertexShader: `#include <uv_pars_vertex>\nvoid main() {\n#include <uv_vertex>\n}`,
  };
  topBatch.material.onBeforeCompile(fakeShader, null);
  const shaderOk =
    fakeShader.vertexShader.includes(`attribute vec4 ${ATLAS_UV_ATTR};`) &&
    fakeShader.vertexShader.includes(`vMapUv = ( mapTransform * vec3( ${ATLAS_UV_ATTR}.xy + MAP_UV * ${ATLAS_UV_ATTR}.zw, 1.0 ) ).xy;`);
  check(
    'Per-instance aUvRect attribute & Three r180 GLSL patch verified',
    aUvRect.count === 12 && Math.abs(uCenter - expectedU) < 1e-6 && Math.abs(vCenter - expectedV) < 1e-6 && shaderOk,
    `uErr=${Math.abs(uCenter - expectedU).toExponential(2)}, vErr=${Math.abs(vCenter - expectedV).toExponential(2)}`
  );

  // Verify setColorAt (colorShift + hex tint + 0..255 sRGB tint + tintScale) on 1 shared material
  const slatBatch = compiled.batches.get('synth-bench::slats');
  const trimBatch = compiled.batches.get('synth-bench::trim');
  const colShift = new THREE.Color(), colBlue = new THREE.Color(), colGreen = new THREE.Color(), colBlueTrim = new THREE.Color();
  slatBatch.getColorAt(0, colShift);
  slatBatch.getColorAt(1, colBlue);
  slatBatch.getColorAt(2, colGreen);
  trimBatch.getColorAt(1, colBlueTrim);
  const expShift = new THREE.Color('#d49a52').multiplyScalar(1.08);
  const expBlue = new THREE.Color('#2563eb');
  const expBlueTrim = expBlue.clone().multiplyScalar(0.8);
  const expGreen = new THREE.Color().setRGB(34 / 255, 197 / 255, 94 / 255, THREE.SRGBColorSpace);
  const colorErr = Math.max(
    Math.abs(colShift.r - expShift.r),
    Math.abs(colBlue.b - expBlue.b),
    Math.abs(colBlueTrim.b - expBlueTrim.b),
    Math.abs(colGreen.g - expGreen.g)
  );
  check('Per-instance setColorAt (colorShift, hex tint, RGB255 tint, tintScale)', colorErr < 1e-6, `maxErr=${colorErr.toExponential(2)}`);

  // Verify nested attachment inherits parent yaw + world position
  const plaqueBatch = compiled.batches.get('synth-plaque::plate');
  const plaqueMat = new THREE.Matrix4();
  plaqueBatch.getMatrixAt(0, plaqueMat);
  const plaquePos = new THREE.Vector3();
  const benchMat = new THREE.Matrix4();
  slatBatch.getMatrixAt(1, benchMat);
  const benchPos = new THREE.Vector3();
  plaquePos.setFromMatrixPosition(plaqueMat);
  benchPos.setFromMatrixPosition(benchMat);
  check(
    'Nested attachment inherits parent transform cleanly',
    plaqueBatch.count === 1 && plaquePos.distanceTo(benchPos) < 1e-6,
    `delta=${plaquePos.distanceTo(benchPos).toExponential(2)}m`
  );

  // -------------------------------------------------------------------------
  // 3. MountResolver anti-floating, anti-Z-fighting, length alias & ceiling mount
  // -------------------------------------------------------------------------
  console.log('\n3. MountResolver Semantic Wall/Floor/Ceiling & Anti-Z-Fighting Audits');
  check('Audited all 3 wall-mounted instances', compiled.mountAudits.length === 3);
  for (const audit of compiled.mountAudits) {
    check(
      `Wall audit [${audit.id}] on ${audit.wallId} (${audit.seatingType})`,
      audit.pass,
      `depth=[${audit.minDepthMm.toFixed(2)}mm, ${audit.maxDepthMm.toFixed(2)}mm], zeroFloat=${audit.zeroFloating}, zeroZFight=${audit.zeroZFighting}, inBounds=${audit.withinWallBounds}`
    );
  }

  // Ceiling mount check: ceilingY = 3.2, dropMm = 50 -> root y = 3.15
  const lampBatch = compiled.batches.get('synth-ceiling-lamp::body');
  const lampMat = new THREE.Matrix4();
  lampBatch.getMatrixAt(0, lampMat);
  const lampY = new THREE.Vector3().setFromMatrixPosition(lampMat).y;
  check('Ceiling mount resolves to ceilingY - dropMm/1000', Math.abs(lampY - 3.15) < 1e-6, `y=${lampY.toFixed(4)}m`);

  // Wall length alias + out-of-bounds detection
  const resolver = new MountResolver(surfaces, { strict: false });
  const northWall = resolver.getWall('north');
  check('Wall plane accepts blueprint.md `length` field', northWall.length === 8.0 && northWall.width === 8.0);

  const oobInst = {
    id: 'oob-sign',
    prefab: 'synth-wall-sign',
    mount: { type: 'wall', wallId: 'north', along: 7.9, height: 1.5, proudMm: 2.0 },
  };
  const oobRes = resolver.resolveInstanceRoot(oobInst, reg.get('synth-wall-sign'));
  const oobAudit = resolver.auditWallMount(oobInst, reg.get('synth-wall-sign'), oobRes.matrix);
  check('Wall span bounds audit catches overhanging fixture (along + w/2 > length)', oobAudit.withinWallBounds === false && oobAudit.pass === false);

  // Anti-Z-fighting enforcement: proudMm = 0 auto-clamps to 1.5mm; strict throws on 0.5mm
  const zfInst = {
    id: 'zfight-sign',
    prefab: 'synth-wall-sign',
    mount: { type: 'wall', wallId: 'north', along: 4.0, height: 1.5, proudMm: 0 },
  };
  const clamped = resolver.resolveInstanceRoot(zfInst, reg.get('synth-wall-sign'));
  check(
    'Auto-clamp raises proudMm=0 to >= 1.5mm on flush panel',
    clamped.mountReport.clamped === true && Math.abs(clamped.mountReport.effectiveOffsetMm - MIN_PROUD_MM) < 1e-6,
    `effective=${clamped.mountReport.effectiveOffsetMm}mm`
  );

  let strictRejected = false;
  try {
    new MountResolver(surfaces, { strict: true }).resolveInstanceRoot(
      { ...zfInst, mount: { ...zfInst.mount, proudMm: 0.5 } },
      reg.get('synth-wall-sign')
    );
  } catch (e) {
    strictRejected = /anti-Z-fighting/i.test(e.message);
  }
  check('Strict MountResolver rejects proudMm=0.5mm (< 1.5mm)', strictRejected);

  let nonOrthoRejected = false;
  try {
    new MountResolver({ walls: { bad: { origin: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], normal: [1, 0, 0] } } });
  } catch (e) {
    nonOrthoRejected = /orthonormal/i.test(e.message);
  }
  check('Non-orthonormal wall frame rejected loudly', nonOrthoRejected);

  // -------------------------------------------------------------------------
  // 4. Live `gallery/campus-overview/scene.manifest.json` + `src/prefabs/index.js` + `mountManifestInstances`
  // -------------------------------------------------------------------------
  console.log('\n4. Live scene.manifest.json & Zero-Overhead Viewer Mount Hook');
  const campusManifest = JSON.parse(await fs.readFile(path.join(root, 'gallery/campus-overview/scene.manifest.json'), 'utf8'));
  const campusVal = validateSpaceManifest(campusManifest);
  check('Actual gallery/campus-overview/scene.manifest.json validates against campus-scene/1.0', campusVal.valid && campusManifest.schemaVersion === SCHEMA_VERSION);

  // Call with 0 args — matching `src/viewer/app.js` (preserves esbuild Three.js tree-shaking)
  const liveRegistry = createCampusPrefabRegistry();
  const emptyScene = new THREE.Scene();
  const emptyMount = mountManifestInstances(emptyScene, campusManifest, liveRegistry);
  check(
    'Default empty instances[] hook is strictly zero-overhead (returns null, adds 0 nodes)',
    emptyMount === null && emptyScene.children.length === 0,
    `children=${emptyScene.children.length}`
  );

  // Now register a prefab on the real campus registry and mount a non-empty manifest clone
  registerSyntheticPrefabs(liveRegistry);
  const activeManifest = {
    ...campusManifest,
    instances: [
      { id: 'live/bench-1', prefab: 'synth-bench', mount: { type: 'floor', x: -10, z: 20, yaw: 0 }, tint: '#b9824a' },
      { id: 'live/bench-2', prefab: 'synth-bench', mount: { type: 'floor', x: -6, z: 20, yaw: Math.PI }, tint: '#4b7bec' },
    ],
  };
  const liveScene = new THREE.Scene();
  const liveMount = mountManifestInstances(liveScene, activeManifest, liveRegistry);
  check(
    'Non-empty instances[] mounts InstancedMesh batches directly onto Three.js Scene',
    liveMount !== null &&
      liveScene.children.length === 1 &&
      liveMount.stats.batchCount === 3 &&
      liveMount.batches.get('synth-bench::slats').count === 2,
    `sceneChildren=${liveScene.children.length}, batches=${liveMount?.stats.batchCount}`
  );

  // -------------------------------------------------------------------------
  // 5. Multi-unit tiling (`tileSpaceManifest`) constant O(1) draw-call check
  // -------------------------------------------------------------------------
  console.log('\n5. Multi-Unit Scaling (tileSpaceManifest 20x -> 240 tables in 2 draw calls)');
  const unitTemplate = createSpaceManifest({
    spaceId: 'unit-bay',
    kind: 'interior-room',
    instances: tableInstances,
  });
  const placements = Array.from({ length: 20 }, (_, idx) => ({
    idPrefix: `bay-${idx + 1}/`,
    pos: [(idx % 5) * 10, Math.floor(idx / 10) * 4, Math.floor((idx % 10) / 5) * 10],
    yaw: 0,
  }));
  const tiledManifest = tileSpaceManifest(unitTemplate, placements);
  const tiledCompiled = instancer.compile(tiledManifest);
  check(
    '20x tiled units (240 tables, 480 parts) compile into constant 2 InstancedMesh draw calls',
    tiledCompiled.stats.instanceCount === 240 &&
      tiledCompiled.stats.drawCalls === 2 &&
      tiledCompiled.batches.get('synth-table::top').count === 240,
    `instances=${tiledCompiled.stats.instanceCount}, drawCalls=${tiledCompiled.stats.drawCalls}`
  );

  reg.dispose();
  liveRegistry.dispose();

  console.log(`\n=== Prefab Engine Verification: ${checksRun - failures}/${checksRun} checks passed ===`);
  if (failures > 0) {
    console.error(`FAILED: ${failures} check(s) failed.`);
    process.exit(1);
  }
  console.log('ALL PREFAB ENGINE CHECKS PASSED (exit 0).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
