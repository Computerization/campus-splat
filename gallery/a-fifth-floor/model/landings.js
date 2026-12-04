import { RIGHT } from './construction.js';
import { wall, casing, ceiling, windowUnit } from './architecture.js';
import { bin, cabinet, caution, ceilingSign, exitLight, foldedFrames, fountain, pipe, textFace } from './fixtures.js';

function stairs(c, width, count, up, railSide) {
  const run = .277, rise = .158, sign = up ? 1 : -1;
  const length = run * count, end = sign * rise * count, landing = .77;
  const [x0,,z0] = c.point(0,0,0), [x1,,z1] = c.point(0,0,1);
  c.flights.push({ x0,z0,dx:x1-x0,dz:z1-z0,width,length,landing,rise,run,up });
  c.floors.push(c.rect(-width/2,width/2,0,length+landing));
  for (let i=0;i<count;i++) {
    const y=(i+(up?1:0))*rise*sign, z=i*run;
    c.box('stair',0,y-.099,z+run/2,width,.198,run);
    c.box('metal',0,y+.003,z+.015,width-.012,.012,.028);
    c.box('skirt',0,y+.002,z+.036,width-.018,.006,.010);
  }
  c.box('stair',0,end-.081,length+landing/2,width,.162,landing);
  const outer=-railSide*(width/2+.035), x=railSide*(width/2-.047);
  const angle=-Math.atan2(end,length), span=Math.hypot(end,length);
  for (const [mat,offset,h,thick] of [['landing',1.43,2.83,.088],['brown',.44,.88,.105],['oak',.92,.082,.12]]) {
    // Shear a vertical wall section along the pitch so its ends stay plumb.
    const geo=new c.T.BoxGeometry(thick,h,length), pos=geo.attributes.position;
    for(let k=0;k<pos.count;k++) pos.setY(k,pos.getY(k)+pos.getZ(k)*end/length);
    geo.computeVertexNormals();
    c.instance(geo,mat,outer,offset+end/2,length/2,1,1,1);
    c.box(mat,outer,end+offset,length+landing/2,thick,h,landing);
  }
  for (let j=0;j<=count*2;j++) {
    const z=j*run/2, y=sign*rise*j/2;
    c.rod('steel',[x,y-.03,z],[x,y+.926,z],j%6===0?.020:.009);
    if (j%6===0) c.box('sash',x,y+.003,z,.076,.018,.076);
  }
  c.box('oak',x,.944+end/2,length/2,.065,.060,span,angle);
  c.rod('steel',[x,.242,0],[x,.242+end,length],.013);
  c.block(x-.033,x+.033,0,length);
  c.block(outer-.041,outer+.041,0,length+landing);
  c.box('landing',0,end+1.32,length+landing,width+.075,2.66,.076);
  c.box('brown',0,end+.440,length+landing-.047,width,.88,.032);
  c.box('oak',0,end+.907,length+landing-.053,width,.062,.043);
  const roof=c.layer('roof');
  if (up) {
    roof.box('plaster',0,2.89+end/2,length/2,width+.08,.15,span,angle);
  } else {
    // Flat soffit over the lower flight terminates above the half-landing.
    roof.box('plaster',0,2.68,length*.38,width+.08,.21,length*.76);
    roof.box('plaster',0,2.05,length*.88,width+.08,1.15,length*.24);
  }
  roof.box('plaster',0,end+2.73,length+landing/2,width+.08,.17,landing+.08);
  c.block(-width/2,width/2,length+landing-.04,length+landing+.04);
  return end;
}

function guard(c, width) {
  c.rod('oak',[-width/2,.976,0],[width/2,.976,0],.037);
  for(let j=0;j<=8;j++) {
    const x=-width/2+width*j/8;
    c.rod('steel',[x,.016,0],[x,.947,0],j%4===0?.020:.009);
  }
  c.rod('metal',[-width/2,.146,0],[width/2,.146,0],.012);
  c.block(-width/2,width/2,-.042,.042);
}

