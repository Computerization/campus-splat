import { RIGHT } from './construction.js';

// Local +Z faces the occupied space. The same opening schedule cuts the trim,
// plaster and collision intervals, including the two walk-through thresholds.
export function wall(c, width, holes = [], style = 'gallery') {
  const room = style === 'room', land = style === 'landing';
  const dado = room ? 'cream' : land ? 'brown' : 'grey';
  const courses = [
    [0, .055, room ? 'skirt' : dado, .123], [.055, .88, dado, .12],
    [.88, .93, 'edge', .139], [.93, 1.015, 'oak', .147],
    [1.015, 1.027, 'edge', .142], [1.027, 1.074, 'oak', .151],
    [1.074, 2.78, land ? 'landing' : 'plaster', .12],
  ];
  const cuts = [-width / 2, width / 2, ...holes.flatMap(([x, w]) => [x - w / 2, x + w / 2])].sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i], x = (a + b) / 2;
    if (b - a < .001 || Math.abs(x) > width / 2) continue;
    const hole = holes.find(([u, w]) => Math.abs(x - u) < w / 2);
    if (!hole || hole[2] > .2) c.block(a, b, -.058, .058);
    for (const [lo, hi, mat, depth] of courses) {
      const solids = hole ? [[lo, Math.min(hi, hole[2])], [Math.max(lo, hole[3]), hi]] : [[lo, hi]];
      for (const [y0, y1] of solids) if (y1 > y0) c.box(mat, x, (y0 + y1) / 2, 0, b - a, y1 - y0, depth);
    }
  }
}

export function casing(c, w, h = 2.38) {
  for (const s of [-1, 1]) {
    c.box('oak', s * (w / 2 - .036), h / 2, 0, .072, h, .17);
    c.box('edge', s * (w / 2 - .079), h / 2, -.022, .014, h, .082);
  }
  c.box('oak', 0, h - .039, 0, w - .143, .078, .17);
}

export function door(c, w, open, sidelight = false) {
  casing(c, w);
  const clear = w - .16;
  const fixed = sidelight ? clear * .30 : 0;
  const leaf = clear - fixed;
  if (fixed) {
    const x = -w / 2 + .08 + fixed / 2;
    for (const u of [x - fixed / 2, x + fixed / 2]) c.box('oak', u, 1.15, 0, .05, 2.3, .088);
    for (const y of [.12, .91, 2.26]) c.box('oak', x, y, 0, fixed, .063, .085);
    c.box('glass', x, 1.16, 0, fixed - .046, 2.17, .012);
    c.block(x - fixed / 2, x + fixed / 2, -.045, .045);
  }
  const hinge = w / 2 - .082;
  const d = c.at(hinge, -.004, open ? -1.51 : 0);
  const lightW = leaf * .63;
  let last = .035;
  for (const [low, high] of [[.37, .55], [.82, 1.00], [1.29, 1.48], [1.79, 1.99], [2.295, 2.295]]) {
    d.box('door', -leaf / 2, (last + low) / 2, 0, leaf, low - last, .048);
    if (high > low) {
      const end = (leaf - lightW) / 2;
      for (const x of [-end / 2, -leaf + end / 2]) d.box('door', x, (low + high) / 2, 0, end, high - low, .048);
      for (const y of [low + .006, high - .006]) d.box('edge', -leaf / 2, y, 0, lightW, .012, .049);
      d.box('glass', -leaf / 2, (low + high) / 2, 0, lightW, high - low - .024, .012);
    }
    last = high;
  }
  for (const s of [-1, 1]) {
    d.box('black', -leaf + .09, 1.02, s * .031, .034, .143, .016);
    d.rod('dark', [-leaf + .09, 1.055, s * .032], [-leaf + .09, 1.055, s * .074], .012);
    d.rod('dark', [-leaf + .09, 1.055, s * .074], [-leaf + .211, 1.055, s * .074], .012);
  }
  for (const y of [.28, 1.09, 2.05]) d.box('black', -.012, y, .026, .033, .096, .018);
  d.box('metal', -.24, 2.247, -.040, .22, .042, .046);
  const arm = d.point(-.31, 2.28, -.056), elbow = c.point(hinge - .11, 2.31, -.18);
  c.batch.rod(c.m.steel, arm, elbow, .010);
  c.batch.rod(c.m.steel, elbow, c.point(hinge - .29, 2.316, -.045), .009);
  if (!open) c.block(-w / 2, w / 2, -.032, .032);
  else c.block(hinge - .095, hinge + .025, -leaf, -.04);
}

