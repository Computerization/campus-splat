/** Fabrication-scale completion of the front-wall board. Dimensions in metres,
 * in the same +Z-towards-class frame as the survey. Extrusions, clearances and
 * small corner chamfers are inferred; the three measured surfaces are not. */
import { ShapeUtils, Vector2 } from 'three';

const frame='演示墙 · 金属轨道和背架', display='交互显示屏 · 中央嵌入';
const left='左滑动书写白板', right='右滑动书写白板', tray='轨底记号笔及板擦';
const xy=(box)=>box.slice(0,4);
const expand=([l,r,b,t],v)=>[l-v,r+v,b-v,t+v];
const vectorLoop=pts=>pts.map(p=>new Vector2(...p));
const tri=(outer,holes=[])=>ShapeUtils.triangulateShape(vectorLoop(outer),holes.map(vectorLoop));

// Keep coplanar vertices shared within each planar patch and split them at
// physical creases (the wall batch computes vertex normals after merging).
function builder(source,name){
  const part={type:'mesh',n:name,g:source.g,m:source.m,wall:source.wall,c:source.c,vertices:[],faces:[]};
  function patch(vertices,faces){const base=part.vertices.length;part.vertices.push(...vertices);for(const f of faces)part.faces.push(f.map(i=>base+i));}
  function quad(a,b,c,d){patch([a,b,c,d],[[0,1,2],[0,2,3]]);}
  return {part,patch,quad};
}
function outline([l,r,b,t],chamfer=0){
  const c=chamfer;
  return c?[[l+c,b],[r-c,b],[r,b+c],[r,t-c],[r-c,t],[l+c,t],[l,t-c],[l,b+c]]:[[l,b],[r,b],[r,t],[l,t]];
}
// One closed carrier: front and back are polygons WITH through-holes (there
// is no black face beneath the sensor/tray inlays or behind the glass).
function carrier(src,name,outer,holes,back,front,bevel,corner){
  const m=builder(src,name),z=(p,h)=>[...p,h];
  const bases=[outline(outer,corner),...holes.map(h=>outline(h).reverse())];
  const lips=[outline(expand(outer,-bevel),corner*.75),...holes.map(h=>outline(expand(h,bevel)).reverse())];
  function cap(loops,d,reverse){const vertices=loops.flat().map(p=>z(p,d));let faces=tri(loops[0],loops.slice(1));if(reverse)faces=faces.map(([a,b,c])=>[c,b,a]);m.patch(vertices,faces);}
  cap(bases,back,true);cap(lips,front,false);
  for(let q=0;q<bases.length;q++){
    const a=bases[q],b=lips[q];for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      m.quad(z(a[i],back),z(a[j],back),z(a[j],front-bevel),z(a[i],front-bevel));
      m.quad(z(a[i],front-bevel),z(a[j],front-bevel),z(b[j],front),z(b[i],front));
    }
  }return m.part;
}
// A closed extrusion along X. The section is listed in wall-local (height,
// depth) coordinates; normalise its winding before capping it.
function extrusion(src,name,l,r,section){
  const m=builder(src,name),s=section.slice();if(ShapeUtils.area(vectorLoop(s))<0)s.reverse();
  const a=s.map(([y,z])=>[l,y,z]),b=s.map(([y,z])=>[r,y,z]);const f=tri(s);
  m.patch(a,f.map(([i,j,k])=>[k,j,i]));m.patch(b,f);
  for(let i=0;i<a.length;i++){const j=(i+1)%a.length;m.quad(a[i],a[j],b[j],b[i]);}return m.part;
}
function changedBox(src,v){return {...src,v};}

/** Pure survey-parts adapter. Retains unknown/non-board parts and exact
 * original objects for the measured glass/enamel (labels, UV patches and
 * coordinates are consumed by lighting/materials.js). Idempotent. */
