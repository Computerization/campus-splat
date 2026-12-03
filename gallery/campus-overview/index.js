import viewsRaw from './data/views.json';
import referencesMeta from './data/references.json';
import raisedType from './data/raised-type.json';
import sceneManifest from './scene.manifest.json';
import {
  sportsSurfaces,
  courtyardTextures,
  gateTextures,
  referenceImageByPath,
} from './data/asset-registry.js';
import { buildCampusWorld } from './zones/index.js';
import { mountManifestInstances } from '../../src/engine/prefab/index.js';
import { createCampusPrefabRegistry } from '../../src/prefabs/index.js';

function disposeObjectTree(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        materials.add(m);
        for (const val of Object.values(m)) {
          if (val && val.isTexture) textures.add(val);
        }
      }
    }
  });
  for (const g of geometries) g.dispose?.();
  for (const m of materials) m.dispose?.();
  for (const t of textures) t.dispose?.();
}

export async function createGalleryScene(T, renderer, options = {}) {
  const integrated = options.integrated !== false;
  const onRequestRender = typeof options.requestRender === 'function' ? options.requestRender : () => {};

  const scene = new T.Scene();
  scene.name = 'WFLA Campus Overview';
  scene.background = new T.Color('#b8d3e4');
  const haze = new T.Fog('#d1dfe0', 150, 510);
  scene.fog = haze;

  const sky = new T.Mesh(
    new T.SphereGeometry(610, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec3 d;void main(){float h=normalize(d).y; vec3 c=mix(vec3(.79,.84,.84),vec3(.24,.50,.78),smoothstep(-.05,.7,h));gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}',
    })
  );
  sky.name = 'Sky dome';
  scene.add(sky);

  const hemi = new T.HemisphereLight(0xf4f9ff, 0xcfbdac, 1.71);
  scene.add(hemi);

  const sun = new T.DirectionalLight(0xfff0da, 2.03);
  sun.castShadow = true;
  sun.shadow.mapSize.set(3072, 3072);
  sun.shadow.bias = -0.00016;
  sun.shadow.normalBias = 0.028;
  scene.add(sun, sun.target);

  const asset = new T.Group();
  asset.name = 'Campus geometry root';
  scene.add(asset);

  const { sports, garden, street, sx, sz, finalSeeds } = buildCampusWorld(asset, renderer, {
    sportsSurfaces,
    courtyardTextures,
    gateTextures,
    raisedType,
    integrated,
    onAssetLoaded: () => {
      if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
      onRequestRender();
    },
  });

  // Zero-overhead declarative prefab hook (adds 0 nodes when instances[] is empty)
  let prefabRegistry = null;
  if (Array.isArray(sceneManifest.instances) && sceneManifest.instances.length > 0) {
    prefabRegistry = createCampusPrefabRegistry();
    mountManifestInstances(asset, sceneManifest, prefabRegistry);
  }

  scene.updateMatrixWorld(true);

  const roomLights = [];
  scene.traverse((o) => {
    if (o.isPointLight) {
      roomLights.push({ light: o, position: o.getWorldPosition(new T.Vector3()) });
      o.visible = false;
    }
  });

  function worldCoords(raw, space) {
    const [x, y, z] = raw;
    if (space === 'garden') return [sx + 49.05 + z, y, sz - 25 - x];
    if (space === 'sports') return [x + sx, y, z + sz];
    return [x, y, z];
  }

  const views = Object.entries(viewsRaw).map(([id, v]) => {
    const fitBounds = v.bounds
      ? [worldCoords(v.bounds[0], v.space), worldCoords(v.bounds[1], v.space)]
      : null;
    return {
      id,
      label: v.label,
      group: v.group,
      position: worldCoords(v.eye, v.space),
      target: worldCoords(v.at, v.space),
      fov: v.fov || 61,
      near: v.over ? 0.94 : 0.065,
      far: 950,
      mode: v.over ? 'orbit' : 'walk',
      menu: Boolean(v.menu),
      fitBounds,
      portraitDirection: v.over ? (integrated ? [1.05, 1.62, 0.07] : [-0.1, 1.49, 1.0]) : null,
    };
  });

  const references = referencesMeta.map((r) => {
    const time =
      r.time == null
        ? ''
        : String(Math.floor(r.time / 60)).padStart(2, '0') + ':' + (r.time % 60).toFixed(2).padStart(5, '0');
    return {
      title: r.title,
      detail: r.detail,
      viewId: r.view,
      group: r.group,
      credit: r.file || `${r.video} · ${time}`,
      image: referenceImageByPath[r.image] ?? r.image,
    };
  });

  const landmarks = integrated
    ? [
        { label: 'Front gate', viewId: 'entry', position: [-6, 2.9, 29.6] },
        { label: 'Playground', viewId: 'hoops', position: [sx, 1.0, sz - 6] },
        { label: 'Courtyard garden', viewId: 'garden', position: [sx + 49.05, 14.9, sz - 25] },
      ]
    : [];

  const shortcuts = [
    { label: 'Overview', viewId: 'overview', alwaysVisible: true },
    { label: 'Gate', viewId: 'entry' },
    { label: 'Playground', viewId: 'hoops' },
    { label: 'Garden', viewId: 'garden' },
  ];

  const routeLegs = integrated
    ? [
        [[-6, 34], [-6, 23.5], 'Enter the forecourt'],
        [[-6, 23.5], [-65, 23.5], 'Turn left across the forecourt'],
        [[-65, 23.5], [sx + 14, sz - 25], 'Turn right and follow the courts'],
      ]
    : [[[14, 32], [14, -25], 'Follow the courts to the track bend']];
  routeLegs.push(
    [[sx + 14, sz - 25], [sx + 48, sz - 25], 'Turn right and pass beneath the gallery'],
    [[sx + 48, sz - 25], [sx + 54.5, sz - 25], 'Continue onto the garden deck']
  );

  let shadowKey = '';
  const tmpVec = new T.Vector3();

  function syncLighting(camera, target, mode) {
    if (street) {
      const visible = mode === 'walk' && camera.position.z > 4 && target.z > camera.position.z;
      if (street.visible !== visible) {
        street.visible = visible;
        if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
      }
    }
    for (const { light, position } of roomLights) {
      light.visible = mode === 'walk' && position.distanceToSquared(camera.position) < 70;
    }
    const inGarden = camera.position.distanceTo(garden.position) < 22;
    const gateSide = integrated && camera.position.x > sx + 48 && !inGarden;
    const key = mode === 'orbit' ? 'overview' : inGarden ? 'garden' : gateSide ? 'gate' : 'sports';
    if (shadowKey === key) return;
    shadowKey = key;
    const focus =
      key === 'garden'
        ? garden.position.clone()
        : key === 'gate'
          ? tmpVec.set(-1, 1, 4).clone()
          : key === 'overview' && integrated
            ? tmpVec.set(-30, 0, -8).clone()
            : tmpVec.set(sx + 4, 0, sz - 3).clone();
    const r = key === 'garden' ? 29 : key === 'overview' && integrated ? 110 : 62;
    sun.target.position.copy(focus);
    sun.position.copy(focus).add(tmpVec.set(-51, 72, 36));
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: 240 });
    sun.shadow.camera.updateProjectionMatrix();
    if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
  }

  return {
    id: 'campus-overview',
    title: 'Campus',
    subtitle: 'Front gate, playground and courtyard garden',
    lightingTier: 'standard',
    scene,
    asset,
    views,
    defaultViewId: 'overview',
    shortcuts,
    references,
    landmarks,
    bounds: sceneManifest.bounds,
    orbit: {
      minDistance: 2,
      maxDistance: 470,
      maxPolarAngle: Math.PI * 0.492,
    },
    route: {
      label: integrated ? 'Walk the route' : 'Walk to garden',
      stopLabel: 'Stop walk',
      startViewId: integrated ? 'entry' : 'fieldEntry',
      endViewId: 'inside',
      endMessage: 'Garden deck · Drag to look around',
      legs: routeLegs,
    },
    notes: [
      'The left turn inside the gate and the right turn toward the courts follow the described walk. The connecting strip and the spacing of the forecourt are estimates. The footage follows the track crossing past the cedar and palms, beneath the glazed gallery and onto the garden deck. Court dimensions, lane spacing, canopy depth and obscured building footprints are estimated.',
      'Drag the overview to orbit. Scroll or pinch to zoom. In ground views, drag to look and use W/A/S/D or the touch arrows to walk. Shift increases walking speed.',
    ],
    finalSeeds,
    onViewChange(view) {
      scene.fog = view.mode === 'orbit' ? null : haze;
      shadowKey = '';
    },
    beforeRender(camera, target, mode) {
      syncLighting(camera, target, mode);
    },
    dispose() {
      prefabRegistry?.dispose?.();
      disposeObjectTree(scene);
    },
  };
}
