import { RIGHT } from './construction.js';
import { wall, door, threshold, windowUnit, ceiling } from './architecture.js';
import { cabinet, ceilingSign, exitLight, fountain } from './fixtures.js';
import { returnLanding } from './landings.js';

function frontage(c, a, b, doors, windows, room = false) {
  const mid = (a+b)/2, face = c.at(0,mid,-RIGHT);
  const openings = doors.map(([z,w]) => [z-mid,w,0,2.38])
    .concat(windows.map(([z,w]) => [z-mid,w,1.77,2.34]));
  wall(face,b-a,openings);
  if (room) {
    let start = a;
    for (const [z,w] of [...doors, [b,0]]) {
      const stop = z - w/2;
      if (stop > start) face.box('cream',(start+stop)/2-mid,.463,-.063,stop-start,.816,.014);
      start=z+w/2;
    }
  }
  for (const [z,w,open,side] of doors) {
    const d = face.at(z-mid,0);
    door(d,w,open,side);
    if (open) threshold(d,w-.17);
    if (open && !room) {
      d.box('landing',0,1.169,-.66,w,2.34,.08);
      for (const sign of [-1,1]) d.box('plaster',sign*(w/2+.03),1.16,-.34,.06,2.32,.64);
      d.box('lino',0,-.035,-.34,w,.070,.68);
    }
  }
  for (const [z,w] of windows) {
    const f = face.at(z-mid,0);
    windowUnit(f,w,1.77,2.34,{panes:2,transom:.052});
    if (!room) f.box('dark',0,2.051,-.069,w-.03,.52,.016);
  }
}

function windows(c, a, b, bays) {
  const len=b-a, bay=len/bays, w=bay-.42, f=c.at(-1.94,(a+b)/2,RIGHT);
  const holes=Array.from({length:bays},(_,i)=>[-len/2+(i+.5)*bay,w,.175,2.59]);
  wall(f,len,holes);
  for(const [u] of holes) {
    windowUnit(f.at(u,0),w,.175,2.59,{rail:true,panes:2,transom:.37});
    const out=f.layer('exterior').at(u,0);
    out.box('magenta',0,1.61,-3.58,bay,.24,.25);
    out.box('magenta',-bay/2+.13,.35,-3.58,.244,2.30,.27);
    out.box('sash',0,-.70,-3.61,bay,.166,.23);
    for(let k=0;k<3;k++) {
      const x=(k-1)*bay/3;
      out.box('glass',x,.39,-3.65,bay/3-.023,1.86,.018);
      out.box('sash',x-bay/6,.39,-3.64,.037,1.88,.059);
    }
    out.picture('skyline',0,1.60,-9.5,bay+.012,4.75);
  }
}

function board(c, z, id, w, h = .74, y = 1.45) {
  const f=c.at(0,z,-RIGHT);
  f.box('pin',0,y,.076,w+.024,h+.026,.028);
  f.picture(id,0,y,.094,w,h);
}

function photoLine(c) {
  const f=c.at(0,.74,-RIGHT);
  const h=1.07,w=2.17;
  f.box('pin',0,1.62,.076,w,h,.029);
  f.picture('night',0,1.62,.094,w,h);
  // Rope hangs in arcs between tacks. Sheets on the nearer rows stand proud of the felt.
  const prints=['nightSand','nightCar','nightRoad','nightSky'];
  for (let row=0;row<2;row++) {
    const y=1.80-row*.405;
    for (let k=0;k<8;k++) {
      const u=-1.02+k*.255, sag=t=>-.064*Math.sin(t*Math.PI);
      f.rod('edge',[u,y+sag(k/8),.110],[u+.255,y+sag((k+1)/8),.110],.004);
    }
    for(let k=0;k<4;k++){
      const u=-.79+k*.52, hang=y-.064*Math.sin((k+.65)/4.6*Math.PI), twist=(k%3-1)*.032;
      f.picture(prints[(k+row*2)%4],u,hang-.135,.121,.216,.291,0,0,twist);
      f.box('oak',u,hang+.006,.128,.014,.044,.017,0,0,twist);
    }
  }
}

