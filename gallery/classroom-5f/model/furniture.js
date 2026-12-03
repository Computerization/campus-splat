/* Student furniture only. All placements in layout are independently observed in the
 * calibrated source: right-handed, Y up, no architectural scaling or regridding.
 * The actual mesh deliberately uses neither splats nor an image of a chair.
 */
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import placement from '../assets/furniture/layout.json';
import laminateURL from '../assets/furniture/laminate.jpg';
import garmentData from '../assets/furniture/garment.json';
import shellFinish from '../assets/furniture/shell-finish.json';

const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const W=.684, D=.455, H=.800, PI=Math.PI;

function stationGeometry(T,pos,index,uv,colors) {
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(index);
  if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  if(colors)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();return g;
}
function rounded(w,d,r,n=7){
  const corners=[[w/2-r,d/2-r],[-w/2+r,d/2-r],[-w/2+r,-d/2+r],[w/2-r,-d/2+r]],a=[];
  corners.forEach(([x,z],j)=>{for(let i=0;i<=n;i++){const t=(j+i/n)*PI/2;a.push([x+r*Math.cos(t),z+r*Math.sin(t)]);}});return a;
}
function roundedDeck(T,id){
  const p=[],idx=[],uv=[];const N=32,rows=[[-.027,.006],[-.026,.003],[-.024,.001],[-.021,0],[-.017,0],[-.015,.00075],[-.013,0],[-.008,0],[-.004,.0014],[-.0014,.004],[0,.008]],groups=[];
  const v=(x,y,z,tx=0,ty=0)=>{p.push(x,y,z);uv.push(tx,ty);return p.length/3-1;};
  let prev;
  for(const [y,b] of rows){const r=rounded(W-2*b,D-2*b,.034-b).map(([x,z])=>v(x,y,z));if(prev)for(let j=0;j<N;j++){const k=(j+1)%N;idx.push(prev[j],r[j],r[k],prev[j],r[k],prev[k]);}prev=r;}
  groups.push([0,idx.length,1]);
  const cap=(y,b,upper)=>{
    const start=idx.length;const atlas=(x,z)=>[(id%6*168+5.5+(x/W+.5)*155)/1024,1-(Math.floor(id/6)*120+5.5+(z/D+.5)*101)/640];
    const ring=rounded(W-2*b,D-2*b,.034-b).map(([x,z])=>v(x,y,z,...atlas(x,z)));const c=v(0,y,0,...atlas(0,0));
    for(let j=0;j<N;j++){const k=(j+1)%N;upper?idx.push(c,ring[k],ring[j]):idx.push(c,ring[j],ring[k]);}groups.push([start,idx.length-start,upper?0:2]);
  };
  cap(0,.008,true);cap(-.027,.006,false);const g=stationGeometry(T,p,idx,uv);groups.forEach(q=>g.addGroup(...q));return g;
}
function drawer(T){
  // Stamped tapered tray: rim, four walls, internal floor and fully closed external bottom.
  // The rim has a shallow lowered lip on its pupil side, rather than a featureless cuboid.
  const p=[],idx=[],rings=[];let N;
  function ring(w,d,r,ht){const out=rounded(w,d,r).map(([x,z])=>{p.push(x,typeof ht==='function'?ht(x,z):ht,z);return p.length/3-1;});N=out.length;rings.push(out);return out;}
  const a=ring(.512,.314,.018,-.122),b=ring(.532,.336,.026,-.118),c=ring(.540,.346,.028,-.110);
  const lip=(x,z)=>-.031-.031*clamp((z-.115)/.060,0,1)*clamp((.262-Math.abs(x))/.035,0,1);
  const d=ring(.568,.364,.021,(x,z)=>lip(x,z)-.004),e=ring(.569,.366,.022,lip),f=ring(.559,.357,.020,lip),h=ring(.522,.331,.022,-.109),i=ring(.511,.318,.020,-.112);
  for(let k=0;k<rings.length-1;k++){const l=rings[k],r=rings[k+1];for(let j=0;j<N;j++){const n=(j+1)%N;idx.push(l[j],r[j],r[n],l[j],r[n],l[n]);}}
  for(const [ring,y,top] of [[a,-.122,false],[i,-.112,true]]){const c=p.length/3;p.push(0,y,0);for(let j=0;j<N;j++){const n=(j+1)%N;top?idx.push(c,ring[n],ring[j]):idx.push(c,ring[j],ring[n]);}}
  const g=stationGeometry(T,p,idx);const visible=5*N*6;g.addGroup(0,visible,0);g.addGroup(visible,idx.length-visible,1);return g;
}
function helpers(T){
  const V=(x,y,z)=>new T.Vector3(x,y,z),arr=v=>V(...v);
  const fuse=geos=>{const list=geos.map(x=>{const a=x.index?x.toNonIndexed():x.clone();for(const k of Object.keys(a.attributes))if(k!=='position'&&k!=='normal')a.deleteAttribute(k);return a;});const all=mergeGeometries(list,false);list.forEach(x=>x.dispose());geos.forEach(x=>x.dispose());return all;};
  const box=(w,h,d,x,y,z,r=.002)=>new RoundedBoxGeometry(w,h,d,1,Math.min(r,w*.42,h*.42,d*.42)).translate(x,y,z);
  const cyl=(a,b,r,rr=r,segments=12)=>{const A=arr(a),B=arr(b),v=B.clone().sub(A),g=new T.CylinderGeometry(rr,r,v.length(),segments,1,false);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),v.normalize()));return g.translate(...A.lerp(B,.5).toArray());};
  const ell=(x,y,z,sx,sy,sz)=>new T.SphereGeometry(1,12,6).scale(sx,sy,sz).translate(x,y,z);
  // Sample the radii, not the long straight runs. Transport orthonormal rings
  // across real bends and cap both ends; this avoids tens of thousands of no-op triangles.
  const cp=(start,steps,r)=>{let cur=arr(start);const pts=[cur],tans=[V(0,0,0)],p=[],idx=[],rad=14;
    for(const s of steps){const line=s.length===3,B=arr(line?s:s.slice(3)),K=line?null:arr(s.slice(0,3)),curve=line?new T.LineCurve3(cur,B):new T.QuadraticBezierCurve3(cur,K,B),steps=line?1:9;
      tans.at(-1).add(curve.getTangent(0));for(let j=1;j<=steps;j++){pts.push(curve.getPoint(j/steps));tans.push(curve.getTangent(j/steps));}cur=B;
    }
    let n=Math.abs(tans[0].clone().normalize().x)<.92?V(1,0,0):V(0,0,1);
    for(let i=0;i<pts.length;i++){const t=tans[i].normalize();n=n.clone().addScaledVector(t,-n.dot(t)).normalize();const b=t.clone().cross(n);
      for(let j=0;j<rad;j++){const a=j*2*PI/rad,l=pts[i].clone().addScaledVector(n,r*Math.cos(a)).addScaledVector(b,r*Math.sin(a));p.push(...l.toArray());}
      if(i)for(let j=0;j<rad;j++){const k=(j+1)%rad,a=(i-1)*rad+j,b=(i-1)*rad+k;idx.push(a,b,a+rad,b,b+rad,a+rad);}
    }
    for(const [i,front] of [[0,false],[pts.length-1,true]]){const center=p.length/3;p.push(...pts[i].toArray());for(let j=0;j<rad;j++){const x=i*rad+j,y=i*rad+(j+1)%rad;front?idx.push(center,x,y):idx.push(center,y,x);}}
    return stationGeometry(T,p,idx);};
  return {V,fuse,box,cyl,ell,cp};
}
function deskHardware(T,h){
  const {fuse,box,cyl,ell,cp}=h,steel=[],pads=[],fix=[],mount=[];let x;
  for(const sign of [-1,1]){
    x=sign*.305;
    steel.push(cp([x,.018,.183],[[x,.018,-.132],[x,.018,-.205,x,.094,-.205],[x,.669,-.206],[x,.762,-.206,x,.765,-.114],[x,.765,.164]],.015));
    // Separate anti-slip heel and unobtrusive caps visible from underneath.
    pads.push(cyl([x,.018,.180],[x,.018,.190],.0157),box(.026,.007,.036,x,.0042,.166,.003),box(.024,.008,.033,x,.0045,-.125,.003));
    fix.push(cyl([x,.763,.161],[x,.763,.166],.013));
    // Adjustment stations on the lower riser; small, flush, not painted-on long stripes.
    for(const y of [.144,.165,.186,.207]){
      const s=sign*.0144;pads.push(cyl([x+s*.92,y,-.206],[x+s*1.025,y,-.206],.0026,.0024,8));
    }
    const s=sign*.015;fix.push(cyl([x+s*.94,.231,-.206],[x+s*1.07,.231,-.206],.0045,.0042,10));
    for(const z of [-.110,.115]){mount.push(box(.064,.004,.041,x-sign*.012,-.0295,z,.0015));fix.push(cyl([x-sign*.025,.767,z],[x-sign*.025,.770,z],.005, .005,10));}
  }
  steel.push(cyl([-.305,.559,-.206],[.305,.559,-.206],.0145));
  return {steel:fuse(steel),pads:fuse(pads),fix:fuse(fix),mount:fuse(mount)};
}

