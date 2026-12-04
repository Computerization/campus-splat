import { RIGHT } from './construction.js';
import { wall, windowUnit, ceiling } from './architecture.js';
import { textFace } from './fixtures.js';

function clock(c, x) {
  const T = c.T, canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d');
  g.fillStyle = '#faf8ed'; g.fillRect(0,0,256,256);
  g.translate(128,128); g.fillStyle = '#393b38'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '20px Arial';
  for (let i = 0; i < 60; i++) {
    const a = i * Math.PI / 30;
    const r = i%5 ? 112 : 106;
    g.strokeStyle='#393b38'; g.lineWidth=i%5 ? 1.3 : 3;
    g.beginPath(); g.moveTo(Math.sin(a)*r,-Math.cos(a)*r); g.lineTo(Math.sin(a)*117,-Math.cos(a)*117); g.stroke();
    if (i % 5 === 0) g.fillText(String(i / 5 || 12),Math.sin(a)*90,-Math.cos(a)*90);
  }
  for (const [a, len, w] of [[-.87,65,5],[1.91,95,3]]) {
    g.lineWidth=w; g.beginPath(); g.moveTo(0,0); g.lineTo(Math.sin(a)*len,-Math.cos(a)*len); g.stroke();
  }
  const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace;
  c.instance(c.batch.cyl,'dark',x,2.31,.101,.162,.039,.162,RIGHT);
  c.instance(new T.CircleGeometry(.150,48),new T.MeshBasicMaterial({name:'Clock dial',map}),x,2.31,.124,1,1,1);
}

function board(c, daylight) {
  const x = -.12, y = 1.67, z = .13;
  c.box('dark',x,y,z,4.47,1.46,.10);
  c.box('screen',x,y,z+.058,2.13,1.33,.018);
  for (const s of [-1,1]) {
    c.box('sash',x+s*2.215,y,z+.052,.032,1.47,.043);
    const u = x + s * (daylight ? 1.05 : 1.63), w = daylight ? 2.10 : 1.14;
    c.box('sash',u,y,z+.085,w,1.38,.027);
    c.box('white',u,y,z+.108,w-.035,1.344,.019);
    c.box('metal',u-s*(w/2-.10),1.044,z+.129,.089,.023,.017);
  }
  for (const h of [.93,2.402]) c.box('edge',x,h,z+.076,4.49,.046,.095);
  for (const d of [.199,.258]) c.box('dark',x,.921,d,4.44,.021,.018);
  c.box('sash',x,.908,.213,4.44,.016,.12);
  const r = c.layer('roof');
  for (const u of [-1.61,0,1.61]) {
    for (const end of [-.60,.60]) r.rod('steel',[u+end,2.78,.42],[u+end,2.58,.42],.008);
    r.box('sash',u,2.55,.42,1.47,.062,.112);
    r.box(daylight ? 'white' : 'led',u,2.513,.42,1.42,.016,.082);
  }
}

function flag(c, x, z) {
  c.rod('gold',[x,.03,z],[x,2.47,z],.012);
  const pos = [], idx = [];
  for (let j = 0; j <= 14; j++) for (let i = 0; i <= 8; i++) {
    const t = j/14, s = i/8;
    pos.push(.025 + s*(.065+.206*t), 2.42-t*(1.26-.31*s), .014+s*.046+t*.062*Math.sin(12*s+1.7*t));
    if (j < 14 && i < 8) { const k = j*9+i; idx.push(k,k+9,k+1,k+1,k+9,k+10); }
  }
  const geo = new c.T.BufferGeometry();
  geo.setAttribute('position',new c.T.Float32BufferAttribute(pos,3)); geo.setIndex(idx); geo.computeVertexNormals();
  const cloth = new c.T.MeshStandardMaterial({ name:'Red flag cloth',color:0xa72439,side:c.T.DoubleSide,roughness:.98 });
  c.instance(geo,cloth,x,0,z,1,1,1);
}

