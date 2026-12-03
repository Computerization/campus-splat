import { makeGalleryGlass } from './glazing.js';
import bandURL from '../assets/upper/band-finish.webp';
import redURL from '../assets/upper/powder-finish.webp';

// Relative facade survey, not an absolute metric survey. +z is OUT.
const BAY=3.2, PIER=.950, HALF=6.875, PITCH=3.716, Y0=4.212, TOP=11.642,
      SOFFIT=3.43, JAMB_BACK=-.437, SILL=.045, HEAD=2.798, W=BAY-PIER;
const SHIFTS=[[.069,.046],[.060,.065],[.078,.079],[.042,.063],
              [.060,.045],[.081,.055],[.030,.035],[.023,.068]];
const X1=.249,X2=.751,Y1=.182,Y2=.628;

export async function makeUpper(T,renderer) {
  const model=new T.Group();model.name='上部 · 四跨八樘／横向折板包柱';
  model.userData={source:'第二段实拍：上窗四跨、窗框与后置栏杆。窗后连接同层共享内廊，无逐窗图像。',bayPitch:BAY,storeyPitch:PITCH,sillDatum:Y0,jambDepth:-JAMB_BACK};
  const loader=new T.TextureLoader();
  const [bandMap,redMap,glass]=await Promise.all([loader.loadAsync(bandURL),loader.loadAsync(redURL),makeGalleryGlass(T,renderer)]);
  const aniso=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()??4);
  [bandMap,redMap].forEach((im,i)=>{im.name=['银板实采横纹','红色烤漆微纹'][i];im.colorSpace=T.SRGBColorSpace;im.anisotropy=aniso;im.wrapS=im.wrapT=T.RepeatWrapping;});
  const mat=(name,color,roughness,metalness,extra={})=>Object.assign(new T.MeshStandardMaterial({color,roughness,metalness,vertexColors:true,...extra}),{name});
  const red=mat('覆面 · 莓红烤漆',0xc9235c,.58,.07,{map:redMap,envMapIntensity:.46}),edge=mat('红色钢板转角',0xc42a59,.52,.10),groove=mat('咬口深处 · 暗绛背衬',0x6a1837,.76,.045);
  const band=mat('银灰面板 · 实采横纹',0xcbd7eb,.61,.17,{map:bandMap,envMapIntensity:.55}),lip=mat('银色钣金收边',0xd1daec,.46,.21),bandJoint=mat('银板搭接喉口',0x656775,.73,.12);
  const core=mat('浅灰立面芯体',0xa4a6a6,.89,.013),reveal=mat('窗洞与室内侧粉刷返口',0xcdccc9,.82,.02);
  const alum=mat('外框 · 淡银阳极型材',0xdce1e8,.38,.35,{envMapIntensity:.70}),rail=mat('滑轨压条 · 沙银',0xb8bdc7,.44,.31),end=mat('内扇叠合边 · 暗银',0x9ba9b5,.47,.31);
  const rubber=mat('灰黑 EPDM 胶条',0x34363c,.84,.025),black=mat('排水槽',0x343039,.80,.07),catchM=mat('小锁扣拉手',0xbec3bd,.40,.38);
  const rodsLow=mat('不锈钢护杆 · 下排',0xd6ddd9,.31,.44),rodsHigh=mat('不锈钢护杆 · 天光侧',0xdce7ec,.25,.43);
  // Constant powder coat and anodized finish. Only actual incidence and lighting vary on orbit.
  alum.emissive.set(0x444754);alum.emissiveIntensity=.17;
  rodsHigh.emissive.set(0xabcfd9);rodsHigh.emissiveIntensity=.39;rodsLow.emissive.set(0xc0d9de);rodsLow.emissiveIntensity=.20;

  // Each component family is batched by finish, not one draw per seam or rod.
  let bins,grainOffset=0;
  const cross=(a,b,c)=>{const ax=b[0]-a[0],ay=b[1]-a[1],az=b[2]-a[2],bx=c[0]-a[0],by=c[1]-a[1],bz=c[2]-a[2];const n=[ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx],l=Math.hypot(...n)||1;return n.map(z=>z/l);};
  function face(m,pts,tint=1,uv=null){
    let v=bins.get(m);if(!v){v={p:[],n:[],u:[],c:[],i:[]};bins.set(m,v);}const n=cross(pts[0],pts[1],pts[2]),k=v.p.length/3;
    if(!uv)uv=pts.map(([x,y,z])=>{let u=x,w=y;if(Math.abs(n[0])>.71){u=z;w=y;}else if(Math.abs(n[1])>.71){u=x;w=z;}return m===band?[u/7.8+grainOffset,w/.25+grainOffset*.713]:[u/.59,w/.40];});
    pts.forEach((p,j)=>{v.p.push(...p);v.n.push(...n);v.u.push(...uv[j]);v.c.push(tint,tint,tint);});for(let j=1;j<pts.length-1;j++)v.i.push(k,k+j,k+j+1);
  }
  function stage(name,work){bins=new Map();const g=new T.Group();g.name=name;work();for(const [m,v] of bins){const h=new T.BufferGeometry();h.setAttribute('position',new T.Float32BufferAttribute(v.p,3));h.setAttribute('normal',new T.Float32BufferAttribute(v.n,3));h.setAttribute('uv',new T.Float32BufferAttribute(v.u,2));if(m.vertexColors)h.setAttribute('color',new T.Float32BufferAttribute(v.c,3));h.setIndex(v.i);h.computeBoundingSphere();const o=new T.Mesh(h,m);o.name=m.name;o.castShadow=o.receiveShadow=m!==glass&&m!==rubber&&m!==black;if(m===glass)o.renderOrder=2;g.add(o);}model.add(g);}
  function section(m,axis,start,endv,poly,tint=1,edges=null){
    if(endv<=start)return;
    const area=poly.reduce((acc,p,i)=>{const q=poly[(i+1)%poly.length];return acc+p[0]*q[1]-q[0]*p[1];},0);
    const dir=axis==='x',natural=dir===(area<0),xyz=(s,p)=>dir?[s,p[0],p[1]]:[p[0],s,p[1]];
    for(let i=0;i<poly.length;i++){const j=(i+1)%poly.length,f=[xyz(start,poly[i]),xyz(endv,poly[i]),xyz(endv,poly[j]),xyz(start,poly[j])];face(edges?.[i]||m,natural?f:f.reverse(),tint);}
    for(const tri of T.ShapeUtils.triangulateShape(poly.map(p=>new T.Vector2(p[0],p[1])),[])){const l=tri.map(i=>xyz(start,poly[i])),r=tri.map(i=>xyz(endv,poly[i]));if(cross(...l)[dir?0:1]>0)l.reverse();else r.reverse();face(m,l,tint);face(m,r,tint);}
  }
  function box(m,x0,x1,y0,y1,z0,z1,tint=1){if(x0<x1&&y0<y1&&z0<z1)section(m,'x',x0,x1,[[y0,z0],[y0,z1],[y1,z1],[y1,z0]],tint);}
  function strip(m,axis,a,b,c,w,z0,z1,bev=.002,tint=1){const h=w/2,d=Math.min(bev,h*.76,(z1-z0)*.55);section(m,axis,a,b,[[c-h,z0],[c-h,z1-d],[c-h+d,z1],[c+h-d,z1],[c+h,z1-d],[c+h,z0]],tint);}
  function tube(m,x,z,y0,y1,r,n=10,tint=1){const top=[],bot=[];for(let i=0;i<n;i++){const a=i*2*Math.PI/n;top.push([x+r*Math.cos(a),y1,z+r*Math.sin(a)]);bot.push([x+r*Math.cos(a),y0,z+r*Math.sin(a)]);}for(let i=0;i<n;i++){const j=(i+1)%n;face(m,[bot[i],top[i],top[j],bot[j]],tint);}face(m,top.slice().reverse(),tint);face(m,bot,tint);}
  const bays=[];for(let floor=0;floor<2;floor++)for(let bay=0;bay<4;bay++){const l=-6.4+PIER/2+bay*BAY,r=l+W,base=Y0+floor*PITCH,b=base+SILL,t=base+HEAD;bays.push({floor,bay,l,r,base,b,t,a:t-(t-b)*Y2,d:t-(t-b)*Y1,x1:l+X1*W,x2:l+X2*W});}
  stage('01 / 立面芯体与室内侧窗台 · 各窗通向同一条廊',()=>{
    // Only the outer skin and short jamb returns belong here. The floor, ceiling
    // and far wall are each continuous across four bays in galleries.js.
    box(core,-HALF,HALF,SOFFIT,Y0,-.296,-.045);
    for(let i=0;i<5;i++){const c=(i-2)*BAY;box(core,c-PIER/2,c+PIER/2,Y0,TOP,JAMB_BACK+.012,-.05);box(reveal,c-PIER/2,c+PIER/2,Y0,TOP,JAMB_BACK,JAMB_BACK+.012);}
    for(const {l,r,base,t} of bays){const cap=Math.min(TOP,base+PITCH);box(core,l,r,t,cap,-.373,-.050);
      box(reveal,l,l+.014,base,t,JAMB_BACK,-.088);box(reveal,r-.014,r,base,t,JAMB_BACK,-.088);
      box(reveal,l,r,base+.002,base+SILL,-.441,-.065);box(reveal,l,r,t-.016,t,-.374,-.057);
      // Interior stops and the narrow nosing at the rear of the aluminium sill.
      strip(rail,'x',l+.009,r-.009,base+.044,.012,-.445,-.39,.002);
    }
  });
  stage('02 / 连续包柱 · 咬口、折边和返边',()=>{
    // Observed in the 60.7/61.4s elevations: grooves at 4.396, 4.595,
    // 4.795, ... They stop short of both smooth vertical metal corners.
    const marks=[Y0];for(let y=4.397;y<TOP-.025;y+=.1984)marks.push(y);marks.push(TOP);
    for(let i=0;i<5;i++){const c=(i-2)*BAY,l=c-PIER/2,r=c+PIER/2;box(groove,l+.009,r-.009,Y0,TOP,-.053,-.029);
      section(edge,'y',Y0,TOP,[[l,-.207],[l,-.006],[l+.004,0],[l+.038,0],[l+.041,-.003],[l+.041,-.029],[l+.009,-.029],[l+.009,-.207]],.986);
      section(edge,'y',Y0,TOP,[[r-.041,-.029],[r-.041,-.003],[r-.038,0],[r-.004,0],[r,-.006],[r,-.207],[r-.009,-.207],[r-.009,-.029]],.986);
      for(let j=1;j<marks.length;j++){const a=marks[j-1],b=marks[j],v=.984+.016*Math.sin(i*8.33+j*1.91);
        const p=[[a+.003,-.041],[a+.003,-.027],[a+.009,-.020],[a+.018,-.002],[b-.012,-.0003],[b-.008,-.003],[b-.006,-.016],[b-.006,-.032],[b-.003,-.037]];
        section(red,'x',l+.0385,r-.0385,p,v,{0:groove,1:groove,2:edge,5:groove,6:groove,7:groove,8:groove});
      }box(edge,l,r,TOP-.008,TOP,-.212,-.004);
    }
  });
  function metalCourse(xl,xr,a,b,z,topmost,tint=1,offset=0){grainOffset=offset;
    // A folded hem and an open dark throat, not coplanar dark lines.
    const p=[[a+.001,-.044],[a+.001,z-.012],[a+.004,z-.004],[a+.009,z],[b-.006,z-.0015],[b-.003,z-.005],[b-.001,z-.014],[b-.001,-.044]];
    section(band,'x',xl,xr,p,tint,{0:lip,1:lip,4:lip,5:bandJoint,6:bandJoint});
    if(topmost)section(lip,'x',xl,xr,[[b-.009,z-.008],[b-.007,z+.005],[b-.004,z+.007],[b,z+.004],[b,-.215],[b-.009,-.215]],.96);
  }
  stage('03 / 通长下檐、逐跨银板和滴水收边',()=>{
    const ys=[SOFFIT,3.627,3.819,3.934,4.023,4.101,4.162,Y0];box(bandJoint,-HALF,HALF,SOFFIT,Y0,-.049,.031);
    for(let n=1;n<ys.length;n++){const cuts=n%3===0?[-HALF,-2.96,1.79,HALF]:n%3===1?[-HALF,-4.47,-.22,4.24,HALF]:[-HALF,-3.54,.81,5.11,HALF];for(let k=1;k<cuts.length;k++)metalCourse(cuts[k-1]+(k>1?.0018:0),cuts[k]-(k<cuts.length-1?.0018:0),ys[n-1],ys[n],n<=2?.108:n===3?.102:.096-(n-4)*.006,n===ys.length-1,.99+.012*Math.sin(k*7+n),.04*n+.13*k);}
    // Underflashing closes the independent entry head. The top sill rises
    // behind the red datum and drains back out over the outward-rolled lip.
    section(lip,'x',-HALF,HALF,[[SOFFIT,-.205],[SOFFIT,.111],[SOFFIT+.007,.115],[SOFFIT+.014,.109],[SOFFIT+.014,-.205]],.91);
    section(lip,'x',-HALF,HALF,[[Y0-.006,-.255],[Y0-.006,.082],[Y0,.084],[Y0+.009,.059],[Y0+.035,-.208],[Y0+.035,-.255]],.97);
    for(const {l,r,t,base,bay,floor} of bays){const top=Math.min(TOP,base+PITCH),a=t+.002;box(bandJoint,l-.010,r+.010,t,top,-.051,.001);
      const levels=[a,a+.202,a+.399,a+.593,a+.788,top];for(let j=1;j<levels.length;j++)metalCourse(l-.012,r+.012,levels[j-1],levels[j],.020,j===levels.length-1,.99+.012*Math.sin(bay+floor*4+j*1.91),bay*.51+j*.104+floor*.37);
      section(lip,'x',l-.012,r+.012,[[t-.008,-.245],[t-.008,.016],[t-.003,.023],[t+.008,.023],[t+.012,-.245]],.93);
    }strip(lip,'y',Y0+.003,Y0+.18,6.795,.011,.0005,.0145,.001);
  });
  function rim(axis,lo,hi,c,w,z0=-.185,z1=-.134,metal=alum){strip(metal,axis,lo,hi,c,w,z0,z1,.003);for(const s of [-1,1])strip(rubber,axis,lo,hi,c+s*(w/2+.0019),.0047,Math.max(z0,z1-.034),z1-.014,.0009);}
  function frames({l,r,b,t,a,d,x1,x2,bay,floor}){const sh=SHIFTS[bay+4*floor];
    rim('y',b,t,l+.016,.034);rim('y',b,t,r-.016,.034);rim('x',l,r,b+.018,.035,-.177,-.141);rim('x',l,r,t-.017,.033,-.181,-.143);
    for(const [y,w] of [[a,.062],[d,.055]]){rim('x',l+.002,r-.002,y,w,-.156,-.116);strip(rail,'x',l+.015,r-.015,y+w*.49,.008,-.194,-.111,.001);for(const z of [-.160,-.183])strip(rail,'x',l+.02,r-.02,y+(y===a?.032:-.027),.004,z-.003,z+.002,.0007,.94);}
    for(const c of [x1,x2]){rim('y',b+.03,a-.027,c,.042);rim('y',d+.022,t-.022,c,.039);rim('y',a+.017,d-.016,c,.040,-.174,-.133);}
    // Two sliding side leaves on the rear guide track. The outer slit,
    // overlap behind the fixed centre light, and slender catches are spatial.
    for(const [u,v,sign] of [[l+sh[0]*W,x1+sh[0]*W,1],[x2-sh[1]*W,r-sh[1]*W,-1]]){const inner=sign>0?v:u,outer=sign>0?u:v;
      rim('y',a+.027,d-.026,outer,.039,-.255,-.184,alum);rim('y',a+.031,d-.030,inner,.021,-.227,-.203,end);
      for(const y of [a+.035,d-.033])strip(rail,'x',u-.016,v+.016,y,.023,-.248,-.188,.0023);
      const yc=(a+d)/2+.0405,xc=inner-sign*.013;strip(catchM,'y',yc-.042,yc+.042,xc,.021,-.205,-.183,.003,.92);strip(catchM,'y',yc-.027,yc+.018,xc-sign*.008,.014,-.188,-.168,.003);
    }for(const fx of [.14,.66])box(black,l+W*fx-.018,l+W*fx+.018,b+.010,b+.0145,-.140,-.138);
  }
  stage('04 / 多腔主框、压条、独立胶条和推拉扇',()=>bays.forEach(frames));
  stage('05 / 后置不锈钢护栏 · 细杆、立柱和托座',()=>{
    for(const {l,r,base,bay,floor} of bays){const m=floor?rodsHigh:rodsLow,z=-.396,bt=base+.033,high=base+.955;
      // Return the slender top tie to its posts; it remains legible from inside the corridor.
      strip(rail,'x',l+.020,r-.020,high+.005,.012,z-.016,z+.008,.002,.95);strip(rail,'x',l+.038,r-.038,bt+.021,.026,z-.022,z+.012,.003,.91);
      for(let k=0;k<18;k++){const x=l+.058+(W-.116)*k/17,post=k===0||k===8||k===17;tube(m,x,z,bt,high,post?.0175:.0072,post?12:8,.96+.035*Math.sin(k*1.17+bay));if(post){tube(rail,x,z,bt-.003,bt+.032,.029,10,.96);tube(m,x,z,high-.014,high+.011,.0185,10);}}
    }
  });
  stage('06 / 独立透明玻璃 · 固定片与分轨侧扇',()=>{
    const pane=(xl,xr,yl,yr,z)=>face(glass,[[xl,yl,z],[xr,yl,z],[xr,yr,z],[xl,yr,z]]);
    for(const {l,r,b,t,a,d,x1,x2,bay,floor} of bays){for(const [xl,xr] of [[l+.017,x1],[x1,x2],[x2,r-.017]]){pane(xl,xr,b+.015,a,-.197);pane(xl,xr,d,t-.015,-.197);}pane(x1,x2,a+.014,d-.014,-.179);const s=SHIFTS[bay+floor*4];pane(l+W*s[0],x1+W*s[0],a+.028,d-.026,-.226);pane(x2-W*s[1],r-W*s[1],a+.028,d-.026,-.226);}
  });
  return model;
}
