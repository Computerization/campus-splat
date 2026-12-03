import * as THREE from 'three';
import { createRng } from '../../../src/engine/rng.js';
import { createMaterialFactory } from '../../../src/engine/materials.js';
import { createBatcher } from '../../../src/engine/batcher.js';

const pi = Math.PI;
const tau = 2 * pi;

/**
 * Zone: Playground (running track, 3 basketball courts, hoops, curved canopy,
 * court-facing facades, exposed cedar, palms, rockery, flagstaffs & perimeter trees).
 * Extracted from campus.html buildPlayground().
 */
export function buildPlayground(scene, { textures, onAssetLoaded = () => {}, seed = 29117 } = {}) {
  const rng = createRng(seed);
  const { random, rnd, choose } = rng;
  const { canvasMap, imageMap, material, mapMaterial } = createMaterialFactory(textures, onAssetLoaded);
  const {
    plane, instance, box, cylinder, globe, panel, rod, mesh,
    flushBatches, paving, polygon, roundedRect, border,
  } = createBatcher(scene);

  const paint=(name,c,opts={})=>material(name,c,opts);
  const crimson=paint('Vermilion aluminium','#ac1747'), claret=paint('Cladding joints','#931540'),
    white=paint('White stucco','#e9e7df'), belt=paint('Cool grey spandrels','#9b9da0'),
    frame=paint('Aluminium glazing bars','#e3e3db',{metalness:.22}), sill=paint('Sills and parapets','#cacbc1'),
    reveal=paint('Window gasket','#495257'), rail=paint('Galvanized steel','#aab2ae',{metalness:.28}),
    base=paint('Rubber and shadow','#394043'), courtWhite=paint('White court paint','#e5e2cd'), yellow=paint('Faded yellow paint','#c4a952'),
    green=paint('Green stanchions','#248258'), blue=paint('Blue post padding','#245699'), orange=paint('Orange hoop enamel','#b75638'),
    roof=paint('Canopy membrane','#8d9a99',{side:THREE.DoubleSide}), pale=paint('Truss enamel','#e1e2d9'),
    net=paint('Net cord','#dddac7'), fence=paint('Green fence posts','#487266'), rock=paint('Weathered stone','#aaab96');
  const slate=paint('Stone kerbs','#aea99c'), soil=paint('Mulch','#514739');
  const surf=k=>mapMaterial(k,imageMap(k));
  const panes=[surf('redWindow'),surf('whiteWindow'),surf('glazed'),surf('lowerPane')],display=surf('screen');
  const noiseMap=(name,colors,n=18000)=>{
    const map=canvasMap(256,256,(g,w,h)=>{
      g.fillStyle=colors[0];g.fillRect(0,0,w,h);
      for(let i=0;i<n;i++){g.fillStyle=choose(colors.slice(1));g.fillRect(random()*w,random()*h,rnd(.5,2.1),rnd(.5,1.8));}
    });map.wrapS=map.wrapT=THREE.RepeatWrapping;const m=mapMaterial(name,map);m.userData.tile=[2.8,2.8];return m;
  };
  const rubber=noiseMap('Acrylic playing surface',['#337e70','#438776','#378272','#2f766b','#438978']),
    track=noiseMap('Brick-red running surface',['#99544d','#a75b52','#985049','#ac6458','#854b46']),
    stone=noiseMap('Granite apron',['#c6c3ba','#b9b7af','#cccac2','#b9b6ad']), joints=paint('Paver joints','#a6a59b');
  const deckMap=canvasMap(256,256,(g,w,h)=>{g.fillStyle='#715045';g.fillRect(0,0,w,h);
    for(let j=0;j<12;j++){const x=j*w/12;g.fillStyle=choose(['#765349','#704d42','#7f574a']);g.fillRect(x,0,22,h);g.fillStyle='#4d3934';g.fillRect(x,0,1.4,h);
    for(let k=0;k<95;k++){g.fillStyle=choose(['#b7956b35','#3e292f36']);g.fillRect(x+rnd(2,20),random()*h,.7,rnd(3,52));}}
  });deckMap.wrapS=deckMap.wrapT=THREE.RepeatWrapping;
  const timber=mapMaterial('Oiled deck boards',deckMap);timber.userData.tile=[1.5,4.5];
  function segment(m,a,b,width=.055,height=.034) {
    const dx=b[0]-a[0],dz=b[1]-a[1];
    box(m,(a[0]+b[0])/2,height,(a[1]+b[1])/2,Math.hypot(dx,dz)+.007,.008,width,-Math.atan2(dz,dx));
  }
  function arc(m,x,z,r,start,end,w=.06,h=.034){
    const count=Math.max(12,Math.ceil(Math.abs(end-start)*r/.42));
    let a=[x+r*Math.cos(start),z+r*Math.sin(start)];
    for(let i=1;i<=count;i++){const angle=start+(end-start)*i/count,b=[x+r*Math.cos(angle),z+r*Math.sin(angle)];segment(m,a,b,w,h);a=b;}
  }
  // A round-corner track, with separate lane boundaries following the same bend.
  function contour(grow){return roundedRect(-16-grow,-35-grow,16+grow,35+grow,7.6+grow);}
  const inner=contour(0),outer=contour(3.35),trackVertices=[],trackUVs=[];
  for(let i=0;i<inner.length;i++){
    const j=(i+1)%inner.length;
    for(const [x,z] of [inner[i],outer[j],outer[i],inner[i],inner[j],outer[j]]){
      trackVertices.push(x,.023,z);trackUVs.push(x/2.8,-z/2.8);
    }
  }
  const laneRing=new THREE.BufferGeometry();laneRing.setAttribute('position',new THREE.Float32BufferAttribute(trackVertices,3));
  laneRing.setAttribute('uv',new THREE.Float32BufferAttribute(trackUVs,2));laneRing.computeVertexNormals();mesh(laneRing,track,false);
  polygon(rubber,inner,.025);
  for(const offset of [0,1.10,2.20,3.30]){
    const outline=contour(offset);outline.forEach((p,i)=>segment(courtWhite,p,outline[(i+1)%outline.length],.065,.036));
  }
  // Basketball courts face across the long axis. The secondary yellow markings overlap them.
  function court(z) {
    const w=7.3,l=13.5;
    for(const dz of [-w,w])segment(courtWhite,[-l,z+dz],[l,z+dz]);
    for(const x of [-l,0,l])segment(courtWhite,[x,z-w],[x,z+w]);
    arc(courtWhite,0,z,1.75,0,tau);
    for(const s of [-1,1]){
      const a=s*l,b=s*(l-5.35);
      for(const k of [-2.36,2.36])segment(courtWhite,[a,z+k],[b,z+k]);
      segment(courtWhite,[b,z-2.36],[b,z+2.36]);arc(courtWhite,b,z,1.78,s===1?pi/2:-pi/2,s===1?pi*1.5:pi/2);
      const center=s*(l-1.5);arc(courtWhite,center,z,6.38,s===1?pi/2:-pi/2,s===1?pi*1.5:pi/2);
      for(const k of [-6.38,6.38])segment(courtWhite,[a,z+k],[center,z+k]);
      hoop(s,z);
    }
  }
  const clear=paint('Tempered backboard','#bdd9d6',{transparent:true,opacity:.27,depthWrite:false,roughness:.2,side:THREE.DoubleSide});
  function hoop(s,z){
    const pole=s*15.4,glass=s*12.45,basket=s*12.05;
    box(green,pole,1.94,z,.25,3.88,.24);box(blue,pole,1.07,z,.32,2.14,.32);
    box(green,(pole+glass)/2,3.25,z,Math.abs(pole-glass),.16,.16);
    for(const k of [-.33,.33]){
      rod(green,[pole,2.54,z],[glass,3.24,z+k],.057);
      rod(green,[pole,3.70,z],[glass,3.64,z+k],.037);
    }
    box(clear,glass,3.49,z,.065,1.05,1.82);
    for(const y of [2.96,4.03])box(y<3?blue:rail,glass,y,z,.085,.045,1.86);
    for(const dz of [-.9,.9])box(rail,glass,3.5,z+dz,.053,1.09,.034);
    for(const y of [3.06,3.52])box(courtWhite,glass-s*.043,y,z,.015,.039,.63);
    for(const dz of [-.295,.295])box(courtWhite,glass-s*.043,3.29,z+dz,.015,.46,.041);
    box(orange,(basket+glass)/2,3.035,z,.42,.044,.1);
    for(let i=0;i<24;i++){
      const a=tau*i/24,b=tau*(i+1)/24,pt=(r,y,t)=>[basket+r*Math.cos(t),y,z+r*Math.sin(t)];
      rod(orange,pt(.239,3.05,a),pt(.239,3.05,b),.014);
      if(i%2===0)for(const d of [-1,1]){rod(net,pt(.232,3.04,a),pt(.17,2.86,a+d*.28),.007);rod(net,pt(.17,2.86,a+d*.28),pt(.13,2.66,a+d*.56),.007);}
    }
  }
  for(const z of [-11,6.4,24])court(z);
  for(const z of [-26.1,-6.8,13.5]){
    for(const x of [-9,0,9])segment(yellow,[x,z-4.5],[x,z+4.5],.05,.042);
    for(const dz of [-4.5,4.5])segment(yellow,[-9,z+dz],[9,z+dz],.05,.042);
  }
  arc(yellow,0,-20.6,9.25,.16,pi-.16,.054,.042);
  arc(yellow,0,15.1,9.25,pi+.16,tau-.16,.054,.042);
  // Portable net on weighted bases. Its slightly sagging white tapes are visible in the end view.
  for(const s of [-1,1]){cylinder(base,0,.10,-26.1+s*5.15,.39,.20);cylinder(blue,0,1.27,-26.1+s*5.15,.064,2.52);}
  const netY=t=>2.35-.17*(1-t*t);
  for(let i=0;i<=46;i++){
    const t=i/23-1,z=-26.1+5.10*t;rod(net,[0,netY(t)-.70,z],[0,netY(t),z],.008);
    if(i<46)for(let j=0;j<=5;j++){const k=t+1/23;rod(net,[0,netY(t)-j*.14,z],[0,netY(k)-j*.14,z+5.1/23],j===0?.021:.007);}
  }
  // Curved canopy with parallel top and bottom chords, triangular web and lengthwise purlins.
  const archY=x=>4.0+3.00*(1-(x/15.6)**2);
  for(const z of [17.8,23.8,29.8,35.8]){
    for(const s of [-1,1]){cylinder(pale,s*15.65,2.06,z,.115,4.12);rod(pale,[s*15.65,2.38,z],[s*13.55,archY(13.55)-.1,z],.075);}
    for(let i=0;i<18;i++){const x=-15.65+i*31.3/18,n=x+31.3/18,hi=archY(x),hn=archY(n);
      for(const d of [0,.44])rod(pale,[x,hi+d,z],[n,hn+d,z],.064);
      rod(pale,[x,hi,z],[x,hi+.44,z],.041);rod(pale,[x,hi+(i%2)*.44,z],[n,hn+((i+1)%2)*.44,z],.042);
    }
  }
  const canopyGeo=new THREE.PlaneGeometry(31.7,18.5,40,3);canopyGeo.rotateX(-pi/2);
  const cp=canopyGeo.attributes.position;for(let i=0;i<cp.count;i++)cp.setY(i,archY(cp.getX(i))+.51);
  canopyGeo.computeVertexNormals();mesh(canopyGeo,roof).position.z=26.8;
  for(let x=-15;x<16;x+=3)rod(rail,[x,archY(x)+.43,17.6],[x,archY(x)+.43,36],.06);
  // Paved throat, timber islands and the two court-facing elevations.
  paving(stone,27.4,-25,16.4,19.0,.047);
  for(let x=20;x<36;x+=1.35)box(joints,x,.052,-25,.016,.005,19);
  for(let z=-34;z<-15;z+=1.35)box(joints,27.4,.052,z,16.4,.005,.016);
  function deck(x,z,w,d){box(base,x,.084,z,w,.15,d);paving(timber,x,z,w,d,.162);
    for(let i=0;i<d*2;i+=2)box(yellow,x-w/2+.065,.167,z-d/2+i*.5+.24,.063,.01,.33);}
  deck(23.0,-29.8,8.1,8.65);deck(22.3,-18.45,6.45,4.25);
  function windowUnit(x,y,z,w,h,angle,glazing){
    const c=Math.cos(angle),s=Math.sin(angle);
    function part(m,u,v,f,bw,bh,bd){box(m,x+c*u+s*f,y+v,z-s*u+c*f,bw,bh,bd,angle);}
    part(reveal,0,0,0,w+.12,h+.12,.1);
    panel(glazing,x+s*.065,y,z+c*.065,w,h,angle);
    for(const u of [-w/2,0,w/2])part(frame,u,0,.083,.046,h+.045,.052);
    for(const v of [-h/2,h*.26,h/2])part(frame,0,v,.082,w+.065,.044,.055);
    part(sill,0,-h*.5-.055,.02,w+.23,.11,.26);
  }
  box(white,29.15,8.32,-13.20,7.44,16.64,7.95);
  for(let i=0;i<5;i++){
    for(const dz of [-1.78,1.75])windowUnit(25.36,1.62+i*3.26,-13.2+dz,1.12,1.75,-pi/2,panes[1]);
    windowUnit(28.65,1.62+i*3.26,-17.22,1.16,1.75,pi,panes[1]);
    box(belt,25.42,3.19+i*3.26,-13.2,.036,.035,7.9);
  }
  box(white,24.65,4.77,-1.9,8.02,9.54,22.5);
  for(const z of [-11.36,-7.53,-3.74,.08,3.91,7.74]){
    box(belt,20.60,7.99,z,.06,.49,1.98);windowUnit(20.56,7.02,z,1.96,1.69,-pi/2,panes[1]);
  }
  box(belt,20.45,3.28,-1.27,.46,6.16,12.90);
  box(reveal,20.17,3.34,-1.27,.18,4.64,11.76);
  panel(display,20.06,3.34,-1.27,11.47,4.36,-pi/2);
  box(slate,20.07,.34,-1.27,1.28,.67,12.64);
  for(const s of [-1,1])for(let i=0;i<3;i++)box(slate,20.04,.10*(3-i),-1.27+s*(6.40+i*.33),1.28,.20*(3-i),.36);
  for(const z of [-11.93,7.38]){box(reveal,20.58,1.13,z,.12,2.26,1.24);box(belt,20.48,1.13,z+.48,.12,2.2,.24);}
  for(const z of [-8.8,6]){cylinder(sill,20.51,4.79,z,.088,9.57);for(let k=1;k<9;k+=2)cylinder(rail,20.51,k,z,.101,.09);}
  // Projecting red upper storey and its narrow clerestory over the covered ground floor.
  box(white,25.9,2.2,14.35,6.05,4.40,10.85);
  box(crimson,24.45,6.5,14.35,9.12,4.32,10.8);
  for(const z of [9.19,19.53])box(crimson,20.15,2.15,z,.50,4.30,.48);
  for(let i=0;i<7;i++){windowUnit(19.84,6.74,9.68+i*1.55,1.47,2.00,-pi/2,panes[2]);windowUnit(22.82,2.84,9.68+i*1.55,1.18,.81,-pi/2,panes[3]);}
  // Red return along the left edge of the approach, beside the curved glazed pavilion.
  box(belt,28.12,3.52,-36.60,13.40,7.04,4.42);
  box(crimson,28.12,6.83,-36.60,13.64,.72,4.59);
  for(let i=0;i<=4;i++)box(crimson,21.55+i*3.27,3.52,-34.33,.55,7.02,.25);
  for(let i=0;i<4;i++)for(const y of [1.73,5.05])windowUnit(23.17+i*3.27,y,-34.32,2.40,1.98,0,panes[0]);
  for(const y of [.28,3.50])box(white,28.15,y,-34.35,13.02,.52,.14);
  // A polygonal rounded corner with independent glazing facets and continuous fascia bands.
  const outline=roundedRect(9.15,-44.38,21.60,-35.75,2.07);
  polygon(belt,outline,6.42);polygon(stone,outline,.17);
  for(let i=0;i<outline.length;i++){
    const a=outline[i],b=outline[(i+1)%outline.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    if(len<.005)continue;
    const angle=-Math.atan2(dz,dx),x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,normal=[Math.sin(angle),Math.cos(angle)];
    for(const [y,h,m] of [[.22,.42,belt],[3.02,.71,crimson],[6.06,.80,crimson]])box(m,x,y,z,len+.026,h,.22,angle);
    const n=Math.max(1,Math.round(len/1.30));
    for(let j=0;j<n;j++)for(const [y,h,p] of [[1.54,2.25,panes[3]],[4.51,2.28,panes[2]]]){
      const u=(j+.5)/n;const xx=a[0]+dx*u,zz=a[1]+dz*u;
      box(p,xx,y,zz,len/n+.016,h,.092,angle);
      box(frame,a[0]+dx*j/n,y,a[1]+dz*j/n,.043,h,.13,angle);
      box(frame,xx,y+.45,zz,len/n,.048,.13,angle);
    }
  }
  paving(stone,18.9,-35.23,6.2,2.0,.055);
  box(reveal,19.1,1.2,-35.61,2.02,2.32,.08);windowUnit(19.1,1.20,-35.51,1.88,2.27,0,panes[3]);
  box(crimson,19.1,2.78,-35.19,3.84,.13,1.10);
  // Outer face of the existing courtyard bridge. The pillars and inner glazing belong to the courtyard geometry.
  const galleryGlass=paint('Outer gallery glass','#b5cfce',{transparent:true,opacity:.27,side:THREE.DoubleSide,depthWrite:false,roughness:.24});
  for(let k=0;k<10;k++){
    const z=-25-8.46+k*1.88;
    panel(galleryGlass,34.23,5.20,z,1.84,2.10,-pi/2);
    for(const v of [-.92,0,.92])box(frame,34.20,5.18,z+v,.078,2.12,.052);
    for(const y of [4.14,5.51,6.23])box(frame,34.20,y,z,.075,.058,1.88);
    for(let j=0;j<12;j++)box(rail,34.55,4.63,z-.85+j*.155,.02,.90,.018);
    box(rail,34.55,5.08,z,.055,.059,1.88);
    box(reveal,34.175,3.55,z,.030,.14,1.29);
  }
  for(const [y,h] of [[3.39,.65],[3.99,.56],[6.49,.57]])box(white,34.34,y,-25,.27,h,18.85);
  // Taps, drainage basin, utility bins and the small deck fittings seen at the crossing.
  box(rail,24.70,.59,-18.34,.79,1.05,3.86);box(sill,24.99,1.34,-18.34,.13,.73,3.86);
  box(reveal,24.60,1.128,-18.34,.45,.025,3.50);
  for(let j=0;j<6;j++){const z=-19.78+j*.58;rod(rail,[24.90,1.54,z],[24.59,1.54,z],.041);rod(frame,[24.59,1.54,z],[24.59,1.44,z],.035);}
  for(let j=0;j<4;j++){const z=-17.68-j*.53,m=paint('Sorting bin '+j,['#464b4d','#376e8f','#9c4847','#525a4f'][j]);box(m,31.9,.46,z,.47,.85,.46);box(base,31.9,.91,z,.50,.08,.49);}
  // End boundary: poster wall, chain mesh and three flagstaffs in front of a narrow tree belt.
  const wireMap=canvasMap(64,64,(g,w,h)=>{g.clearRect(0,0,w,h);g.strokeStyle='#4f6159';g.lineWidth=2;for(let k=-1;k<2;k++){g.beginPath();g.moveTo(k*w,0);g.lineTo((k+1)*w,h);g.moveTo(k*w,h);g.lineTo((k+1)*w,0);g.stroke();}});
  wireMap.wrapS=wireMap.wrapT=THREE.RepeatWrapping;wireMap.repeat.set(10,10);
  const wire=mapMaterial('Diamond chain mesh',wireMap,{transparent:true,opacity:.70,alphaTest:.14,side:THREE.DoubleSide,depthWrite:false});
  for(let z=-34;z<=34;z+=3.4){cylinder(fence,-19.68,2.36,z,.047,4.70);if(z<33)panel(wire,-19.68,2.43,z+1.7,3.4,4.46,pi/2);}
  for(const z of [-20.7,2.8,22.4])box(white,-19.66,1.1,z,.22,2.2,8.6);
  for(const [z,art] of [[1.0,'wallArt1'],[4.66,'wallArt2']])panel(surf(art),-19.52,1.12,z,2.82,1.43,pi/2);
  // Low spectator shelter behind the volleyball end.
  for(const x of [-14.65,-9.55]){
    cylinder(rail,x,1.32,-37.5,.055,2.64);cylinder(rail,x,1.24,-39.1,.055,2.48);
  }
  box(fence,-12.1,2.6,-38.26,5.70,.12,2.13);
  box(sill,-12.1,.48,-38.54,4.82,.12,.46);
  for(const x of [-13.94,-10.26])box(rail,x,.23,-38.54,.08,.46,.38);
  // The opposite skyline is identifiable by the crossarms and sagging lines above the trees.
  for(const z of [-32,10,52]){
    cylinder(rail,-34.4,9.36,z,.18,18.72);
    for(let j=0;j<3;j++){
      const y=13.55+j*1.73,span=2.36-.34*j;box(rail,-34.4,y,z,span*2,.095,.12);
      for(const s of [-1,1]){
        const x=-34.4+span*s;rod(rail,[-34.4,y-.73,z],[x,y,z],.041);
        if(z<52)for(let k=0;k<12;k++){
          const t=k/12,n=(k+1)/12;
          rod(base,[x,y-.72*Math.sin(pi*t),z+t*42],[x,y-.72*Math.sin(pi*n),z+n*42],.016);
        }
      }
    }
  }
  for(const z of [-9.5,9,28]){cylinder(rail,-19.50,4.9,z,.085,9.8);rod(rail,[-19.5,9.65,z],[-18.72,9.82,z],.068);box(frame,-18.55,9.76,z,.73,.15,.40);}
  for(const x of [-5.7,-3.1,-.5]){cylinder(rail,x,5.8,-38.9,.058,11.6);globe(frame,x,11.63,-38.9,.085,.085,.085);}
  const flagGeo=new THREE.PlaneGeometry(1.83,1.18,12,6);const fp=flagGeo.attributes.position;
  for(let i=0;i<fp.count;i++){const u=fp.getX(i)+.915;fp.setXYZ(i,fp.getX(i),fp.getY(i)-.24*u,Math.sin(u*5+fp.getY(i))*.18*u);}
  flagGeo.computeVertexNormals();mesh(flagGeo,paint('Flag cloth','#ba3039',{side:THREE.DoubleSide})).position.set(-2.19,10.89,-38.9);
  // Seeded branches and foliage keep the silhouettes stable between the two models.
  const bark=mapMaterial('Cedar bark',imageMap('bark')), twig=paint('Dark branch tips','#65594b');
  const leafGeo=new THREE.IcosahedronGeometry(1,1);
  const sprigMap=canvasMap(128,128,(g,w,h)=>{
    g.clearRect(0,0,w,h);
    for(let i=0;i<420;i++){
      const a=random()*tau,r=Math.sqrt(random()),x=64+Math.cos(a)*r*55,y=63+Math.sin(a)*r*51;
      const light=Math.floor(rnd(150,245));g.fillStyle='rgb('+light+','+light+','+Math.floor(light*.91)+')';
      g.beginPath();g.ellipse(x,y,rnd(2.2,6.2),rnd(1.4,3.4),rnd(-2,2),0,tau);g.fill();
    }
  });
  const leafMats=['#334f41','#4c6651','#576d49','#677748','#937849','#746c43','#43613f'].map(c=>paint('Leaf sprays',c,{map:sprigMap,side:THREE.DoubleSide,alphaTest:.44,roughness:1}));
  const cores=['#435d4a','#4b6148','#7c744b','#617246'].map(c=>paint('Interior foliage',c));
  const cluster=(x,y,z,a,b,c,tone)=>{
    instance(leafGeo,cores[tone===4||tone===5?2:tone%2],x,y,z,a*.70,b*.67,c*.73,0,rnd(-2,2));
    for(let j=0;j<3;j++)instance(plane,leafMats[tone],x,y,z,a*2.3,b*2.3,1,rnd(-.52,.52),j*pi/3+random()*.2,rnd(-.23,.23));
  };
  const shadowMap=canvasMap(64,64,(g,w,h)=>{const grad=g.createRadialGradient(32,32,0,32,32,31);grad.addColorStop(0,'rgba(47,43,39,.38)');grad.addColorStop(1,'rgba(47,43,39,0)');g.fillStyle=grad;g.fillRect(0,0,64,64);});
  const contact=new THREE.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false});contact.userData.shadow=false;
  function shade(x,z,y,w,d){instance(plane,contact,x,y,z,w,d,1,-pi/2);}
  // The exposed cedar has a split leader, lateral branch tiers and long, low fans of needles.
  const cx=22.15,cz=-29.45;
  const cedarMap=canvasMap(256,160,g=>{
    const stroke=(x,y,u,v,color,width)=>{g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();};
    for(let i=0;i<34;i++){
      const t=i/34,x=10+t*231,y=104-42*t+7*Math.sin(t*5);
      const s=i%2?1:-1,span=(20+38*Math.sin(t*pi))*rnd(.72,1.12);
      const ex=x+span*.70,ey=y+s*span*.88;
      stroke(x,y,ex,ey,'#453e33',1.8);
      for(let j=0;j<26;j++){
        const k=j/26,px=x+(ex-x)*k,py=y+(ey-y)*k;
        for(let a=0;a<8;a++){
          const angle=rnd(-1.5,1.3)+s*.46,L=rnd(3,9)*(1.15-.53*k);
          stroke(px,py,px+Math.cos(angle)*L,py+Math.sin(angle)*L,choose(['#244939','#345340','#416147','#4c6a52','#698069']),rnd(1.2,2.2));
        }
      }
    }
  });
  const cedarNeedles=mapMaterial('Flattened sprays of cedar needles',cedarMap,{side:THREE.DoubleSide,alphaTest:.31,roughness:1});
  cylinder(bark,cx,3.30,cz,.45,6.6,.41);
  rod(bark,[cx,4.7,cz],[cx+.39,11.85,cz-.11],.203);
  box(timber,cx,.31,cz,1.79,.29,1.61);shade(cx,cz,.17,8,8);
  for(let i=0;i<48;i++){
    const h=3.25+i*.168,a=i*2.399+.25*random(),length=(1-(h-3)/11)*4.20*rnd(.82,1.15);
    const tip=[cx+Math.cos(a)*length,h+rnd(.20,.72),cz+Math.sin(a)*length];
    rod(bark,[cx+.2,h,cz],tip,Math.max(.035,(12.5-h)*.013));
    for(let j=0;j<4;j++){
      const t=.35+j*.205,xx=cx+(tip[0]-cx)*t,zz=cz+(tip[2]-cz)*t,spread=length*(.44-t*.23);
      for(const s of [-1,1]){
        const fx=xx+s*spread*Math.sin(a),fz=zz-s*spread*Math.cos(a);
        rod(twig,[xx,h+.25*t,zz],[fx,h+.35*t,fz],.036);
        const needleWidth=.63+spread*1.60;
        for(let v=0;v<3;v++)instance(plane,cedarNeedles,fx,h+.21+rnd(-.08,.12),fz,needleWidth,needleWidth*.67,1,-.28-v*.43,a+v*.90,rnd(-.28,.28));
      }
    }
  }
  const palmBark=paint('Palm leaf scars','#886747'),palmBand=paint('Old leaf bases','#a08460');
  const palms=['#536b3d','#637d45','#78904c','#405e39'].map(c=>paint('Palm leaflets',c,{side:THREE.DoubleSide}));
  function palm(x,z,h){
    cylinder(palmBark,x,h/2,z,.33,h,.34);
    for(let n=0;n<h*9;n++)cylinder(palmBand,x,.1+n*.11,z,.343+.013*Math.sin(n),.038,.337);
    const pos=[[],[],[],[]];
    for(let j=0;j<29;j++){
      const a=j*2.399,r=(j<16?2.46:1.72)*rnd(.80,1.11),rise=j<16?1.22:1.8,droop=j<16?1.68:.90;
      const point=t=>[x+Math.cos(a)*r*t,h+rise*Math.sin(t*pi*.72)-droop*t*t,z+Math.sin(a)*r*t];
      for(let n=1;n<=7;n++)rod(palms[j%4],point((n-1)/7),point(n/7),.033*(1-n/9));
      for(let n=1;n<=27;n++){const t=n/29,p=point(t),q=point(t+.027),span=(.14+.45*Math.sin(t*pi))*(1-t*.16);
        for(const s of [-1,1]){const end=[q[0]+Math.cos(a)*.22+Math.sin(a)*s*span,q[1]-.09-.22*t,q[2]+Math.sin(a)*.22-Math.cos(a)*s*span];
          pos[j%4].push(...p,...end,...q);}}
    }
    pos.forEach((p,i)=>{const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.computeVertexNormals();mesh(geo,palms[i]);});
  }
  const island=roundedRect(26.3,-32.9,32.7,-25.8,2.65);polygon(soil,island,.16);border(island,slate,.12,.22,.14);
  for(let i=0;i<220;i++){const a=random()*tau,r=Math.sqrt(random());const x=29.48+3.03*Math.cos(a)*r,z=-29.3+3.34*Math.sin(a)*r;
    instance(leafGeo,cores[i%2],x,.21+rnd(0,.09),z,rnd(.23,.43),rnd(.15,.25),rnd(.23,.43),0,a);}
  palm(29.52,-31.17,2.68);palm(30.65,-27.48,2.85);
  const stoneGeo=new THREE.IcosahedronGeometry(1,2),rv=stoneGeo.attributes.position;
  for(let j=0;j<rv.count;j++){const x=rv.getX(j),y=rv.getY(j),z=rv.getZ(j),k=1+.092*Math.sin(4*x+2*z)*Math.cos(3*y-z);rv.setXYZ(j,x*k,Math.max(-.62,y*k),z*k);}
  stoneGeo.computeVertexNormals();const boulder=mesh(stoneGeo,rock);boulder.position.set(28.55,.72,-28.65);boulder.rotation.y=.3;boulder.scale.set(1.16,1.02,1.56);
  // Project the photographed central face onto the visible side, leaving the rest naturally weathered.
  const stoneSurface=surf('stone');const rvUV=stoneGeo.attributes.uv;
  for(let i=0;i<rv.count;i++)rvUV.setXY(i,.5+rv.getZ(i)*.58,.50+rv.getY(i)*.63);
  boulder.material=[rock,stoneSurface];const stoneFaces=[[],[]];
  for(let i=0;i<rv.count;i+=3)stoneFaces[(rv.getX(i)+rv.getX(i+1)+rv.getX(i+2))<-.96?1:0].push(i,i+1,i+2);
  stoneGeo.setIndex(stoneFaces.flat());stoneGeo.addGroup(0,stoneFaces[0].length,0);stoneGeo.addGroup(stoneFaces[0].length,stoneFaces[1].length,1);
  const hydrant=paint('Red hydrant enamel','#ad3740');cylinder(hydrant,28.4,.35,-33.51,.089,.57);globe(hydrant,28.4,.66,-33.51,.11,.10,.11);box(hydrant,28.4,.42,-33.51,.38,.12,.12);
  const needles=mapMaterial('Slender tree crowns from the flagpole frame',imageMap('treeCrown'),{side:THREE.DoubleSide,alphaTest:.45});
  function boundaryTree(x,z,h,w,autumn){
    rod(twig,[x,0,z],[x+.14,h*.91,z-.10],h*.012);
    for(let j=0;j<16;j++){const a=j*2.4+random()*.5,t=j/16,r=w*(.3+.70*Math.sin(t*pi))*(1-.39*t),
      xx=x+Math.cos(a)*r*.57,zz=z+Math.sin(a)*r*.57,yy=h*(.28+.70*t);
      rod(twig,[x,yy-h*.12,z],[xx,yy,zz],.051);
      if(autumn){
        for(let k=0;k<2;k++)instance(plane,needles,xx,yy,zz,1.56*r,h*.34,1,.04,k*pi/2+a,(xx-x)*-.14);
      }else cluster(xx,yy,zz,r*.80,h*.125,r*.83,choose([0,1,2,3,6]));}
  }
  for(let i=0;i<24;i++)boundaryTree(-24+i*1.81,-44.9+rnd(-.9,.7),rnd(11.8,17.9),rnd(1.25,1.9),true);
  for(let i=0;i<18;i++)boundaryTree(-23.2+rnd(-1.9,1.2),-35+i*4.1,rnd(5.1,10.6),rnd(2.0,3.40),i%5===1);
  // Small external silhouettes visible above the arched roof.
  for(let i=0;i<4;i++){
    const x=-17+i*8.5,z=46.6+2.1*(i%2),h=[7.9,10.6,9.6,8.35][i],w=[6.4,7.9,6.6,5.6][i];
    box(sill,x,h/2,z,w,h,3.65);box(belt,x,h+.13,z,w+.37,.26,4);
    for(let f=0;f<3;f++)for(let j=0;j<3;j++){
      const u=x-w*.31+j*w*.31,y=1.5+f*2.69;windowUnit(u,y,z-1.86,1.04,1.43,pi,panes[1]);
      if(j===1){box(sill,u,y-.34,z-2.09,2.13,.53,.46);box(white,u,y-.62,z-2.14,2.27,.13,.62);}
    }
    const cap=mesh(new THREE.ConeGeometry(1,1,4),claret);cap.rotation.y=Math.PI/4;cap.scale.set(w*.78,1.64,3.03);cap.position.set(x,h+.88,z);
  }
  for(let j=0;j<8;j++)boundaryTree(-21+j*5.2,40.65+rnd(-.7,1.2),rnd(4.6,7.2),rnd(1.8,2.9),false);

  flushBatches();

  return { finalSeed: rng.state() };
}
