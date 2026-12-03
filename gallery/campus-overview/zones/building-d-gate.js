import * as THREE from 'three';

const pi = Math.PI;
const tau = 2 * pi;

/**
 * Sub-zone: Building D & Front Gate (low red link, west/east rotundas,
 * glazed hall, reading room interior with PRNG checkpoint, upper gallery,
 * gatehouse booth, pedestrian recess, scissor grille & perimeter fence).
 */
export function buildBuildingDGate(ctx) {
  const { canvasMap, imageMap, material, mapMaterial, textMap } = ctx.mats;
  const { cube, cyl, round, plane, instance, box, cylinder, globe, panel, rod, mesh, paving } = ctx.batcher;
  const {
    white, plaster, gray, stone, shadow, dark, silver, bright,
    red, redShade, cap, roof, black, turquoise, wallInside, glass,
  } = ctx.baseMaterials;
  const { handle, windowBay } = ctx.initWindowBay();
  const {
    entranceSteps, canopy, interiorWhite, exhibitSteel, maple, lilac,
    dFrame, clearPane, glow, picture, glassBand, terrazzo, floorStrip,
    downlight, grille, interiorFill, raisedWord, planter, frontGlazing,
  } = ctx.initSharedInteriors();
  const { bands, cove } = ctx.shared;

// Low red link from the signed corner to D's western rotunda.
box(red,5.45,1.93,-2.8,8.05,3.85,6.45);box(redShade,5.45,3.88,-2.8,8.14,.14,6.54);
for(const x of [3.23,5.86,8.48])windowBay(x,1.75,.46,1.31,1.67);
// D Building has two different drum ends, joined along the forecourt by a glazed hall.
const stoneBase=material('Pavilion plinth','#c7c3b7'), insideFloor=material('Interior floor','#c1bdb5');
const curveTint=material('Shaded window reveal','#656f70');
const curvePictures=[0,1,2].map(i=>mapMaterial('Curved dark glazing '+i,imageMap('curvePane'+i),{transparent:true,opacity:.77,side:THREE.DoubleSide,depthWrite:false,roughness:.29}));
function pavilion(cx,cz,r,east){
  const n=32,upperRadius=r+.17,baseR=r-.19;
  cylinder(stoneBase,cx,.14,cz,r+.61,.28,r+.61,round);
  cylinder(insideFloor,cx,.29,cz,baseR,.14,baseR,round);

  cylinder(redShade,cx,3.48,cz,r-.04,.55,r-.04,round);
  cylinder(red,cx,3.94,cz,r+.29,.93,r+.29,round);
  cylinder(insideFloor,cx,4.42,cz,upperRadius,.12,upperRadius,round);
  cylinder(roof,cx,7.79,cz,upperRadius,.14,upperRadius,round);
  if(east)cylinder(red,cx,7.70,cz,r+.25,.91,r+.25,round);
  else cylinder(bright,cx,7.81,cz,r+.23,.12,r+.23,round);
  const upperTop=east?7.26:7.76;

  for(let j=0;j<n;j++){
    const mid=(j+.5)*tau/n,a=j*tau/n,b=(j+1)*tau/n;
    const at=(ang,rad,y)=>[cx+Math.sin(ang)*rad,y,cz+Math.cos(ang)*rad];
    const bay=2*upperRadius*Math.sin(pi/n),rad=upperRadius*Math.cos(pi/n);
    const loc=at(mid,rad,(upperTop+4.46)/2);
    panel(glass,...loc,bay+.012,upperTop-4.46,mid);
    const start=at(a,upperRadius,4.46),end=at(a,upperRadius,upperTop);
    rod(bright,start,end,.044);
    for(const y of [4.48,5.18,upperTop-.28,upperTop])rod(silver,at(a,upperRadius+.02,y),at(b,upperRadius+.02,y),.027);
    const lowerWindow=east||Math.sin(mid)>.32;
    const rr=baseR*Math.cos(pi/n),pos=at(mid,rr,1.91);
    const width=2*baseR*Math.sin(pi/n)+.014;
    const facesHall=east?Math.sin(mid)<-.55:Math.sin(mid)>.57;
    if(facesHall&&!east){
      const insideR=r+.40,inner=insideR*Math.cos(pi/n),span=2*insideR*Math.sin(pi/n)+.01;
      box(interiorWhite,...at(mid,inner,.74),span,.74,.15,mid);
      box(stone,...at(mid,inner+.035,1.118),span+.017,.048,.20,mid);
      box(interiorWhite,...at(mid,inner,3.58),span,.61,.15,mid);
      box(curveTint,...at(mid,inner-.12,2.20),span-.02,2.15,.035,mid);
      panel(curvePictures[j%3],...at(mid,inner+.012,2.20),span-.035,2.15,mid);
      const jamb=at(a,insideR,2.20);
      cylinder(j%3===0?interiorWhite:dFrame,jamb[0],jamb[1],jamb[2],j%3===0?.088:.032,2.20);
      for(const yy of [1.16,3.26])rod(dFrame,at(a,insideR,yy),at(b,insideR,yy),.025);
    }else if(lowerWindow&&!facesHall){
      const sill=at(mid,rr,.731);box(interiorWhite,...sill,width,.70,.14,mid);
      const capPos=at(mid,rr,1.099);box(stone,...capPos,width+.015,.050,.18,mid);
      panel(facesHall?clearPane:glass,...at(mid,rr,2.22),width-.037,2.22,mid);
      const jamb=at(a,baseR,2.22);box(facesHall?dFrame:white,...jamb,.063,2.26,.080,mid);
      if(!facesHall)box(white,...at(mid,rr+.033,2.88),width,.057,.073,mid);
    }else if(!facesHall){
      box(red,pos[0],pos[1],pos[2],width,3.18,.105,mid);
      box(interiorWhite,...at(mid,rr-.083,1.91),width,3.18,.042,mid);
    }
    if(j%4===0){
      const col=at(mid,r*.72,5.99);cylinder(turquoise,col[0],col[1],col[2],.23,3.47);
      rod(silver,at(mid,.53,7.63),at(mid,r-.13,7.60),.078);
      rod(silver,at(mid,r*.27,7.04),at(mid,r*.89,7.6),.063);
    }
  }
  cylinder(cap,cx,7.89,cz,r-.02,.065,r-.02,round);
}
const westCX=12.5,eastCX=34,drumZ=-2.48;
pavilion(westCX,drumZ,4.48,false);pavilion(eastCX,drumZ,4.13,true);
const dx=23.3,dw=15.73,dz=.30,dr=-5.66;
box(insideFloor,dx,.18,-2.63,dw,.36,6.35);
box(insideFloor,dx,4.10,-2.6,dw,.31,6.23);
box(roof,dx,7.56,-2.63,dw,.23,6.35);
box(wallInside,dx,5.72,dr,dw,3.76,.19);

  const beforeReadingRoomSeed = ctx.rng.save();
// D: the straight forecourt glazing is the datum. Entering from the mat, the curved bay is on the left,
// the anniversary display is opposite the doors, and the video confirms the kiosk on the right.
const dFloor=.375,dCeil=3.74,dMid=23.25;
// The interior reveal closes around the glazed room at the near end of the hall.
box(interiorWhite,15.86,2.06,-6.63,.13,3.38,3.49);
box(interiorWhite,17.07,2.05,-7.72,2.50,3.37,.13);
box(interiorWhite,17.24,2.04,-7.65,.98,3.34,.10);
box(cove,17.17,1.59,-7.56,.70,2.34,.065);
box(white,17.17,1.59,-7.51,.65,2.25,.045);
frontGlazing(dx,dz,dw,3.78,dFloor,dFrame);
paving(terrazzo,dx,-3.89,dw,8.45,dFloor);
box(interiorWhite,dx,dCeil+.07,-3.94,dw,.14,8.58);
box(interiorWhite,dx,2.01,-8.25,dw,3.45,.12);
const dBase=material('Charcoal skirting','#484752'),bookcase=material('Library oak','#b29976');
function intervalBox(m,x0,x1,z0,z1,y,h,thick){
  const dx=x1-x0,dz=z1-z0;box(m,(x0+x1)/2,y,(z0+z1)/2,Math.hypot(dx,dz)+.01,h,thick,-Math.atan2(dz,dx));
}
const dFrontCols=[17.48,21.34,25.28,29.19];
for(const x of dFrontCols){
  cylinder(interiorWhite,x,2.07,-.49,.30,3.39,.30,round);
  cylinder(dBase,x,.405,-.49,.303,.064,.303,round);
}
for(const [x,z,r] of [[19.43,-4.16,.32],[27.55,-4.16,.34]]){
  cylinder(interiorWhite,x,2.07,z,r,3.38,r,round);cylinder(dBase,x,.417,z,r+.012,.075,r+.012,round);
}
for(const x of [18.2,21.3,24.6,28.45,30.4])for(const z of [-.11,-2.75,-5.15]){
  downlight(x,dCeil,z,.060);
}
grille(28.31,dCeil,-2.03,.30,1.23);grille(18.31,dCeil,-.94,.26,1.5);
function haloArc(x,y,z,rx,rz,a0,a1,r,m){
  const pts=[];for(let j=0;j<=62;j++){const a=a0+(a1-a0)*j/62;pts.push(new THREE.Vector3(x+Math.cos(a)*rx,y,z+Math.sin(a)*rz));}
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),68,r,6,false),m,false);
}
const opal=material('Backlit ceiling diffuser','#f8f6f2',{emissive:'#ddd9e4',emissiveIntensity:.77});
cylinder(white,22.04,dCeil-.025,-3.14,1.37,.045,1.20,round);
cylinder(opal,22.04,dCeil-.051,-3.14,1.30,.026,1.13,round);
haloArc(22.04,dCeil-.061,-3.14,1.63,1.48,-.08*pi,1.81*pi,.019,glow);
haloArc(22.04,dCeil-.061,-3.14,1.88,1.75,.65*pi,1.30*pi,.014,glow);
interiorFill(22.25,3.14,-2.05,0xfffaf0,19,8);interiorFill(27.75,3.04,-3.27,0xffffff,13,7);
const frostTex=canvasMap(32,192,(g,w,h)=>{
  const cv=g.createLinearGradient(0,0,0,h);cv.addColorStop(0,'rgba(215,227,222,.07)');cv.addColorStop(.29,'rgba(215,227,222,.10)');
  cv.addColorStop(.41,'rgba(218,229,225,.32)');cv.addColorStop(.54,'rgba(219,231,225,.81)');cv.addColorStop(.69,'rgba(212,225,219,.91)');cv.addColorStop(1,'rgba(202,217,211,.91)');
  g.fillStyle=cv;g.fillRect(0,0,w,h);
});
const frost=mapMaterial('Graduated privacy film',frostTex,{transparent:true,depthWrite:false,side:THREE.DoubleSide,roughness:.71});
function partitionZ(x){return -5.45+.035*(x-dMid)*(x-dMid);}
const start=18.52,end=28.55,bays=9;
for(let i=0;i<bays;i++){
  const x0=start+(end-start)*i/bays,x1=start+(end-start)*(i+1)/bays,z0=partitionZ(x0),z1=partitionZ(x1);
  const angle=-Math.atan2(z1-z0,x1-x0),w=Math.hypot(x1-x0,z1-z0);
  panel(frost,(x0+x1)/2,2.07,(z0+z1)/2,w-.017,3.32,angle);
  box(dFrame,x0,2.07,z0,.043,3.38,.075,angle);
  for(const y of [.425,3.70])intervalBox(dFrame,x0,x1,z0,z1,y,.066,.08);
  if(i<8)planter((x0+x1)/2,(z0+z1)/2+.28,dFloor,.515+(i%3)*.032,'palm');
}
box(dFrame,end,2.07,partitionZ(end),.042,3.38,.071);
panel(frost,end+1.12,2.07,partitionZ(end)+.01,2.24,3.32);
box(interiorWhite,17.48,2.06,-7.68,3.54,3.36,.12);
// Only the shelf faces and threshold bays visible through the clear upper glass are furnished.
const spines=['#69798b','#52708c','#4c6385','#b4a267','#c09665','#8f6d69','#6f8574','#b9b2a4'].map((s,i)=>material('Book cloth '+i,s));
for(const [cx,n] of [[19.65,2],[23.54,4],[28.05,2]]){
  for(let g=0;g<n;g++){
    const x=cx+(g-(n-1)/2)*.93,z=-7.88;
    box(bookcase,x,1.99,z,.93,2.91,.10);
    for(const u of [-.46,.46])box(maple,x+u,1.99,z+.15,.039,2.92,.31);
    for(let j=0;j<5;j++){
      const y=.62+j*.54;box(maple,x,y,z+.14,.89,.034,.31);
      let offset=-.394;
      for(let k=0;k<10;k++){
        const w=.048+((iHash(k,g,j)%9)*.004),h=.265+(iHash(j,k,g)%8)*.017;
        box(spines[iHash(g,k,j)%spines.length],x+offset+w/2,y+h/2+.025,z+.235,w,h,.137);
        if(k%3===1)box(interiorWhite,x+offset+w/2,y+h*.72,z+.305,w*.62,.011,.004);
        offset+=w+.009;
      }
    }
  }
}
function iHash(a,b,c){return (a*37+b*53+c*19+a*b*7+31)%149;}
for(const x of [20.96,25.92]){
  for(const offset of [-.76,.76])box(interiorWhite,x+offset,1.96,-6.88,.13,3.16,.25);
  box(interiorWhite,x,3.50,-6.88,1.63,.12,.25);
  for(const sign of [-1,1]){
    const bevel=new THREE.Shape();bevel.moveTo(0,0);bevel.lineTo(0,.25);bevel.lineTo(.25,.25);bevel.quadraticCurveTo(.052,.218,0,0);
    const geom=new THREE.ExtrudeGeometry(bevel,{depth:.23,bevelEnabled:false});
    instance(geom,interiorWhite,x+sign*.70,3.22,-6.99,1,1,1,0,sign>0?pi:0);
  }
}
for(let i=0;i<28;i++){
  const a=i/28*pi,b=(i+1)/28*pi;
  floorStrip(dMid+5.48*Math.cos(a),-4.95+1.62*Math.sin(a),dMid+5.48*Math.cos(b),-4.95+1.62*Math.sin(b),.204,.386);
}
const wine=material('Anniversary sign plinth','#754c46'),numerals=material('Brushed gold numerals','#cca673',{roughness:.43,metalness:.21});
const signX=23.49,signZ=-4.54;
box(wine,signX,.598,signZ,3.57,.44,.49);
panel(picture('anniversaryBase'),signX,.599,signZ+.251,3.54,.415);
raisedWord('1996-2026',numerals,signX-1.64,.821,signZ-.132,3.28,.76,.19);
const pearl=material('Lacquered white sign letters','#f6f3ef',{roughness:.43}),heartRed=material('Red sign face','#bb3540');
for(let j=0;j<20;j++){
  const a=.36*pi+j*.32*pi/20,b=.36*pi+(j+1)*.32*pi/20,r=5.24;
  floorStrip(westCX+r*Math.sin(a),drumZ+r*Math.cos(a),westCX+r*Math.sin(b),drumZ+r*Math.cos(b),.14,.386);
}
const heartBaseX=17.64,heartStartZ=-.82;
box(lilac,heartBaseX,.44,-2.61,3.77,.13,.39,pi/2);
raisedWord('I',pearl,heartBaseX-.10,.516,heartStartZ,.15,.60,.13,pi/2);
const heart=new THREE.Shape();
heart.moveTo(.50,0);heart.bezierCurveTo(.36,.13,.0,.43,.0,.66);heart.bezierCurveTo(0,.98,.29,1.12,.50,.86);
heart.bezierCurveTo(.71,1.12,1,.98,1,.66);heart.bezierCurveTo(1,.43,.65,.14,.50,0);
instance(new THREE.ExtrudeGeometry(heart,{depth:1,bevelEnabled:false,curveSegments:15}),heartRed,heartBaseX-.12,.51,heartStartZ-.21,.73,.66,.16,0,pi/2);
raisedWord('WFLA',pearl,heartBaseX-.10,.514,heartStartZ-1.01,2.50,.61,.135,pi/2);
planter(17.54,-.06,dFloor,1.11,'palm');
for(const [x,z,s] of [[17.70,-.72,.46],[17.45,-.99,.53],[17.16,-.91,.43],[20.29,-1.69,.81],[26.44,-3.64,.74]])planter(x,z,dFloor,s);
// A few chairs are visible through the curved glass. No program is assigned to the space beyond them.
function shellChair(x,z,a){
  const p=(u,y,v)=>[x+Math.cos(a)*u+Math.sin(a)*v,y,z-Math.sin(a)*u+Math.cos(a)*v];
  const base=.38;box(interiorWhite,...p(0,base+.43,0),.39,.046,.36,a);
  instance(cube,interiorWhite,...p(0,base+.605,-.16),.38,.32,.044,-.13,a);
  for(const u of [-.15,.15])for(const v of [-.13,.13])rod(silver,p(u,base+.42,v),p(u*1.17,base+.012,v*1.3),.012);
}
for(let i=0;i<3;i++)shellChair(15.04,-1.42-i*.79,pi/2);
const kioskBlue=material('Kiosk blue-grey panels','#aebccd'),kioskScreen=material('Monitor glass','#25363b',{roughness:.22}),kGreen=material('Kiosk light strip','#83c4a4',{emissive:'#4b9878',emissiveIntensity:.38});
const kx=26.44,kz=-2.17;
box(interiorWhite,kx,1.27,kz,1.14,1.76,.89);
box(kioskBlue,kx,1.47,kz+.457,.99,1.10,.025);
box(kioskBlue,kx+.581,1.47,kz,.022,1.10,.75);
box(kioskScreen,kx,1.48,kz+.478,.55,.39,.023);
box(kioskScreen,kx+.602,1.52,kz,.022,.62,.56);
box(kGreen,kx,2.093,kz+.458,.96,.027,.023);
box(white,kx+.77,1.10,kz,.46,.045,.82);
box(exhibitSteel,kx+.79,1.137,kz+.029,.22,.024,.46);
for(let j=0;j<7;j++)box(gray,kx+.79,1.152,kz-.17+j*.057,.196,.005,.009);
shellChair(kx+1.13,kz,-pi/2);box(white,kx-.51,.82,kz+.53,.47,.92,.093);
panel(picture('labGuide'),kx-.51,.92,kz+.584,.435,.70);
for(const x of [kx-.40,kx+.40])for(const z of [kz-.31,kz+.31])globe(black,x,.424,z,.048,.049,.032);
// Right-hand glazed doors and low white sills, seen in the labeled right-facing photograph.
const doorX=29.45;
const doorTint=material('Tinted side-door glazing','#889898',{transparent:true,opacity:.33,roughness:.34,depthWrite:false,side:THREE.DoubleSide});
// Return the lining behind the lobby doors, under the eastern pavilion’s projecting red band.
box(interiorWhite,31.72,2.94,-1.78,4.69,.15,4.37);
box(interiorWhite,32.74,1.63,-4.04,2.55,2.52,.12);
box(interiorWhite,33.93,1.63,-2.12,.11,2.52,3.83);
box(cove,33.84,.73,-2.12,.06,.11,3.83);
paving(terrazzo,31.61,-1.88,4.42,4.25,dFloor+.002);
shellChair(32.07,-1.80,.35);shellChair(32.71,-2.19,-.28);
box(interiorWhite,doorX,3.265,-1.71,.20,.96,4.08);
box(interiorWhite,doorX,2.01,-4.54,.19,3.37,1.72);
box(interiorWhite,doorX,2.01,.43,.19,3.37,.57);
box(interiorWhite,32.55,2.07,-5.32,4.64,3.38,.13);
for(let i=0;i<4;i++){
  const z=-.28-i*.92;
  if(i===0||i===3){box(interiorWhite,doorX,.70,z,.15,.65,.92);box(stone,doorX,1.044,z,.19,.05,.94);}
  panel(doorTint,doorX,1.60,z,.89,2.42,-pi/2);
  box(dFrame,doorX,1.60,z-.46,.081,2.43,.049);
  panel(glassBand,doorX-.032,1.38,z,.86,.090,-pi/2);
}
for(const z of [-1.51,-1.85])box(handle,doorX-.055,1.47,z,.036,.52,.026);
box(dFrame,doorX,2.82,-1.65,.091,.074,3.80);
planter(29.69,-.45,dFloor,.78,'palm');shellChair(31.50,-2.72,pi/2);

  ctx.rng.restore(beforeReadingRoomSeed);

