/**
 * Tier-2 Physical-Baked Lighting Orchestrator (`src/engine/lighting/rig.js`)
 *
 * Drives finite-area RectAreaLights, group HemisphereLight bounces, radiant glazing
 * boundaries, PBR material finishes, spatial visibility shadows, wall-contact AO,
 * 3D surface transport, and box-projected PMREM + planar reflections.
 *
 * Zero room-specific assets are hardcoded here; all textures, JSON bakes, and window
 * boundaries are injected via `config` from the owning gallery scene.
 */
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { applyRoomMaterials } from './materials.js';
import { applySpatialShadows } from './visibility.js';
import { installSurfaceTransport } from './transport.js';
import { applyWallContact } from './wall-contact.js';
import { installRoomReflections } from './reflections.js';

const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
const BASE_STATE = { daylight: 1, ceiling: 1, shadows: true, reflections: true };

export async function installPhysicalBakedLighting(T, scene, asset, renderer, config = {}) {
  const {
    plan,
    calibration,
    seedURL,
    background = 0xd9dedb,
    windows: windowSpecs = [],
    materials: materialsCfg,
    visibility: visibilityCfg,
    wallContact: wallContactCfg,
    transport: transportCfg,
    reflectionOptions = {},
  } = config;

  if (!plan?.sources) {
    throw new Error('installPhysicalBakedLighting: `config.plan` with `sources` is required.');
  }

  RectAreaLightUniformsLib.init();
  scene.background = new T.Color(background);

  let seed = null;
  if (seedURL) {
    seed = await new T.TextureLoader().loadAsync(seedURL);
    seed.mapping = T.EquirectangularReflectionMapping;
    seed.colorSpace = T.SRGBColorSpace;
    seed.name = '低频点云光色 / 仅漫反射种子';
    scene.environment = seed;
  }

  const finish = materialsCfg ? applyRoomMaterials(T, asset, renderer, materialsCfg) : { setReflections() {} };

  const rig = new T.Group();
  rig.name = config.name || '教室光场 / 模拟，非照度实测';
  rig.userData.presentationOnly = true;
  scene.add(rig);

  const sources = plan.sources.map((e) => {
    const l = new T.RectAreaLight(e.srgb, e.radiance, e.width, e.height);
    l.name = e.id;
    l.userData.sourceClass = e.group;
    l.position.fromArray(e.center);
    const n = new T.Vector3(...e.normal);
    const u = new T.Vector3(...e.u);
    const back = n.clone().negate();
    const v = new T.Vector3().crossVectors(back, u);
    l.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(u, v, back));
    rig.add(l);
    return l;
  });

  const bounces = Object.fromEntries(
    Object.entries(plan.groupBounce || {}).map(([id, b]) => {
      const l = new T.HemisphereLight(b.sky, b.ground, b.intensity);
      l.name = id + ' / 一次室内反照基色';
      rig.add(l);
      return [id, l];
    })
  );

  const clearOpening = new T.Group();
  clearOpening.name = '采光边界 / 不导出';
  rig.add(clearOpening);

  const windows = windowSpecs.map((w) => {
    const g = new T.PlaneGeometry(w.w, w.h, 1, 6);
    const pos = g.getAttribute('position');
    const c = [];
    const lo = new T.Color(w.colors[0]);
    const hi = new T.Color(w.colors[1]);
    for (let i = 0; i < pos.count; i++) {
      const t = clamp(pos.getY(i) / w.h + 0.5);
      const q = lo.clone().lerp(hi, t * t * (3 - 2 * t));
      c.push(q.r, q.g, q.b);
    }
    g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
    const m = new T.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: T.FrontSide });
    const o = new T.Mesh(g, m);
    o.position.set(w.x, w.y, w.z);
    o.rotation.y = (w.normalSign ?? 1) * Math.PI / 2;
    o.name = w.name || '采光窗外边界';
    clearOpening.add(o);
    return { mat: m, daylightGain: w.daylightGain ?? 1.0, ceilingGain: w.ceilingGain ?? 0.008 };
  });

  const lamps = [];
  const strips = [];
  const blind = [];
  const checked = new Set();
  asset.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || checked.has(m)) continue;
      checked.add(m);
      const name = m.userData?.roomFinish?.sourceMaterial || m.name || '';
      if (calibration?.linearPaintMultipliers && !m.userData.classroomLinearGain) {
        const tag = name.startsWith('台面 ·')
          ? 'studentTop'
          : name.startsWith('金黄聚合木色椅壳')
            ? 'chairShell'
            : name === '暖灰烤漆钢管'
              ? 'coatedDeskTube'
              : null;
        if (tag && calibration.linearPaintMultipliers[tag]) {
          const g = calibration.linearPaintMultipliers[tag];
          m.color.r *= g[0];
          m.color.g *= g[1];
          m.color.b *= g[2];
          m.userData.classroomLinearGain = g;
        }
      }
      if (name.includes('平板灯 / 乳白扩散')) lamps.push(m);
      else if (name.includes('板灯 / 乳白窄透镜')) strips.push(m);
      else if (o.parent?.name?.includes('实测卷帘') && m.userData.roomFinish?.family === 'roller-cloth') blind.push(m);
    }
  });

  const vis = visibilityCfg ? await applySpatialShadows(T, asset, renderer, visibilityCfg) : { setState() {}, details: null, dispose() {} };
  const walls = wallContactCfg ? await applyWallContact(T, asset, renderer, wallContactCfg) : { setState() {}, details: null, dispose() {} };
  const transport = transportCfg ? await installSurfaceTransport(T, asset, renderer, transportCfg) : { setState() {}, update() {}, details: null, dispose() {} };

  const state = { ...BASE_STATE };
  let cutaway = false;
  const old = new T.Matrix4();

  function syncMatrix() {
    asset.updateWorldMatrix(true, false);
    if (!old.equals(asset.matrixWorld)) {
      rig.matrixAutoUpdate = false;
      rig.matrix.copy(asset.matrixWorld);
      rig.matrixWorldNeedsUpdate = true;
      rig.updateMatrixWorld(true);
      old.copy(asset.matrixWorld);
    }
    transport.update();
  }

  function setPower(s) {
    for (let i = 0; i < sources.length; i++) {
      sources[i].intensity = plan.sources[i].radiance * s[plan.sources[i].group];
    }
    for (const id of ['daylight', 'ceiling']) {
      if (bounces[id]) bounces[id].intensity = plan.groupBounce[id].intensity * s[id];
    }
    for (const m of lamps) {
      m.emissive.set(plan.sources[0].srgb);
      m.emissiveIntensity = plan.sources[0].radiance * s.ceiling;
    }
    for (const m of strips) {
      m.emissive.set('#f6e9cf');
      m.emissiveIntensity = 0.20 * s.ceiling;
    }
    for (const m of blind) {
      m.emissiveMap = m.map;
      m.emissive.set('#f3f0ea');
      m.emissiveIntensity = 0.23 * s.daylight;
    }
    for (const w of windows) {
      w.mat.color.setScalar(w.daylightGain * s.daylight + w.ceilingGain * s.ceiling);
    }
    scene.environmentIntensity = 0.19 * (0.46 * s.daylight + 0.54 * s.ceiling);
  }

  syncMatrix();
  setPower(state);
  vis.setState(state);
  walls.setState(state);
  transport.setState(state);
  finish.setReflections(true);

  // Reflections require a real WebGLRenderer; in headless Node verification/audits,
  // install a safe no-op handle so geometry & lighting contracts execute cleanly.
  const refl = renderer?.isWebGLRenderer
    ? await installRoomReflections(T, scene, asset, renderer, {
        probeGain: 1.0,
        probeSize: 128,
        planarWidth: 512,
        ...reflectionOptions,
      })
    : {
        setState() {},
        beforeRender() { return false; },
        getDiagnostics() { return { pass: 'headless-node' }; },
        exportProbeHDR() { return null; },
        invalidate() {},
        dispose() {},
      };

  function setState(p = {}) {
    for (const k of ['daylight', 'ceiling']) {
      if (typeof p[k] === 'number' && Number.isFinite(p[k])) state[k] = clamp(p[k]);
    }
    for (const k of ['reflections', 'shadows']) {
      if (typeof p[k] === 'boolean') state[k] = p[k];
    }
    setPower(state);
    finish.setReflections(state.reflections);
    vis.setState(state);
    walls.setState(state);
    transport.setState(state);
    refl.setState({ ...state, cutaway });
    if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
    return { ...state };
  }

  setState(BASE_STATE);

  return {
    tier: 'physical-baked',
    getState: () => ({ ...state }),
    setState,
    setCutaway(b) {
      cutaway = !!b;
      refl.setState({ cutaway });
    },
    beforeRender(camera, surface = 'original') {
      syncMatrix();
      refl.beforeRender(camera, surface);
    },
    getDiagnostics() {
      return {
        sources: sources.map((v) => [v.name, v.intensity]),
        bounce: transport.details,
        visibility: vis.details,
        wallVisibility: walls.details,
        reflection: refl.getDiagnostics(),
        fit: plan.fit,
        shadowSwitch: state.shadows,
      };
    },
    exportProbeHDR: (size = 512) => refl.exportProbeHDR(size),
    invalidate: () => refl.invalidate(),
    prepareExport() {
      const saved = { ...state };
      setState(BASE_STATE);
      return () => setState(saved);
    },
    dispose() {
      transport.dispose();
      walls.dispose();
      vis.dispose?.();
      refl.dispose();
      seed?.dispose?.();
      scene.remove(rig);
    },
  };
}
