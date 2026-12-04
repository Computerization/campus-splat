import * as THREE from 'three';

const pi = Math.PI;
const tau = 2 * pi;

/**
 * Sub-zone: Building A (5-storey facade, two-storey projection, glass foyer,
 * oak-lined exhibition hall, honor alcove & campus miniature vitrine).
 * Preserves the exact PRNG checkpoint around the exhibition interior.
 */
export function buildBuildingA(ctx) {
  const { imageMap, material, mapMaterial, textMap } = ctx.mats;
  const { plane, instance, box, cylinder, globe, panel, rod, paving } = ctx.batcher;
  const {
    white, plaster, gray, stone, shadow, dark, silver, bright,
    red, seam, cap, roof, black, wood, gold,
  } = ctx.baseMaterials;
  const { handle, windowBay } = ctx.initWindowBay();

const AX0=-41.8, AX1=1.35, backZ=-17.9, aw=AX1-AX0, ac=(AX0+AX1)/2;
box(plaster,ac,10.94,-9.05,aw,13.72,17.7);
box(plaster,ac,2.07,-13.99,aw,4.14,7.82);
box(plaster,(AX0-13.49)/2,2.07,-7.40,-13.49-AX0,4.14,5.38);
box(plaster,-28.2,2.07,-2.45,27.2,4.14,4.50);
box(red,ac,17.95,-9.04,aw+.35,1.18,18.05);
box(roof,ac,18.53,-9.04,aw-.45,.13,17.55);
for(const z of [-.32,-17.75])box(cap,ac,18.71,z,aw-.24,.18,.15);
for(const x of [AX0+.18,AX1-.18])box(cap,x,18.71,-9.04,.15,.18,17.52);
const rows=[5.61,8.95,12.29,15.63], step=3.33;
for(const [i,y] of rows.entries()){
  box(gray,ac,y-1.34,.012,aw,.74,.29);
  box(white,ac,y+1.12,.064,aw,.44,.32);
  for(let j=0;j<12;j++){
    const x=-39.7+j*step,projected=x<-14.9&&i===0;
    if(projected)continue;
    windowBay(x,y,.155,2.21,1.82,0,(j*5+i*11)%17===0);
    if(j>=9)box(plaster,x-1.52,y,.26,.33,3.33,.51);
  }
  for(let j=0;j<5;j++)windowBay(AX1+.012,y,-3.25-j*2.98,1.96,1.75,pi/2);
}
for(const x of [-41.36,-33.18,-23.14,-13.15,-1.62]){
  box(red,x,10.75,.30,x===-1.62?.64:1.04,14.3,.83);
  for(let y=3.85;y<17.84;y+=.22)box(seam,x,y,.72,x===-1.62?.63:1.03,.015,.013);
}
box(red,ac,17.94,.26,aw+.25,1.2,.91);
for(let y=17.44;y<18.53;y+=.18)box(seam,ac,y,.725,aw+.24,.018,.01);
box(red,.06,11.51,-1.65,3.18,15.10,4.55);
box(red,1.46,1.98,-1.86,.38,3.96,4.11);
box(red,.06,19.2,-1.65,3.18,.42,4.55);
for(const z of [-4.4,-10.15,-16.7])box(red,AX1+.07,9.0,z,.50,18.0,.85);
for(const y of rows){box(gray,AX1+.07,y-1.32,-10.2,.33,.77,12.7);}
const signMat=mapMaterial('School inscription from the corner elevation',imageMap('inscription'),{transparent:true,depthWrite:false});
panel(signMat,.17,11.18,.644,1.26,11.4);
for(let i=0;i<11;i++){box(cap,AX0+1.9+i*3.9,18.61,backZ+.19,3.55,.12,.14);}
for(const y of rows){for(let j=0;j<11;j++)windowBay(-39.5+j*3.62,y,backZ-.015,1.86,1.7,pi);}
for(let j=0;j<5;j++)for(const y of rows)windowBay(AX0-.035,y,-2.45-j*3.2,1.9,1.76,-pi/2);
// The two-storey projection terminates at the left-hand side of the glass foyer.
box(gray,-28.8,3.61,.72,26,7.22,1.62);
for(let i=0;i<7;i++){
  const x=-39.45+i*3.55;
  for(const y of [1.83,5.30])windowBay(x,y,1.56,2.25,1.90);
}
for(const x of [-41.4,-37.65,-30.55,-23.45,-16.35]){
  box(red,x,3.36,1.62,.93,6.68,.52);
}
box(gray,-28.82,6.95,1.12,26.1,.88,1.77);
box(red,-14.84,1.84,.32,3.08,3.68,.82);windowBay(-14.84,1.65,.79,2.02,1.78);
const aMark=textMap(128,128,(g,w,h)=>{g.textAlign='center';g.textBaseline='middle';g.font='bold 105px Arial';g.fillStyle='#505c61';g.fillText('A',66,69);g.fillStyle='#fff';g.fillText('A',64,66);});

  const {
    entranceSteps, canopy, interiorWhite, oak, oakRail, oakDark,
    exhibitSteel, maple, clearPane, caseGlass, picture, inscription,
    terrazzo, entryCarpet, floorStrip, downlight, grille, interiorFill,
    exhibitionTable, raisedWord, leafFinishes, potGeo, planter, frontGlazing,
  } = ctx.initSharedInteriors();

  const beforeExhibitionSeed = ctx.rng.save();
// A: the glazed front strip runs past the honor alcove on the left and the miniature on the right.
// The oak-lined central exhibition room starts behind the two freestanding entrance piers.
const lobbyX=-5.61,lobbyW=15.55,foyerZ=1.36,aFloor=.39,aCeil=3.43,leftOak=-9.45,rightOak=1.10,aBack=-8.45;
const aMain=(leftOak+rightOak)/2,mainW=rightOak-leftOak;
box(terrazzo,lobbyX,.22,-3.93,lobbyW,.33,10.60);
paving(terrazzo,lobbyX,-3.90,lobbyW,10.55,aFloor);
box(interiorWhite,lobbyX,aCeil+.07,-3.93,lobbyW,.14,10.6);
box(gray,lobbyX,3.72,1.04,lobbyW+.24,.63,1.42);
frontGlazing(lobbyX,foyerZ,lobbyW,aCeil,aFloor,silver,true);
entranceSteps(lobbyX,2.34,lobbyW+.33,3,.32,.125);
box(stone,lobbyX,.187,1.83,lobbyW+.31,.375,1.06);
canopy(lobbyX+.8,1.42,lobbyW-1.15,1.65,3.46,11,silver);
panel(aMark,lobbyX-lobbyW*.39,3.72,1.76,.63,.63);
const aMat=material('Burgundy WFLA entrance runner','#764447');
box(aMat,-4.07,.391,1.87,6.50,.018,.83);
instance(plane,picture('entryLogo'),-4.07,.405,1.87,2.11,.56,1,-pi/2);
paving(entryCarpet,-5.06,.13,9.85,2.32,.403);
for(const x of [leftOak+1.16,rightOak-1.10])floorStrip(x,-1.03,x,aBack,.17);
for(const z of [-2.20,-6.67])floorStrip(leftOak+.05,z,rightOak-.04,z,.17);
const cove=material('Ceiling coving','#ded9cb');
function oakPanel(x,z,w,a,base=aFloor,top=aCeil){
  const c=Math.cos(a),s=Math.sin(a);
  function part(mat,u,y,depth,width,height,thick){
    box(mat,x+c*u+s*depth,y,z-s*u+c*depth,width,height,thick,a);
  }
  const mid=(base+top)/2;
  part(oak,0,mid,0,w,top-base,.115);
  for(const y of [base+.085,base+.147,base+.80,top-.105,top-.055])
    part(oakRail,0,y,.069,w,.047,.048);
  for(const u of [-w/2+.052,w/2-.052]){
    part(oakRail,u,mid,.067,.043,top-base-.15,.05);
    part(oakRail,u+(u<0?.058:-.058),mid,.068,.017,top-base-.25,.025);
  }
}
function oakPier(x,z){
  box(oak,x,1.91,z,.57,3.04,.61);
  for(const y of [.43,.49,.58,3.27,3.34,3.40])box(oakRail,x,y,z,.665,.055,.69);
  for(const a of [0,pi/2,pi,3*pi/2]){
    for(const s of [-1,1])box(oakRail,x+.313*Math.sin(a)+s*.211*Math.cos(a),1.90,z+.313*Math.cos(a)-s*.211*Math.sin(a),.024,2.51,.028,a);
  }
}
for(const x of [-6.77,-1.65]){oakPier(x,-.87);planter(x,-.46,aFloor,1.09);}
const leftArt=['education','academic','campusLife','cas','majorEvents'];
const rightArt=['service','tv','global2','global1'];
for(const [x,art,angle] of [[leftOak,leftArt,pi/2],[rightOak,rightArt,-pi/2]]){
  const start=-1.12,span=start-aBack,pitch=span/art.length,sign=Math.sin(angle);
  for(const [i,key] of art.entries()){
    const z=start-(i+.5)*pitch;oakPanel(x,z,pitch+.012,angle);
    if(key==='tv'){
      box(exhibitSteel,x+sign*.11,2.37,z,1.41,.84,.081,angle);
      const tv=material('Powered-off display','#1e2223',{roughness:.22});panel(tv,x+sign*.16,2.37,z,1.34,.78,angle);
      box(white,x+sign*.07,1.68,z,.23,.31,.021,angle);
    }else{
      const width=pitch*.81;panel(picture(key),x+sign*.086,2.19,z,width,1.66,angle);
      for(const side of [-1,1])for(const v of [1.49,2.65])globe(silver,x+sign*.092,v,z+side*(width/2-.043),.011,.013,.013);
    }
  }
  for(let j=0;j<3;j++)exhibitionTable(x+sign*.45,-2.76-j*1.99,1.98,angle);
}
// Lightweight student sculptures are separate pieces sitting on individual plinths.
const stick=material('Unfinished basswood','#dfc28b'),boardCream=material('Project bases','#c9b68a');
const modelColors=['#577d69','#ac634e','#647eae','#dbc276'].map((c,i)=>material('Painted project '+i,c));
function studentModel(x,z,idx){
  const b=1.16,h=.24+(idx%4)*.082,ang=(idx%3)*.22,c=Math.cos(ang),s=Math.sin(ang);
  const pt=(u,y,v)=>[x+c*u+s*v,b+y,z-s*u+c*v];
  box(boardCream,x,b,z,.37,.026,.40,ang);const paint=modelColors[idx%4];
  for(const v of [-.132,.132]){
    rod(stick,pt(-.13,.025,v),pt(-.072,h,v),.012);
    rod(idx%2?stick:paint,pt(-.072,h,v),pt(.13,.025,v),.013);
    rod(stick,pt(-.12,h*.31,v),pt(.10,h*.31,v),.009);
  }
  rod(stick,pt(-.072,h,-.16),pt(-.072,h,.16),.014);
  if(idx%3===0){rod(paint,pt(.045,.03,0),pt(.05,h+.11,0),.014);globe(white,...pt(.05,h+.12,0),.040,.041,.040);}
  if(idx%3===1)rod(paint,pt(-.10,h*.64,-.13),pt(.11,h*.79,.15),.012);
}
for(let i=0;i<7;i++){studentModel(leftOak+.45,-2.03-i*.77,i);studentModel(rightOak-.45,-2.03-i*.77,i+4);}
// The photos show two rear openings flanking the central wood panel. Only the visible returns are modeled.
for(const [x,w] of [[leftOak+.34,.68],[aMain,5.45],[rightOak-.34,.68]])oakPanel(x,aBack,w,0);
for(const x of [leftOak+1.54,rightOak-1.54]){
  box(oakRail,x,3.20,aBack,1.73,.46,.23);
  box(interiorWhite,x,3.0,aBack-.47,1.75,.18,.92);
  paving(terrazzo,x,aBack-.67,1.83,1.38,aFloor-.002);
  box(dark,x,1.73,aBack-1.26,1.86,2.67,.072);
  for(const u of [-.84,0,.84])box(silver,x+u,1.73,aBack-1.20,.043,2.66,.038);
  box(gold,x,1.40,aBack-1.19,1.8,.065,.02);
}
panel(inscription('落实立德树人的根本任务'),aMain,2.93,aBack+.079,4.12,.24);
panel(inscription('坚持为党育人，为国育才'),aMain,2.68,aBack+.079,3.93,.235);
for(const x of [-12.53,-10.80,-7.74,-4.14,-.48])for(const z of [.81,-2.52,-5.40,-7.65]){
  if(x<-10&&z<-2)continue;downlight(x,aCeil,z);
}
for(const z of [-2.1,-5.7])grille(aMain+1.30,aCeil,z,.32,1.32);
interiorFill(-5.95,2.89,-3.07,0xffe8c2,15,8.2);
interiorFill(-2.14,2.91,-6.64,0xffedce,12,7);
box(interiorWhite,-13.33,1.89,-.83,.11,3.03,4.53);
box(interiorWhite,-11.46,1.89,-2.92,3.79,3.03,.10);
// The white cubbies turn the corner in the alcove visible through the leftmost front panes.
const trophyGold=material('Award brass','#c6a359',{metalness:.46,roughness:.32});
function trophyShelf(x,z,a,cols,rows,pitch){
  const point=(u,v)=>[x+Math.cos(a)*u+Math.sin(a)*v,z-Math.sin(a)*u+Math.cos(a)*v];
  const hh=.54,bot=.83;
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    if(j===rows-1&&(i===0||i===cols-1))continue;
    const u=(i-(cols-1)/2)*pitch,y=bot+(j+.5)*hh;
    for(const d of [-pitch/2,pitch/2]){const [xx,zz]=point(u+d,.14);box(interiorWhite,xx,y,zz,.042,hh,.27,a);}
    for(const yy of [y-hh/2,y+hh/2]){const [xx,zz]=point(u,.14);box(interiorWhite,xx,yy,zz,pitch+.04,.043,.27,a);}
    const item=(j*cols+i)%5,[xx,zz]=point(u,.17);
    if(item<3){const [fx,fz]=point(u,.10);box(wood,fx,y-.039,fz,pitch*.73,.34,.045,a);
      panel(picture('award'+(1+(i+j)%4)),fx+.026*Math.sin(a),y-.036,fz+.026*Math.cos(a),pitch*.66,.30,a);}
    else{
      box(exhibitSteel,xx,y-.202,zz,.136,.052,.123,a);cylinder(trophyGold,xx,y-.117,zz,.025,.15);
      instance(potGeo,trophyGold,xx,y+.016,zz,.094,.149,.094);
      for(const sign of [-1,1]){const [tx,tz]=point(u+sign*.079,.17);instance(newAwardRing,trophyGold,tx,y+.027,tz,.051,.066,.045,0,a);}
    }
  }
}
const newAwardRing=new THREE.TorusGeometry(1,.14,6,14);
trophyShelf(-11.42,-2.84,0,5,3,.68);trophyShelf(-13.25,-.69,pi/2,4,3,.65);
raisedWord('HONOR',silver,-12.30,2.71,-2.83,1.69,.39,.029);
planter(-12.82,-1.55,aFloor,.86);planter(-10.47,-2.29,aFloor,.72);
interiorFill(-11.48,2.80,-1.29,0xfff3d9,9,4.4);
// Slim umbrella stand at the end of the threshold carpet.
for(const x of [-9.85,-9.20])for(const z of [-1.12,-.81])box(exhibitSteel,x,.73,z,.021,.67,.021);
for(const y of [.49,.95])for(const z of [-1.12,-.81])box(exhibitSteel,-9.525,y,z,.67,.018,.022);
for(let i=0;i<3;i++){const x=-9.74+i*.18;rod(wood,[x,.49,-.95],[x+.015,1.16,-.95],.009);instance(potGeo,modelColors[1],x,.75,-.95,.045,.50,.045);}
// Central rolling board and the blue event banners seen from both sides of the room.
const boardFrame=material('Mobile board frame','#d3cec0');
function noticeboard(x,z){
  box(boardFrame,x,1.74,z,2.18,1.22,.078);
  panel(picture('notice'),x,1.74,z+.043,2.07,1.13);
  for(const u of [-.95,.95]){box(boardFrame,x+u,.89,z,.034,.94,.035);box(boardFrame,x+u,.50,z,.08,.05,.50);
    for(const v of [-.20,.20])globe(exhibitSteel,x+u,.448,z+v,.044,.048,.029);}
  box(boardFrame,x,1.09,z+.022,2.21,.056,.13);
}
function blueBanner(x,z,a=0){
  box(silver,x,.431,z,.79,.07,.28,a);
  for(const sign of [-1,1])box(silver,x+Math.cos(a)*sign*.368,1.51,z-Math.sin(a)*sign*.368,.019,2.12,.023,a);
  box(silver,x,2.573,z,.76,.028,.033,a);panel(picture('stars'),x+.01*Math.sin(a),1.49,z+.01*Math.cos(a),.71,2.01,a);
}
noticeboard(-4.19,-6.39);blueBanner(-2.57,-6.55,-.04);blueBanner(.64,-1.43,-.50);
box(black,-4.45,.88,-7.59,2.38,.12,.36);
for(const x of [-5.49,-3.41])box(black,x,.65,-7.59,.063,.47,.16);
box(exhibitSteel,-5.91,1.51,-7.04,.46,.29,.029);cylinder(black,-5.91,.99,-7.04,.016,.96);
for(let i=0;i<3;i++)rod(black,[-5.91,.66,-7.04],[-5.91+.22*Math.cos(i*tau/3),.40,-7.04+.22*Math.sin(i*tau/3)],.012);
// The campus miniature in its clear vitrine stands at the right end of the entrance strip.
for(let i=0;i<3;i++)oakPanel(rightOak,.95-i*.83,.84,-pi/2);
box(oakDark,rightOak-.072,1.59,-.22,.025,2.29,.90);
box(oak,rightOak-.094,1.59,-.22,.026,2.25,.86);
globe(handle,rightOak-.121,1.37,-.54,.022,.029,.028);
const caseX=.11,caseZ=.52;
box(oak,caseX,.86,caseZ,1.20,.82,.77);box(black,caseX,.466,caseZ,1.16,.13,.73);
box(leafFinishes[1],caseX,1.29,caseZ,1.14,.04,.70);
for(const [u,v,w,d,h] of [[-.33,-.1,.26,.15,.22],[-.10,-.13,.27,.17,.28],[.27,.06,.36,.13,.12],[-.17,.14,.23,.10,.10]]){
  box(interiorWhite,caseX+u,1.31+h/2,caseZ+v,w,h,d);box(cap,caseX+u,1.32+h,caseZ+v,w+.015,.011,d+.015);
  for(const side of [-1,1])for(let j=0;j<2;j++)box(shadow,caseX+u+side*(w*.50+.001),1.32+h*.58,caseZ+v-.032+j*.064,.006,.032,.026);
  for(let j=0;j<3;j++)box(shadow,caseX+u-w*.30+j*w*.3,1.32+h*.57,caseZ+v+d*.51,.029,.034,.006);
}
for(const v of [-.39,.39])panel(caseGlass,caseX,1.52,caseZ+v,1.2,.48);
for(const u of [-.60,.60])panel(caseGlass,caseX+u,1.52,caseZ,.78,.48,pi/2);
for(const u of [-.60,.60])for(const v of [-.39,.39])box(silver,caseX+u,1.52,caseZ+v,.009,.48,.009);
for(const v of [-.39,.39])box(silver,caseX,1.762,caseZ+v,1.20,.009,.009);
for(const u of [-.60,.60])box(silver,caseX+u,1.762,caseZ,.009,.009,.78);
const tinyGreen=material('Miniature landscape','#69845b');
for(const [u,v] of [[-.47,.17],[-.41,.13],[-.15,.25],[.43,-.19],[.37,-.22],[.28,-.23],[.03,.21]])globe(tinyGreen,caseX+u,1.348,caseZ+v,.035,.044,.031);
for(const [u,v,w] of [[0,-.01,1.0],[-.12,.23,.53]])box(stone,caseX+u,1.317,caseZ+v,w,.012,.027);
box(caseGlass,caseX,1.765,caseZ,1.21,.019,.79);planter(.73,-.38,aFloor,.74);

  ctx.shared.cove = cove;
  ctx.rng.restore(beforeExhibitionSeed);
}
