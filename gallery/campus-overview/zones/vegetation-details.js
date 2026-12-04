import * as THREE from 'three';

const pi = Math.PI;
const tau = 2 * pi;

/**
 * Sub-zone: Forecourt Planting, Rockery & Pond, LED Display, Lamps & Banners,
 * Bicycles, Parked Vehicles, 19 Flags, West Return, Street Context Scenery
 * & Horizon Reflection EnvMap + Glass Shader Hook.
 */
export function buildVegetationDetails(ctx) {
  const { scene, textures, onAssetLoaded } = ctx;
  const { random, rnd, choose } = ctx.rng;
  const { canvasMap, imageMap, material, mapMaterial } = ctx.mats;
  const {
    cyl, round, plane, instance, box, cylinder, globe, panel, rod, mesh, flushBatches,
  } = ctx.batcher;
  const {
    white, plaster, gray, stone, dark, silver, bright,
    red, cap, roof, black, wood, glass, smoke, canopyGlass,
  } = ctx.baseMaterials;
  const { curtains, handle, windowBay } = ctx.initWindowBay();
  const { soil, edge, rubber, boothWindow } = ctx.shared;

// Planting is built in layers: trunks, branch forks, opaque inner crowns and fine leaf sprays.
const bark=material('Textured bark','#675846'),barkLight=material('Young branches','#746650');
const foliagePalette=['#344f37','#4b673d','#557341','#687e45','#6e8048','#6c5c42','#674338','#5e4e54'];
const leafCloud=canvasMap(128,128,(g,w,h)=>{
  g.clearRect(0,0,w,h);
  for(let i=0;i<530;i++){
    const ang=random()*tau,rad=Math.sqrt(random())*54,x=64+Math.cos(ang)*rad,y=64+Math.sin(ang)*rad*.9;
    const s=Math.floor(rnd(162,255));g.fillStyle='rgb('+s+','+s+','+Math.round(s*.94)+')';
    g.beginPath();g.ellipse(x,y,rnd(1.4,3.7),rnd(1.6,4.7),rnd(-1.5,1.5),0,tau);g.fill();
  }
});
const crownGeo=new THREE.SphereGeometry(1,16,11);
const crownPoints=crownGeo.attributes.position;
for(let i=0;i<crownPoints.count;i++){
  const x=crownPoints.getX(i),y=crownPoints.getY(i),z=crownPoints.getZ(i),r=1+.11*Math.sin(8*x+3*z)*Math.cos(7*y-2*x);
  crownPoints.setXYZ(i,x*r,y*r,z*r);
}
crownGeo.computeVertexNormals();
const leafBark=imageMap('leaves');leafBark.wrapS=leafBark.wrapT=THREE.RepeatWrapping;leafBark.repeat.set(4,2);
const foliage=foliagePalette.map((value,id)=>({
  core:material('Foliage interior '+id,new THREE.Color(value).multiplyScalar(1.14),{map:leafBark}),
  outer:mapMaterial('Leaf sprays '+id,leafCloud,{color:value,alphaTest:.42,roughness:.93,side:THREE.DoubleSide})
}));
function cluster(x,y,z,rx,ry,rz,tone){
  const leaf=foliage[tone];
  instance(crownGeo,leaf.core,x,y,z,rx*.81,ry*.82,rz*.81,rnd(-.2,.2),rnd(0,pi),rnd(-.16,.16));
  for(let k=0;k<7;k++){
    const a=k*tau/7+rnd(-.27,.27),r=rnd(.40,.71);
    instance(plane,leaf.outer,x+rx*r*Math.sin(a),y+rnd(-.18,.24)*ry,z+rz*r*Math.cos(a),rx*rnd(1.25,1.65),ry*rnd(1.45,1.80),1,rnd(-.38,.3),a,rnd(-.6,.6));
  }
  instance(plane,leaf.outer,x,y+ry*.69,z,rx*1.83,rz*1.78,1,-pi/2+.14,rnd(0,tau));
}
const shadeMap=canvasMap(128,128,(g,w,h)=>{let grd=g.createRadialGradient(64,64,5,64,64,64);grd.addColorStop(0,'rgba(32,35,20,.38)');grd.addColorStop(.5,'rgba(40,44,29,.18)');grd.addColorStop(1,'rgba(42,48,33,0)');g.fillStyle=grd;g.fillRect(0,0,w,h);});
const shadeMat=new THREE.MeshBasicMaterial({map:shadeMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});shadeMat.name='Soft contact shadows';
function shade(x,z,w,d,y=.165){instance(plane,shadeMat,x,y,z,w,d,1,-pi/2);}
function tree(x,z,h,r,tones=[1,2,3],base=.14){
  const ox=rnd(-.2,.2),oz=rnd(-.2,.2);
  rod(bark,[x,base,z],[x+ox,base+h*.56,z+oz],h*.032);
  shade(x,z,r*2.25,r*2.05,base+.014);
  for(let j=0;j<7;j++){
    const a=j*tau/7+rnd(-.28,.28),l=r*rnd(.52,.83);
    const xx=x+Math.cos(a)*l,zz=z+Math.sin(a)*l,yy=base+h*rnd(.64,.84);
    rod(bark,[x+ox,base+h*rnd(.25,.45),z+oz],[xx,yy,zz],h*.013);
    rod(barkLight,[xx,yy-h*.04,zz],[xx+Math.cos(a+.55)*r*.40,yy+h*.12,zz+Math.sin(a+.55)*r*.40],h*.0065);
    cluster(xx,yy,zz,r*rnd(.50,.68),h*rnd(.15,.23),r*rnd(.52,.69),choose(tones));
  }
  cluster(x+ox,base+h*.88,z+oz,r*.77,h*.20,r*.78,choose(tones));
}
function shrub(x,z,r,h,tone=2,y=.14){
  cluster(x,y+h*.48,z,r,h*.57,r*.85,tone);shade(x,z,r*2.3,r*1.95,y+.011);
}
const flowers=['#f0cf4e','#ab93bb','#e6dce4','#e6b13c'].map((c,i)=>material('Flower heads '+i,c));
const smallGeo=new THREE.IcosahedronGeometry(1,0), flowerLeaf=material('Flowering groundcover','#637846');
function ovalFlowers(x,z,rx,rz,count,palette,base=.17){
  for(let i=0;i<count;i++){
    const a=random()*tau,r=Math.sqrt(random()),xx=x+Math.cos(a)*rx*r,zz=z+Math.sin(a)*rz*r,hh=base+rnd(.045,.15);
    instance(smallGeo,flowerLeaf,xx,hh,zz,.094,.10,.080);
    for(let k=0;k<3;k++)instance(smallGeo,choose(palette),xx+rnd(-.045,.045),hh+rnd(.05,.095),zz+rnd(-.047,.047),.034,.026,.036);
  }
}
function ovalBed(x,z,rx,rz,base=.19){
  cylinder(edge,x,base/2,z,rx,base,rz,round);cylinder(soil,x,base+.005,z,rx-.11,.04,rz-.11,round);
}
ovalBed(-34.5,12,7.6,2.25,.235);
ovalFlowers(-34.5,12,7.45,2.12,730,[flowers[1],flowers[2]],.265);
for(const [x,z,r,h,t] of [[-39.6,11.9,1.4,1.65,3],[-36.4,12.1,1.55,2.15,7],[-33.1,12.4,1.47,1.65,7],[-30.2,11.7,1.24,1.82,4]]){
  shrub(x,z,r,h,t,.27);
}
tree(-29.8,4.0,9.2,3.35);
tree(-38.3,9.6,7.8,2.85);tree(-41.7,13.4,6.9,2.5);tree(-35.4,8.4,4.2,1.58,[2,3,4]);
const benchRed=material('Brick tree surround','#866052');
for(const [x,z,w,d] of [[-29.8,2.6,3.5,.30],[-29.8,5.4,3.5,.30],[-31.5,4.0,.3,2.8],[-28.1,4.0,.3,2.8]]){
  box(benchRed,x,.31,z,w,.33,d);box(wood,x,.49,z,w+.11,.075,d+.12);
}
for(let i=0;i<19;i++)shrub(-40.5+i*1.49,2.03,.71,.47,choose([1,2]),.14);
ovalBed(-14.32,17.73,2.02,1.49,.24);
ovalFlowers(-14.32,17.73,1.9,1.38,230,[flowers[0],flowers[1]],.26);
shrub(-15.15,17.41,.85,1.19,7,.25);shrub(-14.57,18.22,.77,1.04,3,.25);
const rockColors=['#afafa4','#8f938e','#bfc0b3','#9a9f98'].map((c,i)=>material('Weathered limestone '+i,c,{flatShading:true,roughness:.96}));
function weatheredGeometry(kind){
  const g=kind==='hole'?new THREE.TorusGeometry(1,.34,12,29):new THREE.IcosahedronGeometry(1,3);
  const p=g.attributes.position,colors=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const noise=.14*Math.sin(13.4*x+7*y)*Math.sin(8*z-6*y)+.09*Math.cos(6.3*x+z);
    p.setXYZ(i,x*(1+noise)+.09*y,y*(1+.85*noise),z*(1+noise));
    const shade=.82+.18*Math.sin(x*15+y*19+z*12);colors.push(shade,shade,shade*.97);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}
const crag=weatheredGeometry('solid'), pierced=weatheredGeometry('hole');const stoneSkin=imageMap('limestone');stoneSkin.wrapS=stoneSkin.wrapT=THREE.RepeatWrapping;stoneSkin.repeat.set(3,2);
rockColors.forEach(m=>{m.vertexColors=true;m.map=stoneSkin;m.flatShading=false;m.bumpMap=stoneSkin;m.bumpScale=.048;});
instance(crag,rockColors[1],-13.4,1.08,17.38,.65,1.16,.45,.05,.37,-.12);
// Lawn display faces along the garden path. The panel graphic comes from the video.
const screenM=mapMaterial('Campus LED display',imageMap('led'),{roughness:.6});
box(silver,-14.75,2.02,15.62,.29,2.65,4.19);
box(black,-14.93,2.03,15.62,.043,2.41,3.94);
panel(screenM,-14.963,2.03,15.62,3.9,2.39,-pi/2);
for(const z of [14.15,17.09])box(dark,-14.75,.75,z,.16,1.49,.16);
const bannerL=mapMaterial('Left campus banner',imageMap('bannerL'),{side:THREE.DoubleSide}),
  bannerR=mapMaterial('Right campus banner',imageMap('bannerR'),{side:THREE.DoubleSide});
const ringGeo=new THREE.TorusGeometry(1,.065,8,36);
function lamp(x,z,a=0,banners=true){
  const u=Math.cos(a),v=-Math.sin(a);
  cylinder(white,x,.24,z,.095,.48);cylinder(white,x,1.86,z,.061,3.52);
  for(const s of [-1,1]){
    rod(white,[x,3.43,z],[x+u*s*.12,3.85,z+v*s*.12],.033);
    rod(white,[x+u*s*.12,3.85,z+v*s*.12],[x+u*s*.36,4.12,z+v*s*.36],.030);
  }
  instance(ringGeo,white,x,4.14,z,.38,.31,.44,-pi/2,a);
  if(banners){
    rod(silver,[x-.73*u,3.38,z-.73*v],[x+.73*u,3.38,z+.73*v],.023);
    for(const side of [-1,1]){panel(side<0?bannerL:bannerR,x+side*.385*u,2.69,z+side*.385*v,.61,1.34,a);
      rod(silver,[x+side*.07*u,2,z+side*.07*v],[x+side*.70*u,2,z+side*.70*v],.015);}
  }
}
for(const [x,z,a] of [[-13.14,18.68,-.9],[-13.60,3.95,.12],[3.39,5.81,-.04],[-28.3,19.3,-1.2],[40.1,7.2,.5],[-42.1,18.3,-1.2]])lamp(x,z,a);
const basin=material('Polished charcoal basin','#3c4a47',{roughness:.28}),water=material('Still garden pond','#4d6c65',{roughness:.14,metalness:.42});
box(basin,7.25,.19,3.54,7.45,.38,3.85);
box(water,7.25,.37,3.48,7.19,.04,3.56);
for(const z of [1.63,5.45])box(basin,7.25,.42,z,7.45,.17,.10);
for(const x of [3.57,10.93])box(basin,x,.42,3.54,.12,.17,3.91);
for(let i=0;i<18;i++)box(wood,7.25,.20,5.55+i*.068,7.53,.24,.062);
for(const [x,z,w,h,d] of [[4.65,2.74,.84,1.19,.59],[5.52,2.65,1.14,1.83,.77],[6.42,2.45,.91,1.54,.79],[7.48,2.6,1.20,1.14,.69],[8.62,2.2,1.01,1.28,.77],[9.65,2.70,.82,.85,.63],[7.38,3.6,.64,.67,.53],[6.49,3.47,.55,.49,.40],[5.35,3.32,.61,.64,.58],[9.02,3.32,.54,.50,.40]]){
  instance(crag,choose(rockColors),x,.35+h*.64,z,w,h*.78,d,rnd(-.22,.22),rnd(-.7,.7),rnd(-.27,.27));
}
for(const [x,y,z,w,h,r] of [[4.81,1.46,3.16,.42,.76,-.2],[5.75,2.09,2.84,.62,.69,.32],[7.29,1.14,3.47,.47,.30,-.25],[9.28,1.02,2.91,.40,.59,.45]])
  instance(pierced,choose(rockColors),x,y,z,w,h,.58,.06,.18,r);
tree(6.72,2.54,2.5,.97,[1,2,3],.6);tree(5.83,2.12,2.68,1.04,[5,6],.6);
for(const [x,z,r,h] of [[4.3,2.6,.64,.93],[7.91,2.6,.78,.99],[8.7,2.35,.66,1.02],[5.22,3.0,.39,.54]])shrub(x,z,r,h,choose([1,2,3]),.82);
for(const x of [3.21,11.30]){box(edge,x,.12,4.08,.55,.22,4.80);ovalFlowers(x,4.08,.25,2.31,130,[flowers[1],flowers[2]],.235);}
for(const x of [17.42,30.31]){
  ovalBed(x,2.85,2.10,.84,.28);ovalFlowers(x,2.86,1.96,.73,260,[flowers[0],flowers[2]],.31);
  if(x<20)tree(x,2.86,2.17,.80,[5,6],.33);
}
const cream=material('Planter stone','#ddd0ae'),binBlue=material('Blue recycling bin','#326387');
function bins(x,z){for(let k=0;k<2;k++){
  const xx=x+k*.49;cylinder(k===0?binBlue:black,xx,.42,z,.218,.81);
  box(black,xx,.68,z+.197,.20,.12,.035);box(white,xx,.39,z+.211,.10,.055,.012);
  cylinder(silver,xx,.795,z,.216,.031);cylinder(black,xx,.825,z,.158,.025);
}}
function pot(x,z,s){box(cream,x,.40*s,z,.65*s,.80*s,.65*s);box(edge,x,.80*s,z,.68*s,.08*s,.68*s);
  shrub(x,z,.46*s,.56*s,3,.82*s);}
pot(11.8,2.23,1.18);pot(12.60,2.26,.78);bins(13.3,2.27);bins(-13.70,2.47);
for(const x of [-11.90,.98]){cylinder(white,x,.55,1.78,.40,.33);ovalFlowers(x,1.78,.35,.35,32,[flowers[1],flowers[2]],.71);}
// Red step-through bicycles with individual wheel rims, spokes, baskets and pedals.
const bikeRed=material('Bicycle enamel','#af3939'),torusTyre=new THREE.TorusGeometry(1,.075,6,24),torusRim=new THREE.TorusGeometry(1,.021,5,24);
function bicycle(x,z,angle){
  const p=(u,y,v=0)=>[x+u*Math.cos(angle)+v*Math.sin(angle),y,z-u*Math.sin(angle)+v*Math.cos(angle)];
  function tube(mat,a,b,r){rod(mat,p(...a),p(...b),r);}
  for(const u of [-.54,.54]){
    instance(torusTyre,rubber,...p(u,.325),.30,.30,.3,0,angle);
    instance(torusRim,silver,...p(u,.325),.276,.276,.276,0,angle);
    for(let j=0;j<10;j++){const t=j*tau/10;tube(silver,[u,.325],[u+.275*Math.cos(t),.325+.275*Math.sin(t)],.005);}
  }
  for(const [a,b] of [[[.54,.32],[.36,.76]],[[.36,.72],[-.05,.28]],[[-.05,.28],[-.34,.72]],[[-.34,.64],[-.54,.32]],[[-.54,.32],[-.05,.28]],[[.36,.59],[-.24,.44]]])tube(bikeRed,a,b,.023);
  tube(silver,[-.30,.69],[-.32,.84],.026);box(black,...p(-.32,.845),.24,.056,.13,angle);
  tube(silver,[.36,.73],[.41,.97],.019);tube(silver,[.41,.96,-.18],[.41,.96,.18],.018);
  tube(black,[-.05,.28],[.04,.19,.08],.016);box(black,...p(.035,.20,.10),.095,.028,.08,angle);
  for(let j=0;j<6;j++){
    const u=.46+j*.046;for(const v of [-.12,.12])tube(silver,[u,.69,v*.8],[u,.88,v],.009);
  }
  for(const y of [.70,.78,.88]){const v=y===.70?.096:.12;for(const k of [-v,v])tube(silver,[.46,y,k],[.70,y,k],.009);
    tube(silver,[.69,y,-v],[.69,y,v],.009);}
}
for(let i=0;i<5;i++)bicycle(1.8+i*.35,1.36+i*.045,1.0);
const net=mapMaterial('Sports net',canvasMap(128,128,(g,w,h)=>{
  g.clearRect(0,0,w,h);g.strokeStyle='#36473e';g.lineWidth=2.2;for(let i=0;i<=128;i+=12){g.beginPath();g.moveTo(i,0);g.lineTo(i,h);g.moveTo(0,i);g.lineTo(w,i);g.stroke();}
}),{side:THREE.DoubleSide,alphaTest:.35});net.map.wrapS=net.map.wrapT=THREE.RepeatWrapping;net.map.repeat.set(8,1);
panel(net,-31.6,.62,25.66,6.63,.82,pi/2);
for(const z of [22.32,29.0])cylinder(dark,-31.6,.63,z,.037,1.22);
rod(white,[-31.6,1.05,22.32],[-31.6,1.05,29.0],.018);
// Shallow two-storey return and the light canopy glimpsed at the end of the path.
box(gray,-43.75,3.85,-.54,6.1,7.7,12.3);
box(red,-43.75,4.95,-.53,6.15,.88,12.36);
for(let i=0;i<4;i++){windowBay(-40.64,5.97,3.71-i*2.7,1.85,1.37,pi/2);windowBay(-40.64,2.45,3.71-i*2.7,1.37,.83,pi/2);}
for(let i=0;i<3;i++)windowBay(-45.6+i*1.77,5.92,5.66,1.42,1.32);
box(roof,-43.76,7.76,-.55,6.3,.16,12.54);
box(plaster,-47.1,2.77,22.0,3.0,5.54,10.60);box(red,-47.1,3.92,22.0,3.13,1.45,10.78);
for(let i=0;i<4;i++)windowBay(-45.53,2.82,18.52+2.20*i,1.85,2.62,pi/2);
for(let j=0;j<4;j++){
  const zz=16.4+j*2.0;
  rod(white,[-43.35,.09,zz],[-43.34,1.79,zz],.058);
  rod(white,[-43.34,1.79,zz],[-42.69,3.11,zz],.060);
  rod(white,[-43.34,1.79,zz],[-44.32,3.02,zz],.060);
  box(white,-43.54,3.13,zz,2.02,.086,2.07,-.015);
}
// The flag line and parked vehicles run along the edge opposite D.
const paints=['#a6c3c0','#dbdcd6','#697982','#babfc2','#a75261','#55616a'].map((c,i)=>material('Vehicle paint '+i,c,{metalness:.28,roughness:.35}));
const autoGlass=material('Car glazing','#405761',{metalness:.30,roughness:.25}),lamps=material('Headlamp lenses','#e4dfcb'),tail=material('Tail lamps','#ab293c');
function parkedCar(x,z,a,color,van=false){
  const p=(u,y,v)=>[x+u*Math.cos(a)+v*Math.sin(a),y,z-u*Math.sin(a)+v*Math.cos(a)];
  const w=1.63;box(color,...p(0,.58,0),w,.62,3.88,a);box(color,...p(0,.83,.76),w-.07,.18,2.13,a);
  const profile=van?[[-1.85,.78],[-1.68,1.72],[.57,1.72],[1.42,.86]]:[[-1.54,.86],[-.91,1.38],[.51,1.37],[1.26,.86]];
  const pos=[],idx=[];for(const sign of [-1,1])for(let i=0;i<4;i++)pos.push(...p(sign*(i===0||i===3?w*.48:w*.414),profile[i][1],profile[i][0]));
  idx.push(0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,2,6,7,2,7,3);
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();autoGlass.side=THREE.DoubleSide;mesh(geo,autoGlass);
  box(color,...p(0,profile[1][1]+.02,(profile[1][0]+profile[2][0])/2),w*.87,.071,profile[2][0]-profile[1][0],a);
  for(const s of [-1,1]){
    rod(color,p(s*w*.48,.85,-.12),p(s*w*.414,profile[1][1],-.19),.038);
    for(const zz of [-1.18,1.20]){
      const pt=p(s*w*.50,.356,zz);const axis=[Math.cos(a),0,-Math.sin(a)];
      rod(rubber,pt.map((v,i)=>v-axis[i]*.096),pt.map((v,i)=>v+axis[i]*.096),.32,cyl);
      const wt=p(s*(w*.5+.105),.356,zz);rod(silver,wt,wt.map((v,i)=>v+axis[i]*.018*s),.164,cyl);
    }
    box(lamps,...p(s*.55,.68,1.948),.37,.16,.039,a);box(tail,...p(s*.56,.70,-1.948),.31,.14,.044,a);
    box(color,...p(s*.87,.95,.57),.15,.10,.18,a);
  }
  box(black,...p(0,.45,1.947),.64,.16,.044,a);
  for(let k=0;k<3;k++)box(silver,...p(0,.411+k*.038,1.975),.72,.012,.018,a);
  box(boothWindow,...p(0,.49,1.985),.28,.088,.018,a);
  for(const sign of [-1,1]){
    box(silver,...p(sign*.82,.47,0),.025,.052,2.12,a);
    for(const v of [.41,-.64])box(silver,...p(sign*.823,.805,v),.033,.031,.15,a);
  }
  shade(x,z,2.5,4.85,.038);
}
for(let i=0;i<8;i++){
  const x=11+i*4.25;
  for(const dx of [-1.57,1.58])box(white,x+dx,.026,26.12,.055,.014,4.40);
  parkedCar(x+.14,26.65+(i%3)*.18,pi+(i%2)*.045,paints[[3,1,2,1,5,4,0,1][i]],i===7);
}
function flagTexture(index){
  const flags=[
    ['h','#ac233f','#e9e9df','#345787'],['v','#233e6c','#f3eee4','#bb3544'],['h','#272d32','#a82538','#d7a947'],
    ['v','#33815b','#f2eddf','#c7404d'],['disc','#f2efe4','#b3254c'],['cross','#af263d','#e4e9e4'],['cross','#2a5d89','#ecca54'],
    ['stripes','#a73649','#eeeade'],['h','#537ba5','#ebe6d9','#537ba5'],['disc','#a62b3f','#e2b84e'],['cross','#b13a44','#eee8df'],
    ['v','#306889','#dbb748','#a82d45'],['h','#ce6d3f','#f1e9d9','#588461'],['h','#a53243','#e2b34a','#a53243']
  ];const f=flags[index%flags.length];return canvasMap(144,96,(g,w,h)=>{
    g.fillStyle=f[1];g.fillRect(0,0,w,h);
    if(f[0]==='h'||f[0]==='v'){for(let j=0;j<3;j++){g.fillStyle=f[1+j];if(f[0]==='h')g.fillRect(0,j*h/3,w,h/3+1);else g.fillRect(j*w/3,0,w/3+1,h);}}
    if(f[0]==='cross'){g.fillStyle=f[2];g.fillRect(w*.32,0,11,h);g.fillRect(0,h*.43,w,11);}
    if(f[0]==='disc'){g.fillStyle=f[2];g.beginPath();g.arc(w*(index===9?.24:.5),h*(index===9?.25:.5),index===9?9:23,0,tau);g.fill();}
    if(f[0]==='stripes'){g.fillStyle=f[2];for(let j=1;j<13;j+=2)g.fillRect(0,h*j/13,w,h/13);g.fillStyle='#354d74';g.fillRect(0,0,w*.4,h*.53);
      g.fillStyle='#faf4dc';for(let j=0;j<5;j++)for(let k=0;k<6;k++)g.fillRect(4+k*9+(j%2)*2,4+j*9,2,2);}
  });
}
for(let i=0;i<19;i++){
  const x=10+i*2.06,z=28.92,h=7.85;
  cylinder(stone,x,.12,z,.20,.24);cylinder(silver,x,h/2,z,.046,h);
  globe(bright,x,h+.052,z,.073,.084,.073);
  const geo=new THREE.PlaneGeometry(1,1,10,4),p=geo.attributes.position;
  for(let j=0;j<p.count;j++){const u=p.getX(j)+.5,v=p.getY(j);p.setXYZ(j,x+u*.81,h-.68+v*.90-u*.29,z-u*.86+Math.sin(u*8.5+i*.4+v*.91)*u*.20);}
  geo.computeVertexNormals();mesh(geo,mapMaterial('Woven flag '+i,flagTexture(i),{side:THREE.DoubleSide,roughness:1}));
}
for(const [x,z,s] of [[-14.3,28.8,1],[-16.4,29.25,.83],[-18.5,28.55,.92]]){
  const h=4.30*s;rod(bark,[x,.11,z],[x+.10,h,z+.17],.14*s);
  for(let k=0;k<20;k++){
    const a=k*tau/20,L=rnd(1.08,1.9)*s,sag=rnd(.3,.8),top=[x+.10,h,z+.17],
      mid=[x+.10+Math.cos(a)*L*.48,h+.34*s,z+.17+Math.sin(a)*L*.48],
      end=[x+.10+Math.cos(a)*L,h-sag*s,z+.17+Math.sin(a)*L];
    rod(foliage[1].core,top,mid,.028);rod(foliage[1].core,mid,end,.023);
    for(let j=1;j<8;j++){const t=j/8,d=t<.5?t*2:(t-.5)*2,A=t<.5?top:mid,B=t<.5?mid:end,from=A.map((v,n)=>v+(B[n]-v)*d);
      for(const dir of [-1,1]){const q=.34*s*Math.sin(t*pi);rod(foliage[(j%2)+1].core,from,[from[0]+dir*Math.sin(a)*q+.13*Math.cos(a),from[1]-.14,from[2]-dir*Math.cos(a)*q+.13*Math.sin(a)],.026*s);}}
  }
}
// The far end of the plaza is framed by a lower glazed building and a row of trees.
const distantRender=material('Context pale render','#d5d4c9'),distantBlue=material('Context blue glazing','#7d979f');
box(distantRender,59.4,4.30,9.1,8.8,8.6,18.4);
box(distantBlue,54.94,4.72,9.1,.12,5.64,17.9);
for(let i=0;i<=10;i++)box(silver,54.83,4.72,.18+i*1.78,.09,5.65,.060);
for(const y of [2.0,4.13,6.22,7.56])box(silver,54.85,y,9.1,.1,.083,18.0);
box(distantRender,54.89,8.10,9.1,.68,.95,18.62);
box(cap,59.4,8.79,9.1,9.40,.19,18.93);
for(const [x,z,h,r] of [[49.3,6.3,4.85,1.87],[50.4,13.5,5.94,2.39],[51.8,19.7,5.27,1.88],[-47.7,31.8,6.84,2.15],[-50.5,12.1,7.07,2.61]])tree(x,z,h,r,[1,2,3],.03);
flushBatches();
// Off-site shapes give the street-facing view the skyline visible beyond the boundary.
const scenery=new THREE.Group();scenery.name='Street context';scene.add(scenery);
const contextStart=scene.children.length;
const apartment=material('Neighbourhood render','#c5bdae'),apartmentBand=material('Neighbourhood cornice','#b6ad9d'),neighbourGlass=material('Distant windows','#849291');
function contextBlock(x,z,w,d,h,levels){
  box(apartment,x,h/2,z,w,h,d);box(apartmentBand,x,h+.08,z,w+.65,.25,d+.65);
  for(let f=0;f<levels;f++){
    const y=1.55+f*(h/levels);
    for(let i=0;i<Math.floor(w/2.4);i++){
      const xx=x-w/2+1.32+i*2.43;box(neighbourGlass,xx,y,z-d/2-.022,.91,1.2,.083);
      if(i%3===0){box(apartmentBand,xx,y-.70,z-d/2-.25,1.60,.22,.64);box(apartment,xx,y-.43,z-d/2-.49,1.45,.40,.075);}
    }
  }
}
for(const [x,z,w,d,h,f] of [[-40,56,18,8,14.8,5],[-17,58,14,9,17,6],[4,58,17.5,8,12.8,5],[27,55,14,9,16.5,6],[49,53,16,10,11.9,4]])
  contextBlock(x,z,w,d,h,f);
for(let i=0;i<12;i++)tree(-49+i*8.8,46.8+rnd(-1,1.6),rnd(5.4,8.3),rnd(2.0,3.25),[0,1,2],.02);
flushBatches();
for(const child of scene.children.slice(contextStart))scenery.add(child);
const env=canvasMap(768,384,(g,w,h)=>{
  const grad=g.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#91b8d6');grad.addColorStop(.38,'#b6d9e7');
  grad.addColorStop(.51,'#e3e8dc');grad.addColorStop(.54,'#8b9691');grad.addColorStop(1,'#acaaa0');g.fillStyle=grad;g.fillRect(0,0,w,h);
  for(let i=0;i<104;i++){let x=rnd(0,w),r=rnd(2,13);g.fillStyle=choose(['#717e73','#7c897b','#849181']);g.beginPath();g.ellipse(x,h*.52,r,r*rnd(.4,1.1),0,0,tau);g.fill();}
  for(let i=0;i<30;i++){let x=445+i*4;g.fillStyle='#87908c';g.fillRect(x,177,1,20);g.fillStyle=choose(['#ae7878','#758599','#b7b39b']);g.fillRect(x,177,4,3);}
});env.mapping=THREE.EquirectangularReflectionMapping;
// The glazing reflects the street horizon while the columns and roof trusses remain visible through it.
if(typeof Image!=='undefined'){const horizonPhoto=new Image();
horizonPhoto.onload=()=>{
  const ctx=env.image.getContext('2d'),W=env.image.width,H=env.image.height;
  const strip=document.createElement('canvas');strip.width=192;strip.height=94;
  const brush=strip.getContext('2d');brush.drawImage(horizonPhoto,0,0,192,94);
  const fade=brush.createLinearGradient(0,0,0,94);
  fade.addColorStop(0,'rgba(0,0,0,0)');fade.addColorStop(.14,'rgba(0,0,0,.93)');
  fade.addColorStop(.85,'rgba(0,0,0,.95)');fade.addColorStop(1,'rgba(0,0,0,0)');
  brush.globalCompositeOperation='destination-in';brush.fillStyle=fade;brush.fillRect(0,0,192,94);
  for(let i=0;i<4;i++){ctx.save();ctx.translate(i*W/4+(i%2?W/4:0),H*.39);ctx.scale(i%2?-1:1,1);ctx.drawImage(strip,0,0,W/4,H*.24);ctx.restore();}
  env.needsUpdate=true;onAssetLoaded();
};horizonPhoto.src=textures.skyline;}
for(const glazing of [glass,smoke,canopyGlass]){
  glazing.onBeforeCompile=shader=>{
    shader.uniforms.glassHorizon={value:env};
    shader.fragmentShader='uniform sampler2D glassHorizon;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', [
      'vec3 rayW = inverseTransformDirection( normalize( -vViewPosition ), viewMatrix );',
      'vec3 nW = inverseTransformDirection( normal, viewMatrix );',
      'vec3 mirrorDir = reflect( rayW, nW );',
      'vec3 reflected = texture2D( glassHorizon, equirectUv( mirrorDir ) ).rgb;',
      'float grazing = pow(1.0 - abs(dot(rayW, nW)),2.0);',
      'outgoingLight = mix(outgoingLight, reflected * vec3(0.72,0.94,1.04), 0.69 + grazing * 0.20);',
      'diffuseColor.a = opacity + 0.11 + grazing * 0.29;',
      '#include <opaque_fragment>'
    ].join('\n'));
  };
}
for(const m of [glass,smoke,canopyGlass,silver,handle,autoGlass,basin,water,...curtains,...paints]){
  m.envMap=env;m.envMapIntensity=m===glass||m===smoke?1.32:.57;m.needsUpdate=true;
}
}
