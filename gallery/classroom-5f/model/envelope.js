import floorURL from '../assets/shell/floor-observed.jpg';
import oakURL from '../assets/shell/oak-rail.jpg';
import grainURL from '../assets/shell/paint-grain.jpg';
import data from '../assets/shell/survey.json';
import holes from '../assets/walls/openings.json';
const L=-3.405,R=3.43,N=-3.42,S=3.405,TH=.105,PLENUM=2.945;
const pbr=(T,name,color,opt={})=>new T.MeshStandardMaterial({name,color,roughness:.82,metalness:0,vertexColors:true,...opt});
export async function makeEnvelope(T,renderer){
 const root=new T.Group();root.name='01 / 测量围护、吊顶及隐藏结构';root.userData.source='SPZ floor / ceiling plane and wall bands; all units relative to scan';const loader=new T.TextureLoader();const [floor,oak,grain]=await Promise.all([floorURL,oakURL,grainURL].map(it=>loader.loadAsync(it)));for(const [i,map] of [floor,oak,grain].entries()){map.colorSpace=T.SRGBColorSpace;map.name=['观察到的地坪色斑＋同材微粒','木护墙实物纹理','蛋壳漆微观起伏'][i];map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());if(i)map.wrapS=map.wrapT=T.RepeatWrapping;}
 const M={floor:pbr(T,'耐磨地坪 / 连续斑点面',0xeae8e5,{map:floor,roughness:.71}),upper:pbr(T,'暖灰乳胶漆',0xe7dfd9,{map:grain}),lower:pbr(T,'下墙 / 砂杏黄色面层',0xf1d8a6,{map:grain}),wood:pbr(T,'水平腰线 / 实采木皮',0xffffff,{map:oak,roughness:.58}),woodEdge:pbr(T,'木口与企口',0x85603e,{roughness:.61}),base:pbr(T,'褐色踢脚 / 圆弧收口',0x886c59,{roughness:.73}),core:pbr(T,'墙体切面 / 补全厚度',0xbfb8aa),back:pbr(T,'切片背面 / 未扫描',0xc6c2b9),tile:pbr(T,'矿纤吊顶板 / 轻纹暖灰',0xddd3c8,{map:grain}),trim:pbr(T,'吊顶嵌条 / 暗缝',0x736b60,{roughness:.76}),edge:pbr(T,'T形轻钢龙骨 / 喷漆',0xc5bbac,{metalness:.14,roughness:.50}),bulk:pbr(T,'灯带与低位横梁 / 涂饰',0xe1d6c8,{map:grain}),metal:pbr(T,'灯具或格栅 / 乳白喷粉铝',0xd3d1c8,{metalness:.34,roughness:.42}),metalDark:pbr(T,'回风深色喉口',0x4f4e4b,{roughness:.84}),red:pbr(T,'风口调节标',0x9e6758,{roughness:.8}),diff:pbr(T,'平板灯 / 乳白扩散透镜',0xf6f6ec,{emissive:0xfffae8,emissiveIntensity:.56,roughness:.49}),strip:pbr(T,'板灯 / 乳白窄透镜',0xe8e0cf,{emissive:0xe8d9bf,emissiveIntensity:.22,roughness:.46}),hallFloor:pbr(T,'门外局部 / 浅色地坪',0xd2c9bf),hall:pbr(T,'门外截段 / 中性墙面',0xdcded7),hallWood:pbr(T,'门外截段 / 护边',0xa78159)};
 for(const mat of [M.core,M.back,M.hall,M.hallFloor,M.hallWood])mat.userData.evidence='inferred';
 let group,bins,vert=p=>p,tag='observed';const norm=v=>{const l=Math.hypot(...v)||1;return v.map(i=>i/l);};const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const stage=(name,fn,e='observed')=>{group=new T.Group();group.name=name;group.userData.evidence=e;bins=new Map();vert=q=>q;fn();for(const [m,b] of bins){const g=new T.BufferGeometry();for(const [key,val,n] of [['position',b.p,3],['normal',b.n,3],['uv',b.u,2],['color',b.c,3]])g.setAttribute(key,new T.Float32BufferAttribute(val,n));g.setIndex(b.i);g.computeBoundingSphere();const o=new T.Mesh(g,m);o.name=m.name;o.receiveShadow=!m.emissiveIntensity||m===M.floor||m===M.upper||m===M.lower||m===M.tile||m===M.wood||m===M.bulk;o.castShadow=false;group.add(o);}root.add(group);return group;};
 function face(m,vs,{tint=1,uv=null,back=false}={}){if(back)vs=[...vs].reverse();const pp=vs.map(vert);const n=norm(cross(pp[1].map((v,i)=>v-pp[0][i]),pp[2].map((v,i)=>v-pp[0][i])));if(!Math.hypot(...n))return;const v=bins.get(m)||{p:[],n:[],u:[],c:[],i:[]};bins.set(m,v);const k=v.p.length/3;
 pp.forEach(([x,y,z],i)=>{v.p.push(x,y,z);v.n.push(...n);const uvs=uv?uv[i]:m===M.floor?[(x-L)/(R-L),1-(z-N)/(S-N)]:m===M.wood?[vs[i][0]/1.85,vs[i][1]/.143]:Math.abs(n[1])>.64?[x/.42,z/.42]:[vs[i][0]/.57,y/.57];v.u.push(...uvs);let t=typeof tint==='function'?tint(x,y,z):tint;v.c.push(t,t,t);});for(let i=1;i<vs.length-1;i++)v.i.push(k,k+i,k+i+1);}
 function box(m,l,r,b,t,k,f,opt={}){if(l>=r||b>=t||k>=f)return;face(m,[[l,b,f],[r,b,f],[r,t,f],[l,t,f]],opt);face(m,[[r,b,k],[l,b,k],[l,t,k],[r,t,k]],opt);face(m,[[l,t,f],[r,t,f],[r,t,k],[l,t,k]],opt);face(m,[[l,b,k],[r,b,k],[r,b,f],[l,b,f]],opt);face(m,[[r,b,f],[r,b,k],[r,t,k],[r,t,f]],opt);face(m,[[l,b,k],[l,b,f],[l,t,f],[l,t,k]],opt);}
 const yface=(m,l,r,zn,zp,y,up,opt={})=>face(m,[[l,y,zp],[r,y,zp],[r,y,zn],[l,y,zn]],{...opt,back:!up});
 function profile(m,l,r,yz){for(let i=0;i<yz.length;i++){const j=(i+1)%yz.length;face(m,[[l,...yz[i]],[r,...yz[i]],[r,...yz[j]],[l,...yz[j]]]);}const tris=T.ShapeUtils.triangulateShape(yz.map(([y,z])=>new T.Vector2(y,z)),[]);for(const tri of tris){const a=tri.map(i=>[l,...yz[i]]),b=tri.map(i=>[r,...yz[i]]);const n=cross(a[1].map((v,i)=>v-a[0][i]),a[2].map((v,i)=>v-a[0][i]))[0];face(m,n>0?a.reverse():a);face(m,n>0?b:b.reverse());}}
 const wallFrames={zn:{len:R-L,origin:[L,0,N],right:[1,0,0],into:[0,0,1]},xp:{len:S-N,origin:[R,0,N],right:[0,0,1],into:[-1,0,0]},zp:{len:R-L,origin:[R,0,S],right:[-1,0,0],into:[0,0,-1]},xn:{len:S-N,origin:[L,0,S],right:[0,0,-1],into:[1,0,0]}};
 const wCuts=(v,tag)=>{const s=tag==='zn'?[v.u0-L,v.u1-L]:tag==='xp'?[v.u0-N,v.u1-N]:tag==='zp'?[R-v.u1,R-v.u0]:[S-v.u1,S-v.u0];return [s[0],s[1],v.y0,v.y1];};const breaks=(v)=>[...new Set(v)].sort((a,b)=>a-b);
 stage('I / 连续地坪 · 不以照片代替家具盲区',()=>{box(M.core,L-.10,R+.10,-.09,-.006,N-.10,S+.10);yface(M.floor,L-.002,R+.002,N-.002,S+.002,0,true);});
 for(const [side,w] of Object.entries(wallFrames))stage('II / 内墙与实际开洞 · '+side,()=>{
  vert=([u,y,d])=>[w.origin[0]+w.right[0]*u+w.into[0]*d,y,w.origin[2]+w.right[2]*u+w.into[2]*d];const slots=holes[side].map(v=>wCuts(v,side)),U=breaks([0,w.len,...slots.flatMap(v=>v.slice(0,2))]),Y=breaks([0,.080,.823,1.05,PLENUM,...slots.flatMap(v=>v.slice(2,4))]);const free=(u,y)=>!slots.some(([l,r,b,t])=>u>l&&u<r&&y>b&&y<t);
  for(let j=1;j<Y.length;j++)for(let i=1;i<U.length;i++){const l=U[i-1],r=U[i],b=Y[j-1],t=Y[j],mid=(t+b)/2;if(!free((l+r)/2,mid))continue;const m=mid<.08?M.base:mid<.824?M.lower:mid<1.05?M.wood:M.upper;
   // Continuous coat, including the zones formerly hidden by furniture. Back remains a neutral solid.
   face(m,[[l,b,0],[r,b,0],[r,t,0],[l,t,0]],{tint:(x,y,z)=>Math.min(1,.970+.026*Math.sin((x*.28+z*.17)+1)-.070*Math.exp(-y/.16)-.045*Math.exp(-Math.abs(2.78-y)/.14))});face(M.back,[[r,b,-TH],[l,b,-TH],[l,t,-TH],[r,t,-TH]]);}
  for(const [l,r,b,t] of slots){face(M.core,[[l,b,0],[l,t,0],[l,t,-TH],[l,b,-TH]],{back:true});face(M.core,[[r,b,0],[r,t,0],[r,t,-TH],[r,b,-TH]]);if(b>0)yface(M.core,l,r,-TH,0,b,true);yface(M.core,l,r,-TH,0,t,false);}
  const rail=[[.813,.002],[.813,.021],[.818,.029],[.826,.034],[.899,.035],[.905,.032],[.910,.021],[.914,.030],[.921,.034],[1.016,.033],[1.036,.036],[1.044,.032],[1.052,.022],[1.052,.002]];
  for(let i=1;i<U.length;i++){const l=U[i-1],r=U[i],m=(l+r)/2;if(free(m,.91)){profile(M.wood,l,r,rail);box(M.woodEdge,l,r,.908,.911,.019,.023);}if(free(m,.049))profile(M.base,l,r,[[.001,.001],[.001,.018],[.046,.018],[.066,.016],[.077,.009],[.079,.001]]);}
  box(M.core,-.015,w.len+.015,PLENUM-.012,PLENUM,-TH,.001);
 });
 const C=data.ceilingPlane,ceil=(x,z)=>C[2]+C[0]*x+C[1]*z;
 stage('III / 悬吊方板 · 8×9 格和六块照明面',()=>{
  const X=data.gridX,Z=data.gridZ;
  function hquad(m,l,r,n,s,dy,t=1){face(m,[[l,ceil(l,n)+dy,n],[r,ceil(r,n)+dy,n],[r,ceil(r,s)+dy,s],[l,ceil(l,s)+dy,s]],{tint:t});}
  function fascia(m,x0,z0,x1,z1,b0,t0){face(m,[[x0,ceil(x0,z0)+b0,z0],[x1,ceil(x1,z1)+b0,z1],[x1,ceil(x1,z1)+t0,z1],[x0,ceil(x0,z0)+t0,z0]],{back:true});}
  hquad(M.trim,X[0],X.at(-1),Z[0],Z.at(-1),.021);
  for(let i=0;i<X.length-1;i++)for(let j=0;j<Z.length-1;j++){const l=X[i],r=X[i+1],n=Z[j],s=Z[j+1],lamp=[1,4,7].includes(i)&&[2,6].includes(j),border=lamp?.020:.005;hquad(lamp?M.diff:M.tile,l+border,r-border,n+border,s-border,lamp?-.001:0,lamp?1:.981+.013*Math.sin(i*83+j*9));const g=.003;if(lamp){for(const [l0,r0,n0,s0] of [[l+g,r-g,n+g,n+border],[l+g,r-g,s-border,s-g],[l+g,l+border,n+border,s-border],[r-border,r-g,n+border,s-border]])hquad(M.metal,l0,r0,n0,s0,-.004,.96);}else{fascia(M.edge,l+border,n+border,r-border,n+border,0,.012);fascia(M.edge,r-border,s-border,l+border,s-border,0,.012);}}
  for(const x of X)hquad(M.edge,x-.0013,x+.0013,Z[0],Z.at(-1),.006,.91);for(const z of Z)hquad(M.edge,X[0],X.at(-1),z-.0013,z+.0013,.005,.91);
  // Plaster perimeter is not a continuation of the mineral grid. The higher central
  // field and dropped eastern air-handling duct are conspicuous in the source SPZ.
  hquad(M.bulk,L,X[0]-.002,N,S,-.037);hquad(M.bulk,X[0],X.at(-1),N,Z[0]-.002,-.058);hquad(M.bulk,X[0],X.at(-1),Z.at(-1)+.002,S,-.063);
  hquad(M.bulk,X.at(-1)+.009,R+.006,N,S,-.207);
  // Real two return slots are cut out of the vertical face rather than mapped on it.
  const zedges=[N,-1.57,-.74,.96,1.81,S];const xc=X.at(-1)+.006;
  for(let k=0;k<5;k++){
   const n=zedges[k],s=zedges[k+1],isVent=k===1||k===3;if(!isVent){face(M.bulk,[[xc,ceil(xc,n)-.207,n],[xc,ceil(xc,n)+.016,n],[xc,ceil(xc,s)+.016,s],[xc,ceil(xc,s)-.207,s]],{back:true});continue;}
   const bot=ceil(xc,(n+s)/2)-.20,top=ceil(xc,(n+s)/2)-.010;
   box(M.metal,xc+.003,xc+.022,bot,bot+.015,n,s);box(M.metal,xc+.003,xc+.022,top-.015,top,n,s);for(const z of [n,s-.013])box(M.metal,xc+.003,xc+.023,bot,top,z,z+.013);
   box(M.metalDark,xc+.072,xc+.082,bot+.009,top-.008,n+.01,s-.01);for(let y=bot+.030;y<top-.014;y+=.024){box(M.metal,xc+.012,xc+.049,y,y+.006,n+.013,s-.013);}box(M.red,xc+.006,xc+.009,bot+.06,bot+.073,(n+s)/2-.012,(n+s)/2+.012);
  }
  // Top sheet and end returns close the slab for GLB/outside inspection.
  box(M.core,L-.102,R+.102,2.914,PLENUM,N-.102,S+.102);
  for(const [l,r] of [[-2.215,-.925],[-.595,.695],[1.005,2.265]]){const cy=2.715,z=-2.700;box(M.metal,l,r,cy-.018,cy+.029,z-.106,z+.032);box(M.strip,l+.010,r-.010,cy-.021,cy-.017,z-.094,z+.020);for(const u of [l+.085,r-.085])box(M.metal,u-.011,u+.011,cy+.028,Math.max(cy+.035,ceil(u,z)-.001),z-.03,z-.006);}
  // Small recessed grille in the perimeter, near the rear/right corner.
  const bx=2.91,bz=2.96,by=ceil(bx,bz)-.213;box(M.metal,bx-.145,bx+.145,by-.003,by+.010,bz-.12,bz+.12);for(let i=-5;i<=5;i++)box(M.trim,bx-.111,bx+.111,by-.005,by-.003,bz+i*.017,bz+i*.017+.006);
 });
 const hall=stage('IV / 门外有限背景 · 未测区域中性闭合',()=>{box(M.hallFloor,R-.008,5.73,-.07,-.003,-3.63,3.25);box(M.hall,5.65,5.715,0,2.64,-3.63,3.25);box(M.hallWood,5.632,5.656,.79,.85,-3.63,3.25);box(M.hall,R+.03,5.72,2.62,2.69,-3.63,3.25);},'inferred');hall.userData.hideInSection=true;
 return root;
}
