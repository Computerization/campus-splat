#!/usr/bin/env node
/**
 * Gallery Scene Scaffolder for WFLA Campus Modelling (v2)
 *
 * Scaffolds a compliant `gallery/<id>/` directory with an isolated deterministic PRNG seed,
 * `scene.manifest.json` (`campus-scene/1.0`), `index.js` implementing `createGalleryScene`,
 * `assets/.gitkeep`, and registers the scene in `gallery/index.json`.
 *
 * Usage:
 *   node tools/new-scene.mjs <scene-id> [--title "Title"] [--subtitle "Subtitle"] [--tier standard|physical-baked] [--dry-run]
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const VALID_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function parseArgs(argv) {
  let id = null;
  let title = null;
  let subtitle = null;
  let tier = 'standard';
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--title') title = argv[++i];
    else if (arg.startsWith('--title=')) title = arg.slice('--title='.length);
    else if (arg === '--subtitle') subtitle = argv[++i];
    else if (arg.startsWith('--subtitle=')) subtitle = arg.slice('--subtitle='.length);
    else if (arg === '--tier') tier = argv[++i];
    else if (arg.startsWith('--tier=')) tier = arg.slice('--tier='.length);
    else if (arg.startsWith('-')) throw new Error(`Unsupported flag: ${arg}`);
    else if (!id) id = arg;
    else throw new Error(`Unexpected extra positional argument: ${arg}`);
  }

  if (!id) {
    throw new Error('Usage: node tools/new-scene.mjs <scene-id> [--title "..."] [--subtitle "..."] [--tier standard|physical-baked] [--dry-run]');
  }
  if (!VALID_ID.test(id)) {
    throw new Error(`Invalid scene id "${id}". Must be lowercase kebab-case (e.g. "library-2f").`);
  }
  if (!['standard', 'physical-baked'].includes(tier)) {
    throw new Error(`Invalid --tier "${tier}". Expected "standard" or "physical-baked".`);
  }
  return {
    id,
    title: title || id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '),
    subtitle: subtitle || 'Modular Three.js gallery scene',
    tier,
    dryRun,
  };
}

function deriveSeed(sceneId) {
  const hash = crypto.createHash('sha256').update(`wfla-campus-scene:${sceneId}`).digest();
  return (hash.readUInt32BE(0) >>> 0) || 1337;
}

async function main() {
  const { id, title, subtitle, tier, dryRun } = parseArgs(process.argv.slice(2));
  const indexPath = path.join(root, 'gallery/index.json');
  const galleryIndex = JSON.parse(await fs.readFile(indexPath, 'utf8'));

  if (galleryIndex.some((s) => s.id === id)) {
    throw new Error(`Scene "${id}" is already registered in gallery/index.json`);
  }
  const sceneDir = path.join(root, 'gallery', id);
  if (existsSync(sceneDir)) {
    throw new Error(`Scene directory already exists: gallery/${id}/`);
  }

  const rngSeed = deriveSeed(id);
  const manifest = {
    schemaVersion: 'campus-scene/1.0',
    id,
    spaceId: id,
    title,
    subtitle,
    kind: 'interior-room',
    lightingTier: tier,
    worldTransform: { pos: [0, 0, 0], yaw: 0 },
    rngSeed,
    surfaces: {
      floorY: 0,
      ceilingY: 3.2,
      walls: {},
    },
    assets: {
      root: 'assets/',
    },
    instances: [],
    bounds: {
      min: [-5, 0, -5],
      max: [5, 3.2, 5],
    },
  };

  const entryRecord = {
    id,
    title,
    subtitle,
    lightingTier: tier,
    entry: `gallery/${id}/index.js`,
    manifest: `gallery/${id}/scene.manifest.json`,
    defaultView: 'overview',
  };

  const sceneIndexJs = `import sceneManifest from './scene.manifest.json';
import { createRng } from '../../src/engine/rng.js';
import { mountManifestInstances } from '../../src/engine/prefab/index.js';
import { createCampusPrefabRegistry } from '../../src/prefabs/index.js';

function disposeObjectTree(root) {
  const geometries = new Set();
  const materials = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) if (m) materials.add(m);
    }
  });
  for (const g of geometries) g.dispose?.();
  for (const m of materials) m.dispose?.();
}

export async function createGalleryScene(T) {
  const rng = createRng(sceneManifest.rngSeed);
  const scene = new T.Scene();
  scene.name = sceneManifest.title;
  scene.background = new T.Color('#dfe6e9');

  const hemi = new T.HemisphereLight(0xf6fbff, 0xc9c4b8, 1.4);
  const sun = new T.DirectionalLight(0xfff5e4, 1.8);
  sun.position.set(8, 12, 9);
  sun.castShadow = true;
  scene.add(hemi, sun, sun.target);

  const asset = new T.Group();
  asset.name = \`\${sceneManifest.id} root\`;
  scene.add(asset);

  // Starter floor slab seated at Y = 0 (replace with real room/zone geometry)
  const floor = new T.Mesh(
    new T.BoxGeometry(10, 0.1, 10),
    new T.MeshStandardMaterial({ color: '#d6d2c7', roughness: 0.85 })
  );
  floor.name = 'Starter floor';
  floor.position.set(0, -0.05, 0);
  floor.receiveShadow = true;
  asset.add(floor);

  let prefabRegistry = null;
  if (Array.isArray(sceneManifest.instances) && sceneManifest.instances.length > 0) {
    prefabRegistry = createCampusPrefabRegistry();
    mountManifestInstances(asset, sceneManifest, prefabRegistry);
  }

  const views = [
    {
      id: 'overview',
      label: 'Overview',
      group: 'Default',
      position: [8, 5.5, 9],
      target: [0, 1.2, 0],
      fov: 52,
      mode: 'orbit',
      menu: true,
    },
    {
      id: 'entry',
      label: 'Eye level',
      group: 'Default',
      position: [0, 1.6, 4],
      target: [0, 1.5, 0],
      fov: 58,
      mode: 'walk',
      menu: true,
    },
  ];

  return {
    id: sceneManifest.id,
    title: sceneManifest.title,
    subtitle: sceneManifest.subtitle,
    lightingTier: sceneManifest.lightingTier,
    scene,
    asset,
    views,
    defaultViewId: 'overview',
    references: [],
    landmarks: [],
    bounds: sceneManifest.bounds,
    finalSeed: rng.state(),
    notes: [
      \`Scaffolded scene "\${sceneManifest.id}" (isolated rngSeed=\${sceneManifest.rngSeed}).\`,
      'Replace starter geometry in index.js or add declarative placements in scene.manifest.json instances[].',
    ],
    dispose() {
      prefabRegistry?.dispose?.();
      disposeObjectTree(scene);
    },
  };
}
`;

  const plannedFiles = [
    `gallery/${id}/scene.manifest.json`,
    `gallery/${id}/index.js`,
    `gallery/${id}/assets/.gitkeep`,
    'gallery/index.json (append entry)',
  ];

  if (dryRun) {
    console.log('[new-scene --dry-run] Validated scaffold plan (no files written):');
    console.log(`  id: ${id}`);
    console.log(`  title: ${title}`);
    console.log(`  lightingTier: ${tier}`);
    console.log(`  isolated rngSeed: ${rngSeed}`);
    console.log('  files:');
    for (const f of plannedFiles) console.log(`    - ${f}`);
    return;
  }

  await fs.mkdir(path.join(sceneDir, 'assets'), { recursive: true });
  await fs.writeFile(path.join(sceneDir, 'scene.manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  await fs.writeFile(path.join(sceneDir, 'index.js'), sceneIndexJs, 'utf8');
  await fs.writeFile(path.join(sceneDir, 'assets/.gitkeep'), '', 'utf8');

  galleryIndex.push(entryRecord);
  await fs.writeFile(indexPath, JSON.stringify(galleryIndex, null, 2) + '\n', 'utf8');

  console.log(`[new-scene] Created gallery/${id}/ (rngSeed=${rngSeed}, lightingTier=${tier}) and registered in gallery/index.json`);
  console.log(`Next steps:\n  npm run dev -- --scene ${id}\n  npm run verify -- --scene ${id}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
