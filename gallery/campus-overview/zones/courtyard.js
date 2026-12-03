import * as THREE from 'three';
import { createRng } from '../../../src/engine/rng.js';
import { createParentBatcher } from '../../../src/engine/batcher.js';
import { buildCourtyardLandscape } from './courtyard-landscape.js';
import { buildCourtyardBuildings } from './courtyard-buildings.js';

/**
 * Zone: Courtyard Garden & Glazed Corridors.
 * Extracted from campus.html buildGarden().
 */
export function buildCourtyard(scene, renderer, { textures, onAssetLoaded = () => {}, seed = 193527 } = {}) {
  const upperFloors = [];
  const rng = createRng(seed);
  const { random } = rng;

  const color = (value, roughness = 0.82, extra = {}) =>
    new THREE.MeshStandardMaterial({ color: value, roughness, ...extra });
  const basic = value => new THREE.MeshBasicMaterial({ color: value });
  const makeTexture = (draw, repeatX = 1, repeatY = 1) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
    draw(canvas.getContext('2d'));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return texture;
  };

  const grassMap = makeTexture(ctx => {
    ctx.fillStyle = '#44582d';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 120; i++) {
      const radius = 8 + random() * 25;
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      gradient.addColorStop(0, random() < 0.56 ? '#293b2160' : '#8c915049');
      gradient.addColorStop(1, '#53613300');
      ctx.save();
      ctx.translate(random() * 256, random() * 256);
      ctx.fillStyle = gradient;
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      ctx.restore();
    }
    for (let i = 0; i < 4300; i++) {
      ctx.fillStyle = random() < 0.55 ? '#2035213d' : '#afb26345';
      ctx.fillRect(random() * 256, random() * 256, 1, 1 + random() * 3);
    }
  }, 5, 6);

  const leafMap = makeTexture(ctx => {
    ctx.fillStyle = '#a1afa0';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4100; i++) {
      ctx.fillStyle = random() < 0.55 ? '#2d423756' : '#d6dfb26e';
      ctx.beginPath();
      ctx.ellipse(random() * 256, random() * 256, 1 + random() * 5, 0.6 + random() * 2, random() * 6.28, 0, 6.28);
      ctx.fill();
    }
  });
  const M = {
    foundation: color(0x626b70), plinth: color(0x353c44),
    grass: color(0xffffff, 1, { map: grassMap }),
    
    edging: color(0x554946), soil: color(0x373528),
    red: color(0x782742), grey: color(0x7c838a), groove: color(0x64717a),
    wall: color(0xb8b8ac), plaster: color(0xe3dbbe, 0.86, { emissive: 0x5e4728, emissiveIntensity: 0.24 }),
    ceiling: color(0xf0e9de, 0.8, { emissive: 0xe9e3d8, emissiveIntensity: 0.27 }),
    roof: color(0x525c64), trim: color(0x90999b, 0.39, { metalness: 0.34 }),
    sill: color(0xebe4d5), tile: color(0xe4dbcb, 0.38, { emissive: 0xe9e0ca, emissiveIntensity: 0.065 }),
    tileJoint: color(0xcac3b2),
    pane: color(0x92b7c1, 0.23, { transparent: true, opacity: 0.19, depthWrite: false, side: THREE.DoubleSide }),
    frost: color(0x9da9a7, 0.5, { transparent: true, opacity: 0.46, depthWrite: false, side: THREE.DoubleSide }),
    darkWindow: color(0x4f686d, 0.32), litWindow: color(0xebdda5, 0.31, { emissive: 0xffd480, emissiveIntensity: 0.38 }),
    oak: color(0x9e6e40, 0.6), door: color(0xbc813e, 0.57), dark: color(0x384044),
    light: basic(0xffedce), exit: basic(0x85d891), paper: color(0xe5dcca),
    posters: [0x763a55, 0x51676e, 0xa05244, 0x8e7748, 0x52726b].map(value => color(value)),
    bark: color(0x4d4235), leaves: color(0xffffff, 1, { map: leafMap }), hedge: color(0xffffff, 1, { map: leafMap })
  };
  // Rectified details from the photos are applied to the individual surfaces they depict.
  const loader = new THREE.TextureLoader();
  const art = {};
  for (const [name, url] of Object.entries(textures)) {
    const map = loader.load(url, onAssetLoaded);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    art[name] = map;
  }
  art.night.mapping = THREE.EquirectangularReflectionMapping;
  
  art.film.wrapS = THREE.RepeatWrapping;
  art.woodgrain.wrapS = art.woodgrain.wrapT = THREE.RepeatWrapping;
  art.floorTile.wrapS=art.floorTile.wrapT=THREE.MirroredRepeatWrapping;
  M.terrazzo=color(0xf6f2e7,0.39,{map:art.floorTile,emissive:0xd8d1bd,emissiveIntensity:0.12});
  M.door.map=art.woodgrain;M.door.color.setHex(0xe5c29b);
  M.wood = color(0xf1e2cd, 0.55, { map: art.woodgrain });
  M.coolDado = color(0x979994);
  M.purple = color(0x888197, 0.46);
  M.brickRed = color(0x963f43, 0.7);
  M.seal = color(0x323735);
  M.rail = color(0xa4a4a0, 0.34, { metalness: 0.50 });
  M.ceramic = new THREE.MeshPhysicalMaterial({ color: 0x263432, metalness: 0.32, roughness: 0.17, clearcoat: 0.9 });
  M.rim = color(0x51605a, 0.24, {metalness:0.34});
  M.pipe = color(0x9a3633);
  M.felt = color(0xb7ae94);
  M.tile.emissiveIntensity = 0.13;
  M.plaster.emissive.setHex(0xe2dbce);
  M.plaster.emissiveIntensity = 0.19;
  M.pane.opacity = 0.115;
  M.pane.envMapIntensity = 0.35;
  const surface = {};
  for (const name of ['pennants','union','science','collage','directory','exit','photoBoard','notices','fireCase','fireLower','chemistry','chemTitle','chemPics']) {
    surface[name] = new THREE.MeshBasicMaterial({ map: art[name], toneMapped: false });
  }
  surface.film = new THREE.MeshBasicMaterial({map:art.film,side:THREE.DoubleSide,transparent:true,depthWrite:false,toneMapped:false});
  const deckGrain = art.deck;
  deckGrain.wrapS = deckGrain.wrapT = THREE.MirroredRepeatWrapping;
  M.paving = new THREE.MeshPhysicalMaterial({color:0xad9181, map:deckGrain, roughness:0.32, metalness:0.09,
    clearcoat:0.85, clearcoatRoughness:0.22, envMapIntensity:0.63});
  // Intersecting leaf sprays keep the crowns open between branches in an eye-level view.
  const spray = document.createElement('canvas');
  spray.width = spray.height = 128;
  const ink = spray.getContext('2d');
  for(let i=0;i<160;i++) {
    const a=random()*Math.PI*2, r=Math.sqrt(random())*53;
    ink.fillStyle=['#98a176','#dfe5b6','#acbb82','#c8d19a','#85916f'][i%5];
    ink.beginPath(); ink.ellipse(64+Math.cos(a)*r,64+Math.sin(a)*r,3+random()*7,1.5+random()*3,a+random()*2,0,Math.PI*2); ink.fill();
  }
  const leafAtlas=new THREE.CanvasTexture(spray);
  leafAtlas.colorSpace=THREE.SRGBColorSpace;
  M.leaves=color(0xffffff,0.94,{map:leafAtlas,side:THREE.DoubleSide,alphaTest:0.43});
  const leafClusterGeometry=new THREE.BufferGeometry();
  const points=[],texcoords=[],indices=[];
  for(let k=0;k<3;k++){
    const a=k*Math.PI/3, dx=Math.cos(a), dz=Math.sin(a);
    const off=points.length/3;
    points.push(-dx,-0.8,-dz, dx,-0.8,dz, dx,0.8,dz, -dx,0.8,-dz);
    texcoords.push(0,0,1,0,1,1,0,1);
    indices.push(off,off+1,off+2,off,off+2,off+3);
  }
  leafClusterGeometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  leafClusterGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(texcoords,2));
  leafClusterGeometry.setIndex(indices);leafClusterGeometry.computeVertexNormals();

  const batcher = createParentBatcher([M.light, M.exit]);
  const ctx = {
    scene,
    M,
    surface,
    color,
    leafClusterGeometry,
    upperFloors,
    random,
    ...batcher,
  };

  const layout = buildCourtyardLandscape(ctx);
  buildCourtyardBuildings(ctx, layout);
  batcher.flushBoxes();
  return { upperFloors, finalSeed: rng.state() };
}
