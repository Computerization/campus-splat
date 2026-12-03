/**
 * Barrel export for the generic room-agnostic Entity/Prefab Instancing Engine
 * (`campus-scene/1.0`).
 */
export { PrefabRegistry } from './PrefabRegistry.js';
export { SceneInstancer } from './SceneInstancer.js';
export {
  MountResolver,
  normalizeWallPlane,
  MIN_PROUD_MM,
  DEFAULT_MAX_WALL_EMBED_MM,
  DEFAULT_MAX_STANDOFF_MM,
} from './MountResolver.js';
export {
  ATLAS_UV_ATTR,
  gridAtlasUvRect,
  evaluateAtlasUv,
  enableInstancedAtlasUv,
} from './atlasMaterial.js';
export {
  SCHEMA_VERSION,
  normalizeSurfaces,
  createSpaceManifest,
  validateSpaceManifest,
  tileSpaceManifest,
  mountManifestInstances,
} from './manifestAdapter.js';
