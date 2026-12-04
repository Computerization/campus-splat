/** Two open-ended, through galleries behind the upper courtyard windows.
 * One bay = 3.2 relative units, +z faces the court. Ground-floor finish language
 * is based on the supplied 72 / 74.4 s views (see entry.js). Upper room layout,
 * finishes and privacy glazing are reconstructions, not surveyed classrooms.
 * No facade, rail, room image, light-field proxy, camera callback or light rig.
 */
import sheetURL from '../assets/gallery/sheet-floor.jpg';
import sheetNormalURL from '../assets/gallery/sheet-normal.jpg';
import sheetRoughURL from '../assets/gallery/sheet-roughness.jpg';
import panelURL from '../assets/gallery/mineral-panel.jpg';
import oakURL from '../assets/gallery/oak-veneer.jpg';
import oakNormalURL from '../assets/gallery/oak-normal.jpg';
import paintURL from '../assets/gallery/eggshell.jpg';
import paintNormalURL from '../assets/gallery/eggshell-normal.jpg';

const L=-6.875, R=6.875, FRONT=-.302, BACK=-3.38, WALL=-3.09, REV=-3.364;
const SOFFIT=2.948, ROOF=11.642, LEAF=-3.167, THICK=.045, OPEN_H=2.43;
const LEVELS=[
  {name:'二层',y:4.212,doors:[[-3.77,-2.255,true],[2.035,3.55,false]],
   lightX:[-5.08,-3.05,-1.02,1.01,3.04,5.07],lightZ:-1.77,high:[4.10,5.99,1.96,2.43],board:[-6.51,-4.36],hatchX:-.24},
  {name:'三层',y:7.928,doors:[[-4.46,-3.03,true],[1.11,2.61,false]],
   lightX:[-5.04,-3.01,-.98,1.05,3.08,5.11],lightZ:-1.73,high:[-1.55,.46,2.015,2.43],board:[3.48,5.71],hatchX:4.12}
];
const FULL=[[-6.4+.475,-6.4+2.725],[-3.2+.475,-3.2+2.725],[.475,2.725],[3.2+.475,3.2+2.725]];
const clamp=(a,l=0,h=1)=>Math.max(l,Math.min(h,a));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((p,i)=>p-b[i]);
const norm=a=>{const k=Math.hypot(...a)||1;return a.map(p=>p/k);};
const reverseIf=(a,p)=>p?a.reverse():a;
const E={};