function shelving(c, daylight) {
  const start = daylight ? -5.98 : -6.32, end = daylight ? -.26 : -.92;
  const depth = .384, x = 6.755, units = 3, bay = (end-start)/units;
  for (let j = 0; j < units; j++) {
    const mid = start + (j + .5)*bay;
    for (const y of [.033,.367,.708]) c.box(y > .7 ? 'counter' : 'white',x,y,mid,depth,.033,bay-.007);
    c.box('white',x+.180,.369,mid,.016,.65,bay-.014);
    for (let i = 0; i < 5; i++) {
      const z = mid-bay/2+.01+i*(bay-.02)/4;
      c.box('white',x,.365,z,depth,.645,.018);
      if (i === 4 || (i+j)%3 !== 0) continue;
      const v = z+bay/8;
      for (let k=0;k<2+j;k++) c.box(k%3 ? 'white':'pin',x-.018,.062+k*.018,v,.239,.016,.27,0,(k-1)*.043);
    }
  }
  c.block(6.54,6.95,start,end);
  if (!daylight) {
    c.box('white',6.72,.26,-.64,.44,.52,.46);
    c.box('counter',6.72,.53,-.64,.45,.028,.47);
    for (const z of [start+.02,end-.02]) c.box('pink',6.565,.708,z,.044,.044,.049);
    return;
  }
  // Small cups and awards line the sill in the daylight room, clip 1 at 01:21.
  for (let i=0;i<8;i++) {
    const z = -.76 - .154*i, h=.105+(i%3)*.036, mat=i%3 ? 'gold':'metal', base=1.076;
    c.box('edge',6.89,base+.013,z,.064,.026,.071);
    c.cyl(mat,6.89,base+.052,z,.014,.07);
    const cup = new c.T.CylinderGeometry(.040,.014,h,12,1,true);
    c.instance(cup,mat,6.89,base+.083+h/2,z,1,1,1);
    for (const s of [-1,1]) c.rod(mat,[6.89,base+.09,z+s*.022],[6.89,base+.08+h*.81,z+s*.048],.004);
  }
}

function consoleDesk(c, x, z, daylight) {
  const desk=c.at(x,z), top=.86;
  desk.box('counter',0,.031,0,.99,.062,.46);
  for (const u of [-.482,.482]) desk.box('counter',u,.451,0,.028,.80,.46);
  desk.box('counter',0,top,0,1.00,.033,.49);
  desk.box('white',0,.46,.215,.94,.78,.022);
  desk.box('counter',0,.386,0,.94,.026,.45);
  for (const u of [-.235,.235]) desk.box('white',u,.219,-.224,.455,.31,.022);
  desk.box('white',0,.739,-.231,.94,.15,.023);
  desk.box('dark',0,.739,-.245,.105,.031,.012);
  for (let i=0;i<4;i++) desk.box('white',.22,.431+i*.021,-.02,.30,.015,.23,0,i*.038);
  for (const u of [-.482,.482]) desk.box('white',u,.944,0,.027,.165,.465);
  desk.box('white',0,.948,-.228,.94,.172,.023);
  desk.block(-.506,.506,-.256,.256);
  if (!daylight) {
    desk.picture('consolePlate',0,.943,-.245,.565,.145,0,Math.PI);
    for (const [u,v,y] of [[-.40,.01,.879],[-.60,-.012,.763]]) {
      desk.cyl('pink',u,y+.009,v,.036,.018);
      desk.instance(desk.batch.ball,'aqua',u,y+.072,v,.043,.073,.041);
      desk.cyl('aqua',u,y+.143,v,.017,.043);
      desk.box('pink',u+.014,y+.171,v,.066,.018,.021);
    }
    desk.box('aqua',-.32,.914,-.068,.161,.073,.096);
    for (const [i,mat] of ['white','red','dark','blue'].entries()) {
      desk.rod(mat,[-.374,.954+i*.004,-.08],[-.273,.954+i*.004,-.049],.005);
    }
    const cable = [[.31,.89,-.06],[.49,.84,-.21],[.58,.62,-.29],[.60,.26,-.29],[.47,.16,-.31],[.29,.28,-.27],[.22,.56,-.215]];
    const g = new c.T.TubeGeometry(new c.T.CatmullRomCurve3(cable.map(p=>new c.T.Vector3(...p))),30,.0055,6,false);
    desk.instance(g,'black',0,0,0,1,1,1);
  }
}

function entryCorner(c) {
  const front = c.at(3.5,0,Math.PI);
  for (const [u,w,h] of [[2.26,.164,.246],[2.53,.125,.142]]) {
    front.box('white',u,2.12,.106,w,h,.082);
    front.box('sash',u,2.13,.150,w-.029,h-.037,.009);
  }
  front.picture('controls',2.74,1.62,.077,.19,.38);
  c.box('oak',.43,.414,-.351,.53,.828,.46);
  c.box('white',.42,.838,-.351,.545,.024,.47);
  c.box('white',.43,.969,-.35,.21,.237,.14);
  c.picture('classSign',.74,1.38,-.096,.52,.326,0,Math.PI);
  for (const [x,z] of [[.82,-.36],[.94,-.29],[.98,-.42]]) c.rod('steel',[x,.12,z],[x+.034,1.34,z-.019],.009);
  c.cyl('aqua',.80,.11,-.27,.113,.22);
  c.box('dark',1.83,.195,-.20,.224,.39,.221);
  c.box('black',1.83,.39,-.20,.227,.027,.227);
  c.cyl('blue',1.44,.226,-.23,.128,.45);
  c.rod('white',[1.43,.13,-.22],[1.5,.75,-.24],.019);
  const side=c.at(0,-2.82,RIGHT);
  for (const [u,mat] of [[-.16,'white'],[-.045,'dark'],[.07,'white'],[.21,'cream']]) {
    side.box('white',u,1.22,.074,.08,.092,.018);
    side.box(mat,u,1.22,.086,.051,.055,.010);
  }
}