// Shell development: arc from waterfall lip to shallow bucket, narrow flexible
// waist, wraparound lumbar zone, then the wide recessed carrying handle.
// s, centre height, centre depth, half breadth. Typically measured over 27 chairs.
const knots=[
 [0,.463,-.464,.167],[.004,.465,-.461,.184],[.014,.470,-.453,.202],[.032,.475,-.436,.215],
 [.075,.480,-.393,.220],[.145,.479,-.323,.221],[.225,.473,-.243,.218],[.296,.466,-.172,.209],
 [.353,.467,-.115,.188],[.389,.473,-.080,.166],[.418,.485,-.055,.151],[.438,.502,-.043,.143],
 [.460,.520,-.039,.148],[.480,.540,-.040,.159],[.520,.580,-.045,.181],[.555,.615,-.051,.201],
 [.582,.642,-.055,.211],[.620,.680,-.053,.216],[.667,.727,-.044,.216],[.720,.780,-.031,.214],
 [.760,.820,-.018,.212],[.790,.850,-.005,.210],[.807,.867,.0015,.206],[.820,.880,.0058,.196],
 [.826,.886,.008,.185],[.830,.890,.009,.165]];
function profile(s,j){
  if(s<=0)return knots[0][j];if(s>=.83)return knots.at(-1)[j];let k=0;while(knots[k+1][0]<s)k++;
  const a=knots[k],b=knots[k+1],L=b[0]-a[0],t=(s-a[0])/L;
  const derivative=i=>{if(i===0||i===knots.length-1)return (b[j]-a[j])/L;const p=knots[i-1],c=knots[i],n=knots[i+1],l=(c[j]-p[j])/(c[0]-p[0]),r=(n[j]-c[j])/(n[0]-c[0]);return r*l>0?2*r*l/(l+r):0;};
  return (2*t**3-3*t*t+1)*a[j]+(t**3-2*t*t+t)*L*derivative(k)+(-2*t**3+3*t*t)*b[j]+(t**3-t*t)*L*derivative(k+1);
}
function shellPoint(T,x,s){
  const y=profile(s,1),z=profile(s,2),w=profile(s,3),u=x/w;
  const bow=.004+.052*clamp((s-.39)/.28,0,1),cup=.010*(1-clamp((s-.33)/.18,0,1));
  const lip=.0035*Math.exp(-(((s-.814)/.052)**2));
  return new T.Vector3(x,y+cup*u*u+lip*(u*u-.30),z-bow*u*u);
}
function shellFrame(T,x,s){
  const du=shellPoint(T,x+.0003,s).sub(shellPoint(T,x-.0003,s)),ds=shellPoint(T,x,Math.min(.83,s+.00025)).sub(shellPoint(T,x,Math.max(0,s-.00025)));
  return ds.cross(du).normalize(); // points up on seat, toward pupil on upright back.
}
function observedFinish(p){
  const {width:w,height:h,gain}=shellFinish;
  const u=clamp((p.x/.45+.5)*w-.5,0,w-1),v=clamp((p.z+.464+p.y-.46)/.925*h-.5,0,h-1),j=Math.floor(u),k=Math.floor(v),x=u-j,y=v-k;
  const at=(a,b)=>gain[Math.min(h-1,b)*w+Math.min(w-1,a)]/255;
  return (1-y)*((1-x)*at(j,k)+x*at(j+1,k))+y*((1-x)*at(j,k+1)+x*at(j+1,k+1));
}
function chairShell(T){
  const s0=.7758,hh=.0165,hw=.0495,hr=.012,lo=s0-hh,hi=s0+hh;
  let svals=[...knots.map(k=>k[0]),lo,hi,s0-hh+hr,s0+hh-hr];for(let i=1;i<23;i++)svals.push(.83*i/23);for(let i=0;i<=8;i++)svals.push(lo+hr*(1-Math.cos(i*PI/16)),hi-hr*(1-Math.cos(i*PI/16)));
  svals=[...new Set(svals.map(s=>Number(s.toFixed(7))))].sort((a,b)=>a-b);
  const nx=20,rows=svals.length,n=(nx+1)*rows,pos=[],col=[],index=[],P=[],N=[];
  function cut(s){const d=Math.abs(s-s0);if(d>=hh-1e-7)return hw-hr;if(d<=hh-hr)return hw;return hw-hr+Math.sqrt(Math.max(0,hr*hr-(d-(hh-hr))**2));}
  for(const s of svals){const half=profile(s,3),a=cut(s);for(let j=0;j<=nx;j++){
    const x=j<=7?-half+(half-a)*j/7:j<13?-a+2*a*(j-7)/6:a+(half-a)*(j-13)/7;
    P.push(shellPoint(T,x,s));N.push(shellFrame(T,x,s));
  }}
  for(const side of [1,-1])for(let i=0;i<n;i++){
    const f=side===1?.0051:-.0052;const p=P[i].clone().addScaledVector(N[i],f);pos.push(p.x,p.y,p.z);
    // The broad finish profile was sampled from 28 visible chairs, never from a camera image.
    const value=observedFinish(p)*(side===1?1:.82);col.push(value,value,side===1?value:value*.978);
  }
  const faces=[];for(let i=0;i<rows-1;i++)for(let j=0;j<nx;j++){
    if(svals[i]>=lo-1e-6&&svals[i+1]<=hi+1e-6&&j>=7&&j<13)continue;
    const a=i*(nx+1)+j,b=a+1,d=a+nx+1,c=d+1;faces.push([a,d,c],[a,c,b]);
  }
  // A regular interior grid preserves the ergonomic double curvature around the
  // literal hole. Every boundary edge receives a wall; there are no alpha masks.
  const edges=new Map();function toggle(a,b){const k=Math.min(a,b)*n+Math.max(a,b);if(edges.has(k))edges.delete(k);else edges.set(k,[a,b]);}
  for(const [a,b,c] of faces){index.push(a,b,c,c+n,b+n,a+n);toggle(a,b);toggle(b,c);toggle(c,a);}
  const out=new Map(),rim=new Map();
  for(const [a,b] of edges.values()){
    const edge=P[b].clone().sub(P[a]).normalize(),nn=N[a].clone().add(N[b]).normalize();const lateral=edge.cross(nn).normalize();
    for(const v of [a,b]){if(!out.has(v))out.set(v,new T.Vector3());out.get(v).add(lateral);}
  }
  for(const [v,lateral] of out){rim.set(v,pos.length/3);const p=P[v].clone().addScaledVector(lateral.normalize(),.0017);pos.push(...p.toArray());const grip=Math.abs(p.x)<.055&&p.y>.797&&p.y<.858;const k=grip?.58:.93;col.push(k,k,k*.98);}
  for(const [a,b] of edges.values()){
    const i=rim.get(a),j=rim.get(b);index.push(b,a,i,b,i,j,j,i,a+n,j,a+n,b+n);
  }
  // Interior chart samples in the open slot have no faces. Do not ship those
  // unused vertices with zero normals in a glTF POSITION/NORMAL accessor.
  const used=new Set(index),map=new Map(),packed=[],cpacked=[];
  for(let i=0;i<pos.length/3;i++)if(used.has(i)){map.set(i,packed.length/3);packed.push(pos[3*i],pos[3*i+1],pos[3*i+2]);cpacked.push(col[3*i],col[3*i+1],col[3*i+2]);}
  return stationGeometry(T,packed,index.map(i=>map.get(i)),null,cpacked);
}
function ridge(T){
  // Fine U-press on the back face: the bead is geometry and catches grazing light.
  const p=[],idx=[];for(let i=0;i<=52;i++){const x=(i/52*2-1)*.199;const y=.557+.135*(Math.abs(x)/.199)**2.15;
    for(const [dy,offset] of [[-.007,.0055],[-.004,.0064],[0,.0088],[.004,.0069],[.007,.0056]]){
      const s=y+dy-.06;const v=shellPoint(T,x,s).addScaledVector(shellFrame(T,x,s),-offset);p.push(...v.toArray());
    }if(i)for(let k=0;k<4;k++){const a=(i-1)*5+k,b=a+5;idx.push(a,b,b+1,a,b+1,a+1);}
  }return stationGeometry(T,p,idx);
}
function chairHardware(T,h){
  const {fuse,box,cyl,ell,cp}=h,steel=[],pads=[],under=[];
  for(const [zf,zu] of [[-.446,-.363],[.007,-.082]]){
    steel.push(cp([-.211,.009,zf],[[-.188,.375,zu+(zf-zu)*.13],[-.183,.445,zu,-.116,.447,zu],[.116,.447,zu],[.182,.445,zu,.188,.375,zu+(zf-zu)*.13],[.211,.009,zf]],.0134));
    for(const sign of [-1,1]){
      const e=sign*.211;pads.push(ell(e,.0087,zf,.0139,.0083,.0139),cyl([e,.006,zf],[e-sign*.00045,.015,zf+(zu-zf)*.012],.0137,.0138));
      under.push(box(.048,.006,.056,sign*.138,.449,zu,.002));
      under.push(cyl([sign*.146,.445,zu+.013],[sign*.146,.450,zu+.013],.0052,.0050,10));
    }
  }
  for(const sign of [-1,1])under.push(cyl([sign*.145,.447,-.363],[sign*.145,.445,-.081],.0075));
  const s=.472,x=0,p=shellPoint(T,x,s),nn=shellFrame(T,x,s).multiplyScalar(-1);p.addScaledVector(nn,.0062);
  const grommet=new T.SphereGeometry(1,18,8).scale(.0178,.0115,.0025);grommet.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),nn));grommet.translate(...p.toArray());
  return {steel:fuse(steel),pads:fuse(pads),under:fuse(under),grommet};
}
function jacket(T){
  const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const pbuf=unpack(garmentData.position),pos=Float32Array.from(new Int16Array(pbuf.buffer),v=>v/10000);
  const rgb=unpack(garmentData.srgb),linear=new Float32Array(256);for(let i=0;i<256;i++){const a=i/255;linear[i]=a<.04045?a/12.92:((a+.055)/1.055)**2.4;}
  const colors=Float32Array.from(rgb,v=>linear[v]),ind=new Uint16Array(unpack(garmentData.index).buffer);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('color',new T.BufferAttribute(colors,3));g.setIndex(new T.BufferAttribute(ind,1));g.computeVertexNormals();return g;
}
function addMesh(T,parent,geometry,material,name,inferred=false){const m=new T.Mesh(geometry,material);m.name=name;m.castShadow=true;m.receiveShadow=true;if(inferred)m.userData.inferred=true;parent.add(m);return m;}
function group(T,name,parent){const g=new T.Group();g.name=name;if(parent)parent.add(g);return g;}
function standard(T,name,color,roughness=.54,metalness=0,other={}){const m=new T.MeshStandardMaterial({color,roughness,metalness,...other});m.name=name;return m;}

