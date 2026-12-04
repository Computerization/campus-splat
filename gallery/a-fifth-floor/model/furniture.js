import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function roundedPath(T, x, y, w, h, r) {
  const p = new T.Shape();
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y);
  return p;
}

// One batch per finish across both classrooms, including all the curved steelwork.
function partsBuilder(T) {
  const byMaterial = new Map();
  function add(material, geometry) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    if (!byMaterial.has(material)) byMaterial.set(material, []);
    byMaterial.get(material).push(flat);
  }
  function box(mat, x, y, z, w, h, d) {
    add(mat, new T.BoxGeometry(w, h, d).translate(x, y, z));
  }
  function tube(mat, coords, radius) {
    const curve = new T.CatmullRomCurve3(coords.map(p => new T.Vector3(...p)), false, 'centripetal');
    add(mat, new T.TubeGeometry(curve, (coords.length - 1) * 4, radius, 9, false));
  }
  function finish() {
    return Array.from(byMaterial, ([material, pieces]) => {
      const geometry = mergeGeometries(pieces);
      for (const g of pieces) g.dispose();
      return { partId: material.name, material, geometry };
    });
  }
  return { add, box, tube, finish };
}

function mould(T, shape, depth) {
  return new T.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSegments: 2, bevelSize: .0045, bevelThickness: .0035, curveSegments: 7,
  });
}

export function registerFurniture(T, registry, m) {
  const laminate = new T.MeshStandardMaterial({ name: 'Ivory desk laminate', color: 0xf4f2e9, roughness: .43 });
  const shell = new T.MeshStandardMaterial({ name: 'Ochre moulded seat', color: 0xe0b660, roughness: .52 });
  const chrome = new T.MeshStandardMaterial({ name: 'Polished tubular frame', color: 0xb8b9b4, metalness: .66, roughness: .25 });
  const tray = new T.MeshStandardMaterial({ name: 'Grey moulded book tray', color: 0xb8b6aa, roughness: .73 });
  const desk = partsBuilder(T);
  const top = roundedPath(T, -.343, -.234, .686, .468, .052);
  desk.add(laminate, mould(T, top, .022).rotateX(-Math.PI / 2).translate(0, .737, 0));
  desk.box(tray, 0, .577, .012, .526, .018, .305);
  desk.box(tray, 0, .646, .157, .532, .131, .018);
  for (const s of [-1, 1]) {
    desk.box(tray, s * .264, .644, .008, .017, .128, .305);
    desk.box(m.steel, s * .278, .714, 0, .035, .035, .371);
    // The low side view at 02:22 shows a bent runner at each side of the desk.
    const x = s * .291;
    desk.tube(chrome, [[x,.705,-.169],[x,.657,-.187],[s*.311,.066,-.195],[s*.311,.026,-.174],[s*.311,.024,.173],[s*.311,.052,.205],[x,.672,.181],[x,.705,.156]], .015);
    for (const z of [-.16, .16]) desk.box(m.dark, s * .311, .010, z, .040, .020, .054);
    for (const z of [-.106, .09]) desk.box(tray, s * .253, .573, z, .031, .021, .025);
  }
  desk.tube(m.steel, [[-.28,.694,.147],[.28,.694,.147]], .015);
  registry.register({ id: 'student-desk', anchor: 'floor', parts: desk.finish() });

  const chair = partsBuilder(T);
  const seat = mould(T, roundedPath(T, -.197, -.178, .394, .361, .064), .012).rotateX(-Math.PI / 2);
  const pos = seat.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, pos.getY(i) + .426 + .021 * (x / .197) ** 2 + .012 * (z / .18) ** 2);
  }
  seat.computeVertexNormals(); chair.add(shell, seat);
  const shape = new T.Shape();
  shape.moveTo(-.108, 0); shape.bezierCurveTo(-.193,.018,-.214,.197,-.211,.302);
  shape.quadraticCurveTo(-.211,.357,-.157,.361); shape.quadraticCurveTo(0,.379,.159,.358);
  shape.quadraticCurveTo(.216,.354,.214,.297); shape.bezierCurveTo(.208,.128,.167,.019,.108,0);
  shape.quadraticCurveTo(0,-.018,-.108,0);
  shape.holes.push(roundedPath(T, -.057, .276, .114, .030, .014));
  const back = mould(T, shape, .012), bp = back.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i);
    bp.setXYZ(i, x, y + .431, -.135 - y * .188 + .036 * (x / .214) ** 2 + bp.getZ(i));
  }
  back.computeVertexNormals(); chair.add(shell, back);
  for (const s of [-1, 1]) {
    for (const dir of [-1, 1]) {
      const foot = [s * .194, .012, dir * .192];
      chair.tube(chrome, [foot, [s*.184,.19,dir*.16], [s*.151,.395,dir*.117], [s*.132,.417,dir*.097]], .0125);
      chair.add(m.dark, new T.CylinderGeometry(.014,.012,.013,9).translate(foot[0], .0065, foot[2]));
    }
    chair.tube(m.steel, [[s*.15,.398,.122],[s*.147,.408,.06],[s*.146,.408,-.103],[s*.128,.465,-.14]], .012);
  }
  chair.tube(m.steel, [[-.15,.396,-.103],[.15,.396,-.103]], .010);
  chair.add(m.dark, new T.CylinderGeometry(.015,.015,.004,14).rotateX(Math.PI/2).translate(0,.468,-.144));
  registry.register({ id: 'student-chair', anchor: 'floor', parts: chair.finish() });
}
