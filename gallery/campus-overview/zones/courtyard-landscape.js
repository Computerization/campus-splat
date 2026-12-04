import * as THREE from 'three';

/**
 * Sub-zone: Courtyard Garden Landscape (foundation, lawn, timber deck,
 * hedges, beds, specimen trees, glazed jars, flowers & bamboo grove).
 */
export function buildCourtyardLandscape(ctx) {
  const { scene, M, plane, transform, group, box, leafClusterGeometry, random } = ctx;

  // Coordinates use metres as a working scale. Each wall's local +Z faces the garden.
  const garden = group(scene);
  const west = group(scene, -9.4, 0, 1.85, Math.PI / 2);
  const east = group(scene, 9.4, 0, -0.45, -Math.PI / 2);
  const southReturn = group(scene, 0, 0, 10.95, Math.PI);
  const connector = group(scene, 0, 0, -11.85);

  box(scene, M.plinth, 0, -0.41, -0.65, 25.6, 0.56, 30.3);
  box(scene, M.foundation, 0, -0.15, -0.65, 25.8, 0.19, 30.5);
  const lawn = new THREE.Mesh(plane, M.grass);
  lawn.rotation.x = -Math.PI / 2;
  lawn.scale.set(18.78, 23, 1);
  lawn.position.set(0, -0.027, -0.4);
  lawn.receiveShadow = true;
  garden.add(lawn);

  function paving(points, height = 0.015) {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geometry = new THREE.ShapeGeometry(shape);
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 3.7, position.getY(i) / 0.78);
    const mesh = new THREE.Mesh(geometry, M.paving);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = height;
    mesh.receiveShadow = true;
    garden.add(mesh);
    return mesh;
  }
  // A straight approach to each glazed door joins the path to the covered passage.
  const mainDeck=[[-1.65,10.97],[1.65,10.97],[1.65,6.7],[2.00,3.25],[2.25,0.35],
    [2.28,-3.3],[1.7,-6.35],[1.7,-11.9],[-1.68,-11.9],[-1.68,-6.1],[-1.05,-3.3],
    [-1.3,-2.85],[-9.41,-2.85],[-9.41,0.45],[-2.0,0.45],[-1.32,1.20],[-1.65,6.5]];
  paving(mainDeck);
  for(let i=0;i<mainDeck.length;i++){
    const [x,z]=mainDeck[i], [ex,ez]=mainDeck[(i+1)%mainDeck.length];
    box(garden,M.edging,(x+ex)/2,0.002,(z+ez)/2,Math.hypot(ex-x,ez-z),0.065,0.045,Math.atan2(z-ez,ex-x));
  }
  function deckPanel(x,z,w,d,angle){
    const mesh=paving([[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]],0.026);
    const pos=mesh.geometry.attributes.position, uv=mesh.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++){
      const xx=pos.getX(i)-x,zz=pos.getY(i)+z;
      uv.setXY(i,(xx*Math.cos(angle)-zz*Math.sin(angle))/3.7,(xx*Math.sin(angle)+zz*Math.cos(angle))/0.73);
    }
  }
  deckPanel(-5.58,-1.2,7.66,3.23,Math.PI/2);
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)deckPanel(-0.99+i*1.06,-2.31+j*1.06,1.05,1.05,(i+j)%2?Math.PI/4:-Math.PI/4);


  const foliageGeometry = new THREE.IcosahedronGeometry(1, 1);
  const shrubColors = [0x283e27, 0x34482c, 0x435836, 0x4e5c33, 0x364a2b];
  const treeColors = [0x273b2b, 0x31432e, 0x374c35, 0x40533a, 0x48593a, 0x52613f];
  function foliage(parent, material, items, colors) {
    const mesh = new THREE.InstancedMesh(material === M.leaves ? leafClusterGeometry : foliageGeometry, material, items.length);
    const tint = new THREE.Color();
    items.forEach(([x, y, z, sx, sy, sz], i) => {
      transform.position.set(x, y, z);
      transform.rotation.set(random(), random() * 6.28, random());
      transform.scale.set(sx, sy, sz);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      mesh.setColorAt(i, tint.set(colors[Math.floor(random() * colors.length)]));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }
  const shrubs = [];
  function hedge(x, z, endX, endZ, width = 0.7) {
    const length = Math.hypot(endX - x, endZ - z);
    const middleX = (x + endX) / 2;
    const middleZ = (z + endZ) / 2;
    const angle = Math.atan2(z - endZ, endX - x);
    box(garden, M.soil, middleX, -0.005, middleZ, length + 0.12, 0.065, width * 1.08, angle);
    for (let i = 0; i <= Math.ceil(length / 0.16); i++) {
      const t = Math.min(1, i / Math.ceil(length / 0.16));
      const offset = (random() - 0.5) * width * 0.55;
      const radius = 0.14 + random() * 0.14;
      shrubs.push([x + t * (endX - x) + Math.sin(angle) * offset, 0.24 + random() * 0.15,
        z + t * (endZ - z) + Math.cos(angle) * offset, radius * 1.27, radius * 0.98, radius * 1.3]);
    }
  }
  hedge(-8.98,0.85,-8.98,10.32,0.54);
  hedge(-8.95,10.4,-2.15,10.4,0.54);
  hedge(2.2,10.4,8.85,10.4,0.44);
  hedge(-8.8,-10.5,-8.8,-3.32,0.78);
  hedge(8.9,-10.3,8.9,9.8,0.65);
  hedge(-8.68,-9.65,-2.15,-9.65,1.05);
  function bed(x,z,rx,rz,height){
    const base=new THREE.Mesh(new THREE.CylinderGeometry(1,1,0.1,36),M.soil);
    base.position.set(x,-0.007,z);base.scale.set(rx,1,rz);garden.add(base);
    const count=Math.ceil(rx*rz*19);
    for(let i=0;i<count;i++){
      const a=random()*6.283, r=Math.sqrt(random());
      shrubs.push([x+rx*r*Math.cos(a),height*(1-r*0.38)+random()*0.11,z+rz*r*Math.sin(a),0.27,0.21,0.28]);
    }
  }
  bed(-3.45,1.86,1.85,1.48,0.24);
  bed(-5.0,-7.60,3.2,2.55,0.46);
  bed(5.66,-8.88,3.0,1.86,0.38);
  bed(6.74,8.85,2.18,1.08,0.28);
  foliage(garden,M.hedge,shrubs,shrubColors);
  const hedgeSprays=[];
  for(const [x,y,z,sx,sy,sz] of shrubs){
    for(let j=0;j<3;j++)hedgeSprays.push([x+(random()-0.5)*sx,y+sy*0.65,z+(random()-0.5)*sz,sx*1.19,sy*0.86,sz*1.15]);
  }
  foliage(garden,M.leaves,hedgeSprays,[0x536946,0x4b653e,0x668052,0x556d42]);

  const up = new THREE.Vector3(0, 1, 0);
  function branch(parent, start, end, bottom, top) {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const direction = b.clone().sub(a);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, direction.length(), 8), M.bark);
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.quaternion.setFromUnitVectors(up, direction.normalize());
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }
  function tree(x, z, height, width, palette = treeColors, density = 1) {
    const trunk = group(garden, x, 0, z);
    const root = new THREE.Mesh(new THREE.CircleGeometry(0.93, 26), M.soil);
    root.rotation.x = -Math.PI / 2;
    root.position.y = 0.003;
    root.receiveShadow = true;
    trunk.add(root);
    const fork = [0.21, height * 0.36, -0.14];
    const crown = [0.46, height * 0.77, 0.06];
    branch(trunk, [0, 0, 0], fork, height * 0.021, height * 0.012);
    branch(trunk, fork, crown, height * 0.012, height * 0.006);
    const clumps = [];
    const roots = 5;
    for (let i = 0; i < roots; i++) {
      const angle = i * Math.PI * 2 / roots + random() * 0.4;
      branch(trunk, [0, 0.22, 0], [Math.cos(angle) * 0.8, 0.01, Math.sin(angle) * 0.8], 0.12, 0.025);
    }
    for (let i = 0; i < 11; i++) {
      const angle = i * 2.4;
      const reach = width * (0.34 + random() * 0.58);
      const tip = [0.35 + Math.cos(angle) * reach, height * (0.62 + random() * 0.3), Math.sin(angle) * reach];
      const elbow = [tip[0] * 0.52, tip[1] * 0.83, tip[2] * 0.52];
      const start = [fork[0] + i * 0.013, fork[1] + i * height * 0.013, fork[2] + i * 0.01];
      if (i % 3 === 0) branch(trunk, [Math.cos(angle)*0.18, 0, Math.sin(angle)*0.18], elbow, height*0.015, height*0.006);
      else branch(trunk, start, elbow, height * 0.012, height * 0.007);
      branch(trunk, elbow, tip, height * 0.008, 0.018);
      for (let j = 0; j < 97 * density; j++) {
        const radius = (0.12 + random() * 0.36) * (width / 2.8);
        const jitter = width * (j < 40 ? 0.67 : 1.01);
        clumps.push([tip[0] + (random() - 0.5) * jitter, tip[1] + (random() - 0.45) * jitter,
          tip[2] + (random() - 0.5) * jitter, radius * 1.24, radius * (0.54 + random() * 0.43), radius]);
      }
    }
    foliage(trunk, M.leaves, clumps, palette);
  }
  tree(-3.5,1.9,7.35,2.8);
  tree(-5.2,-7.6,7.95,2.5);
  tree(6.40,8.74,5.2,1.70,[0x803f33,0x894e3e,0x6f4230,0xa66245],0.58);
  // Three ribbed glazed jars sit beneath the small red-leaved tree at the masonry corner.
  function jar(x,z,height,radius) {
    const profile=[[0.01,0],[0.57,0.03],[0.81,0.14],[1,0.52],[0.95,0.8],[0.77,0.94],[0.72,1],[0.60,1],[0.62,0.90],[0.4,0.64],[0.01,0.64]];
    const mesh=new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r*radius,y*height)),36),M.ceramic);
    mesh.position.set(x,0.04,z);mesh.castShadow=mesh.receiveShadow=true;garden.add(mesh);
    for(let j=0;j<5;j++){
      const ring=new THREE.Mesh(new THREE.TorusGeometry(radius*(0.73+j*0.035),0.009,5,32),M.rim);
      ring.rotation.x=Math.PI/2;ring.position.set(x,0.04+height*(0.99-j*0.031),z);garden.add(ring);
    }
  }
  jar(7.48,8.95,1.12,0.37);jar(7.05,8.53,0.80,0.39);jar(6.71,8.63,0.45,0.23);
  const flowers=[];
  for(let i=0;i<570;i++){const a=random()*6.28,r=0.78+random()*0.19;flowers.push([6.74+2.2*r*Math.cos(a),0.38+random()*0.10,8.85+1.12*r*Math.sin(a),0.035,0.029,0.035])}
  foliage(garden,M.hedge,flowers,[0xf1e9ed,0xd1b8c1,0xe6d8da]);
  // Fine canes identify the end of the masonry wing in the photographs.
  const bamboo=group(garden,5.65,0,-9.0), tips=[];
  for(let i=0;i<44;i++){
    const x=(random()-0.5)*2.4,z=(random()-0.5)*1.4,h=4.6+random()*2.6,lean=(random()-0.5)*1.3;
    branch(bamboo,[x,0,z],[x+lean,h,z+lean*0.3],0.036,0.013);
    for(let j=0;j<10;j++)tips.push([x+lean+(random()-.5)*1.4,h-j*0.22,z+(random()-.5)*1.35,0.42,0.28,0.37]);
  }
  foliage(bamboo,M.leaves,tips,[0x516338,0x465c35,0x66814a]);

  return { garden, west, east, southReturn, connector, paving };
}
