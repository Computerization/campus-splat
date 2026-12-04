/**
 * Campus Prefab Registry Entry Point (`src/prefabs/index.js`)
 *
 * Register reusable campus & interior prefabs here so any declarative placement
 * added to `src/data/space.manifest.json` (`instances[]`) is automatically batched
 * into minimal `THREE.InstancedMesh` draw calls by `src/viewer/app.js`.
 *
 * See `src/prefabs/README.md` and `CONTRIBUTING.md` for anchor, tint, and
 * wall-mount conventions (`campus-scene/1.0`).
 */
import { PrefabRegistry } from '../engine/prefab/index.js';

/**
 * Registers all built-in campus prefabs onto an existing `PrefabRegistry`.
 * Keep each prefab in its own small module under `src/prefabs/<name>.js`
 * and register it here so `createCampusPrefabRegistry()` stays modular and
 * tree-shakeable (prefab modules should import only the Three.js classes they use).
 *
 * Example:
 *   import { registerCampusBenchPrefab } from './campusBench.js';
 *   registerCampusBenchPrefab(registry, T); // inside campusBench.js, default `T = THREE` or use named `'three'` imports
 *
 * Note: `src/viewer/app.js` calls `createCampusPrefabRegistry()` with 0 arguments
 * so esbuild can tree-shake unused Three.js exports; every prefab module must work
 * when `T` is `undefined`.
 *
 * @param {PrefabRegistry} registry
 * @param {object} [T] - Optional Three.js module override (defaults to ESM imports inside each prefab)
 * @returns {PrefabRegistry}
 */
export function registerCampusPrefabs(registry, T) {
  // Future reusable campus & interior prefabs register here.
  void T;
  return registry;
}

/**
 * Creates a fresh `PrefabRegistry` populated with all registered campus prefabs.
 *
 * @param {object} [T] - Optional Three.js module override
 * @returns {PrefabRegistry}
 */
export function createCampusPrefabRegistry(T) {
  const registry = new PrefabRegistry();
  return registerCampusPrefabs(registry, T);
}