export function windowUnit(c, w, bottom, top, { panes = 2, transom = .25, blind = 0, rail = false, view } = {}) {
  const mid = (bottom + top) / 2, h = top - bottom, split = top - transom;
  for (const s of [-1, 1]) c.box('sash', s * (w / 2 - .022), mid, 0, .044, h, .10);
  for (const y of [bottom + .026, top - .024, split]) c.box('sash', 0, y, 0, w, .048, .107);
  c.box('white', 0, bottom - .018, .035, w + .09, .036, .223);
  for (let j = 0; j < panes; j++) {
    const x = -w / 2 + (j + .5) * w / panes, depth = j % 2 ? .023 : -.007;
    c.box('glass', x, (bottom + split) / 2, depth, w / panes - .043, split - bottom - .051, .008);
    c.box('glass', x, (split + top) / 2, -.014, w / panes - .043, transom - .048, .008);
    if (j < panes - 1) {
      const u = x + w / panes / 2;
      c.box('dark', u - .018, mid, -.006, .024, h - .064, .040);
      c.box('sash', u + .009, mid, .017, .038, h - .064, .059);
      c.box('sash', u - .018, bottom + (split - bottom) * .45, .063, .017, .111, .021);
    }
  }
  if (blind) {
    c.box('white', 0, top - blind / 2 + .016, .096, w + .065, blind, .038);
    c.box('sash', 0, top - blind + .007, .098, w + .069, .017, .046);
    for (const u of [w / 2 + .035, w / 2 + .05]) c.rod('skirt', [u, top - .05, .074], [u, top - blind - .28, .074], .0028);
  }
  if (rail) {
    c.box('sash', 0, bottom + .14, .143, w, .035, .038);
    c.rod('oak', [-w / 2, 1.087, .146], [w / 2, 1.087, .146], .036);
    const n = Math.ceil(w / .127);
    for (let j = 0; j <= n; j++) {
      const x = -w / 2 + .018 + (w - .036) * j / n;
      c.rod('steel', [x, bottom + .052, .146], [x, 1.07, .146], j % 6 ? .010 : .018);
    }
  }
  if (view) c.layer('exterior').picture(view, 0, mid, -.53, w + .78, h + .91);
}

export function grille(c, x, y, z, w, d) {
  c.box('white', x, y, z, w, .025, d);
  c.box('dark', x, y - .016, z, w - .033, .010, d - .038);
  const n = Math.round(d / .034);
  for (let i = 1; i < n; i++) c.box('sash', x, y - .024, z - d / 2 + i * d / n, w - .042, .014, .013, -.33);
}

export function ceiling(c, x0, x1, z0, z1, type = 'gallery') {
  const r = c.layer('roof'), x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  r.box('acoustic', x, 2.833, z, w, .106, d);
  const room = type === 'classroom' || type === 'windowRoom';
  if (room) {
    r.box('plaster',x0+.245,2.701,z,.49,.145,d);
    r.box('white',x0+.501,2.715,z,.022,.128,d);
  }
  if (room || type === 'gallery') {
    const margin = room ? .0 : w * .14;
    for (let v = z0 + .32; v < z1; v += .626) r.box('ceiling', x, 2.773, v, w - 2 * margin, .012, .012);
    if (room) {
      for (let u = x0 + .45; u < x1; u += .634) r.box('ceiling', u, 2.775, z, .012, .009, d);
      for (const [u, v] of [[1.75, -1.94], [1.66, -4.50], [3.59, -1.99], [3.57, -4.62], [5.46, -1.99], [5.55, -4.53]]) {
        r.box('sash', u, 2.758, z1 + v, .614, .035, .612);
        r.box(type === 'classroom' ? 'led' : 'white', u, 2.736, z1 + v, .585, .011, .585);
      }
      for (const v of [-1.16, -3.26, -5.35]) grille(r, .25, 2.625, z1 + v, .28, 1.14);
      return;
    }
    for (const u of [x0 + margin, x1 - margin]) r.box('ceiling', u, 2.762, z, .018, .034, d);
  }
  for (let v = z0 + Math.min(1, d / 2); v < z1 - .08; v += 2.83) {
    r.cyl('sash', x, 2.757, v, .079, .025);
    r.cyl('led', x, 2.740, v, .058, .012);
    if (type === 'gallery' && Math.round((v - z0) / 2.83) % 3 === 2) grille(r, x, 2.753, v - .85, .32, .32);
  }
}

export function threshold(c, w) {
  c.box('sash', 0, .002, 0, w, .004, .24);
  c.picture('threshold', 0, .0055, 0, w - .018, .229, -RIGHT);
}