export function reviseBoardParts(parts){
  const remap=new Map(),group=(g)=>parts.filter(p=>p.wall==='zn'&&p.g===g),
    get=(g,n)=>group(g).find(p=>p.n===n), rail=group(frame).filter(p=>p.n==='滑轨压条');
  if(!get(display,'显示器边框 / 左边'))return parts;
  function replace(list,...newParts){list.forEach((p,i)=>remap.set(p,i===0?newParts:[]));}
  function rim(g,prefix){return group(g).filter(p=>p.n.startsWith(prefix+' / '));}

  const backing=get(frame,'黑板背架'), outer=rim(frame,'连续铝木外框');
  // Backing keeps its measured volume/finish. All other hardware now starts
  // IN FRONT of it. The running tracks sit inside the outer ring's aperture.
  replace(outer,carrier(outer[0],'连续铝木外框 / 一体斜角回边',xy(backing.v),[[1.320,5.553,1.075,2.527]],.147,.198,.0015,.004));
  const L=1.322,R=5.551;
  replace(rail,
    extrusion(rail[0],'笔槽 / 连续承托面与上折唇',L,R,[[1.077,.149],[1.077,.251],[1.080,.259],[1.099,.259],[1.101,.256],[1.101,.252],[1.094,.252],[1.094,.149]]),
    extrusion(rail[1],'滑轨压条 / 槽内银色后肋',L,R,[[1.101,.150],[1.101,.181],[1.103,.185],[1.114,.185],[1.116,.182],[1.116,.150]]),
    extrusion(rail[2],'滑轨压条 / 下导轨',L,R,[[1.125,.150],[1.125,.210],[1.128,.213],[1.137,.213],[1.140,.210],[1.140,.150]]),
    extrusion(rail[3],'滑轨压条 / 上导轨',L,R,[[2.507,.150],[2.507,.195],[2.509,.197],[2.520,.197],[2.522,.195],[2.522,.150]]));

  const shell=get(display,'显示器背壳'),glass=get(display,'关闭状态玻璃面板'),bezel=rim(display,'显示器边框');
  const upper=get(display,'传感器 / 设备边框 upper'),lower=get(display,'传感器 / 设备边框 lower');
  // Keep the whole original glass face, including its UVs and its rectangular
  // reflection plane. A narrow dark reveal separates each observed insert.
  const upperXY=xy(upper.v),lowerXY=[lower.v[0],4.493,1.195,lower.v[3]];
  replace([shell],changedBox(shell,[...xy(shell.v),.147,.172]));
  replace(bezel,carrier(bezel[0],'显示器边框 / 连续倒角及上下设备嵌孔',
    [bezel[0].v[0],bezel[1].v[1],bezel[0].v[2],bezel[0].v[3]],
    [expand(xy(glass.v),.0008),expand(upperXY,.0007),expand(lowerXY,.0007)],.174,.202,.0013,.004));
  replace([upper],changedBox(upper,[...upperXY,.175,.2005]));
  replace([lower],changedBox(lower,[...lowerXY,.175,.2005]));

  for(const g of [left,right]){
    const core=get(g,'面板芯材'),skin=get(g,'瓷白板面'),wrap=rim(g,'纤细包边'),shoe=get(g,'滑叶下铝边');
    const [l,r,b,t]=xy(core.v),f=skin.v[5],shoeXY=[l+.008,r-.008,1.1515,1.172];
    // Separating the rear boards into their actual sliding depth lanes keeps
    // them clear of the fixed display even though their XY silhouettes cross.
    replace([core],changedBox(core,[l+.0012,r-.0012,b+.0012,t-.0022,f-.044,f-.016]));
    replace(wrap,carrier(wrap[0],'纤细包边 / 连续封角与下轨嵌孔',[l,r,1.146,2.522],
      [expand(xy(skin.v),.00065),expand(shoeXY,.0007)],f-.014,f+.001,.00085,.0022));
    const [sl,sr,sb,st]=shoeXY;
    replace([shoe],extrusion(shoe,'滑叶下铝边',sl,sr,[[sb,f-.012],[sb,f+.0003],[sb+.002,f+.002],[st-.002,f+.002],[st,f+.0003],[st,f-.012]]));
  }
  // Blue eraser stays at its measured position/colour. Stop its felt layer
  // just under the plastic body; the complete unit rests above the pen tray.
  const felt=get(tray,'深色擦毡'),eraser=get(tray,'蓝色板擦');
  if(felt&&eraser){const v=[...felt.v];v[3]=eraser.v[2]-.00055;replace([felt],changedBox(felt,v));}
  return parts.flatMap(p=>remap.get(p)??[p]);
}