const gallery=mapMaterial('Upper gallery reflected detailing',imageMap('upperGallery'),{transparent:true,opacity:.64,depthWrite:false});
panel(gallery,dx,5.89,dz-.12,dw,3.13);
const innerMark=material('Frosted glass decoration','#ceded8',{transparent:true,opacity:.47,depthWrite:false});
for(let i=0;i<=12;i++){
  const xx=dx-dw/2+i*dw/12;
  box(dark,xx,5.76,dz+.04,.073,3.53,.13);
  if(i!==12){panel(glass,xx+dw/24,5.77,dz+.032,dw/12-.045,3.53);
    box(silver,xx+dw/24,7.23,-2.65,.09,.17,5.85);
    rod(silver,[xx,6.78,-4.98],[xx+dw/12,7.4,-1.33],.063);
    if(i%3===1)rod(innerMark,[xx,5.25,dz+.09],[xx+.7,6.02,dz+.09],.052);
  }
  if(i%3===0){
    cylinder(turquoise,xx,5.73,dz-.80,.26,3.61);
  }
}
for(const y of [3.99,4.30,6.91,7.51])box(dark,dx,y,dz+.057,dw+.1,.079,.15);
canopy(dx,.50,dw+.6,2.2,3.52,12,dark);
entranceSteps(dx,.31,dw+.46,3,.34,.118);
const doormat=textMap(512,164,(g,w,h)=>{
  g.fillStyle='#853c45';g.fillRect(0,0,w,h);g.strokeStyle='#cab596';g.lineWidth=2;
  for(let i=0;i<3;i++){g.beginPath();g.ellipse(w/2,51,31,21,.4*i,0,tau);g.stroke();}
  g.fillStyle='#e3c491';g.font='bold 39px Georgia';g.textAlign='center';g.fillText('WFLA',w/2,115);
});
instance(plane,doormat,dx,.365,.94,5.45,1.02,1,-pi/2);
// Front gate. The scissor grille is modelled on both faces with independent uprights and rollers.
const boothWall=material('Gatehouse render','#aaa8a4'),boothBase=material('Dark gatehouse base course','#766f6d'),
  pierStone=material('Pink gate pier stone','#ad9e96'),rubber=material('Tyre rubber','#252d30'),
  boothWindow=material('Gatehouse glass','#617b80',{metalness:.19,roughness:.34});