function displays(c) {
  const f=c.at(0,4.68,-RIGHT);
  f.box('green',0,1.418,.080,3.72,.656,.029);
  f.picture('historyWide',0,1.418,.098,3.68,.635);
  for(const [x,y,id,w,h] of [[-.71,1.437,'historySheet',.28,.35],[.79,1.53,'historyText',.46,.226],[.65,1.264,'historyPair',.197,.251]]) {
    f.picture(id,x,y,.107,w,h);
    f.instance(f.batch.ball,'red',x,y+h/2-.01,.115,.006,.006,.006);
  }
  board(c,7.02,'culture',.98,.99,1.59); board(c,9.02,'culture2',2.69,.62);
  photoLine(c);
  board(c,-3.58,'science',1.69,.92,1.56); board(c,-5.45,'portraits',1.88,.65);
  board(c,-9.62,'papers',2.63,.74); board(c,-12.92,'principled',2.16,.81);
  board(c,-17.40,'blacks',3.39,.82);
  const plaque=c.at(0,-2.63,-RIGHT);
  plaque.box('edge',0,1.75,.087,.237,.236,.047);
  plaque.picture('plate503',0,1.75,.114,.231,.231);
  plaque.picture('language',0,1.47,.088,.209,.239);
  cabinet(c.at(0,-6.52,-RIGHT),true);
  const tv=c.at(0,-21.01,-RIGHT);
  tv.box('dark',0,1.65,.124,.66,.67,.12);
  tv.box('black',0,1.65,.199,.613,.606,.047);
  tv.box('screen',0,1.65,.228,.55,.546,.014);
  tv.box('red',.23,1.369,.237,.013,.006,.005);
}

export function galleries(c, plant) {
  c.floor(-1.94,0,-22,13); ceiling(c,-1.94,0,-22,13);
  frontage(c,-6.52,0,[[-1.63,1.61,true,true]],[[-5.02,1.84]],true);
  frontage(c,6.33,13,[[11.69,1.35,true,false]],[[8.53,2.07]],true);
  frontage(c,0,6.33,[[2.48,1.06,false,false]],[[4.82,2.08]]);
  frontage(c,-22,-6.52,[[-20.01,1.16,true],[-15.08,1.09,false],[-7.56,1.14,true]],[[-11.05,1.96],[-17.74,1.67]]);
  displays(c); windows(c,-20.06,2.60,8);
  const end=c.at(-.97,13,Math.PI);
  wall(end,1.94,[[0,1.42,.86,2.64]],'landing');
  windowUnit(end,1.42,.86,2.64,{panes:3,transom:.38,view:'skyline'});
  plant(c,-1.59,12.55,.98);
  const short=c.at(-1.94,8.8,RIGHT);
  wall(short,8.4,[[3.15,.88,0,2.055]],'landing');
  fountain(short.at(3.15,0));
  ceilingSign(c,-.97,3.93);
  for(const z of [-18.54,-11.76,-3.89]) exitLight(c.at(0,z,-RIGHT),0,.447,.075);

  const s=c.at(-1.94,-22,RIGHT);
  s.floor(-1.94,0,-17,0); ceiling(s,-1.94,0,-17,0);
  frontage(s,-17,0,[[-12.09,1.13,true],[-6.70,1.12,false],[-.91,1.12,true]],[[-14.62,1.5],[-9.23,1.66],[-4.04,1.64]]);
  windows(s,-17,0,6);
  board(s,-3.41,'economics',3.01,.81); board(s,-5.57,'business',1.02,.88);
  board(s,-9.42,'principled',3.79,.81); board(s,-14.62,'papers',3.46,.83);
  for(const z of [-4.64,-14.08]) exitLight(s.at(0,z,-RIGHT),0,.447,.076);
  // The opening at the shared pier is exactly the width of the return gallery.
  returnLanding(s,plant);
}
