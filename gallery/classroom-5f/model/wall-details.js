/** All device bodies bear against the reconstructed finish (local d=0),
 * not against the old far-off scanning/prism depth used by the wall atlas.
 * XY = viewer's right / world up. +Z = towards the room. No billboards. */
import dialURL from '../assets/fixtures-v3/details/dial.png';
import survey from '../assets/fixtures-v3/details/survey.json';

/** Remove only the superseded geometry; preserve real wire and original sign. */
export function keepOldWallDetail(p){
  if(p.wall==='xn' && p.g==='指针挂钟') return false;
  if(p.wall==='xp' && p.g==='走廊墙 · 温控键与开关') return false;
  if(p.wall==='zn' && p.g==='演示区按钮与标牌' && ['门侧面板','插座'].includes(p.n)) return false;
  if(p.wall==='xn' && p.g==='时钟下方插座与真实软电线' && /^插座 [12]$/.test(p.n)) return false;
  return true;
}

const tau = Math.PI*2;
const mountBack=-.00065; // seat 0.65 mm INTO plaster; never leave a hovering plate
function loop(w,h,r,cx=0,cy=0){
  r=Math.min(r,w/2,h/2);const pts=[];
  for(let i=0;i<4;i++){
    const ox=cx+(i===0||i===3?1:-1)*(w/2-r),oy=cy+(i<2?1:-1)*(h/2-r);
    for(let j=0;j<=6;j++){const a=(i+j/6)*tau/4;pts.push([ox+r*Math.cos(a),oy+r*Math.sin(a)]);}
  }return pts;
}
// Closed rounded molded solids; each profile section is [depth,width,height,
// corner radius, optional offset x/y]. Inset frame sections can turn inward.
function loft(T,sections,{capBack=true,capFront=true}={}){
  const pos=[],idx=[],rings=[];
  for(const [z,w,h,r,x,y] of sections){const q=loop(w,h,r,x,y);rings.push(q);for(const [u,v] of q)pos.push(u,v,z);}
  const n=rings[0].length;
  for(let k=0;k<sections.length-1;k++)for(let i=0;i<n;i++){
    const a=k*n+i,b=k*n+(i+1)%n;idx.push(a,b,b+n,a,b+n,a+n);
  }
  function cap(k,back){const q=rings[k],z=sections[k][0],c=pos.length/3;pos.push(sections[k][4]||0,sections[k][5]||0,z);
    for(const [u,v] of q)pos.push(u,v,z);
    for(let i=0;i<n;i++){const a=c+1+i,b=c+1+(i+1)%n;if(back)idx.push(c,b,a);else idx.push(c,a,b);}
  }
  if(capBack)cap(0,true);if(capFront)cap(sections.length-1,false);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();return g;
}
function puck(T,r,z,d){const g=new T.CylinderGeometry(r,r,d,64);g.rotateX(Math.PI/2);g.translate(0,0,z-d/2);return g;}
function turned(T,profile){const g=new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r,z)),128);g.rotateX(Math.PI/2);return g;}
function block(T,w,h,k,f,r=.002,bevel=.0006){
  const a=Math.min(bevel,.4*(f-k),.4*r);
  return loft(T,[[k,w-a,h-a,r],[k+a*.7,w,h,r],[f-a,w,h,r],[f,w-2*a,h-2*a,Math.max(.0002,r-a)]]);
}