export async function makeFurniture(T,renderer){
  const root=group(T,'学生桌椅 · 29 张独立桌 / 29 把独立椅');root.userData={source:'Calibrated source SPZ; individually fitted perimeters, upper backs, seat silhouettes and asymmetric placements.',counts:{desks:placement.desks.length,chairs:placement.chairs.length}};
  let tex=null;if(typeof document!=='undefined'){tex=await new T.TextureLoader().loadAsync(laminateURL);tex.colorSpace=T.SRGBColorSpace;tex.name='原点局部：29张层压板采样图集';tex.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()||4);}
  const h=helpers(T),deckM=[standard(T,'台面 · 原点取样层压板',tex?0xf5f7fa:0xe8e5dd,.57,.018,{map:tex}),standard(T,'台边 · 微圆封边',0xe4e0d7,.55),standard(T,'桌板底面 · 亚光灰白',0xdcd8ce,.66)];
  const steel=standard(T,'暖灰烤漆钢管',0x99938b,.39,.34),pads=standard(T,'深灰弹性脚套与调节孔',0x353531,.68,.03),fix=standard(T,'锌镀紧固件',0x858780,.37,.57),pan=standard(T,'暖灰白书斗',0xd8d4c9,.57,.08),mount=standard(T,'压制钢片底板',0x8a867e,.50,.36);
  deckM[2].userData.inferred=true;const hiddenPan=pan.clone();hiddenPan.name='书斗内腔与底面 · 遮挡处补全';hiddenPan.userData.inferred=true;
  const deskH=deskHardware(T,h),tray=drawer(T),trayM=[pan,hiddenPan],chairH=chairHardware(T,h),shell=chairShell(T),uRidge=ridge(T);
  for(let i=0;i<placement.desks.length;i++){
    const d=placement.desks[i],a=group(T,'课桌 / '+d.id,root);a.position.set(d.x,0,d.z);a.rotation.y=d.yaw;a.userData={kind:'student-desk',id:d.id,confidence:d.confidence,fitPoints:d.support,top:d.top,width:d.width,depth:d.depth};
    const stand=group(T,'C弯钢架',a);stand.scale.set(d.width/W,d.top/H,d.depth/D);
    addMesh(T,stand,deskH.steel,steel,'连续折弯侧架和前横撑');addMesh(T,stand,deskH.pads,pads,'管口封帽和防滑垫');addMesh(T,stand,deskH.fix,fix,'高度调节紧固件',true);
    const top=group(T,'微倾台面与下斗',a);top.position.y=d.top;top.scale.set(d.width/W,1,d.depth/D);const co=Math.cos(d.yaw),si=Math.sin(d.yaw),[gx,gz]=d.plane;
    top.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(-(gx*co-gz*si),1,-(gx*si+gz*co)).normalize());
    addMesh(T,top,roundedDeck(T,i),deckM,'圆角高压板 · 封边及底面');addMesh(T,top,tray,trayM,'浅抽斗 · 模塑围壁和闭合内外底');addMesh(T,top,deskH.mount,mount,'书斗下方连接耳',true);
  }
  for(const c of placement.chairs){
    const a=group(T,'学生椅 / '+c.id,root);a.position.set(c.backX,0,c.backZ);a.rotation.y=c.yaw;a.userData={kind:'student-chair',id:c.id,confidence:c.confidence,fitPoints:c.support};
    const sx=c.width/.423,sz=.98+.02*sx,leg=group(T,'四脚焊接底架',a);leg.scale.set(sx,c.seat/.474,sz);
    addMesh(T,leg,chairH.steel,steel,'弯管腿');addMesh(T,leg,chairH.pads,pads,'四个调平脚套');addMesh(T,leg,chairH.under,mount,'椅座底部安装耳与横档',true);
    const body=group(T,'连续模塑椅壳',a);body.scale.set(sx,(c.top-c.seat)/(.890-.474),sz);body.position.y=c.seat-.474*body.scale.y;
    const color=new T.Color(0xe1ad60);const shift=clamp((c.tint[0]-150)/310,-.08,.09);color.multiplyScalar(1+shift);const poly=standard(T,'金黄聚合木色椅壳 / '+c.id,color,.46,.02,{vertexColors:true});
    addMesh(T,body,shell,poly,'双曲椅座与穿孔背板');const bead=standard(T,'椅背压筋 / '+c.id,color.clone().multiplyScalar(.83),.45,.02);addMesh(T,body,uRidge,bead,'背面弧形压筋');addMesh(T,body,chairH.grommet,pads,'腰部椭圆接头');
    if(c.jacket){const cloth=standard(T,'实际黑白外套 · 可见布面色',0xffffff,.94,0,{vertexColors:true});const m=addMesh(T,a,jacket(T),cloth,'搭在椅背的黑白外套 · 多深度封闭曲面');m.userData={kind:'draped-garment',fitPoints:garmentData.support,confidence:'measured silhouette / occluded folds interpolated'};}
  }
  root.updateMatrixWorld(true);return root;
}
