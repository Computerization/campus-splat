import { createRng } from '../../../src/engine/rng.js';

export function textFace(c, text, bg, ink, x, y, z, w, h) {
  const key = [text, bg, ink].join('/');
  c.m.textures ||= new Map();
  if (!c.m.textures.has(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = Math.max(80, Math.min(512, Math.round(512 * h / w)));
    const g = canvas.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, canvas.width, canvas.height);
    const lines = text.split('\n'), line = canvas.height / lines.length;
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 ' + Math.round(line * .60) + 'px Arial, sans-serif';
    lines.forEach((s, i) => g.fillText(s, 256, (i + .52) * line, 492));
    const map = new c.T.CanvasTexture(canvas);
    map.colorSpace = c.T.SRGBColorSpace;
    c.m.textures.set(key, new c.T.MeshBasicMaterial({ name: text, map, side: c.T.DoubleSide }));
  }
  c.instance(c.batch.plane, c.m.textures.get(key), x, y, z, w, h, 1);
}

export function exitLight(c, x, y, z) {
  c.box('sash', x, y, z, .34, .135, .031);
  textFace(c, '安全出口  EXIT', '#18422e', '#83f59b', x, y, z + .018, .318, .112);
}

export function cabinet(c, taupe = false) {
  const mat = taupe ? 'brown' : 'red';
  const w = .55, h = 1.30;
  c.box(mat, 0, 1.03, .075, w + .025, h + .025, .043);
  c.box(mat, 0, 1.03, .103, w, h, .016);
  c.picture(taupe ? 'taupeCab' : 'hydrant', 0, 1.03, .114, w - .018, h - .018);
  for (const y of [.76, 1.19]) c.box('metal', -.214, y, .121, .019, .113, .012);
}

export function pipe(c) {
  c.cyl('red', 0, 1.39, .126, .061, 2.78);
  for (const y of [.12, 1.48, 2.68]) {
    c.cyl('red', 0, y, .126, .076, .046);
    c.box('red', 0, y, .062, .115, .024, .120);
  }
  c.rod('red', [0,1.85,.127], [.105,1.85,.127], .025);
}

export function fountain(c) {
  // The frame at 00:32 in clip 4 shows a return on both sides of the blue unit.
  for (const s of [-1, 1]) c.box('landing', s * .414, 1.015, -.134, .072, 2.03, .31);
  c.box('landing', 0, 2.016, -.133, .84, .071, .31);
  c.box('oak', 0, .031, -.08, .82, .062, .32);
  c.box('blue', 0, 1.016, -.230, .752, 1.96, .18);
  c.picture('water', 0, 1.016, -.134, .678, 1.91);
  c.box('metal', 0, .763, -.035, .546, .039, .212);
  c.box('sash', 0, .785, .073, .573, .048, .019);
  for (const s of [-1, 1]) c.box('sash', s * .278, .785, -.025, .016, .047, .202);
  for (const u of [-.163, 0, .163]) {
    c.rod('steel', [u,1.219,-.134], [u,1.219,-.061], .012);
    c.rod('steel', [u,1.219,-.061], [u,1.177,-.058], .010);
  }
  for (let i = 0; i < 11; i++) c.box('dark', (i - 5) * .038, .785, -.007, .016, .006, .084);
  c.box('dark', 0, .009, .39, 1.00, .018, .64);
  for (let i = -7; i <= 7; i++) c.box('skirt', i * .063, .019, .39, .004, .004, .60);
  c.block(-.43, .43, -.31, .09);
}

export function bin(c, x, z) {
  c.cyl('dark', x, .275, z, .138, .55);
  c.cyl('metal', x, .557, z, .142, .024);
  c.cyl('black', x, .573, z, .092, .010);
  c.picture('binPrint',x,.297,z+.137,.103,.252);
}

export function caution(c, x, z) {
  for (const s of [-1, 1]) c.box('amber', x, .245, z + s * .073, .265, .50, .018, s * .29);
  c.picture('slippery', x, .245, z + .087, .248, .46, -.29);
}

export function plantFactory(c, seed) {
  const T = c.T;
  const pot = new T.LatheGeometry([[.13,0],[.16,.018],[.191,.326],[.194,.35],[.181,.355],[.173,.321]].map(p => new T.Vector2(...p)), 28);
  const leaves = [0x365735, 0x4e7242, 0x79944e, 0x4c6537].map(color =>
    new T.MeshStandardMaterial({ name: 'Leaf', color, roughness: .63, side: T.DoubleSide }));
  const leaf = (wide) => {
    const xyz = [], idx = [];
    for (let i = 0; i <= 15; i++) {
      const t = i / 15, length = wide ? .52 : .44;
      const width = (wide ? .103 : .020) * Math.sin(Math.PI * t) ** .77 * (wide && i > 6 && i % 4 === 0 ? .45 : 1);
      const y = (wide ? .16 : .32) * Math.sin(Math.PI * t) - .20 * t * t;
      for (const s of [-1, 0, 1]) xyz.push(length * t, y - Math.abs(s) * width * .50, s * width + .025 * t * t);
      if (i < 15) { const k = i * 3; idx.push(k,k+3,k+1,k+1,k+3,k+4,k+1,k+4,k+2,k+2,k+4,k+5); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(xyz,3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  const blades = [leaf(false), leaf(true)];
  return (ctx, x, z, size = 1, wide = false, y = 0) => {
    const p = ctx.at(x, z), [wx,,wz] = p.point(0,0,0);
    const rng = createRng(seed ^ Math.round(wx * 1087 + wz * 3929));
    p.instance(pot, 'white', 0,y,0,size,size,size);
    p.cyl('skirt', 0,y + .326 * size,0,.176 * size,.015 * size);
    for (let j = 0; j < (wide ? 6 : 4); j++) {
      const a = j * 2.4, x1 = Math.sin(a) * .105 * size, z1 = Math.cos(a) * .105 * size;
      const h = (.66 + j * .076) * size;
      p.rod('edge', [0,y + .31 * size,0], [x1,y+h,z1], .014 * size);
      for (let k = 0; k < (wide ? 5 : 26); k++) {
        const s = size * rng.rnd(.67,1.18);
        p.instance(blades[+wide], leaves[k%4], x1,y+h+k*.002,z1,s,s,s,0,k*2.4+j,rng.rnd(-.48,.42));
      }
    }
  };
}

export function ceilingSign(c, x, z, reverse = false) {
  const r = c.layer('roof').at(x,z,reverse ? Math.PI : 0);
  r.box('edge', 0,2.43,0,1.02,.37,.032);
  r.picture('sign',0,2.43,.019,1.015,.365);
  r.at(0,-.019,Math.PI).picture('doorNotice',0,2.43,0,1.015,.365);
  for (const u of [-.36,.36]) r.rod('metal',[u,2.62,0],[u,2.78,0],.005);
}

export function foldedFrames(c, x, z) {
  for (let i = 0; i < 4; i++) {
    const u = x + i * .044;
    for (const d of [-.19,.19]) c.rod('metal',[u,.018,z+d],[u+.038,.54,z+d*.87],.009);
    c.rod('metal',[u+.038,.54,z-.17],[u+.038,.54,z+.17],.012);
    c.box('counter',u+.035,.316,z,.018,.38,.285,0,0,-.07);
  }
}