const gz=29.9,boothL=-.5,boothR=9.1;
function boothPart(x,z,w,d,h){
  box(boothWall,x,h/2,z,w,h,d);box(boothBase,x,.53,z,w+.07,1.06,d+.07);
  for(let y=.17;y<.98;y+=.19)box(shadow,x,y,z-d/2-.044,w,.012,.013);
  box(cap,x,h-.02,z,w+.44,.11,d+.46);box(plaster,x,h+.28,z,w+.68,.60,d+.72);
  box(roof,x,h+.61,z,w+.43,.062,d+.47);
}
boothPart(2.65,gz,3.90,3.28,2.92);
box(plaster,.07,3.20,gz,1.36,.60,3.99);box(roof,.07,3.53,gz,1.36,.062,3.75);boothPart(6.67,gz+.44,4.76,3.4,2.67);
function boothLight(x,z,w,y=1.68,h=1){
  box(dark,x,y,z,w+.13,h+.16,.1);panel(boothWindow,x,y,z-.064,w,h,pi);
  for(const xx of [x-w/2,x,x+w/2])box(white,xx,y,z-.086,.052,h+.09,.064);
  for(const yy of [y-h/2,y+h/2])box(white,x,yy,z-.093,w+.1,.058,.07);
  box(stone,x,y-h/2-.075,z-.08,w+.2,.11,.2);
}
boothLight(1.76,gz-1.69,1.48);boothLight(7.63,gz-1.31,1.13,1.75,.87);
const doorBlue=material('Painted gatehouse door','#8b9795');
box(shadow,3.17,1.13,gz-1.70,1.03,2.25,.12);
box(doorBlue,3.17,1.12,gz-1.78,.85,2.12,.055);
panel(boothWindow,3.17,1.45,gz-1.82,.67,1.01,pi);box(silver,2.87,.99,gz-1.845,.12,.025,.06);
box(doorBlue,5.72,1.08,gz-1.32,.98,2.1,.065);
for(let j=0;j<10;j++)box(dark,5.72,.35+j*.053,gz-1.365,.74,.024,.025);
box(white,-.37,1.55,gz-1.94,.25,3.1,.26);
const gateZ=gz-.24,endX=-11.73,headX=-9.42;
box(pierStone,endX-.65,1.35,gateZ,1.46,2.7,1.0);
box(pierStone,endX-.65,2.73,gateZ,1.53,.12,1.06);
for(const y of [.35,1.26,2.18])box(boothBase,endX-.65,y,gateZ-.505,1.45,.011,.022);
// The narrow pedestrian leaf occupies the covered recess between booth and vehicle gate.
for(let i=0;i<7;i++)box(dark,-.47+i*.167,1.15,gz-.64,.031,2.08,.045);
for(const y of [.14,.86,2.17])box(dark,.03,y,gz-.64,1.10,.047,.07);
box(stone,.09,.09,gz-.85,1.19,.18,1.52);
for(const [x,w,d] of [[2.22,2.10,1.68],[7.10,1.98,2.18]]){
  box(shadow,x,1.74,gz+d,w+.14,1.25,.12);
  panel(boothWindow,x,1.74,gz+d+.072,w,1.14);
  for(const offset of [-.5,0,.5])box(white,x+w*offset,1.74,gz+d+.085,.052,1.19,.061);
  for(const y of [1.17,2.32])box(white,x,y,gz+d+.085,w+.08,.06,.09);
}
const machine=material('Gate end housing','#bec3c3');
box(machine,headX,1.0,gateZ,.46,1.89,.66);box(black,headX,.15,gateZ,.51,.20,.73);
box(black,headX,1.71,gateZ-.346,.28,.25,.026);
box(redShade,headX,1.71,gateZ-.367,.20,.055,.018);
const gx0=endX+.13,gx1=headX-.26,cells=18,pitch=(gx1-gx0)/cells;
for(let i=0;i<=cells;i++){
  const x=gx0+i*pitch;
  for(const lane of [-.17,.17]){
    const z=gateZ+lane;
    cylinder(bright,x,1.13,z,.037,1.85);
    globe(silver,x,2.04,z,.052,.065,.052);
    if(i<cells){
      rod(silver,[x,.34,z],[x+pitch,1.27,z],.032);rod(bright,[x,1.27,z],[x+pitch,.34,z],.032);
      rod(bright,[x,.86,z],[x+pitch,1.82,z],.032);rod(silver,[x,1.82,z],[x+pitch,.86,z],.032);
      for(const y of [.81,1.34])globe(dark,x+pitch/2,y,z+Math.sign(lane)*.018,.049,.049,.032);
    }
    instance(cyl,rubber,x,.14,z,.105,.060,.105,pi/2);
  }
  rod(bright,[x,2.01,gateZ-.17],[x,2.01,gateZ+.17],.036);
}
paving(bands,-6.15,gateZ,11.15,.18,.036);
for(const side of [[-48,endX-1.3],[boothR,49]]){
  const a=side[0],b=side[1];box(plaster,(a+b)/2,.27,gz,b-a,.54,.43);
  for(let x=a;x<b;x+=3.75){box(plaster,x,1.02,gz,.35,2.04,.43);box(redShade,x,1.05,gz-.23,.20,1.49,.043);}
  for(let x=a;x<b;x+=.22)box(dark,x,1.11,gz,.036,1.45,.045);
  for(const y of [.61,1.67])box(dark,(a+b)/2,y,gz,b-a,.045,.075);
}

  Object.assign(ctx.shared, { rubber, boothWindow });
}
