/**
 * Tier-1 Standard Lighting (`src/engine/lighting/standard.js`)
 *
 * Lightweight exterior / standard-interior lighting rig: HemisphereLight +
 * shadow-casting DirectionalLight sun + optional sky dome, fog, and PMREM probe.
 * Zero dependency on Tier-2 physical-baked modules so standard-only portable
 * builds tree-shake Tier-2 code and bake assets completely out.
 */

export function installStandardLighting(T, scene, asset, renderer, config = {}) {
  const group = new T.Group();
  group.name = config.name || 'Standard Lighting Rig';
  group.userData.presentationOnly = true;

  if (config.background !== undefined) {
    scene.background = config.background?.isColor ? config.background : new T.Color(config.background);
  }
  if (config.fog) {
    scene.fog = new T.Fog(config.fog.color ?? '#d1dfe0', config.fog.near ?? 150, config.fog.far ?? 510);
  }

  const hemiCfg = config.hemi ?? {};
  const hemi = new T.HemisphereLight(
    hemiCfg.sky ?? 0xf4f9ff,
    hemiCfg.ground ?? 0xcfbdac,
    hemiCfg.intensity ?? 1.6
  );
  hemi.name = 'Standard / Hemisphere';
  group.add(hemi);

  const sunCfg = config.sun ?? {};
  const sun = new T.DirectionalLight(sunCfg.color ?? 0xfff0da, sunCfg.intensity ?? 2.0);
  sun.name = 'Standard / Sun';
  sun.position.fromArray(sunCfg.position ?? [-51, 72, 36]);
  if (sunCfg.target) sun.target.position.fromArray(sunCfg.target);

  const castShadow = sunCfg.castShadow !== false;
  sun.castShadow = castShadow;
  if (castShadow) {
    const mapSize = sunCfg.shadowMapSize ?? 2048;
    sun.shadow.mapSize.set(mapSize, mapSize);
    const r = sunCfg.shadowExtent ?? 62;
    Object.assign(sun.shadow.camera, {
      left: -r,
      right: r,
      top: r,
      bottom: -r,
      near: sunCfg.shadowNear ?? 0.5,
      far: sunCfg.shadowFar ?? 240,
    });
    sun.shadow.bias = sunCfg.shadowBias ?? -0.00016;
    sun.shadow.normalBias = sunCfg.shadowNormalBias ?? 0.028;
    sun.shadow.camera.updateProjectionMatrix();
  }
  group.add(sun, sun.target);

  let pmremGen = null;
  let envRT = null;
  if (config.envTexture && renderer?.isWebGLRenderer) {
    pmremGen = new T.PMREMGenerator(renderer);
    envRT = pmremGen.fromEquirectangular(config.envTexture);
    scene.environment = envRT.texture;
    if (typeof config.environmentIntensity === 'number') {
      scene.environmentIntensity = config.environmentIntensity;
    }
  }

  scene.add(group);
  void asset;

  return {
    tier: 'standard',
    group,
    hemi,
    sun,
    dispose() {
      envRT?.dispose?.();
      pmremGen?.dispose?.();
      scene.remove(group);
    },
  };
}
