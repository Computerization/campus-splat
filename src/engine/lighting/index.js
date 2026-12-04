/**
 * Unified Scene Lighting Entry Point (`src/engine/lighting/index.js`)
 *
 * Supports two clean tiers with zero hardcoded scene assets:
 *   - `tier: 'standard'`       -> Tier-1 exterior / standard lighting (`standard.js`)
 *   - `tier: 'physical-baked'` -> Tier-2 finite-area emitters + baked visibility +
 *                                 surface transport + box-projected PMREM & planar reflections (`rig.js`)
 *
 * For strict tree-shaking in single-scene portable builds:
 *   - Standard scenes may import `installStandardLighting` from `./standard.js` (or `installSceneLighting` here;
 *     because all scene bake textures live inside `gallery/<id>/assets/`, standard scenes never bundle Tier-2 bakes).
 */
export { installStandardLighting } from './standard.js';
export { installPhysicalBakedLighting } from './rig.js';

import { installStandardLighting } from './standard.js';
import { installPhysicalBakedLighting } from './rig.js';

/**
 * Installs scene lighting according to `config.tier` (`'standard'` | `'physical-baked'`).
 */
export async function installSceneLighting(T, scene, asset, renderer, config = {}) {
  const tier = config?.tier ?? 'standard';
  if (tier === 'standard') {
    return installStandardLighting(T, scene, asset, renderer, config);
  }
  if (tier === 'physical-baked') {
    return installPhysicalBakedLighting(T, scene, asset, renderer, config);
  }
  throw new Error(`installSceneLighting: unsupported lighting tier "${tier}". Expected "standard" or "physical-baked".`);
}