/** @returns {Promise<import('three').Group>} standard, exportable meshes only */
export async function makeGalleries(T,renderer) {
  const root=new T.Group();root.name='廊内 / 二、三层贯通横廊';
  root.userData={section:'two continuous, open-ended galleries; no rooms beyond the inside wall',
    surveyed:false,finishReference:'same-building ground gallery at 74.4 s; upper doors/boards inferred, no signage reproduced',
    sectionX:[L,R],sectionZ:[BACK,FRONT],wallFaceZ:WALL,floors:LEVELS.map(d=>d.y),clearHeight:SOFFIT};
  const loader=new T.TextureLoader();
  const textures=await Promise.all([sheetURL,sheetNormalURL,sheetRoughURL,panelURL,oakURL,oakNormalURL,paintURL,paintNormalURL].map(s=>loader.loadAsync(s)));
  const names=['浅灰同质地材 / 粒面','浅灰同质地材 / 微法线','浅灰同质地材 / 光泽','织理护墙 / 纤维','暖色直纹木皮','透明木漆 / 微法线','蛋壳光滚涂','蛋壳光 / 微法线'];
  const [sheet,sheetN,sheetR,panel,oak,oakN,paint,paintN]=textures;
  textures.forEach((t,i)=>{t.name=names[i];t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()??4);if([0,3,4,6].includes(i))t.colorSpace=T.SRGBColorSpace;});
  const mat=(name,color,roughness,metalness=0,extra={})=>new T.MeshStandardMaterial({name,color,roughness,metalness,vertexColors:true,...extra});
  const floorFinish={map:sheet,normalMap:sheetN,normalScale:new T.Vector2(.69,.69),roughnessMap:sheetR};
  const rolled={map:paint,normalMap:paintN,normalScale:new T.Vector2(.49,.49)};
  const timber={map:oak,normalMap:oakN,normalScale:new T.Vector2(.69,.69)};
  const M={
    sheet:mat('廊地 / 通体浅灰弹性地材',0xffffff,.83,0,floorFinish),border:mat('廊地 / 靠窗灰紫收边',0xb6b0c1,.85,0,floorFinish),
    wall:mat('廊墙 / 暖白滚涂',0xf1eee5,.86,0,rolled),rear:mat('室侧 / 白色滚涂背面和洞返',0xdddcd6,.86,0,rolled),
    ceiling:mat('廊顶 / 细纹石膏板',0xf6f7f3,.88,0,rolled),felt:mat('廊墙 / 灰暖纤维护墙',0xffffff,.95,.002,{map:panel}),
    board:mat('展墙 / 中性纤维板',0xf0efec,.97,0,{map:panel}),paper:mat('无字纸张 / 位置示意',0xe2dece,.97,0,{map:paint}),wood:mat('门扇、套线和木压条 / 清漆木皮',0xffffff,.51,.013,timber),
    edging:mat('木作 / 封边与企口',0xdad2c2,.60,.006,timber),concrete:mat('剖切 / 楼板芯体',0xa8a59b,.96,.012,{map:paint}),
    screed:mat('剖切 / 找平及石膏芯',0xc7c3b7,.94,0,{map:paint}),service:mat('剖切 / 设备夹层',0x8d8e89,.92),
    shadow:mat('收口 / 深灰胶条',0x50534f,.83,.005),base:mat('收口 / 灰褐踢脚和细缝',0x797572,.80,.005),
    metal:mat('门窗五金 / 缎面不锈钢',0xc7cac5,.30,.66,{envMapIntensity:.78}),
    frame:mat('内窗 / 暖灰阳极铝框',0xcacbc4,.45,.29),blind:mat('内窗 / 室侧卷边铝叶',0x9fa69f,.58,.19),
    reflector:mat('嵌灯 / 银白反射杯',0xd4d8d5,.31,.41),
    lens:mat('嵌灯 / 微暖乳白透镜',0xf5ead4,.41,0,{emissive:0xfff0d3,emissiveIntensity:.93}),
    safety:mat('门扇 / 雾面安全玻璃',0x677a77,.30,.015,{opacity:.71,transparent:true,depthWrite:false}),
    lightGlass:mat('内墙高侧窗 / 浅灰安全玻璃',0x596c69,.23,.018,{opacity:.42,transparent:true,depthWrite:false})
  };
  M.safety.userData.interiorGlazing=M.lightGlass.userData.interiorGlazing=true;
  let bins, level=0;
  function stage(parent,name,fn){
    bins=new Map();const group=new T.Group();group.name=name;parent.add(group);fn();
    for(const [m,a] of bins){const g=new T.BufferGeometry();
      for(const [k,buf,n] of [['position',a.p,3],['normal',a.n,3],['color',a.c,3],['uv',a.u,2]])g.setAttribute(k,new T.Float32BufferAttribute(buf,n));
      g.setIndex(a.i);if(m.normalMap)finishTangents(g);g.computeBoundingSphere();const mesh=new T.Mesh(g,m);mesh.name=m.name;
      mesh.castShadow=!m.transparent;mesh.receiveShadow=!m.transparent;group.add(mesh);
    }
  }
  // Export explicit orthonormal tangent frames; some very small chamfers or
  // joined end-grain faces can leave an empty accumulator after UV projection.
  // Such a corner still needs a finite, unit tangent and a legal handedness.
  function finishTangents(g){g.computeTangents();const tb=g.attributes.tangent,nb=g.attributes.normal;
    const n=new T.Vector3(),v=new T.Vector3(),ref=new T.Vector3();
    for(let i=0;i<tb.count;i++){n.fromBufferAttribute(nb,i);v.fromBufferAttribute(tb,i);v.addScaledVector(n,-n.dot(v));
      if(!Number.isFinite(v.lengthSq())||v.lengthSq()<1e-12){ref.set(Math.abs(n.x)<.8?1:0,Math.abs(n.x)<.8?0:1,0);v.crossVectors(ref,n);}
      v.normalize();tb.setXYZW(i,v.x,v.y,v.z,tb.getW(i)<0?-1:1);
    }
  }
  // Static ambient accessibility. Integrating the four real aperture intervals
  // avoids a painted shaft on the back wall. End openings also admit fill. The
  // small-contact terms describe the floor/dado and soffit/wall junctions;
  // directional ray shadows are still received in the live scene.
  function lightAt(x,y,z,n,o){
    const bias=o.tint??1;if(o.cut||z<REV+.004&&n[2]<-.4)return [.90*bias,.90*bias,.89*bias];
    const d=Math.max(0,FRONT-z), spread=.075+.59*d;
    let visible=0;for(const [a,b] of FULL)visible+=(Math.atan((b-x)/spread)-Math.atan((a-x)/spread))/Math.PI;
    const end=.069*Math.exp(-Math.max(0,Math.min(R-x,x-L))/.9);
    let a=.61+.34*visible-.07*clamp(d/2.8)+end;
    if(n[1]>.7&&y<.16)a-=.085*Math.exp(-Math.max(0,z-WALL)/.105);
    if(n[1]<-.7&&y>SOFFIT-.18)a-=.03+.080*Math.exp(-Math.max(0,z-WALL)/.19);
    if(n[2]>.6&&z<WALL+.15)a-=.070*Math.exp(-Math.abs(y)/.11)+.09*Math.exp(-Math.abs(SOFFIT-y)/.24);
    if(z<WALL-.022)a-=.030;
    a=clamp(a*bias,.40,1);return [clamp(a*(.991+.009*d/3.1)),a,clamp(a*(1+.018*(1-d/3.1)))];
  }
  function uvAt(m,[x,y,z],n,o){const [nx,ny,nz]=n.map(Math.abs),flat=ny>=nx&&ny>=nz,xFacing=!flat&&nx>=nz,h=xFacing?z:x;
    if(m===M.wood||m===M.edging){const p=o.seed||0;
      if(o.horiz)return [(xFacing||flat?z:y)/.52+.37*p,(xFacing?y:x)/1.73+.61*p];
      return [h/.61+.43*p,(flat?z:y)/1.87+.63*p];
    }
    const scale=m===M.sheet||m===M.border?.82:m===M.felt||m===M.board?.47:.51;
    return [(flat?x:h)/scale+level*.247,(flat?-z:y)/scale+level*.681];
  }
  // Position, surface normal, texcoord and linear AO together identify vertices.
  // Keep normals hard at arrises and continuous on hardware, without a separate
  // primitive or a draw per jamb, hinge, light or surface patch.
  function face(m,vs,o=E,smooth=null){if(vs.length<3)return;
    const normal=norm(cross(sub(vs[1],vs[0]),sub(vs[2],vs[0])));
    let a=bins.get(m);if(!a){a={p:[],n:[],u:[],c:[],i:[],v:new Map()};bins.set(m,a);}const ids=[];
    for(let j=0;j<vs.length;j++){const p=vs[j],n=smooth?smooth[j]:normal,uv=uvAt(m,p,n,o),c=lightAt(...p,n,o);
      const key=[...p,...n,...uv,...c].map(q=>Math.round(q*1e6)).join(',');let k=a.v.get(key);
      if(k===undefined){k=a.p.length/3;a.v.set(key,k);a.p.push(...p);a.n.push(...n);a.u.push(...uv);a.c.push(...c);}ids.push(k);
    }for(let i=1;i<ids.length-1;i++)a.i.push(ids[0],ids[i],ids[i+1]);
  }
  function zFace(m,l,r,b,t,z,front=true,o=E){face(m,reverseIf([[l,b,z],[r,b,z],[r,t,z],[l,t,z]],!front),o);}
  function yFace(m,l,r,zb,zf,y,up=true,o=E){face(m,reverseIf([[l,y,zf],[r,y,zf],[r,y,zb],[l,y,zb]],!up),o);}
  function xFace(m,x,b,t,zb,zf,right=true,o=E){face(m,reverseIf([[x,b,zf],[x,b,zb],[x,t,zb],[x,t,zf]],!right),o);}
  function edges(m,l,r,b,t,zb,zf,o=E){xFace(m,l,b,t,zb,zf,false,o);xFace(m,r,b,t,zb,zf,true,o);zFace(m,l,r,b,t,zb,false,o);zFace(m,l,r,b,t,zf,true,o);}
  function box(m,l,r,b,t,zb,zf,o=E){if(l>=r||b>=t||zb>=zf)return;edges(m,l,r,b,t,zb,zf,o);yFace(m,l,r,zb,zf,b,false,o);yFace(m,l,r,zb,zf,t,true,o);}
  function eased(m,l,r,b,t,zb,zf,o=E,bev=.002){ // eased both sides, including reverse room-side casing
    const f=Math.min(bev,(r-l)*.14,(t-b)*.14,(zf-zb)*.22);if(!(f>0))return;
    const rect=(z,off)=>[[l+off,b+off,z],[r-off,b+off,z],[r-off,t-off,z],[l+off,t-off,z]];
    const rings=[rect(zb,f),rect(zb+f,0),rect(zf-f,0),rect(zf,f)];
    face(m,[...rings[0]].reverse(),o);face(m,rings[3],o);
    for(let j=0;j<3;j++)for(let i=0;i<4;i++){const k=(i+1)%4;face(m,[rings[j][i],rings[j][k],rings[j+1][k],rings[j+1][i]],o);}
  }
  function trim(m,l,r,b,t,w,zb,zf,bottom=true,o=E){eased(m,l,l+w,b,t,zb,zf,o);eased(m,r-w,r,b,t,zb,zf,o);
    eased(m,l+w,r-w,t-w,t,zb,zf,{...o,horiz:true});if(bottom)eased(m,l+w,r-w,b,b+w,zb,zf,{...o,horiz:true});}
  function sectionX(m,l,r,yz,o=E){ // yz polygon; both cut ends are real material faces
    if(r-l<1e-5)return;const area=yz.reduce((a,p,i)=>{const q=yz[(i+1)%yz.length];return a+p[0]*q[1]-p[1]*q[0];},0);
    const poly=area>0?yz:[...yz].reverse(),left=poly.map(([y,z])=>[l,y,z]),right=poly.map(([y,z])=>[r,y,z]);
    for(let i=0;i<poly.length;i++){const j=(i+1)%poly.length;face(m,[left[i],left[j],right[j],right[i]],o);}
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(poly.map(([y,z])=>new T.Vector2(y,z)),[])){
      const f=[right[a],right[b],right[c]],back=[left[a],left[b],left[c]];if(cross(sub(f[1],f[0]),sub(f[2],f[0]))[0]<0)f.reverse();else back.reverse();face(m,f,o);face(m,back,o);}
  }
  function rod(m,a,b,r,s=r,seg=14,o=E){const d=norm(sub(b,a)),u=norm(cross(d,Math.abs(d[1])<.8?[0,1,0]:[1,0,0])),v=cross(d,u);
    const p=[],q=[],nn=[];const len=Math.hypot(...sub(b,a));
    for(let i=0;i<seg;i++){const theta=2*Math.PI*i/seg,t=u.map((k,j)=>k*Math.cos(theta)+v[j]*Math.sin(theta));
      p.push(a.map((k,j)=>k+r*t[j]));q.push(b.map((k,j)=>k+s*t[j]));nn.push(norm(t.map((k,j)=>k+(r-s)*d[j]/len)));}
    face(m,[...p].reverse(),o);face(m,q,o);for(let i=0;i<seg;i++){const j=(i+1)%seg;face(m,[p[i],p[j],q[j],q[i]],o,[nn[i],nn[j],nn[j],nn[i]]);}
  }
  function cutList(lo,hi,points,maxLen){const all=[lo,...points.filter(x=>x>lo&&x<hi),hi].sort((a,b)=>a-b),out=[lo];
    for(const b of all){const a=out.at(-1);if(b-a<1e-6)continue;const n=Math.ceil((b-a)/maxLen);for(let j=1;j<=n;j++)out.push(j===n?b:a+(b-a)*j/n);}return out;}
  function cells(xs,ys,fn){for(let j=1;j<ys.length;j++)for(let i=1;i<xs.length;i++)fn(xs[i-1],xs[i],ys[j-1],ys[j]);}
  const cut={cut:true};
  function slabEdges(bottom,top,roof=false){const bands=[[bottom,bottom+.016,M.screed],[bottom+.016,top-.29,M.service],[top-.29,top-.055,M.concrete],[top-.055,top-.014,M.screed]];
    for(const [b,t,m] of bands)edges(m,L,R,b,t,BACK,FRONT,cut);
    if(roof){edges(M.concrete,L,R,top-.014,top,BACK,FRONT,cut);yFace(M.concrete,L,R,BACK,FRONT,top,true,cut);}
  }
  function deck(){const xs=cutList(L,R,FULL.flat(),.32),zs=cutList(BACK,FRONT,[WALL,WALL+.055,WALL+.19,-.60,-.475],.31);
    cells(xs,zs,(l,r,zb,zf)=>yFace(zb>=-.475-1e-6?M.border:M.sheet,l,r,zb,zf,0));
    edges(M.screed,L,R,-.014,0,BACK,FRONT,cut);
  }
  const cutR=.076, sq=.096, N=32;
  const point=(x,z,r,h,i)=>{const a=i*Math.PI*2/N;return [x+r*Math.cos(a),h,z+r*Math.sin(a)];};
  function lampRing(m,x,z,outer,yO,inner,yI,square=false){for(let i=0;i<N;i++){
    const radius=j=>square?outer/Math.max(Math.abs(Math.cos(j*Math.PI*2/N)),Math.abs(Math.sin(j*Math.PI*2/N))):outer;
    face(m,[point(x,z,inner,yI,i),point(x,z,radius(i),yO,i),point(x,z,radius(i+1),yO,i+1),point(x,z,inner,yI,i+1)]);
  }}
  function soffit(d){const hx=d.hatchX,hz=-1.26,hh=.255;
    const scores=level?[-5.83,.34]:[-4.27,3.73];
    const xs=cutList(L,R,[...d.lightX.flatMap(x=>[x-sq,x+sq]),hx-hh,hx+hh,...scores.flatMap(x=>[x-.0012,x+.0012])],.41);
    const zs=cutList(BACK,FRONT,[d.lightZ-sq,d.lightZ+sq,hz-hh,hz+hh,WALL,WALL+.14,-.54],.32);
    cells(xs,zs,(l,r,zb,zf)=>{const x=(l+r)/2,z=(zb+zf)/2;
      if(Math.abs(x-hx)<hh&&Math.abs(z-hz)<hh||Math.abs(z-d.lightZ)<sq&&d.lightX.some(cx=>Math.abs(x-cx)<sq))return;
      const score=scores.some(cx=>Math.abs(x-cx)<.0012)&&z>WALL&&z<-.54;
      yFace(M.ceiling,l,r,zb,zf,SOFFIT+(score?.0016:0),false,score?{tint:.78}:E);
      if(score){xFace(M.ceiling,l,SOFFIT,SOFFIT+.0016,zb,zf,true);xFace(M.ceiling,r,SOFFIT,SOFFIT+.0016,zb,zf,false);
        if(Math.abs(zb-WALL)<1e-6)zFace(M.ceiling,l,r,SOFFIT,SOFFIT+.0016,zb);if(Math.abs(zf+.54)<1e-6)zFace(M.ceiling,l,r,SOFFIT,SOFFIT+.0016,zf,false);}
    });
    for(const x of d.lightX)lampRing(M.ceiling,x,d.lightZ,sq,SOFFIT,cutR,SOFFIT,true);
    // Flush access leaf, 3 mm set back from the surrounding gypsum. Its four
    // sides, dark return and slotted catches survive a close reverse-angle view.
    xFace(M.ceiling,hx-hh,SOFFIT,SOFFIT+.010,hz-hh,hz+hh,true);xFace(M.ceiling,hx+hh,SOFFIT,SOFFIT+.010,hz-hh,hz+hh,false);
    zFace(M.ceiling,hx-hh,hx+hh,SOFFIT,SOFFIT+.010,hz-hh);zFace(M.ceiling,hx-hh,hx+hh,SOFFIT,SOFFIT+.010,hz+hh,false);
    box(M.base,hx-hh,hx+hh,SOFFIT+.008,SOFFIT+.013,hz-hh,hz+hh);
    box(M.ceiling,hx-hh+.0038,hx+hh-.0038,SOFFIT+.0027,SOFFIT+.012,hz-hh+.0038,hz+hh-.0038,{tint:.973});
    for(const x of [hx-.162,hx+.162]){rod(M.frame,[x,SOFFIT+.0026,hz+.202],[x,SOFFIT+.0015,hz+.202],.0067,.0064,12);yFace(M.shadow,x-.0028,x+.0028,hz+.2013,hz+.2027,SOFFIT+.00135,false);}
    // The glazing head returns to a shallow, continuously plastered downstand,
    // not into four separate deep boxes. No return crosses the corridor.
    sectionX(M.ceiling,L,R,[[SOFFIT+.001,FRONT],[SOFFIT+.001,-.574],[SOFFIT-.102,-.574],[SOFFIT-.106,-.570],[SOFFIT-.106,FRONT]]);
  }
  function luminaire(x,z){const h=SOFFIT;
    // A closed opaque housing and light-emitting diffuser close the ceiling
    // perforation: direct sun cannot leak through an operating luminaire.
    rod(M.service,[x,h+.016,z],[x,h+.053,z],.060,.065,20,cut);
    lampRing(M.frame,x,z,cutR,h,.074,h-.0027);lampRing(M.frame,x,z,.074,h-.0027,.066,h-.0038);
    lampRing(M.shadow,x,z,.066,h-.0038,.064,h+.0005);lampRing(M.reflector,x,z,.064,h+.0005,.058,h+.014);
    lampRing(M.lens,x,z,.058,h+.014,.051,h+.013);lampRing(M.lens,x,z,.051,h+.013,.025,h+.0106);
    const disk=[];for(let i=0;i<N;i++)disk.push(point(x,z,.025,h+.0106,i));face(M.lens,disk);
  }
  const DADO=1.259;
  function rearWall(d){const [cl,cr,cb,ct]=d.high;
    const holes=[...d.doors.map(([l,r])=>[l,r,0,OPEN_H]),[cl,cr,cb,ct]];
    const seams=(level?[-5.61,-2.07,-.39,3.53,5.19]:[-5.67,-1.48,.16,1.64,4.86,6.35]);
    const xs=cutList(L,R,[...holes.flatMap(q=>q.slice(0,2)),...seams.flatMap(x=>[x-.0009,x+.0009])],.39);
    const ys=cutList(0,SOFFIT,[.045,.115,DADO,cb,ct,OPEN_H,SOFFIT-.13],.35);
    cells(xs,ys,(l,r,b,t)=>{const x=(l+r)/2,y=(b+t)/2;if(holes.some(([l,r,b,t])=>x>l&&x<r&&y>b&&y<t))return;
      const seam=y<DADO&&seams.some(a=>Math.abs(x-a)<.00091);
      zFace(y<DADO?M.felt:M.wall,l,r,b,t,WALL-(seam?.001:0),true,seam?{tint:.73}:E);
      if(seam){xFace(M.felt,l,b,t,WALL-.001,WALL,true);xFace(M.felt,r,b,t,WALL-.001,WALL,false);}
      zFace(M.rear,l,r,b,t,REV,false,cut);
    });
    for(const [l,r,b,t] of holes){xFace(M.rear,l,b,t,REV,WALL);xFace(M.rear,r,b,t,REV,WALL,false);yFace(M.rear,l,r,REV,WALL,t,false);if(b>0)yFace(M.rear,l,r,REV,WALL,b);}
    for(const [x,side] of [[L,false],[R,true]])xFace(M.concrete,x,0,SOFFIT,REV,WALL,side,cut);
    const spans=[[L,d.doors[0][0]-.029],[d.doors[0][1]+.029,d.doors[1][0]-.029],[d.doors[1][1]+.029,R]];
    const profile=[[1.237,WALL-.001],[1.237,WALL+.025],[1.241,WALL+.036],[1.247,WALL+.040],[1.298,WALL+.040],
      [1.301,WALL+.034],[1.305,WALL+.034],[1.308,WALL+.041],[1.349,WALL+.041],[1.357,WALL+.038],[1.365,WALL+.029],[1.365,WALL-.001]];
    for(const [l,r] of spans){
      sectionX(M.base,l,r,[[.001,WALL-.001],[.001,WALL+.010],[.039,WALL+.010],[.045,WALL+.005],[.045,WALL-.001]]);
      box(M.base,l,r,.001,.048,BACK,REV+.0004,cut);
      const pieces=cutList(l,r,level?[-5.83,-1.26,3.88]:[-5.37,-.38,5.13],20);
      for(let i=1;i<pieces.length;i++)sectionX(M.wood,pieces[i-1]+(i>1?.0007:0),pieces[i]-(i<pieces.length-1?.0007:0),profile,{horiz:true,seed:i*.72+level*.36,tint:.952});
    }
    // Felt boards with proud edges, hidden cleats and centre seams. On the
    // lower gallery only, two unprinted paper-stock samples indicate scale;
    // no classroom subject, notice, photograph or lettering is inferred.
    const [bl,br]=d.board,bb=1.405,bt=level?2.185:2.235,mid=(bl+br)/2+.08;
    box(M.base,bl+.046,br-.046,bb+.045,bt-.045,WALL+.001,WALL+.017);
    for(const [a,b] of [[bl,mid-.0017],[mid+.0017,br]])eased(M.board,a,b,bb,bt,WALL+.012,WALL+.030,{tint:level?.98:1},.0034);
    if(!level){for(const [cx,yt,w,h,slant] of [[br-.67,2.010,.213,.296,-.004],[br-.39,1.993,.186,.263,.003]]){
      const z=WALL+.032,rows=[[0,.0014],[.49,.0024],[.84,.0038],[1,.0089]];
      for(let i=1;i<rows.length;i++){const corners=[];for(const [v,off] of [rows[i],rows[i-1]])for(const s of [-1,1])corners.push([cx+w*s/2+v*slant,yt-h*v+s*slant,z+off+.0011*v*s]);
        const p=[corners[0],corners[1],corners[3],corners[2]],q=p.map(([x,y,z])=>[x,y,z-.00055]);face(M.paper,p);face(M.paper,[...q].reverse());
        for(const [j,k] of [[0,1],[1,2],[2,3],[3,0]])face(M.paper,[p[j],q[j],q[k],p[k]]);}
      rod(M.metal,[cx,yt-.013,z+.001],[cx,yt-.013,z+.006],.0055,.0042,12);
    }}
  }
  function hardware(l,r,mirror,h,seed){const latch=mirror?l+.081:r-.081,hinge=mirror?r-.002:l+.002,dir=mirror?1:-1,y=1.045;
    for(const sign of [-1,1]){const skin=sign>0?LEAF:LEAF-THICK,p=(xx,yy,off)=>[xx,yy,skin+sign*off];
      rod(M.shadow,p(latch,y,.0004),p(latch,y,.0022),.031,.031,20);rod(M.metal,p(latch,y,.0022),p(latch,y,.0084),.0305,.0287,24);
      rod(M.metal,p(latch,y,.008),p(latch,y,.044),.0142,.0106,18);
      const path=[p(latch,y,.040),p(latch+.008*dir,y,.049),p(latch+.022*dir,y-.002,.051),p(latch+.103*dir,y-.006,.051),p(latch+.112*dir,y-.006,.047),p(latch+.116*dir,y-.005,.038)];
      for(let i=1;i<path.length;i++)rod(M.metal,path[i-1],path[i],.0091,i===path.length-1?.008:.0091,14);
      rod(M.metal,p(latch,y-.080,.0006),p(latch,y-.080,.0066),.0189,.0176,18);
      eased(M.shadow,latch-.0016,latch+.0016,y-.086,y-.077,skin+sign*.0071-.00035,skin+sign*.0071+.00035,E,.0003);
      for(const xx of [latch-.021,latch+.021])rod(M.frame,p(xx,y,.0076),p(xx,y,.0084),.0016,.0014,8);
    }
    for(const yy of [.226,1.19,h-.22]){const z=LEAF-.043;
      for(const [lo,hi] of [[-.040,-.014],[-.012,.012],[.014,.040]])rod(M.metal,[hinge,yy+lo,z],[hinge,yy+hi,z],.008,.008,14);
      const a=hinge-dir*.030,bb=hinge+dir*.027;
      eased(M.metal,Math.min(a,bb),Math.max(a,bb),yy-.035,yy+.035,z-.0073,z-.0054,{seed},.0006);
    }
  }
  function door([l,r,left],idx){const seed=level*2+idx+.31,o={seed};const w=.066,gap=.0048,leafW=.931;
    const a=left?r-w-gap-leafW:l+w+gap,b=a+leafW,sl=left?l+w:b+gap+.055,sr=left?a-gap-.055:r-w;
    const bottom=.014,top=OPEN_H-w-.0055;
    // Wrap the full cut reveals with shallow outer casings on BOTH faces.
    trim(M.edging,l+.0006,r-.0006,0,OPEN_H-.0006,w,REV+.003,WALL+.004,false,o);
    trim(M.wood,l-.029,r+.029,0,OPEN_H+.026,.060,WALL+.002,WALL+.019,false,o);
    trim(M.wood,l-.021,r+.021,0,OPEN_H+.020,.054,BACK+.0005,REV+.001,false,o);
    const mpL=left?sr:b+gap,mpR=left?a-gap:sl;
    eased(M.wood,mpL,mpR,0,OPEN_H-w,REV+.014,WALL+.005,o);
    trim(M.edging,a-gap,b+gap,.003,top+.006,.013,LEAF-THICK-.0105,LEAF-THICK-.001,false,o);
    const sill=1.013;
    eased(M.wood,sl,sr,.003,.065,REV+.023,WALL+.002,{seed,horiz:true});eased(M.wood,sl,sr,sill-.026,sill+.025,REV+.023,WALL+.002,{seed,horiz:true});
    // Solid lower sidelight panel and a separately fitted upper glass unit.
    eased(M.edging,sl,sr,.059,sill-.024,LEAF-.045,LEAF-.007,o);
    trim(M.edging,sl,sr,sill+.024,OPEN_H-w,.017,LEAF-.064,LEAF-.007,true,o);
    box(M.safety,sl+.012,sr-.012,sill+.035,OPEN_H-w-.012,LEAF-.044,LEAF-.037);
    const xc=left?a+.227:b-.227,zb=LEAF-THICK;
    // The first upper gallery uses the four horizontal lites observed in the
    // downstairs entrance doors. The other storey keeps a single narrow lite.
    // Both faces, the entire leaf edge, every cut return and each bead are 3D.
    const slots=level?[[xc-.077,xc+.077,1.155,1.981]]:
      [[.319,.492],[.839,1.015],[1.354,1.531],[1.881,2.058]].map(([wb,wt])=>[a+(left?.167:.204),b-(left?.204:.167),wb,wt]);
    const skins=(l,r,lo,hi)=>{zFace(M.wood,l,r,lo,hi,LEAF,true,o);zFace(M.wood,l,r,lo,hi,zb,false,{seed:seed+.33});};
    let prior=bottom;
    for(const [wl,wr,wb,wt] of slots){skins(a,b,prior,wb);skins(a,wl,wb,wt);skins(wr,b,wb,wt);prior=wt;
      xFace(M.edging,wl,wb,wt,zb,LEAF,true,o);xFace(M.edging,wr,wb,wt,zb,LEAF,false,o);yFace(M.edging,wl,wr,zb,LEAF,wt,false,o);yFace(M.edging,wl,wr,zb,LEAF,wb,true,o);
      trim(M.wood,wl-.009,wr+.009,wb-.009,wt+.009,.018,LEAF-.011,LEAF+.0055,true,o);
      trim(M.wood,wl-.008,wr+.008,wb-.008,wt+.008,.017,zb-.0045,zb+.013,true,{seed:seed+.33});
      trim(M.shadow,wl+.006,wr-.006,wb+.006,wt-.006,.004,zb+.012,LEAF-.011,true,o);
      box(M.safety,wl+.008,wr-.008,wb+.008,wt-.008,zb+.017,zb+.024);
    }
    skins(a,b,prior,top);for(const [x,side] of [[a,false],[b,true]])xFace(M.edging,x,bottom,top,zb,LEAF,side,o);
    yFace(M.edging,a,b,zb,LEAF,bottom,false,o);yFace(M.edging,a,b,zb,LEAF,top,true,o);
    hardware(a,b,left,top,seed);
  }
  function transom(d){const [l,r,b,t]=d.high,mid=(l+r)/2+(level?-.11:.025),w=.035;
    trim(M.frame,l+.001,r-.001,b+.001,t-.001,w,REV+.016,WALL+.011);
    eased(M.frame,mid-.019,mid+.019,b+w,t-w,REV+.020,WALL+.010);
    for(const [a,c] of [[l+w,mid-.019],[mid+.019,r-w]]){
      trim(M.shadow,a,c,b+w,t-w,.008,-3.241,-3.211);
      box(M.lightGlass,a+.006,c-.006,b+w+.006,t-w-.006,-3.229,-3.222);
      // Classroom-side privacy slats in the reveal, not an opaque view into an
      // invented room. Actual spaces admit light; end-on views see individual
      // rolled edges and the underside, not a printed dark pane.
      for(let y=b+w+.039;y<t-w-.020;y+=.070){const z=-3.307,tilt=level?.0125:.016;
        sectionX(M.blind,a+.003,c-.003,[[y-tilt,z+.038],[y-tilt+.0018,z+.038],[y+.003,z+.004],[y+tilt+.002,z-.036],[y+tilt-.001,z-.038],[y+.0005,z+.003]]);}
    }
    sectionX(M.frame,l-.014,r+.014,[[b-.007,WALL-.014],[b-.007,WALL+.019],[b-.004,WALL+.024],[b+.002,WALL+.024],[b+.007,WALL-.014]]);
  }
  for(const [i,d] of LEVELS.entries()){level=i;const g=new T.Group();g.name=d.name+' / 通长横廊';g.position.y=d.y;
    g.userData={floorTop:d.y,soffit:d.y+SOFFIT,windowSideZ:FRONT,wallFaceZ:WALL,backCutZ:BACK,openEnds:[L,R],doorOpenings:d.doors.map(v=>v.slice(0,2)),layout:'inferred from the ground gallery; the two sheets are unprinted scale indications',doorLiteCount:i?1:4};root.add(g);
    stage(g,'01 / 楼地板、吊顶及通长结构截面',()=>{
      if(i===0){slabEdges(3.435-d.y,0);yFace(M.concrete,L,R,BACK,FRONT,3.435-d.y,false,cut);}
      deck();soffit(d);slabEdges(SOFFIT,(i===0?LEVELS[1].y:ROOF)-d.y,i===1);
    });
    stage(g,'02 / 开洞廊墙、灰色下护墙与木压条',()=>rearWall(d));
    stage(g,'03 / 两樘木门、真实视窗与双面五金',()=>d.doors.forEach(door));
    stage(g,'04 / 高侧窗、室侧百叶及嵌入式筒灯',()=>{transom(d);for(const x of d.lightX)luminaire(x,d.lightZ);});
  }
  return root;
}
