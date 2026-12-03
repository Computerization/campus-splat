// Freestanding teaching station and position-identified personal / teaching objects.
// Coordinates are the native Y-up scan frame, *not* an asserted architectural survey.
// The UV images are small object material samples: none includes a room view.
import fitted from '../assets/props/fit.json';
import seats from '../assets/furniture/layout.json';
import fasciaURL from '../assets/props/fascia.jpg';
import woodURL from '../assets/props/veneer.jpg';
import screenURL from '../assets/props/display.jpg';
import keysURL from '../assets/props/keybed.jpg';
import yellowURL from '../assets/props/yellow-pack.jpg';
import caseURL from '../assets/props/corner-case.jpg';
import sheetURL from '../assets/props/lectern-sheet.jpg';
import packetURL from '../assets/props/clear-packet.jpg';
import drinkURL from '../assets/props/drink-label.jpg';
import amberURL from '../assets/props/amber-label.jpg';
import floorLabelURL from '../assets/props/floor-label.jpg';
import rearBagURL from '../assets/props/backpack-rear.jpg';
import midBagURL from '../assets/props/trolley-mid.jpg';
import doorBagURL from '../assets/props/trolley-door.jpg';
import deskBagURL from '../assets/props/backpack-desk.jpg';

const bagImages={'backpack-rear':rearBagURL,'trolley-mid':midBagURL,'trolley-door':doorBagURL,'backpack-desk':deskBagURL};
const PI=Math.PI, TAU=2*PI;

