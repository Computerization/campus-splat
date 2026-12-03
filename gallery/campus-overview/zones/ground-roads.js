import * as THREE from 'three';

const pi = Math.PI;
const tau = 2 * pi;

/**
 * Sub-zone: Forecourt Ground, Paving Bands, Sports Strip, Lawn Garden & Perimeter Road.
 */
export function buildGroundRoads(ctx) {
  const { random, rnd, choose } = ctx.rng;
  const { canvasMap, material, mapMaterial } = ctx.mats;
  const { box, paving, polygon, roundedRect, border } = ctx.batcher;
  const { white } = ctx.baseMaterials;

function litTile(name,colors,physicalW,physicalD,stagger=true){
  const map=canvasMap(768,768,(g,w,h)=>{
    const cols=6,rows=12,cw=w/cols,ch=h/rows;g.fillStyle=colors[0];g.fillRect(0,0,w,h);
    for(let j=0;j<rows;j++)for(let i=-1;i<cols;i++){
      const offset=stagger&&(j%2)?cw/2:0,x=i*cw+offset,y=j*ch;g.fillStyle=choose(colors.slice(1));g.fillRect(x+1,y+1,cw-1.6,ch-1.6);
    }
    const img=g.getImageData(0,0,w,h),dat=img.data;
    for(let p=0;p<dat.length;p+=4){const n=rnd(-8,8)+(random()<.022?rnd(-25,12):0);dat[p]+=n;dat[p+1]+=n;dat[p+2]+=n;}
    g.putImageData(img,0,0);
  });
  map.wrapS=map.wrapT=THREE.RepeatWrapping;const m=mapMaterial(name,map);m.userData.tile=[physicalW,physicalD];return m;
}
const pavers=litTile('Rose-grey staggered granite',['#a8a5a0','#c9bfba','#c4bbb6','#c7c0ba','#cdc3bd','#c5bbb8'],5.6,5.6);
const bands=litTile('Graphite paving bands',['#737c79','#919b99','#949d99','#909b98'],4.8,5.0,false);
const court=material('Muted red sports surface','#9c554d'), courtGreen=material('Green court surface','#578e78');
const lawnMap=canvasMap(512,512,(g,w,h)=>{
  const image=g.createImageData(w,h);for(let i=0;i<w*h;i++){let x=i%w,y=Math.floor(i/w);
  let noise=rnd(-15,14)+4*Math.sin(x*tau/w*2+Math.cos(y*tau/h))*Math.cos(y*tau/h*3);
  image.data.set([126+noise,143+noise,77+noise,255],i*4);}g.putImageData(image,0,0);
  for(let i=0;i<3400;i++){g.fillStyle=random()<.5?'#73834d75':'#a5a76b80';g.fillRect(random()*w,random()*h,1.1,2);}
});lawnMap.wrapS=lawnMap.wrapT=THREE.RepeatWrapping;const lawn=mapMaterial('Closely mown lawn',lawnMap);lawn.userData.tile=[4,4];
const soil=material('Dark planting soil','#574c39'), edge=material('Flamed granite kerb','#b1b0a3');
function turfArea(shape,top=lawn,y=.135){polygon(top,shape,y);border(shape,edge,y/2,y,.13);}
const ground=material('Context ground','#acb599');
paving(pavers,1.5,11,98,45,.005);
for(let x=-41;x<48;x+=9.4)paving(bands,x,11,.59,45,.013);
for(let z=7.4;z<33;z+=8.35)paving(bands,1.5,z,98,.53,.016);
paving(court,-29,23.8,36,10.4,.034);paving(courtGreen,-29,27.07,36,4.2,.041);
const courtPaint=material('Court lines','#ccc3a3');
for(const z of [22.2,28.95])box(courtPaint,-31,.055,z,29,.012,.045);
for(const x of [-44,-17])box(courtPaint,x,.055,25.6,.045,.012,6.75);
const garden=roundedRect(-46,1.18,-12.0,19.45,1.9);turfArea(garden);
polygon(court,roundedRect(-44,.15,-12.2,2.3,.55),.148);
const tileStep=material('Garden stepping stones','#9f9d8f');
for(let i=0;i<15;i++)box(tileStep,-33+i*.69,.18,2.1+i*.88,.81,.075,.38,-.22+Math.sin(i)*.08);
// Perimeter sidewalk and the road seen through the folding gate.
const asphalt=material('Asphalt','#757d7d');
paving(asphalt,0,38,160,9,-.035);paving(pavers,0,44.3,160,3.6,.005);
for(let x=-70;x<75;x+=9)box(white,x,.005,38,3,.01,.095);

  Object.assign(ctx.shared, { pavers, bands, lawn, soil, edge, ground });
}