export function classrooms(c) {
  for (const daylight of [false,true]) {
    const r = c.at(0,daylight ? 12.85 : 0);
    r.floor(0,7,-6.52,0,'lino');
    ceiling(r,0,7,-6.52,0,daylight ? 'windowRoom' : 'classroom');
    if (!daylight) {
      r.instance(r.batch.plane,'measuredFloor',3.5,.001,-3.26,7,6.52,1,-RIGHT);
      const roof=r.layer('roof');
      roof.instance(roof.batch.plane,'measuredCeiling',3.5,2.779,-3.26,7,6.52,1,-RIGHT);
    }
    const teach=r.at(3.5,0,Math.PI), back=r.at(3.5,-6.52);
    wall(teach,7,[],'room'); wall(back,7,[],'room'); board(teach,daylight);
    back.box('edge',0,1.68,.075,6.88,1.35,.033);
    back.box('felt',0,1.68,.102,6.82,1.31,.022);
    if (daylight) {
      back.picture('windowRoomDisplay',.25,1.68,.117,6.08,1.17);
      for(const [i, key] of ['roomArticle1','roomArticle2','roomArticle3','roomArticle4'].entries()){
        const u=-2.20+i*1.25;
        back.picture(key,u,1.65,.123,.81,.91);
        back.instance(back.batch.ball,'sash',u,2.092,.129,.006,.006,.006);
      }
      r.rod('skirt',[2.56,2.78,-4.81],[2.56,2.57,-4.81],.003);
      r.instance(r.batch.ball,'red',2.56,2.48,-4.81,.089,.102,.089);
      r.cyl('black',2.56,2.57,-4.81,.074,.029);
      r.cyl('dark',6.49,.242,-.34,.15,.484);
    } else {
      for (const [u,key] of [[1.99,'exam1'],[2.89,'exam2']]) {
        back.box('edge',u,1.68,.123,.556,.82,.016);
        back.picture(key,u,1.68,.136,.54,.80);
      }
      back.box('steel',2.45,2.52,.13,.51,.342,.19);
      back.box('dark',2.58,2.52,.231,.203,.291,.013);
      for (let i=0;i<8;i++) back.box('steel',2.58,2.39+i*.036,.246,.205,.015,.015,-.2);
      teach.box('dark',-2.69,1.65,.082,.57,.84,.027);
      teach.box('white',-2.69,1.65,.102,.53,.80,.017);
      teach.box('steel',-2.34,1.19,.138,.31,.42,.143);
      for (let i=0;i<8;i++) teach.box('white',-2.47+i*.037,1.19,.213,.012,.38,.012);
      entryCorner(r);
    }
    const win=r.at(7,-3.26,-RIGHT);
    const holes=[[-1.8,1.92,1.075,2.55],[1.39,1.94,1.075,2.55]];
    wall(win,6.52,holes,'room');
    holes.forEach(([x,w,bot,top],i)=>windowUnit(win.at(x,0),w,bot,top,{
      panes:2,transom:.248,view:daylight?'roofView':i?'windowView':'evening',blind:daylight?0:i?.28:.51,
    }));
    if (daylight) win.picture('windowPlaque',-.20,1.78,.073,.385,.62);
    else clock(win,-.24);
    shelving(r,daylight);
    flag(r,6.66,-.27);
    consoleDesk(r.at(3.36,daylight?-1.15:-1.31,daylight?0:-RIGHT),0,0,daylight);
    if (!daylight) {
      const easel=r.at(6.28,-.31,-.11);
      easel.box('edge',0,.90,0,.51,.66,.040,.11);
      easel.box('dark',0,.90,-.026,.47,.61,.015,.11);
      for (const u of [-.209,.209]) easel.rod('edge',[u,.005,-.20],[u,1.21,0],.014);
    }
  }
}
