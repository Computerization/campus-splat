import * as THREE from 'three';
import { createRng } from '../../../src/engine/rng.js';
import { createMaterialFactory } from '../../../src/engine/materials.js';
import { createBatcher } from '../../../src/engine/batcher.js';

const pi = Math.PI;
const tau = 2 * pi;

/**
 * Shared context for the Front Gate & Forecourt zone group.
 * Holds the shared InstancedMesh batcher, base architectural materials,
 * and staged helper initializers so PRNG consumption order matches campus.html exactly.
 */
export function createGateContext(scene, { textures, raisedType, onAssetLoaded = () => {}, seed = 29117 } = {}) {
  const rng = createRng(seed);
  const { random, rnd, choose } = rng;
  const mats = createMaterialFactory(textures, onAssetLoaded);
  const { canvasMap, imageMap, material, mapMaterial, textMap } = mats;
  const batcher = createBatcher(scene);
  const {
    cube, cyl, round, rodGeo, ball, rockGeo, plane,
    instance, box, cylinder, globe, panel, rod, mesh,
    flushBatches, paving, polygon, roundedRect, border,
  } = batcher;

const white=material('Powder-coated white','#eeeae1'), plaster=material('Pale facade render','#e2e4e1'),gray=material('Silver-grey spandrel panels','#c0c2c4'),
  stone=material('Honed granite','#b7b3ac'), shadow=material('Window reveals','#49575b'), dark=material('Anodised frames','#37464b',{metalness:.25}),
  silver=material('Brushed aluminium','#c0c9c7',{metalness:.42,roughness:.39}), bright=material('Polished nosings','#ebe9df',{metalness:.23}),
  red=material('Crimson metal cladding','#ac1241',{roughness:.62}), redShade=material('Recessed red returns','#8e1339'),
  seam=material('Cladding joints','#891137'), cap=material('Dark roof capping','#7c8588'), roof=material('Roof membrane','#acb3b2'),
  black=material('Charcoal trim','#303a3b'), wood=material('Stained timber','#623c32'), gold=material('Gold safety band','#c9a04c',{metalness:.21}),
  turquoise=material('Pavilion columns','#97c8c8'), wallInside=material('Lobby walls','#b2aba0');
const glass=material('Blue-green architectural glass','#86b5c1',{transparent:true,opacity:.30,metalness:.24,roughness:.18,side:THREE.DoubleSide,depthWrite:false}),
  smoke=material('Shopfront glazing','#829b9c',{transparent:true,opacity:.31,metalness:.21,roughness:.24,side:THREE.DoubleSide,depthWrite:false}),
  canopyGlass=material('Pale laminated canopy glass','#bad7d7',{transparent:true,opacity:.41,depthWrite:false,side:THREE.DoubleSide,roughness:.18});

  const baseMaterials = {
    white, plaster, gray, stone, shadow, dark, silver, bright,
    red, redShade, seam, cap, roof, black, wood, gold, turquoise,
    wallInside, glass, smoke, canopyGlass,
  };

  const ctx = {
    scene,
    textures,
    raisedType,
    onAssetLoaded,
    rng,
    mats,
    batcher,
    baseMaterials,
    shared: {},
    windowHelpers: null,
    interiorHelpers: null,
    initWindowBay() {
      if (ctx.windowHelpers) return ctx.windowHelpers;
const curtains=Array.from({length:6},(_,i)=>mapMaterial('Classroom glazing '+i,imageMap('pane'+i),{color:'#f2ffff',roughness:.28,metalness:.12}));
function classroomPane(){return curtains[choose([0,0,1,1,2,3,3,5,5,5,4])];}
const openLight=material('Open casement shadow','#354046'), handle=material('Door hardware','#c1c3b5',{metalness:.45});
function windowBay(x,y,z,w,h,a=0,casement=false){
  const c=Math.cos(a),s=Math.sin(a);
  function b(m,u,v,d,bw,bh,bd){box(m,x+c*u+s*d,y+v,z-s*u+c*d,bw,bh,bd,a);}
  function p(m,u,v,d,bw,bh){panel(m,x+c*u+s*d,y+v,z-s*u+c*d,bw,bh,a);}
  b(shadow,0,0,0,w+.11,h+.11,.12);
  const split=h*.225, bar=h*.5-split;
  for(let side=0;side<2;side++){const ox=(side-.5)*w/2;
    p(casement&&side===1?openLight:classroomPane(),ox,0,.069,w/2-.047,h-.065);
    if(casement&&side===1){b(silver,ox+.09,-split*.45,.10,.04,h-split,.04);p(classroomPane(),ox+.25,-split*.45,.09,w*.25,h-split-.05);}
  }
  for(const u of [-w/2,0,w/2])b(white,u,0,.089,u===0?.056:.075,h+.08,.09);
  for(const v of [-h/2,bar,h/2])b(white,0,v,.09,w+.10,.073,.10);
  b(plaster,0,-h/2-.069,.097,w+.24,.097,.26);
}
      ctx.windowHelpers = { curtains, classroomPane, openLight, handle, windowBay };
      return ctx.windowHelpers;
    },
    initSharedInteriors() {
      if (ctx.interiorHelpers) return ctx.interiorHelpers;
      const { handle } = ctx.initWindowBay();
function entranceSteps(x,z,w,n,depth,rise){
  for(let i=0;i<n;i++){let d=depth*(n-i);box(stone,x,(i+1)*rise/2,z+d/2,w,(i+1)*rise,d);
    box(bright,x,(i+1)*rise-.022,z+d-.015,w,.035,.035);}
}
function canopy(x,z,span,depth,y,count,metal){
  for(let i=0;i<count;i++){
    let xx=x-span/2+(i+.5)*span/count;
    box(canopyGlass,xx,y,z+depth/2,span/count-.042,.065,depth);
    box(metal,xx-span/count/2,y-.055,z+depth/2,.074,.10,depth+.09);
    rod(metal,[xx-span/count/2,y-.08,z+depth*.42],[xx-span/count/2,y-.58,z],.036);
    cylinder(silver,xx,y+.057,z+depth*.82,.073,.067);
  }
  box(metal,x,y-.047,z+depth,span+.04,.09,.072);
  box(metal,x,y-.062,z+.08,span+.05,.13,.11);
}
// Shared first-floor finishes and furniture, modeled at the elevations of the exterior thresholds.
const interiorWhite=material('Ivory lacquer','#f2f0e9',{roughness:.58});
const oak=mapMaterial('Honey oak veneer',imageMap('oakVeneer'),{color:'#f5e9d0',roughness:.53});
const oakRail=material('Oak moulding','#bd945b'), oakDark=material('Oak shadow line','#926c40');
const exhibitSteel=material('Painted table frames','#343a39'), maple=material('Oiled maple tabletops','#cba36b');
const lilac=material('Lavender floor inlay','#94879f'),dFrame=material('Graphite window framing','#39414c');
const clearPane=material('Clear entrance glass','#bed4d4',{transparent:true,opacity:.087,side:THREE.DoubleSide,depthWrite:false,roughness:.15});
const caseGlass=material('Display-case glass','#b0cecb',{transparent:true,opacity:.105,side:THREE.DoubleSide,depthWrite:false});
const glow=material('Recessed opal lenses','#fff5de',{emissive:'#fff2da',emissiveIntensity:1.16});
const warmMetal=material('Champagne metal','#cfad69',{metalness:.36,roughness:.39});
const interiorImages=new Map();
function picture(key){
  if(!interiorImages.has(key))interiorImages.set(key,mapMaterial(key,imageMap(key),{roughness:.75}));
  return interiorImages.get(key);
}
function inscription(line,color='#eee9de',font='bold 57px Arial',background=''){
  return textMap(1024,100,(g,w,h)=>{if(background){g.fillStyle=background;g.fillRect(0,0,w,h);}g.fillStyle=color;g.textAlign='center';g.textBaseline='middle';g.font=font;g.fillText(line,w/2,h/2,w-12);});
}
const glassBand=inscription('◎   WFLA       ◎   WFLA       ◎   WFLA','#fff2de','bold 60px Arial','#c49347');
function grainSurface(name,base,variation,scale){
  const tex=canvasMap(256,256,(g,w,h)=>{const pix=g.createImageData(w,h);
    for(let j=0;j<pix.data.length;j+=4){const n=rnd(-variation,variation)+(random()<.07?rnd(-variation*2,variation):0);
      pix.data[j]=base[0]+n;pix.data[j+1]=base[1]+n;pix.data[j+2]=base[2]+n;pix.data[j+3]=255;}
    g.putImageData(pix,0,0);});
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;const mat=mapMaterial(name,tex,{roughness:.63});mat.userData.tile=[scale,scale];return mat;
}
const terrazzo=grainSurface('Fine ivory terrazzo',[219,217,209],9,1.3);
const entryCarpet=grainSurface('Charcoal entry carpet',[100,99,94],15,.82);
function floorStrip(x1,z1,x2,z2,w,y=.402){
  box(lilac,(x1+x2)/2,y,(z1+z2)/2,Math.hypot(x2-x1,z2-z1)+.012,.011,w,-Math.atan2(z2-z1,x2-x1));
}
function downlight(x,ceiling,z,r=.082){
  cylinder(silver,x,ceiling-.010,z,r+.018,.016);
  cylinder(glow,x,ceiling-.023,z,r,.012);
}
function grille(x,y,z,w,d){
  box(gray,x,y-.013,z,w,.025,d);
  const count=Math.max(4,Math.floor(w/.038));
  for(let k=0;k<count;k++)box(shadow,x-w/2+(k+.5)*w/count,y-.031,z,.013,.016,d*.93);
}
function interiorFill(x,y,z,color,power,range){
  const light=new THREE.PointLight(color,power*.39,range,2);light.position.set(x,y-.43,z);scene.add(light);
}
function exhibitionTable(x,z,length,a=0){
  const coord=(u,v)=>[x+Math.cos(a)*u+Math.sin(a)*v,z-Math.sin(a)*u+Math.cos(a)*v];
  box(maple,x,1.116,z,length,.067,.59,a);
  for(const u of [-length/2+.10,length/2-.10]){
    for(const v of [-.236,.236]){const [xx,zz]=coord(u,v);box(exhibitSteel,xx,.733,zz,.034,.72,.034,a);}
    const [xx,zz]=coord(u,0);box(exhibitSteel,xx,1.043,zz,.033,.058,.49,a);
  }
  for(const v of [-.23,.23]){const [xx,zz]=coord(0,v);box(exhibitSteel,xx,1.04,zz,length-.15,.055,.028,a);}
}
function raisedWord(word,mat,x,y,z,w,h,depth,a=0){
  const glyph=raisedType[word],outline=new THREE.ShapePath();
  for(const path of glyph.paths){outline.moveTo(...path[0]);for(const pt of path.slice(1))outline.lineTo(...pt);outline.currentPath.closePath();}
  const geo=new THREE.ExtrudeGeometry(outline.toShapes(false),{depth:1,bevelEnabled:false,curveSegments:5});
  instance(geo,mat,x,y,z,w/glyph.width,h,depth,0,a);
}
const leafFinishes=['#375641','#577748','#729252','#426c49','#7d8952'].map((c,i)=>material('Plant foliage '+i,c,{side:THREE.DoubleSide}));
const redFlower=material('Anthurium spathes','#bc3d43',{roughness:.44,side:THREE.DoubleSide}),pollen=material('Golden flower spikes','#dcc57c');
function leafBlade(broad=false){
  const widths=broad?[.03,.39,.51,.40,.01]:[.018,.18,.27,.18,.008],p=[],idx=[];
  for(let j=0;j<5;j++){const t=j/4,w=widths[j];p.push(-w,t,.12*Math.sin(t*pi),0,t,.23*Math.sin(t*pi),w,t,.12*Math.sin(t*pi));
    if(j<4){const a=j*3;idx.push(a,a+1,a+3,a+1,a+4,a+3,a+1,a+2,a+4,a+2,a+5,a+4);}}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setIndex(idx);geo.computeVertexNormals();return geo;
}
const blade=leafBlade(),broadLeaf=leafBlade(true),potGeo=new THREE.CylinderGeometry(1,.72,1,24);
const plantSoil=material('Potting compost','#4e473a');
function planter(x,z,base,s,kind='anthurium'){
  const h=s*.54,rad=s*.24;instance(potGeo,interiorWhite,x,base+h/2,z,rad,h,rad);
  cylinder(interiorWhite,x,base+h,z,rad*1.025,.027*s);cylinder(plantSoil,x,base+h+.017*s,z,rad*.89,.017*s);
  const top=base+h;
  if(kind==='palm'){
    for(let j=0;j<10;j++){
      const a=j*tau/10+rnd(-.18,.18),len=rnd(.58,.95)*s,high=rnd(.61,1.05)*s;
      const point=t=>[x+Math.sin(a)*len*t*.73,top+high*(1.8*t-t*t),z+Math.cos(a)*len*t*.73];
      rod(leafFinishes[0],point(0),point(.52),.009*s);rod(leafFinishes[1],point(.52),point(1),.008*s);
      for(let n=1;n<=8;n++){const t=n/9,pt=point(t),l=s*(.20+.16*Math.sin(t*pi))*(1-t*.49);
        for(const sign of [-1,1])instance(blade,leafFinishes[(j+n)%5],...pt,s*.12,l,s*.22,1.37,a+sign*.94,0);}
    }
  }else{
    for(let j=0;j<18;j++){
      const a=j*2.40,h1=s*rnd(.18,.44),rr=s*rnd(.06,.24),pt=[x+Math.sin(a)*rr,top+h1,z+Math.cos(a)*rr];
      rod(leafFinishes[0],[x,top,z],pt,.007*s);
      instance(broadLeaf,leafFinishes[j%5],...pt,s*rnd(.16,.27),s*rnd(.23,.39),s*.18,1.24,a,0);
      if(j%4===0){
        const up=[pt[0],pt[1]+s*.14,pt[2]];rod(leafFinishes[0],pt,up,.006*s);
        instance(broadLeaf,redFlower,...up,.155*s,.187*s,.15*s,.99,a,0);
        rod(pollen,up,[up[0]+.035*s*Math.sin(a),up[1]+.098*s,up[2]+.035*s*Math.cos(a)],.008*s);
      }
    }
  }
}
function frontGlazing(x,front,w,top,bottom,frames,isA=false){
  const count=isA?11:12,bay=w/count,lite=top-bottom-.55;
  for(let i=0;i<count;i++){
    const xx=x-w/2+bay*(i+.5),open=isA?(i>=4&&i<=7):(i===5||i===6);
    const angle=open?((i%2===0?1:-1)*(isA?-1:1)*pi*.44):0;
    const hinge=xx+(i%2===0?-1:1)*bay/2,side=(i%2===0?1:-1),cx=open?hinge+side*Math.cos(angle)*bay/2:xx,cz=open?front-side*Math.sin(angle)*bay/2:front;
    if(!isA&&open){
      // In the last video frame the central doors are open parallel to the fixed glass.
      const slide=xx+(i===5?-1:1)*bay*.92;
      panel(clearPane,slide,bottom+lite/2,front-.072,bay-.035,lite);
      panel(glassBand,slide,bottom+1.0,front-.058,bay-.04,.105);
    }else panel(clearPane,cx,bottom+lite/2,cz,bay-.025,lite,angle);
    if(!open)panel(glassBand,cx+.008*Math.sin(angle),bottom+1.0,cz+.014*Math.cos(angle),bay-.04,.105,angle);
    if(open&&isA){
      const hx=cx+side*bay*.38*Math.cos(angle),hz=cz-side*bay*.38*Math.sin(angle);
      for(const offset of [-.041,.041]){box(handle,hx+Math.sin(angle)*offset,bottom+1.09,hz+Math.cos(angle)*offset,.029,.85,.037,angle);}
    }else if(!open)box(frames,xx-bay/2,bottom+lite/2,front,.049,lite,.074);
    panel(clearPane,xx,top-.27,front,bay-.038,.52);
    box(frames,xx-bay/2,top-.27,front,.049,.55,.071);
  }
  for(const y of [top,top-.55,bottom+.022])box(frames,x,y,front,w+.075,.050,.081);
}

      ctx.interiorHelpers = {
        entranceSteps, canopy, interiorWhite, oak, oakRail, oakDark,
        exhibitSteel, maple, lilac, dFrame, clearPane, caseGlass, glow,
        warmMetal, picture, inscription, glassBand, grainSurface, terrazzo,
        entryCarpet, floorStrip, downlight, grille, interiorFill,
        exhibitionTable, raisedWord, leafFinishes, redFlower, pollen,
        blade, broadLeaf, potGeo, plantSoil, planter, frontGlazing,
      };
      return ctx.interiorHelpers;
    },
  };

  return ctx;
}