export async function makeProps(T, renderer) {
  const group=new T.Group(); group.name='讲台与独立小物 · 实测复原';
  const V=(a)=>new T.Vector3(...a), inventory=[];
  const mats=new Map();
  function std(name,color,roughness=.7,metalness=0,extra={}) {
    if (mats.has(name)) return mats.get(name);
    const m=new T.MeshStandardMaterial({color,roughness,metalness,...extra});m.name=name;mats.set(name,m);return m;
  }
  const tUrls={fascia:fasciaURL,veneer:woodURL,display:screenURL,keybed:keysURL,yellowPack:yellowURL,cornerCase:caseURL,paper:sheetURL,packet:packetURL,drinkLabel:drinkURL,amberLabel:amberURL,floorLabel:floorLabelURL,...bagImages};
  const loader=new T.TextureLoader(),maps=Object.fromEntries(await Promise.all(Object.entries(tUrls).map(async ([k,url])=>{
    const tx=await loader.loadAsync(url);tx.name='物件实测 / '+k;tx.colorSpace=T.SRGBColorSpace;tx.anisotropy=Math.min(6,renderer?.capabilities?.getMaxAnisotropy?.()||1);return [k,tx];
  })));
  const photo=(id,name,roughness=.7,metalness=0,extra={})=>std(name,0xffffff,roughness,metalness,{map:maps[id],...extra});
  const dark=std('炭黑软胶',0x232327,.82), black=std('近黑胶边',0x171719,.66),silver=std('消光银铝',0xa6a4a6,.38,.44), walnut=std('讲台木板断面',0x78543e,.75), paper=std('纸张叠边',0xe0dfdb,.91),ivory=std('米白覆面',0xd6d1c7,.71), olive=std('挂篮鼠尾草绿',0x859180,.66);
  const wood=photo('veneer','讲台实测胡桃木面',.75),faceInk=photo('fascia','讲台实测标识面（不补写文字）',.70);
  const deskMap=new Map(seats.desks.map(d=>[d.id,d]));
  const top=(id,x,z)=>{const d=deskMap.get(id);return d.top+d.plane[0]*(x-d.x)+d.plane[1]*(z-d.z);};
  function sub(p,n) {const g=new T.Group();g.name=n;p.add(g);return g;}
  function item(id,name,evidence,uncertain='') {const g=sub(group,name);g.userData={id,classification:'measured-prop',source:'canonical source Gaussian samples',evidence,...(uncertain?{inferenceNotes:uncertain}:{})};inventory.push({id,name,...(uncertain?{inferenceNotes:uncertain}:{})});return g;}
  function mesh(p,n,geo,mat,at=[0,0,0]) {const m=new T.Mesh(geo,mat);m.name=n;m.position.set(...at);m.receiveShadow=true;m.castShadow=true;p.add(m);return m;}
  function inferred(obj,reason) {obj.userData.inferred=true;obj.userData.inferenceReason=reason;return obj;}
  function box(p,n,at,w,h,d,m) {return mesh(p,n,new T.BoxGeometry(w,h,d),m,at);}
  function ball(p,n,at,rx,ry,rz,m) {const o=mesh(p,n,new T.SphereGeometry(1,18,12),m,at);o.scale.set(rx,ry,rz);return o;}
  function tube(p,n,a,b,r0,r1,m,seg=12) {const v=V(b).sub(V(a));const len=v.length();const o=mesh(p,n,new T.CylinderGeometry(r1,r0,len,seg),m,V(a).lerp(V(b),.5).toArray());o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.divideScalar(len));return o;}
  function line(p,n,path,r,m) {const c=new T.CatmullRomCurve3(path.map(V));return mesh(p,n,new T.TubeGeometry(c,Math.max(8,path.length*3),r,8,false),m);}
  function dataGeo(pos,uv,idx) {const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;}
  function basis(p,at,right,up) {p.position.set(...at);const x=V(right).normalize(),y=V(up).normalize(),z=new T.Vector3().crossVectors(x,y).normalize();y.crossVectors(z,x).normalize();p.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));return p;}
  // Rounded plan with physical sides and separately UV-mapped upper face. y=0 at support.
  function slab(p,n,w,d,h,r,side,face=side,y0=0) {
    r=Math.max(.00005,Math.min(w*.499,d*.499,r));const perimeter=[];
    for (let k=0;k<4;k++) {const cx=[1,-1,-1,1][k]*(w*.5-r),cz=[1,1,-1,-1][k]*(d*.5-r);for(let j=0;j<=5;j++){const a=(k+j/5)*PI*.5;perimeter.push([cx+r*Math.cos(a),cz+r*Math.sin(a)]);}}
    const verts=[],uv=[],ix=[];const N=perimeter.length;function pt(x,y,z,u,v){verts.push(x,y,z);uv.push(u,v);return verts.length/3-1;}
    for (let i=0;i<N;i++) {const [x,z]=perimeter[i],[xx,zz]=perimeter[(i+1)%N];const a=pt(x,y0,z,i/N,0);pt(x,y0+h,z,i/N,1);pt(xx,y0+h,zz,(i+1)/N,1);pt(xx,y0,zz,(i+1)/N,0);ix.push(a,a+1,a+2,a,a+2,a+3);}
    const b=pt(0,y0,0,.5,.5);for(const [x,z] of perimeter)pt(x,y0,z,x/w+.5,.5-z/d);for(let i=0;i<N;i++)ix.push(b,b+1+i,b+1+(i+1)%N);
    const start=ix.length,t=pt(0,y0+h,0,.5,.5);for(const [x,z] of perimeter)pt(x,y0+h,z,x/w+.5,.5-z/d);for(let i=0;i<N;i++)ix.push(t,t+1+(i+1)%N,t+1+i);
    const g=dataGeo(verts,uv,ix);g.addGroup(0,start,0);g.addGroup(start,ix.length-start,1);return mesh(p,n,g,[side,face]);
  }
  // Closed variable cross-section solid. Supports ordinary convex sections as well as
  // sections from the 4 measured bags. The seam normals and UVs are independent.
  function sectionSolid(p,n,ss,mat,discloseClosures=false) {
    const N=ss[0].ring.length,K=ss.length,v=[],u=[],ii=[];const y0=ss[0].y,y1=ss[K-1].y;
    for(let j=0;j<K;j++)for(let i=0;i<=N;i++){const [x,z]=ss[j].ring[i%N];v.push(x,ss[j].y,z);u.push(i/N,(ss[j].y-y0)/(y1-y0));}
    for(let j=0;j<K-1;j++)for(let i=0;i<N;i++){const a=j*(N+1)+i,b=a+N+1;ii.push(a,b,b+1,a,b+1,a+1);}
    const sideIndices=ii.length,sideVertices=v.length/3;
    for(const j of [0,K-1]){const r=ss[j].ring, cx=r.reduce((s,q)=>s+q[0],0)/N,cz=r.reduce((s,q)=>s+q[1],0)/N;const off=v.length/3;v.push(cx,ss[j].y,cz);u.push(.5,j?1:0);for(let i=0;i<N;i++){v.push(r[i][0],ss[j].y,r[i][1]);u.push(i/N,j?1:0);}for(let i=0;i<N;i++){const a=off+1+i,b=off+1+(i+1)%N;ii.push(off,...(j?[b,a]:[a,b]));}}
    if(discloseClosures){const cc=dataGeo(v.slice(3*sideVertices),u.slice(2*sideVertices),ii.slice(sideIndices).map(i=>i-sideVertices));inferred(mesh(p,'袋底与上沿隐蔽封口',cc,mat),'Bottom and top closures are interpolated between the last measured fabric sections.');}
    const g=discloseClosures?dataGeo(v.slice(0,3*sideVertices),u.slice(0,2*sideVertices),ii.slice(0,sideIndices)):dataGeo(v,u,ii),norm=g.attributes.normal;for(let j=0;j<K;j++){const k=j*(N+1),l=k+N;const nn=new T.Vector3(norm.getX(k)+norm.getX(l),norm.getY(k)+norm.getY(l),norm.getZ(k)+norm.getZ(l)).normalize();norm.setXYZ(k,nn.x,nn.y,nn.z);norm.setXYZ(l,nn.x,nn.y,nn.z);}return mesh(p,n,g,mat);
  }
  function loft(p,n,profile,mat,pow=2,N=32) {const sgn=t=>Math.sign(t)*Math.pow(Math.abs(t),2/pow);return sectionSolid(p,n,profile.map(([y,rx,rz,cx=0,cz=0])=>({y,ring:Array.from({length:N},(_,i)=>{const t=TAU*i/N;return [cx+rx*sgn(Math.cos(t)),cz+rz*sgn(Math.sin(t))]})})),mat);}
  function lathe(p,n,profile,m,N=32) {return loft(p,n,profile.map(([y,r])=>[y,r,r]),m,2,N);}
  function sleeve(p,n,r,lo,hi,mat) {const N=36,pp=[],uv=[],ii=[];for(let j=0;j<2;j++)for(let i=0;i<=N;i++){const a=TAU*i/N;pp.push(r*Math.cos(a),j?hi:lo,r*Math.sin(a));uv.push(i/N,j);}for(let i=0;i<N;i++){const a=i,b=i+N+1;ii.push(a,b,b+1,a,b+1,a+1);}return mesh(p,n,dataGeo(pp,uv,ii),mat);}
  function deskFrame(p,id,x,z,yaw=0,raise=0){const d=deskMap.get(id),norm=new T.Vector3(-d.plane[0],1,-d.plane[1]).normalize(),r=[Math.cos(yaw),d.plane[0]*Math.cos(yaw)-d.plane[1]*Math.sin(yaw),-Math.sin(yaw)];return basis(p,[x,top(id,x,z)+raise,z],r,norm.toArray());}
  function quadPanel(p,n,verts,mat) {return mesh(p,n,dataGeo(verts.flat(),[0,1,0,0,1,0,1,1],[0,1,2,0,2,3]),mat);}

  // — Teaching station: separate closed brown case, rear working opening and three
  // white walls. The teacher looks from -Z, the room sees the printed face from +Z.
  const L=item('teaching-station','前排中央 · 木身白围边讲台','Four elevations + separate horizontal slices at y=.05…1.12','Lower interior, rear fastenings and underside pads are concealed.');
  const x0=-.073,x1=.588,zb=-2.172,zf=-1.735,ym=.858;
  function faceBoard(p,n,at,w,h,th,side,face,front=[0,0,1],right=[1,0,0],rad=.004){const g=sub(p,n);basis(g,at,right,front);slab(g,'板体（封边 / 实面）',w,h,th,rad,side,face,-th);return g;}
  faceBoard(L,'胡桃木饰面前板',[(x0+x1)/2,(ym+.016)/2,zf],x1-x0,ym-.016,.019,walnut,wood);
  faceBoard(L,'操作侧背板',[(x0+x1)/2,(.883+.018)/2,zb],x1-x0,.883-.018,.018,walnut,std('背板深色胡桃木',0x75503c,.78),[0,0,-1],[-1,0,0]);
  const sidewood=std('讲台侧面深胡桃木',0x75503c,.76);
  for(const s of [-1,1]) {const xx=s<0?x0:x1;
    faceBoard(L,(s<0?'左':'右')+'侧板',[xx,.437,(zb+zf)/2],zf-zb-.026,.844,.017,walnut,sidewood,[s,0,0],[0,0,-s],.002);
    inferred(box(L,'沿地侧底托',[xx-s*.023,.019,(zb+zf)/2],.031,.017,zf-zb-.027,sidewood),'Section between four floor contacts.');
    for(const zz of [zb+.029,zf-.030])inferred(box(L,'内收防滑脚垫',[xx-s*.027,.0085,zz],.048,.017,.048,dark),'Back/underside of floor contact not photographed.');
  }
  inferred(box(L,'底部隔板',[(x0+x1)/2,.032,(zb+zf)/2],x1-x0-.034,.018,zf-zb-.032,walnut),'Concealed underside.');
  faceBoard(L,'白色徽标挡板',[(x0+x1)/2,(.857+1.129)/2,zf+.003],.655,.272,.020,ivory,faceInk,[0,0,1],[1,0,0],.012);
  const zz=[zb,zb+.009,-2.131,-2.092,-2.030,-1.960,-1.900,-1.856,-1.795,zf-.012],yt=[1.017,1.046,1.061,1.075,1.090,1.106,1.119,1.126,1.129,1.128];
  // Cheeks use a rounded teacher-side leading edge and a measured curved top profile.
  function cheek(xx){const pos=[],uv=[],idx=[];function q(a,b,c,d){const i=pos.length/3;pos.push(...a,...b,...c,...d);uv.push(0,0,1,0,1,1,0,1);idx.push(i,i+1,i+2,i,i+2,i+3);}const thick=.018;
    for(let i=0;i<zz.length-1;i++){const z=zz[i],Z=zz[i+1],lo=.885-(z-zb)*.062,Lo=.885-(Z-zb)*.062,h=yt[i],H=yt[i+1];q([xx,lo,z],[xx,h,z],[xx,H,Z],[xx,Lo,Z]);q([xx-thick,lo,z],[xx-thick,Lo,Z],[xx-thick,H,Z],[xx-thick,h,z]);q([xx,h,z],[xx-thick,h,z],[xx-thick,H,Z],[xx,H,Z]);q([xx,lo,z],[xx,Lo,Z],[xx-thick,Lo,Z],[xx-thick,lo,z]);}
    q([xx,.885,zb],[xx-thick,.885,zb],[xx-thick,yt[0],zb],[xx,yt[0],zb]);q([xx,.859,zz.at(-1)],[xx,yt.at(-1),zz.at(-1)],[xx-thick,yt.at(-1),zz.at(-1)],[xx-thick,.859,zz.at(-1)]);return mesh(L,'弧口白侧围（内外双面）',dataGeo(pos,uv,idx),ivory);}
  cheek(x0+.020);cheek(x1-.001);
  // Native samples give a nearly level leading lip, then ~.33 rise/run to the back.
  const zzFloor=[zb+.003,-2.106,-2.037,-1.966,-1.890,-1.817,zf-.016], yyFloor=[.889,.889,.906,.931,.956,.986,1.015], left=x0+.016,right=x1-.016;
  // The dense central pale return rises faster than the right strip supporting
  // the yellow box. Smoothly join these observed sections rather than extending
  // the centre slope through the package or artificially moving the package up.
  {const xs=[left,.105,.260,.335,.369,.400,.425,.545,right],zs=[...zzFloor,-1.832].sort((a,b)=>a-b);const v=[],u=[],ii=[],vi=[],ui=[],iii=[];const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};const centerY=z=>{let j=1;while(j<zzFloor.length-1&&zzFloor[j]<z)j++;const f=(z-zzFloor[j-1])/(zzFloor[j]-zzFloor[j-1]);return yyFloor[j-1]+f*(yyFloor[j]-yyFloor[j-1]);};const yAt=(x,z)=>{const h=centerY(z),blend=smooth((x-.335)/.09)*(1-smooth((z+1.832)/.081));return h+blend*(.909+Math.tan(.085)*(z+1.952)-h);};
    for(let k=0;k<zs.length;k++)for(let j=0;j<xs.length;j++){const x=xs[j],z=zs[k],y=yAt(x,z);v.push(x,y,z);vi.push(x,y-.016,z);u.push((x-left)/(right-left),(z-zb)/(zf-zb));ui.push((x-left)/(right-left),(z-zb)/(zf-zb));if(k&&j){const a=k*xs.length+j,b=a-xs.length;ii.push(b-1,a-1,a,b-1,a,b);iii.push(b-1,a,a-1,b-1,b,a);}}
    mesh(L,'有厚度的书写台面 / 侧边实测承托槽',dataGeo(v,u,ii),ivory);inferred(mesh(L,'书写台板下表面',dataGeo(vi,ui,iii),walnut),'Lower face of the writing board is concealed.');
    for(const [z,back] of [[zs[0],true],[zs.at(-1),false]])for(let i=1;i<xs.length;i++){const a=xs[i-1],b=xs[i],y=yAt(a,z),Y=yAt(b,z),corners=[[a,y,z],[b,Y,z],[b,Y-.016,z],[a,y-.016,z]];quadPanel(L,back?'操作端板缘':'挡板内端缘',back?corners:corners.reverse(),ivory);}
    for(const [x,side] of [[left,-1],[right,1]])for(let i=1;i<zs.length;i++){const z=zs[i-1],Z=zs[i],y=yAt(x,z),Y=yAt(x,Z),corners=[[x,y,z],[x,Y,Z],[x,Y-.016,Z],[x,y-.016,z]];quadPanel(L,'侧边厚度收口',side>0?corners:corners.reverse(),ivory);}
  }

  // Visible sage-green bin is attached to the LEFT cheek. A lathe section includes
  // both inner and outer walls; a cylinder cap would incorrectly fill the opening.
  const cup=sub(L,'左侧悬挂浅绿收纳篮');cup.position.set(-.151,1.028,-1.827);cup.rotation.z=.075;
  const cupProfile=[[.0,.001],[.0,.068],[.007,.074],[.064,.090],[.077,.093],[.080,.092],[.081,.086],[.075,.085],[.014,.068],[.011,.061],[.011,.001]];
  const cg=new T.LatheGeometry(cupProfile.map(([y,r])=>new T.Vector2(r,y)),44);const co=mesh(cup,'有厚度的篮壁与内底',cg,olive);co.scale.z=1.02;
  inferred(box(L,'挂接臂',[-.069,1.077,-1.830],.034,.024,.061,olive),'Attachment behind the visible rim.');
  const holderDark=item('holder-dark-piece','挂篮内 · 深色方物','Dark tilted compact rectangle and bright short lines in overhead source','Exact use and shadowed lower shape unknown.');holderDark.position.set(-.134,1.054,-1.816);holderDark.rotation.y=.22;holderDark.rotation.x=-.10;slab(holderDark,'方形外壳',.076,.091,.044,.008,dark);for(const u0 of [-.012,.012])box(holderDark,'浅色凹线',[u0,.0449,-.005],.0019,.0008,.040,silver);
  const little=item('holder-orange-tip','挂篮内 · 橙端细物','Separate slim dark/orange return at x=-.154,z=-1.886','Unresolved identity, far end concealed by rim.');tube(little,'短杆',[-.202,1.067,-1.862],[-.159,1.080,-1.886],.004,.004,std('篮内深灰细杆',0x453a32,.65));tube(little,'橘色端部',[-.160,1.080,-1.886],[-.141,1.085,-1.886],.005,.003,std('橙色短端',0xcd642d,.66));
  const ypack=item('lectern-yellow-pack','讲台槽内 · 黄色长方盒','Yellow bounded footprint x≈.426… .538 z≈-2.075…-1.830; source-sampled print','Package function unknown; lower face concealed.');
  ypack.position.set(.482,.909,-1.952);ypack.rotation.x=-.085;slab(ypack,'黄色纸盒体',.111,.238,.061,.010,std('淡黄色折纸盒边',0xc9a443,.72),photo('yellowPack','黄色包装局部原印面',.73));

  // — Objects on the two STUDENT desks flanking the lectern (desks live in furniture).
  // Matching small tissue dispensers are not cloned at arbitrary desks; both are visible.
  const purple=std('紫色塑封纸巾套',0x8770ae,.47),lilac=std('浅紫皱折膜',0xa59bc3,.48);
  function tissuePack(id,name,host,x,z,yaw,w,d,h,pulled){const g=item(id,name,'Color-isolated purple cluster plus two original orthographic views.','Lower seam and fine paper folds inferred.');deskFrame(g,host,x,z,yaw);
    loft(g,'软盒折边',[[0,w*.468,d*.476],[.004,w*.5,d*.5],[h*.57,w*.497,d*.498],[h*.84,w*.478,d*.477],[h,w*.422,d*.441]],purple,6);
    loft(g,'包面鼓起',[[h-.008,w*.439,d*.448],[h-.003,w*.425,d*.428],[h+.006,w*.350,d*.360],[h+.008,w*.091,d*.270]],lilac,4.7);
    if (pulled){const pp=[],uv=[],ii=[];const Nx=9,Nz=3;for(let j=0;j<=Nz;j++)for(let i=0;i<=Nx;i++){const u=i/Nx-.5,v=j/Nz;pp.push(u*w*.72+v*.004,h+.006+v*(.026+.011*Math.cos(u*9)),-.012+v*.048+Math.cos(u*13)*.006*v);uv.push(i/Nx,v);}for(let j=0;j<Nz;j++)for(let i=0;i<Nx;i++){const a=j*(Nx+1)+i;ii.push(a,a+Nx+1,a+Nx+2,a,a+Nx+2,a+1);}const im=std('双面薄纸高折',0xd9d6e3,.91,0,{side:T.DoubleSide});inferred(mesh(g,'抽出的一褶纸',dataGeo(pp,uv,ii),im),'Exact fiber folds not resolved.');}
    return g;}
  tissuePack('left-tissues','讲台左桌 · 紫色抽纸包','lectern-left-1',-.157,-1.851,-.31,.105,.177,.072,true);
  tissuePack('right-tissues','讲台右桌 · 紫色抽纸包','lectern-right-1',.878,-1.902,.25,.128,.184,.100,true);
  const blueContainer=item('cyan-bottle','讲台左桌 · 蓝身紫头小瓶','Independent turquoise cluster at (-.115,-1.973), purple tapered head.','Function unverified.');deskFrame(blueContainer,'lectern-left-1',-.115,-1.975);
  loft(blueContainer,'淡蓝椭圆瓶身',[[0,.033,.036],[.006,.040,.040],[.061,.042,.045],[.112,.037,.041],[.135,.031,.034]],std('青蓝软塑',0x60bbd6,.49),2.6);
  loft(blueContainer,'锥形淡紫瓶头',[[.132,.033,.035],[.151,.024,.026],[.171,.017,.016],[.183,.007,.008]],std('瓶头淡紫',0xb28fcb,.52),2.4);lathe(blueContainer,'短紫端',[[.178,.008],[.193,.006],[.195,.001]],std('暗粉小端',0x8c4196,.55),16);
  const aqua=item('turquoise-case','讲台右桌 · 青色长方盒','Aqua bounds x=.63… .85, front z=-1.70, with dark separate oval above.','Case closure and exact use not resolved.');deskFrame(aqua,'lectern-right-1',.733,-1.772,-.063);
  const aquaSide=std('透青盒边',0x58c3ba,.44),aquaLid=std('雾透浅青盖',0xa2d9cd,.42);
  slab(aqua,'青色底盒',.212,.152,.040,.014,aquaSide);slab(aqua,'上沿合缝',.215,.151,.009,.013,aquaSide,aquaLid,.040);
  const oblong=item('case-dark-oval','青盒上 · 黑色椭圆小件','Separate raised black shape and side outline.','Could be a small device or case; not identified.');deskFrame(oblong,'lectern-right-1',.671,-1.804,.15,.048);
  loft(oblong,'深灰弧顶壳',[[0,.040,.051],[.005,.043,.056],[.018,.040,.052],[.027,.032,.043],[.030,.021,.034]],std('黑色磨砂椭圆壳',0x383a3c,.53),3.5);
  const amberGlass=std('深琥珀色小瓶',0x33271d,.34,.04),orange=std('橙色锥帽',0xe49b23,.54),amberPrint=photo('amberLabel','琥珀瓶实测米金卷标签',.67);
  for(const [id,x,z,dh] of [['a',.868,-1.731,.000],['b',.880,-1.796,.001]]){const g=item('amber-bottle-'+id,'讲台右桌 · 橙锥帽小瓶 '+id.toUpperCase(),'Separate amber/black body and orange cap; two cap centers resolved.','Identity of contents not asserted.');deskFrame(g,'lectern-right-1',x,z);lathe(g,'深色圆瓶',[[0,.021],[.004,.025],[.086,.025],[.101,.024],[.111,.020],[.118,.015]],amberGlass);
    sleeve(g,'浅金卷标图案',.0255,.020,.095,amberPrint);lathe(g,'瓶颈亮圈',[[.108,.020],[.112,.022],[.119,.021],[.124,.014]],silver);lathe(g,'瓶颈黑环',[[.121,.016],[.133,.015]],dark);lathe(g,'橘色尖盖',[[.133,.012],[.137,.013],[.154,.012],[.171+dh,.006],[.177+dh,.002]],orange,24);}
  const listing=item('lectern-desk-sheet','讲台右桌 · 单张淡色印页','Sheet bounds / original grain visible beside the bottles.','Reverse side and writing are not reconstructed.');deskFrame(listing,'lectern-right-1',1.045,-1.781,-.208,.001);
  slab(listing,'薄纸及印面',.184,.249,.0015,.0013,paper,photo('paper','桌面纸张实测图面',.95));

  // — Rear row, notebook open sideways across the desk: +z is keyboard right.
  const laptop=item('laptop','后排中央左桌 · 半开深银笔记本','Orthogonal depth slices: lid plane x=.541y+.060z-.618; near edge x=-.277, display visible from -X.','Concealed hinges, limited key separation, back cover and electronics simplified.');
  const deck=sub(laptop,'银色下机身'),deskId='r4-mid-1',dx=-.163,dz=2.335;
  deskFrame(deck,deskId,dx,dz,-1.536,.001);const graphite=std('机身深银灰',0x6d696a,.48,.32),palm=std('掌托烟银',0x8b8889,.48,.35);
  slab(deck,'下壳',.323,.224,.008,.008,graphite);slab(deck,'微薄上壳',.322,.223,.0055,.007,graphite,palm,.008);
  const keys=sub(deck,'磨砂黑键盘模块');keys.position.set(0,.0135,-.029);const km=photo('keybed','按键原色 / 不重写字形',.60);slab(keys,'凹槽',.278,.103,.0014,.003,black,black);
  // One portable draw for individual raised keytops, bearing their matching areas
  // of the measured keyboard texture rather than repeating synthetic legends.
  {const v=[],uv=[],ii=[],rows=6,w=.273,d=.097;const pattern=[[1,1,1,1,1,1,1,1,1,1,1,1,1,1],[1,1,1,1,1,1,1,1,1,1,1,1,1,1.5],[1.5,1,1,1,1,1,1,1,1,1,1,1,1,1],[1.65,1,1,1,1,1,1,1,1,1,1,1,1.65],[2,1,1,1,1,1,1,1,1,1,1,2.4],[1,1,1,1.2,5.2,1.2,1,1,1,1]];
    function fv(x,y,z){v.push(x,y,z);uv.push(.5+x/w,.5-z/d);return v.length/3-1;}
    for(let j=0;j<rows;j++){const ww=pattern[j],sum=ww.reduce((a,b)=>a+b,0);let left=-w/2;for(const weight of ww){const wide=w*weight/sum;const a=left+.00055,b=left+wide-.00055,c=-d/2+j*d/rows+.0006,e=-d/2+(j+1)*d/rows-.0006;const k=fv(a,.0028,c);fv(a,.0028,e);fv(b,.0028,e);fv(b,.0028,c);ii.push(k,k+1,k+2,k,k+2,k+3);for(const [x1,z1,x2,z2] of [[a,c,a,e],[a,e,b,e],[b,e,b,c],[b,c,a,c]]){const t=fv(x1,.0015,z1);fv(x1,.0028,z1);fv(x2,.0028,z2);fv(x2,.0015,z2);ii.push(t,t+1,t+2,t,t+2,t+3);}left+=wide;}}
    inferred(mesh(keys,'局部抬高键帽 / 共用逐键 UV',dataGeo(v,uv,ii),km),'Exact key positions underneath the noisy legend are smoothed.');}
  const touch=sub(deck,'掌托触控面');touch.position.set(0,.0136,.066);slab(touch,'齐平触控板周缝',.117,.057,.00065,.0035,std('掌托低对比边线',0x777576,.5,.28));slab(touch,'触控板',.114,.054,.0007,.003,palm,palm,.0005);
  const r=V([.035,0,1]).normalize(), up=V([.538,1,-.538*.035]).normalize(),normal=r.clone().cross(up).normalize(),hinge=V([-.049,.799,2.329]);
  for(const l of [-.118,.118]){const a=hinge.clone().addScaledVector(r,l-.025),b=hinge.clone().addScaledVector(r,l+.025);inferred(tube(laptop,'转轴节',a.toArray(),b.toArray(),.005,.005,black),'Hinge internals concealed.');}
  const lid=sub(laptop,'有厚度的半开上盖'), center=hinge.clone().addScaledVector(up,.1095);basis(lid,center.toArray(),r.toArray(),normal.toArray());
  slab(lid,'弧角深银背壳',.326,.220,.0065,.008,graphite,graphite,-.0036);slab(lid,'窄黑屏幕边框',.323,.216,.0023,.007,black,black,.0026);
  const displayM=photo('display','屏面原色（源图可见淡亮内容）',.41,.03,{emissive:new T.Color(0x302c35),emissiveMap:maps.display,emissiveIntensity:.39});
  slab(lid,'屏玻璃与可见图面',.304,.196,.0009,.003,std('深色显示玻璃边',0x282630,.37),displayM,.0048);

  const plastic=std('PET透明瓶体',0xc3c8c7,.31,.065,{transparent:true,opacity:.53,depthWrite:false});
  const mix=std('透灰瓶底',0xb8b8ae,.36,.02,{transparent:true,opacity:.52,depthWrite:false});
  const drink=item('red-cap-bottle','笔记本旁 · 红盖红白绿标饮料瓶','Cap x=.094 z=2.377 y=1.014…1.038; green middle, red lower, PBR PET bottle and local sleeve.','Refraction / fill level and underside simplified.');
  const drinkBase=top(deskId,.094,2.377);drink.position.set(.094,drinkBase,2.377);
  lathe(drink,'透明塑料瓶壳',[[0,.019],[.003,.025],[.009,.030],[.016,.031],[.030,.027],[.040,.030],[.053,.031],[.083,.029],[.141,.030],[.158,.029],[.175,.030],[.188,.028],[.203,.023],[.217,.015],[.230,.011]],plastic,40);
  for(const h of [.009,.023,.154,.167])sleeve(drink,'瓶壳浅筋',h<.03?.0308:.0298,h,h+.0021,mix);
  const heel=[{y:.001,ring:[]},{y:.0095,ring:[]},{y:.017,ring:[]}];for(let i=0;i<40;i++){const a=i*TAU/40,flute=.5+.5*Math.cos(5*a);for(let j=0;j<3;j++){const radius=[.018+.004*flute,.027+.002*flute,.028][j];heel[j].ring.push([radius*Math.cos(a),radius*Math.sin(a)]);}}inferred(sectionSolid(drink,'瓶底内收与花瓣接地部',heel,mix),'Molded underside not directly observable.');
  sleeve(drink,'瓶口浅色止口',.0147,1.002-drinkBase,1.007-drinkBase,mix);
  sleeve(drink,'红白绿卷标',.0312,.832-drinkBase,.933-drinkBase,photo('drinkLabel','红盖饮料瓶实测绕标',.62));
  const red=std('红色拧盖',0xb9253b,.56),redDark=std('红盖下环',0x9a2030,.61);
  lathe(drink,'防拆下环',[[1.007-drinkBase,.012],[1.014-drinkBase,.014],[1.016-drinkBase,.014]],redDark,28);lathe(drink,'红色圆盖',[[1.014-drinkBase,.013],[1.016-drinkBase,.0148],[1.034-drinkBase,.0146],[1.038-drinkBase,.0128]],red,36);
  const rearCup=item('burgundy-flask','后排最右桌 · 酒红色直筒杯','High dark-red returns centered x=3.066 z=2.416; flat dark cap at y≈1.018.','Cap mechanism not observable.');rearCup.position.set(3.066,top('r4-right-2',3.066,2.416),2.416);
  const burg=std('酒红色磨光杯套',0x6a2031,.37,.2);lathe(rearCup,'酒红保温杯体',[[.001,.025],[.005,.030],[.015,.031],[.220,.030],[.239,.030],[.243,.028]],burg,36);lathe(rearCup,'底环',[[.003,.0305],[.009,.0305]],std('杯底暗红',0x50262c,.48,.17));lathe(rearCup,'深色旋盖',[[.237,.029],[.240,.031],[.262,.030],[.267,.027],[.268,.015]],std('保温杯盖深栗色',0x342529,.46),36);
  const groundBottle=item('front-floor-vessel','讲台左桌脚旁 · 绿红带高瓶状容器','Distinct isolated tall return x=-.829 z=-1.997, broad pale high end at y=.34; red below green.','Cap form, contents and vessel identity are uncertain.');groundBottle.position.set(-.829,.002,-1.997);
  lathe(groundBottle,'透明高容器',[[0,.026],[.010,.033],[.043,.032],[.073,.034],[.102,.037],[.166,.037],[.191,.029],[.227,.025],[.261,.021],[.290,.017],[.312,.018]],std('前排瓶体半透灰',0xb6b5ad,.40,.02,{transparent:true,opacity:.54,depthWrite:false}));sleeve(groundBottle,'源点红绿带',.0374,.081,.174,photo('floorLabel','落地瓶实测环带',.61));
  const pale=lathe(groundBottle,'浅色略斜顶',[[.309,.015],[.316,.030],[.326,.041],[.336,.039],[.340,.028]],std('淡蓝白顶',0xa8b6c2,.49,.06),32);pale.scale.z=1.12;

  // — Four *different* measured soft bodies. Their rings shift laterally with height;
  // the silhouette and color are data for that particular bag, not generic clones.
  const bagNames={'backpack-rear':'后墙根 · 黑色橙边双肩包','trolley-mid':'中央通道 · 黑黄拉杆书包','trolley-door':'门侧首排前 · 黑色橙袋拉杆包','backpack-desk':'右列第二排桌上 · 斜放黑包'};
  const bags={};
  function bagAt(id,th,y,offset=0){const b=fitted.bags[id],ys=b.ys,K=ys.length,N=b.ring[0].length;let j=1;while(j<K-1&&ys[j]<y)j++;const f=Math.min(1,Math.max(0,(y-ys[j-1])/(ys[j]-ys[j-1]))),a=((th%TAU+TAU)%TAU)*N/TAU,i=Math.floor(a),t=a-i;
    const ringAt=(k)=>[0,1].map(d=>b.ring[k][i%N][d]*(1-t)+b.ring[k][(i+1)%N][d]*t);const p=ringAt(j-1),q=ringAt(j);return [(1-f)*p[0]+f*q[0]+Math.cos(th)*offset,y,(1-f)*p[1]+f*q[1]+Math.sin(th)*offset];}
  for(const [id,label] of Object.entries(bagNames)){const b=fitted.bags[id],g=item(id,label,b.samples+' local source centers; 30 individually centered x/z sections + 12-view local material unwrap.','Hidden cloth at floor/desk, opening, gussets and some dark backs completed between observations.');bags[id]=g;photo(id,label+' / 曲面实测织物',.91);sectionSolid(g,'不对称实测袋身',b.ys.map((y,j)=>({y,ring:b.ring[j]})),mats.get(label+' / 曲面实测织物'),true);}
  // Raise the two rear shoulder straps along their *own* source texels. This keeps
  // the print/creases continuous while retaining strap relief in the untextured model.
  function shoulder(id,angles,y0,y1,halfWidth){const g=bags[id],b=fitted.bags[id],v=[],uv=[],ii=[],nx=4,ny=12;
    for(let j=0;j<=ny;j++){const t=j/ny,y=y0+(y1-y0)*t,th=angles[0]+(angles[1]-angles[0])*t+.06*Math.sin(t*PI);for(let i=0;i<=nx;i++){const u=i/nx,aa=th+(u-.5)*halfWidth*2;v.push(...bagAt(id,aa,y,.002+.006*Math.sin(PI*u)*Math.sin(PI*t)));uv.push(aa/TAU,(y-b.ys[0])/(b.ys.at(-1)-b.ys[0]));}}
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i;ii.push(a,a+nx+1,a+nx+2,a,a+nx+2,a+1);}
    const g0=mesh(g,'后片肩带布面',dataGeo(v,uv,ii),mats.get(bagNames[id]+' / 曲面实测织物'));inferred(g0,'Low-relief strap boundary between measured dark seams.');}
  shoulder('backpack-rear',[4.52,4.22],.087,.423,.157);shoulder('backpack-rear',[5.12,5.25],.119,.407,.130);
  const rearLoop=[[-.645,.423,3.252],[-.646,.451,3.255],[-.627,.460,3.259],[-.611,.450,3.263],[-.607,.431,3.267]];inferred(line(bags['backpack-rear'],'上沿短提环',rearLoop,.0042,black),'Small observed top silhouette; hidden mounting.');
  for(const id of ['trolley-mid','trolley-door']){const g=bags[id],stalks=fitted.handles[id];const ends=[];
    for(const [a,b,c] of stalks){tube(g,'下节银色伸缩拉杆',a,b,.010,.0093,silver,14);tube(g,'上节银色伸缩拉杆',b,c,.0076,.0073,silver,14);const p=V(b),dir=V(c).sub(p).normalize();tube(g,'伸缩接缝',p.clone().addScaledVector(dir,-.004).toArray(),p.clone().addScaledVector(dir,.004).toArray(),.0096,.0092,dark,12);ends.push(V(c));}
    const a=ends[0],b=ends[1],d=b.clone().sub(a).normalize(),dy=.0207,cap1=a.clone().addScaledVector(d,.009),cap2=b.clone().addScaledVector(d,-.009);cap1.y+=dy;cap2.y+=dy;
    line(g,'真实方向的倒 U 橡胶提手',[a.clone().add(new T.Vector3(0,-.005,0)).toArray(),a.clone().add(new T.Vector3(0,.012,0)).toArray(),cap1.toArray(),cap2.toArray(),b.clone().add(new T.Vector3(0,.012,0)).toArray(),b.clone().add(new T.Vector3(0,-.005,0)).toArray()],.011,dark);
    const center=V(stalks[0][0]).add(V(stalks[1][0])).multiplyScalar(.5);center.y=.034;const span=id==='trolley-mid'?.222:.225;
    for(const s of [-1,1]){const c=center.clone().addScaledVector(d,s*span*.5);inferred(tube(g,'内收黑色小轮',c.clone().addScaledVector(d,-.008).toArray(),c.clone().addScaledVector(d,.008).toArray(),.024,.024,black,18),'Axle inset and wheel tread on the concealed underside.');}
  }
  const deskBag=bags['backpack-desk'];
  // Two flat loops at the desk edge are visible from above; do not turn them into legs.
  function ribbon(p,name,points,width,mat){const v=[],u=[],ii=[];for(let i=0;i<points.length;i++){const prev=V(points[Math.max(0,i-1)]),next=V(points[Math.min(points.length-1,i+1)]);const dx=next.x-prev.x,dz=next.z-prev.z,len=Math.hypot(dx,dz)||1;const [x,y,z]=points[i];v.push(x+dz/len*width/2,y,z-dx/len*width/2,x-dz/len*width/2,y,z+dx/len*width/2);u.push(0,i/(points.length-1),1,i/(points.length-1));if(i){const a=i*2;ii.push(a-2,a-1,a+1,a-2,a+1,a);}}return mesh(p,name,dataGeo(v,u,ii),mat);}
  const web=std('柔软黑织带',0x242225,.92,0,{side:T.DoubleSide});ribbon(deskBag,'桌沿垂织带',[[2.010,.862,.034],[1.984,.832,-.002],[1.961,.816,-.025],[1.940,.809,-.031],[1.931,.782,-.036],[1.927,.764,-.030]],.011,web);
  ribbon(deskBag,'左侧平放带尾',[[2.046,.842,.041],[2.001,.824,.061],[1.968,.818,.087],[1.946,.815,.100]],.012,web);
  // The little pale hollow roll pokes out from the dark desk bag. Nothing is modeled
  // below the part visible in the pocket. The coloured other pocket is in its own UVs.
  const roll=sub(deskBag,'侧袋露出浅色卷口');const pa=V([2.124,.965,.013]),pb=V([2.148,1.026,.035]);roll.position.copy(pa);const vv=pb.clone().sub(pa);roll.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),vv.clone().normalize());const hh=vv.length();
  const tubeProfile=[[0,.017],[hh-.003,.022],[hh,.022],[hh+.0007,.019],[hh-.002,.018],[.004,.014]];mesh(roll,'带内壁的淡色卷口',new T.LatheGeometry(tubeProfile.map(([y,r])=>new T.Vector2(r,y)),24),std('浅灰蓝卷材',0xbac6cf,.83));

  // — Corner desk in front of the chalkboard: four different silhouettes, not a
  // decorative stack scattered throughout the room. No illegible title is retyped.
  const cdesk='corner-a-2';
  const lavender=item('corner-lavender-folio','授课墙左角桌 · 淡紫底册 / 扁件','Purple foot and two separate pale/purple edges under the white object.','Lower item may be a folder or shallow container; pages not visible.');deskFrame(lavender,cdesk,-2.558,-3.121,.023,.001);
  const lilEdge=std('淡紫册边',0xb8a7cd,.69),cream=std('泛白册页 / 盒边',0xe4dfd8,.81);slab(lavender,'淡紫下层',.194,.308,.023,.012,lilEdge);slab(lavender,'淡白夹层',.186,.300,.008,.010,cream,cream,.021);slab(lavender,'微凸浅紫上沿',.192,.305,.0035,.012,lilEdge,lilEdge,.028);
  const folio=item('corner-white-case','授课墙左角桌 · 白色带印方册 / 浅盒','Separate white edge, cream rim and peach-grey rectangular printed face.','Whether a booklet stack or lidded case is unresolved; no brand/title reconstructed.');deskFrame(folio,cdesk,-2.556,-3.122,.025,.033);
  slab(folio,'泛白下壳',.192,.300,.049,.019,cream);slab(folio,'中缝',.193,.301,.002,.019,std('浅灰册缝',0xbab4ad,.77),cream,.047);slab(folio,'较厚印面与上沿',.190,.298,.015,.017,cream,photo('cornerCase','白色方册局部实测顶面',.76),.049);
  const bluePouch=item('corner-blue-soft','授课墙左角桌 · 蓝色扁软物','Navy teardrop silhouette and rising ~.071-high crown resolved from top and side.','Function and unseen base not resolved.');const bcx=-2.256,bcz=-3.081;deskFrame(bluePouch,cdesk,bcx,bcz);
  const outline=[[-2.109,-3.151],[-2.126,-3.081],[-2.175,-3.024],[-2.249,-2.983],[-2.334,-2.951],[-2.373,-2.971],[-2.398,-3.035],[-2.396,-3.106],[-2.374,-3.161],[-2.314,-3.190],[-2.230,-3.196],[-2.144,-3.185]];
  const path=new T.CatmullRomCurve3(outline.map(([x,z])=>new T.Vector3(x-bcx,0,z-bcz)),true,'centripetal');const border=path.getSpacedPoints(48).slice(0,-1);let area=0;for(let i=0;i<border.length;i++){const a=border[i],b=border[(i+1)%border.length];area+=a.x*b.z-b.x*a.z;}if(area<0)border.reverse();
  const prof=[[.001,.91,0],[.004,1,0],[.015,.953,-.005],[.033,.768,-.019],[.052,.563,-.029],[.068,.300,-.034],[.074,.080,-.039]];
  sectionSolid(bluePouch,'渐尖软布袋形',prof.map(([y,k,cx])=>({y,ring:border.map(a=>[a.x*k+cx,a.z*k])})),std('深蓝缎面布',0x1c345d,.81));
  const foldPaper=item('corner-paper','授课墙左角桌 · 斜置浅纸片','Distinct folded corner and dark underside at the right of the blue soft piece.','Contents of the paper not visible.');deskFrame(foldPaper,cdesk,-2.062,-3.263,-.746,.001);slab(foldPaper,'一张斜放浅纸片',.157,.155,.0021,.0018,paper,std('淡灰白纸页',0xdad7d0,.92));

  // — Near the middle aisle: only one dark slab and one soft clear packet were found.
  const phone=item('middle-dark-slab','中列第二排 · 斜置黑色薄物','Isolated dark rounded rectangle near x=-.190 z=-.010; no visible screen content.','Could be a phone or its case.');deskFrame(phone,'r2-mid-1',-.191,-.010,-.667,.001);
  slab(phone,'圆角深灰硅胶壳',.172,.079,.0085,.009,std('煤灰包胶薄边',0x353335,.64));slab(phone,'黑色平面',.166,.073,.0011,.0075,dark,std('未亮深玻璃',0x2c292b,.39,.04),.0084);
  const snack=item('middle-clear-packet','中列第二排 · 透明小袋及淡橙内物','Local crumpled clear-film returns, blue seam and ochre pieces in separate mesh layers.','Contents are not identified.');deskFrame(snack,'r2-mid-1',-.099,.199,.794,.001);
  const tan=std('透袋浅橙色物',0xd5a166,.73),film=std('无色包装膜',0xebedea,.30,0,{transparent:true,opacity:.20,depthWrite:false,side:T.DoubleSide});
  const b1=ball(snack,'袋内较长的一块',[.014,.008,.047],.031,.008,.018,tan);b1.rotation.y=-.21;ball(snack,'袋内邻接小块',[.038,.010,.034],.022,.007,.019,tan);
  const w=.150,d=.189,verts=[],uv=[],ii=[],nx=12,nz=10;for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const u=i/nx,v=j/nz;const x=(u-.5)*w*(.94+.06*Math.sin(v*PI)),z=(v-.5)*d;const dim=Math.sin(u*PI)*Math.sin(v*PI);const y=.0028+dim*(.011+.014*v+.003*Math.cos(8*u+13*v))+.0021*Math.sin(u*PI*6+v*3)**2;verts.push(x,y,z);uv.push(u,1-v);if(i&&j){const a=j*(nx+1)+i;ii.push(a-nx-2,a-1,a,a-nx-2,a,a-nx-1);}}
  const packetMat=photo('packet','透明袋折面局部原色',.47,0,{transparent:true,opacity:.24,depthWrite:false,side:T.DoubleSide});mesh(snack,'透明包面起伏',dataGeo(verts,uv,ii),packetMat);slab(snack,'薄膜底与封边',.145,.187,.0012,.003,film);
  line(snack,'蓝紫压印短线',[[-.061,.009,.016],[-.035,.015,.024],[.006,.021,.025],[.032,.020,.018],[.062,.008,.019]],.0015,std('半透蓝色印线',0x666a89,.65));
  group.userData={layer:'props',logicalCount:inventory.length,inventory,units:fitted.units};return group;
}
