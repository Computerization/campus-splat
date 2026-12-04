import { createBatcher } from '../../../src/engine/batcher.js';
import { enableInstancedAtlasUv } from '../../../src/engine/prefab/atlasMaterial.js';
import atlasUrl from '../assets/surfaces/print-atlas.webp';
import rects from '../assets/surfaces/print-rects.json';
import oakUrl from '../assets/surfaces/oak.webp';
import tileUrl from '../assets/surfaces/acoustic.webp';
import floorUrl from '../assets/surfaces/linoleum.webp';
import feltUrl from '../assets/surfaces/pinboard.webp';
import measuredFloor from '../assets/surfaces/a503-floor.webp';
import measuredCeiling from '../assets/surfaces/a503-ceiling.webp';

export const RIGHT = Math.PI / 2;

function palette(T, renderer) {
  const loader = new T.TextureLoader();
  function texture(url, repeats) {
    const map = loader.load(url);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 1);
    if (repeats) {
      map.wrapS = map.wrapT = T.RepeatWrapping;
      map.repeat.set(...repeats);
    }
    return map;
  }
  function finish(name, color, roughness = 0.77, options = {}) {
    return new T.MeshStandardMaterial({ name, color, roughness, ...options });
  }
  return {
    plaster: finish('Warm white plaster', 0xf6f3e9), grey: finish('Graphite gallery dado', 0x676360),
    landing: finish('Cool grey landing', 0xb8b9b6), brown: finish('Brown landing dado', 0x91816d),
    cream: finish('Pale yellow classroom dado', 0xf1e6bc), skirt: finish('Painted skirting', 0x736854),
    oak: finish('Filmed oak grain', 0xf7be79, .53, { map: texture(oakUrl, [2, 1]) }),
    door: finish('Veneered door', 0xf4b878, .47, { map: texture(oakUrl, [1, 3]) }),
    edge: finish('Timber edge', 0x947246), white: finish('Off-white enamel', 0xe8e5da, .47),
    acoustic: finish('Speckled acoustic tile', 0xffffff, .90, { map: texture(tileUrl, [6, 6]) }),
    ceiling: finish('Ceiling channel', 0xb3afa6), led: new T.MeshBasicMaterial({ name: 'Lit diffuser', color: 0xfffdf4 }),
    porcelain: finish('Polished corridor tile', 0xe1d9c9, .24), joint: finish('Grout', 0xc1b8a9),
    lino: finish('Classroom floor', 0xffdfc8, .57, { map: texture(floorUrl, [6, 6]) }),
    measuredFloor: finish('A503 measured floor finish', 0xffffff, .58, {map:texture(measuredFloor)}),
    measuredCeiling: finish('A503 measured ceiling finish', 0xffffff, .90, {map:texture(measuredCeiling), side:T.DoubleSide}),
    felt: finish('Rust pinboard', 0xdc8a65, .97, { map: texture(feltUrl, [5, 1]) }),
    pin: finish('Display felt', 0x999b99), green: finish('Green felt', 0x264e3f),
    metal: finish('Brushed stainless', 0xb1b5b5, .33, { metalness: .38 }),
    sash: finish('Silver window extrusion', 0xd1d4d0, .40, { metalness: .16 }),
    steel: finish('Tube steel', 0x959893, .43, { metalness: .20 }),
    dark: finish('Gasket and graphite', 0x3b3c3a), black: finish('Black enamel', 0x262a2a, .38),
    screen: finish('Dark teaching screen', 0x343b3c, .20), red: finish('Red service enamel', 0x98384a, .48),
    magenta: finish('Courtyard red fascia', 0x97394d), blue: finish('Blue dispenser shell', 0x424f86),
    amber: finish('Yellow moulded plastic', 0xdfad38), gold: finish('Brass', 0xcfa058, .35, { metalness: .26 }),
    aqua: finish('Turquoise plastic', 0x66b6bc), pink: finish('Pink plastic', 0xdb82a6),
    counter: finish('Brown counter laminate', 0xaa9488, .44), stair: finish('Ochre stair tile', 0xc7b582, .5),
    glass: finish('Clear glazing', 0xbdd9df, .20, { transparent: true, opacity: .095, depthWrite: false, side: T.DoubleSide }),
    print: enableInstancedAtlasUv(new T.MeshBasicMaterial({ name: 'Video surface atlas', map: texture(atlasUrl), side: T.DoubleSide })),
  };
}

export function startConstruction(T, renderer, asset) {
  const m = palette(T, renderer);
  const layers = {};
  const floors = [], obstacles = [], flights = [], polished = [];
  for (const name of ['interior', 'roof', 'exterior']) {
    const group = new T.Group();
    group.name = name;
    asset.add(group);
    layers[name] = { group, batch: createBatcher(group), prints: [] };
  }

  function local(ox = 0, oz = 0, yaw = 0, layer = 'interior') {
    const { batch, prints } = layers[layer];
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const point = (x, y, z) => [ox + cs * x + sn * z, y, oz - sn * x + cs * z];
    function rect(x0, x1, z0, z1) {
      const p = point(x0, 0, z0), q = point(x1, 0, z1);
      return [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[2], q[2]), Math.max(p[2], q[2])];
    }
    function instance(geo, material, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
      batch.instance(geo, m[material] || material, ...point(x, y, z), w, h, d, rx, ry + yaw, rz);
    }
    function box(mat, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
      instance(batch.cube, mat, x, y, z, w, h, d, rx, ry, rz);
    }
    return {
      T, m, batch, floors, flights, polished, point, rect, instance, box,
      at(x, z, angle = 0) { const p = point(x, 0, z); return local(p[0], p[2], yaw + angle, layer); },
      layer(name) { return local(ox, oz, yaw, name); },
      block(x0, x1, z0, z1) { obstacles.push(rect(x0, x1, z0, z1)); },
      cyl(mat, x, y, z, r, h, rz = r) { instance(batch.cyl, mat, x, y, z, r, h, rz); },
      rod(mat, a, b, radius) { batch.rod(m[mat] || mat, point(...a), point(...b), radius); },
      picture(id, x, y, z, w, h, rx = 0, ry = 0, rz = 0) {
        const obj = new T.Object3D();
        obj.position.fromArray(point(x, y, z));
        obj.rotation.set(rx, yaw + ry, rz, 'YXZ');
        obj.scale.set(w, h, 1);
        obj.updateMatrix();
        if (!rects[id]) throw new Error('Unknown video crop ' + id);
        prints.push({ matrix: obj.matrix, uv: rects[id] });
      },
      floor(x0, x1, z0, z1, mat = 'porcelain') {
        const bounds = rect(x0, x1, z0, z1);
        floors.push(bounds);
        if (mat === 'porcelain') polished.push(bounds);
        box(mat, (x0 + x1) / 2, -.076, (z0 + z1) / 2, x1 - x0, .152, z1 - z0);
      },
    };
  }
  function finish() {
    for (const { batch, group, prints } of Object.values(layers)) {
      batch.flushBatches();
      if (!prints.length) continue;
      const geom = new T.PlaneGeometry();
      const uv = prints.flatMap(p => p.uv);
      geom.setAttribute('aUvRect', new T.InstancedBufferAttribute(new Float32Array(uv), 4));
      const mesh = new T.InstancedMesh(geom, m.print, prints.length);
      prints.forEach((p, i) => mesh.setMatrixAt(i, p.matrix));
      mesh.name = 'Rectified video details';
      group.add(mesh);
    }
  }
  return { c: local(), m, layers, floors, obstacles, flights, polished, finish };
}