function lift(c, plant) {
  c.floor(-9.30,-1.94,2.60,4.60); ceiling(c,-9.30,-1.94,2.60,4.60,'smooth');
  c.floor(-9.30,-6.72,4.60,6.25); ceiling(c,-9.30,-6.72,4.60,6.25,'smooth');
  const front=c.at(-5.62,2.6), e=front.at(-2.16,0);
  wall(front,7.36,[[-2.16,1.23,0,2.34]],'landing');
  for(const s of [-1,1]) {
    e.box('metal',s*.579,1.16,0,.075,2.32,.20);
    e.box('steel',s*.264,1.07,-.039,.523,2.14,.057);
    e.picture(s<0?'liftLeft':'liftRight',s*.264,1.07,-.009,.519,2.133);
    e.box('sash',s*.528,1.081,-.015,.020,2.16,.030);
  }
  e.box('metal',0,2.282,0,1.23,.11,.202);
  e.box('dark',0,2.200,-.025,1.06,.050,.068);
  e.box('black',0,1.075,-.019,.006,2.15,.012);
  e.box('metal',.756,1.29,.080,.103,.38,.030);
  e.box('black',.756,1.345,.100,.054,.15,.016);
  textFace(e,'5', '#231d22','#d94a5b',.756,1.349,.111,.037,.077);
  e.instance(e.batch.cyl,'sash',.756,1.178,.102,.018,.009,.018,RIGHT);
  e.picture('liftPlates',.97,1.32,.078,.199,.277);
  e.block(-.61,.61,-.14,.04);
  e.box('porcelain',0,.003,.059,1.09,.006,.31);
  for(const z of [-.055,-.032,-.012]) e.box('steel',0,.007,z,1.10,.007,.009);
  wall(c.at(-9.3,4.43,RIGHT),3.66,[],'landing');
  const opposite=c.at(-4.33,4.60,Math.PI);
  wall(opposite,4.78,[[.26,1.08,0,2.32]],'landing');
  const curtain=opposite.at(.26,0);
  casing(curtain,1.08,2.32);
  curtain.picture('curtain',0,1.27,-.021,.917,1.97);
  curtain.block(-.53,.53,-.05,.05);
  cabinet(opposite.at(-1.72,0));
  const marker=c.at(-6.72,5.425,-RIGHT);
  wall(marker,1.65,[],'landing');
  textFace(marker,'5F','#a9aeab','#f1f1e9',-.18,1.79,.081,.45,.34);
  plant(c,-8.91,4.14,1.11,true);
  bin(c,-8.73,2.91); bin(c,-9.02,3.06); caution(c,-8.87,3.49);
  c.rod('steel',[-9.02,.073,3.26],[-9.02,.987,3.26],.011);
  c.box('aqua',-8.98,.057,3.28,.152,.063,.183);
  stairs(c.at(-7.59,6.25),1.73,9,false,-1);
  guard(c.at(-8.87,6.25),.81);
}

function sharedLanding(c, plant) {
  c.floor(-1.94,0,-27,-22); ceiling(c,-1.94,0,-27,-22,'smooth');
  const end=c.at(-.97,-27);
  wall(end,1.94,[[0,1.67,.89,2.65]],'landing');
  windowUnit(end,1.67,.89,2.65,{panes:3,view:'endBuilding',transom:.33});
  exitLight(end,0,.46,.078);
  const board=c.at(-1.94,-24.5,RIGHT);
  wall(board,5,[],'landing');
  for (const [id,u,w] of [['stars',-1.82,1.00],['ib',-.58,1.46],['study',.73,1.12]]) {
    board.box('pin',u,1.49,.076,w+.018,1.97,.023);
    board.picture(id,u,1.49,.092,w,1.96);
  }
  board.box('counter',1.81,1.47,.078,1.06,1.93,.028);
  board.picture('floorMark',1.81,1.613,.096,1.06,.906);
  plant(c,-1.55,-26.31,1.25); plant(c,-1.54,-25.48,.68);
  plant(c,-1.55,-23.49,.94); bin(c,-1.54,-22.96); caution(c,-1.43,-22.43);
  foldedFrames(c,-1.76,-26.69);
  const marker=board.at(1.91,0);
  marker.box('white',0,2.40,.101,.29,.205,.068);
  for (const u of [-.077,.077]) marker.instance(marker.batch.cyl,'sash',u,2.44,.142,.056,.016,.056,RIGHT);
  const alcove=c.at(0,-24.5,-RIGHT);
  wall(alcove,5,[[.295,2.84,0,2.78]],'landing');
  const lower=c.at(0,-24.91,RIGHT), upper=c.at(0,-23.50,RIGHT);
  const bottom=stairs(lower,1.4,10,false,-1);
  stairs(upper,1.4,10,true,1);
  plant(lower,-.33,3.29,.60,false,bottom); plant(lower,.41,3.33,.73,false,bottom);
  // Short return joining the two oak-capped rails, visible straight on in clip 5.
  c.rod('oak',[.022,.943,-24.26],[.022,.943,-24.15],.032);
  const service=c.at(-1.94,-22.29,RIGHT);
  pipe(service); cabinet(service.at(.41,0));
}

export function returnLanding(s, plant) {
  s.floor(-1.94,1.98,-19.19,-17); ceiling(s,-1.94,1.98,-19.19,-17,'smooth');
  const back=s.at(.02,-19.19);
  wall(back,3.92,[[-1.265,1.39,0,2.78],[.36,.88,0,2.055]],'landing');
  fountain(back.at(.36,0));
  wall(s.at(-1.94,-18.10,RIGHT),2.19);
  s.floor(-1.94,-.55,-21.33,-19.19); ceiling(s,-1.94,-.55,-21.33,-19.19,'smooth');
  wall(s.at(-1.245,-21.33),1.39);
  wall(s.at(-1.94,-20.26,RIGHT),2.14);
  const service=s.at(-.55,-20.26,-RIGHT);
  wall(service,2.14); cabinet(service.at(-.26,0));
  const turn=s.at(0,-17.04,Math.PI);
  wall(turn.at(-.98,0),1.96,[],'landing'); pipe(turn.at(-.12,0)); cabinet(turn.at(-.61,0));
  exitLight(s.at(.91,-17.53,Math.PI),0,2.48,0);
  ceilingSign(s,-1.22,-20.73);
  plant(s,-1.62,-20.96,.82); caution(s,-.87,-20.93);
  bin(s,1.41,-18.91); bin(s,1.71,-18.91);
  stairs(s.at(1.98,-17.59,RIGHT),.99,8,false,1);
  guard(s.at(1.98,-18.67,RIGHT),1.05);
}

export function landings(c, plant) {
  lift(c, plant);
  sharedLanding(c, plant);
}