export async function makeWallDetails(T,renderer){
  const dial=await new T.TextureLoader().loadAsync(dialURL);dial.colorSpace=T.SRGBColorSpace;
  dial.name='壁钟 / 1–12 正印数字、60 分格';dial.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()||4);
  const root=new T.Group();root.name='墙面实物 / 挂钟、门侧控制组、开关';
  root.userData={datum:survey.datum,observed:survey.observed,inferredDescription:survey.inferred};
  const mats={},m=(key,name,color,roughness,metalness=0,extra={})=>mats[key]=new T.MeshStandardMaterial({name,color,roughness,metalness,...extra});
  m('case','壁钟侧壳 / 石墨色缎面','#45413e',.39,.17);m('ring','卷边表圈 / 枪灰色涂层','#504d49',.31,.34);
  m('joint','狭缝内衬 / 暖灰','#817a70',.78);m('ink','烤漆指针 / 炭黑','#292823',.46,.06);
  m('pin','表心轴帽 / 灰黑金属','#494640',.29,.48);m('dial','哑光印刷盘面 / 无品牌','#ffffff',.73,0,{map:dial});
  m('crystal','极薄透明表镜 / 无烘焙眩光','#e6eeec',.13,.025,{transparent:true,opacity:.055,depthWrite:false});
  m('ivory','照明开关 / 暖白 ABS','#ded9cf',.44);m('key','翘板致动器 / 象牙白','#e5e0d5',.42);
  m('caseA','第一温控盒 / 中性暖白','#dedbd4',.43);m('caseB','第二温控盒 / 乳灰','#d6d1c8',.45);
  m('seal','暗色仪表密封唇 / 胶料','#403e39',.8);m('lcdA','暗显示窗 A / 不设虚构读数','#4f4e44',.26,.065);
  m('lcdB','暗显示窗 B / 不设虚构读数','#403e36',.23,.08);m('cream','弱电/接线面板 / 奶油色','#d5c5a6',.51);
  m('tab','小型灰色贴墙件 / 用途未辨','#a4a0a3',.56);m('clearTab','浅色固定片 / 用途未辨','#d9d2c8',.57);
  m('port','内孔暗壁 / 阴面','#46423d',.85);m('plug','电源插头 / 暖灰','#d8d2c8',.53);
  const group=(parent,name,x=0,y=0,z=0)=>{const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;};
  function mesh(g,n,geom,mat,x=0,y=0,z=0){const o=new T.Mesh(geom,mats[mat]);o.name=n;o.position.set(x,y,z);o.castShadow=mat!=='crystal';o.receiveShadow=mat!=='crystal';g.add(o);return o;}
  // UI evidence mode accepts boolean flags on individual mesh nodes only here.
  function inferredMesh(...args){const o=mesh(...args);o.userData.inferred=true;return o;}
  const frames={};for(const [wall,[origin,right,normal]] of Object.entries(survey.frames)){
    const g=group(root,'贴墙设备 / '+wall,...origin);g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(...right),new T.Vector3(0,1,0),new T.Vector3(...normal)));frames[wall]=g;
  }
  const C=survey.clock,r=C.radius,clock=group(frames[C.wall],'壁钟 / 双针固定于扫描时刻',...C.center);
  const [hh,mm]=C.timeEstimate;clock.userData={id:'wall-clock',wall:C.wall,backDatum:mountBack,outerRadius:r,timeEstimate:C.timeEstimate,
    observed:'深色圆框、浅色盘面与两根黑色指针；扫描约 4:06，非实时时钟。',inferredDescription:'数字字形、刻度、表镜及不可见的支承剖面按常见壁钟补全，无厂家标记。'};
  inferredMesh(clock,'压墙挂钟底座',puck(T,r*.84,.008,.008-mountBack),'case');
  mesh(clock,'钟壳 / 背部缩口及弧面侧壁',turned(T,[[0,.006],[r*.84,.006],[r*.878,.008],[r*.899,.0105],[r*.951,.019],[r*.982,.029],[r*.987,.033],[r*.984,.040],[r*.975,.043],[r*.951,.043],[r*.944,.041],[r*.942,.0352],[0,.0352]]),'case');
  // This annular turning is an actual cross-section, not a circular sprite.
  const ringProfile=[[r*.964,.030],[r*.988,.030],[r*.998,.033],[r,.0438],[r*.998,.047],[r*.988,.049],[r*.971,.0501],[r*.960,.0498],[r*.949,.0482],[r*.944,.046],[r*.944,.037],[r*.957,.034],[r*.964,.030]];
  mesh(clock,'钟圈 / 折边、内坡与表镜压口',turned(T,ringProfile),'ring');
  const faceDepth=.0358;
  inferredMesh(clock,'有向程序印字表盘 / 12 在上、3 在右',new T.CircleGeometry(r*.953,128),'dial',0,0,faceDepth);
  // Leave actual air between the two stamped blades; no coplanar overlapping ink.
  function hand(name,len,tail,w,depth,clockwise,minute){
    const sh=new T.Shape(),outline=[[-w*.34,-tail],[-w*.53,-tail*.28],[-w*.50,len*.08],[-w*.28,len*.87],[0,len],[w*.26,len*.91],[w*.50,len*.08],[w*.52,-tail*.27],[w*.34,-tail]];
    sh.moveTo(...outline[0]);for(const xy of outline.slice(1))sh.lineTo(...xy);sh.closePath();
    const geo=new T.ExtrudeGeometry(sh,{depth:minute?.00085:.0011,bevelEnabled:false,curveSegments:1});const o=inferredMesh(clock,name,geo,'ink',0,0,depth);o.rotation.z=-clockwise*Math.PI/180;
    o.userData.clockwiseDegrees=clockwise;return o;
  }
  hand('独立冲压时针',r*.50,r*.128,r*.055,.0374,(hh%12)*30+mm*.5,false);
  hand('独立冲压分针',r*.739,r*.041,r*.036,.0394,mm*6,true);
  inferredMesh(clock,'中心压轴',puck(T,r*.039,.0425,.004),'pin');
  // Very slight curvature rather than a photographic glare baked over the digits.
  inferredMesh(clock,'低弧透明护镜',turned(T,[[r*.951,.0464],[r*.83,.0477],[r*.60,.0487],[r*.28,.0493],[0,.0495]]),'crystal');

  function body(g,w,h,front,key){
    inferredMesh(g,'压墙底板 / 暗色内缩边',block(T,w-.0036,h-.0036,mountBack,.0036,.0025,.0004),'joint');
    mesh(g,'扣装外壳 / 倒角侧封边',loft(T,[[.00285,w-.0034,h-.0034,.0024],[.0047,w-.0007,h-.0007,.0029],[front-.0017,w,h,.0034],[front-.00045,w-.0012,h-.0012,.0034],[front,w-.0023,h-.0023,.003]]),key);
  }
  function rocker(g,w,h,front,count){
    const wp=w*.885,hp=h*.85,slot=.00145,each=(wp-slot*(count-1))/count;
    inferredMesh(g,'翘板背后窄缝',block(T,wp+.0014,hp+.0018,front-.0004,front+.0008,.0018,.0003),'joint');
    for(let i=0;i<count;i++){
      const key=inferredMesh(g,'独立翘板 '+(i+1),block(T,each,hp,-.0037,.00275,.0017,.00065),'key',-wp/2+each/2+(slot+each)*i,0,front+.00215);
      key.rotation.x=(i===count-1?-1:1)*.038;
    }
    g.userData.inferredDescription='纵向分片可见；翘板数、开关状态与回路归属是推定，未指定各键用途。';
  }
  function controller(g,w,h,id){
    const key=id.endsWith('a')?'caseA':'caseB',screen=id.endsWith('a')?'lcdA':'lcdB',f=.0189,front=.0136;
    body(g,w,h,front,key);
    const wo=w*.748,ho=h*.57,offset=h*.075;
    mesh(g,'显示面框 / 真实凹窗',loft(T,[[front-.00055,w-.0025,h-.0025,.003],[f-.0011,w-.0028,h-.0028,.0032],[f,w-.0047,h-.0047,.0028],[f,wo+.0028,ho+.0028,.0021,0,offset],[f-.00065,wo+.001,ho+.001,.0013,0,offset],[f-.0022,wo,ho,.0012,0,offset]],{capFront:false,capBack:false}),key);
    mesh(g,'液晶窗内沿 / 回缩阴缝',block(T,wo+.0014,ho+.0014,front-.0001,f-.00235,.0011),'seal',0,offset);
    mesh(g,'未亮显示窗 / 无杜撰字符',block(T,wo-.0015,ho-.0015,f-.0027,f-.00165,.0012,.00036),screen,0,offset);
    const btnCount=key==='caseA'?2:3,fieldW=w*.70,bw=(fieldW-.0015*(btnCount-1))/btnCount;
    for(let i=0;i<btnCount;i++)inferredMesh(g,'无字浅按键 '+(i+1),block(T,bw,h*.104,f-.00065,f+.00095,.0014,.00045),key,-fieldW/2+bw/2+(bw+.0015)*i,-h*.323);
    g.userData.observed='两只浅壳深窗并排，黑色窗口轮廓与高度可辨。';g.userData.inferredDescription='按空调/环境控制器补全；具体型号、屏幕内容、实体键数与布局无法辨认。没有虚构温度、图标或品牌。';
  }
  // Socket recesses are holes through a raised plate above a dark return,
  // not opaque black-painted lines superimposed on a flush wall photograph.
  function perforated(g,w,h,front,key,slots){
    const shape=new T.Shape();const outer=loop(w,h,.0028);shape.moveTo(...outer[0]);outer.slice(1).forEach(p=>shape.lineTo(...p));shape.closePath();
    for(const [x,y,sw,sh,ang] of slots){const path=new T.Path();const pts=loop(sw,sh,.00058).reverse().map(([a,b])=>[x+a*Math.cos(ang)-b*Math.sin(ang),y+a*Math.sin(ang)+b*Math.cos(ang)]);path.moveTo(...pts[0]);pts.slice(1).forEach(p=>path.lineTo(...p));path.closePath();shape.holes.push(path);}
    inferredMesh(g,'孔内遮光衬底',block(T,w*.95,h*.95,front-.0002,front+.00038,.002),'port');
    inferredMesh(g,'开孔饰面 / 孔壁有深度',new T.ExtrudeGeometry(shape,{depth:.0025,bevelEnabled:false,curveSegments:2}),key,0,0,front+.0005);
  }
  const names={'door-light':'门侧照明翘板','room-control-a':'门侧空调控制器 A','room-control-b':'门侧空调控制器 B','cream-jack':'门侧浅色接线板','upper-door-outlet':'门侧高位插座','upper-door-tab':'门侧小灰色固定片','front-light':'书写板旁照明翘板','front-outlet':'讲授角高位插座','clock-tab':'钟下灰色固定片','clock-small-tab':'钟下浅色固定片','corded-outlet':'钟下有线插座'};
  for(const p of survey.plates){
    const [l,r,b,t]=p.box,w=r-l,h=t-b;const g=group(frames[p.wall],names[p.id],(r+l)/2,(t+b)/2);
    g.userData={id:p.id,wall:p.wall,wallBox:p.box,backDatum:mountBack,observed:'位置、外轮廓及相对尺度来自经校准正射。'};
    if(p.kind==='controller'){controller(g,w,h,p.id);continue;}
    if(['tab','faintTab'].includes(p.kind)){
      const faint=p.kind==='faintTab';mesh(g,'小型贴墙基片',block(T,w,h,mountBack,faint?.0017:.0028,.003),'clearTab');
      if(!faint)mesh(g,'浅凸面 / 未辨明的小固定件',block(T,w*.92,h*.91,.00225,.0045,.003), 'tab');
      g.userData.inferredDescription='仅重建可辨固定片，不武断标作遥控按钮或第三控制器。';continue;
    }
    const f=.0092,k=p.kind==='connector'?'cream':'ivory';body(g,w,h,f,k);
    if(p.kind==='rockers')rocker(g,w,h,f,3);
    else if(p.kind==='connector'){
      perforated(g,w*.87,h*.85,f,k,[[.006,-.007,.006,.008,-.10],[-.006,-.007,.006,.008,.10]]);
      g.userData.inferredDescription='中央若干小孔可见，仅补成浅色接线面板，孔位/用途未考证。';
    }else{
      const slots=[[0,.017,.0037,.009,0],[-.012,-.008,.0038,.011,-.55],[.012,-.008,.0038,.011,.55]];
      perforated(g,w*.88,h*.85,f,k,slots);
      g.userData.inferredDescription='小孔形状与插接结构按通用插座推定，未附电气额定参数。';
      if(p.kind==='plug'){
        // Actual retained cable starts at (u=3.389,y=1.995,d=.043).
        const x=3.389-(l+r)/2,y=1.995-(b+t)/2;
        mesh(g,'线缆插头 / 从墙口通往原线',block(T,.025,.039,.0108,.0446,.004,.0015),'plug',x,y+.006);
      }
    }
  }
  return root;
}
