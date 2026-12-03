import * as THREE from 'three';

/**
 * Sub-zone: Courtyard Architecture (west & south glazed corridors, upper floors,
 * corner & cross-hall display passage, east masonry wing & open connector bridge).
 */
export function buildCourtyardBuildings(ctx, layout) {
  const { scene, M, surface, color, plane, lightDisk, group, box, glazing, upperFloors, random } = ctx;
  const { west, east, southReturn, connector, paving } = layout;

  function posts(parent, x, width, elevation, height, depth = 0) {
    for (const position of [-0.5, 0, 0.5]) {
      box(parent, M.trim, x + width * position, elevation, depth, 0.046, height, 0.073);
    }
  }

  function face(parent,material,x,y,z,w,h,rotation=0) {
    const mesh=new THREE.Mesh(plane,material);
    mesh.position.set(x,y,z); mesh.rotation.y=rotation; mesh.scale.set(w,h,1); parent.add(mesh);
    return mesh;
  }
  function board(parent,x,y,z,w,h,key){
    box(parent,M.wood,x,y,z-0.021,w+0.075,h+0.075,0.065);
    face(parent,surface[key],x,y,z+0.016,w,h);
  }
  function door(parent,x,z,width=1.04){
    box(parent,M.wood,x,1.22,z,width+0.16,2.37,0.15);
    box(parent,M.door,x,1.19,z+0.088,width,2.25,0.045);
    for(const y of [0.50,1.04,1.58,2.06])box(parent,M.dark,x,y,z+0.115,width*0.55,0.17,0.013);
    box(parent,M.trim,x+width*0.36,1.03,z+0.144,0.12,0.03,0.072);
  }
  function downlight(parent,x,z,y=3.060){
    const bezel=new THREE.Mesh(lightDisk,M.trim);bezel.scale.setScalar(1.17);
    bezel.position.set(x,y,z);bezel.rotation.x=Math.PI/2;parent.add(bezel);
    const light=new THREE.Mesh(lightDisk,M.light);light.position.set(x,y-0.004,z);light.rotation.x=Math.PI/2;parent.add(light);
  }
  function exitSign(parent,x,y,z,w=0.45){
    box(parent,M.dark,x,y,z,w+0.032,w*0.44,0.05);
    face(parent,surface.exit,x,y,z+0.028,w,w*0.37);
  }

  function hallWall(parent,length,entryX,sideWing){
    const back=-3.22,half=length/2;
    box(parent,M.tile,0,0.037,-1.6,length,0.105,3.22);
    const tiles=new THREE.PlaneGeometry(length,3.2);
    const uv=tiles.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*length/1.32,uv.getY(i)*2.42);
    const finish=new THREE.Mesh(tiles,M.terrazzo);finish.rotation.x=-Math.PI/2;
    finish.position.set(0,0.0903,-1.6);finish.receiveShadow=true;parent.add(finish);
    box(parent,M.purple,0,0.092,-0.15,length,0.006,0.16);
    box(parent,M.ceiling,0,3.15,-1.6,length,0.15,3.24);
    // A timber-framed opening on the side corridor leads into the enclosed display passage.
    const portal=-6.6,opening=1.72;
    const sections=sideWing?[[-half,portal-opening/2],[portal+opening/2,half]]:[[-half,half]];
    for(const [l,r] of sections){
      const x=(l+r)/2;
      box(parent,M.plaster,x,1.57,back,r-l,3.1,0.15);
      box(parent,sideWing?M.coolDado:M.felt,x,0.68,back+0.086,r-l,1.17,0.04);
      box(parent,M.wood,x,1.25,back+0.102,r-l,0.105,0.05);
    }
    for(let x=-half+0.73;x<half;x+=2.2){downlight(parent,x,-0.77);downlight(parent,x,-2.42);}
    for(let x=-half+1;x<half;x+=1.18){
      box(parent,M.tileJoint,x,0.09,-1.61,0.007,0.002,3.21);
      box(parent,M.tileJoint,x,3.073,-1.6,0.008,0.004,3.1);
    }
    if(sideWing){
      for(const x of [-4.55,1.46,4.60,8.0])door(parent,x,back+0.16);
      board(parent,-3.12,1.79,back+0.14,1.4,0.91,'notices');
      board(parent,-1.56,1.76,back+0.14,1.35,0.85,'chemistry');
      board(parent,-0.04,1.79,back+0.14,1.54,0.95,'science');
      board(parent,6.42,1.84,back+0.14,1.46,0.98,'chemTitle');
      board(parent,entryX,1.57,back+0.14,0.81,0.93,'fireCase');
      board(parent,entryX,0.78,back+0.14,0.81,0.61,'fireLower');
      box(parent,M.pipe,entryX+0.54,1.66,back+0.19,0.066,2.91,0.073);
      for(const dx of [-1,1])box(parent,M.wood,portal+dx*0.92,1.4,back,0.16,2.7,0.29);
      box(parent,M.wood,portal,2.71,back,2.0,0.23,0.29);
      exitSign(parent,portal,2.45,back+0.23);
    }else{
      for(const x of [-6.45,0.86,6.82])door(parent,x,back+0.16);
      board(parent,-4.6,1.77,back+0.14,1.96,1.0,'notices');
      board(parent,-2.23,1.82,back+0.14,2.28,1.05,'pennants');
      board(parent,2.77,1.80,back+0.14,1.43,0.95,'photoBoard');
      board(parent,4.74,1.80,back+0.14,2.15,1.02,'union');
      board(parent,8.21,1.80,back+0.14,1.12,0.97,'collage');
    }
    for(const x of [-half+1.7,half-2.2])exitSign(parent,x,0.52,back+0.15,0.30);
    // Clear glass carries a printed safety band. The lower colours belong to the corridor behind it.
    function fixedLights(l,r){
      const count=Math.max(1,Math.round((r-l)/1.26)), w=(r-l)/count;
      for(let j=0;j<count;j++){
        const x=l+(j+0.5)*w;
        glazing(parent,M.pane,x,1.6,-0.013,w-0.028,2.99);
        box(parent,M.seal,x-w/2,1.6,-0.012,0.061,3.05,0.073);
        box(parent,M.trim,x-w/2,1.6,0.025,0.038,3.06,0.076);
        face(parent,surface.film,x,1.07,0.033,w-0.032,0.106);
      }
    }
    const doorWidth=1.85,left=entryX-doorWidth/2,right=entryX+doorWidth/2;
    fixedLights(-half,left);fixedLights(right,half);
    for(const y of [0.12,2.41,3.105])box(parent,M.trim,0,y,0.016,length,0.061,0.083);
    glazing(parent,M.pane,entryX,2.75,-0.015,doorWidth,0.61);
    box(parent,M.trim,entryX,2.45,0.135,2.12,0.12,0.38);
    for(const x of [left,right])box(parent,M.trim,x,1.61,0.014,0.072,3.04,0.102);
    // Open leaves expose a continuous route between the deck and the first-floor gallery.
    for(const sign of [-1,1]){
      const leaf=group(parent,entryX+sign*doorWidth/2,0,0,-sign*1.46);
      const mid=-sign*doorWidth/4,w=doorWidth/2-0.018;
      glazing(leaf,M.pane,mid,1.25,0,w-0.08,2.12);
      for(const x of [mid-w/2,mid+w/2])box(leaf,M.trim,x,1.26,0,0.047,2.28,0.06);
      for(const y of [0.15,2.38])box(leaf,M.trim,mid,y,0,w,0.065,0.068);
      face(leaf,surface.film,mid,1.07,0.033,w,0.106);
      box(leaf,M.rail,mid-sign*0.26,1.05,0.067,0.023,0.25,0.035);
    }
    box(parent,M.sill,entryX,0.052,0.13,doorWidth,0.088,0.36);
    box(parent,M.grey,0,3.37,0.028,length,0.49,0.61);
    for(const y of [3.17,3.29,3.42,3.55])box(parent,M.groove,0,y,0.336,length,0.014,0.022);
  }

  function glazedFloors(parent, length, bays) {
    const upper = group(parent);
    upperFloors.push(upper);
    const width = length / bays;
    const floorHeight = 3.08;
    const base = 3.60;
    const top = base + floorHeight * 4;
    box(upper, M.plaster, 0, (base + top) / 2, -3.16, length, top - base, 0.18);
    if (parent !== west) box(upper, M.wall, -length / 2 + 0.10, (base + top) / 2, -1.56, 0.2, top - base, 3.23);
    if (parent !== southReturn) box(upper, M.wall, length / 2 - 0.10, (base + top) / 2, -1.56, 0.2, top - base, 3.23);
    box(upper, M.roof, 0, top + 0.06, -1.5, length, 0.20, 3.26);
    box(upper, M.red, 0, top + 0.25, 0.03, length + 0.25, 0.54, 0.48);
    for (let bay = 0; bay <= bays; bay++) {
      box(upper, M.red, -length / 2 + bay * width, (base + top) / 2, 0.05, 0.49, top - base, 0.47);
    }
    for (let floor = 0; floor < 4; floor++) {
      const y = base + floor * floorHeight;
      box(upper, M.ceiling, 0, y + 0.09, -1.52, length, 0.22, 3.13);
      box(upper, M.grey, 0, y + 0.39, 0.031, length, 0.78, 0.33);
      for (const offset of [0.19, 0.38, 0.57]) {
        box(upper, M.groove, 0, y + offset, 0.20, length, 0.014, 0.013);
      }
      for (let bay = 0; bay < bays; bay++) {
        const x = -length / 2 + (bay + 0.5) * width;
        const opening = width - 0.56;
        // The reference section shows a shared corridor behind the transparent window wall.
        box(upper,M.coolDado,x,y+0.68,-2.99,width,1.02,0.08);
        box(upper,M.wood,x,y+1.17,-2.93,width,0.09,0.06);
        if((bay+floor)%3!==1)board(upper,x,y+1.64,-2.90,opening*0.74,0.85,['notices','chemPics','photoBoard'][(bay+floor)%3]);
        if((bay+floor)%3===1){
          // Door hardware and openings share the storey's elevation.
          const local=group(upper,x,y,-2.86);door(local,0,0,0.90);
        }
        downlight(upper,x,-1.0,y+2.938);
        box(upper,M.plaster,x,y+3.015,-1.50,width,0.14,3.10);
        box(upper,M.rail,x,y+1.41,-0.22,opening,0.044,0.05);
        box(upper,M.rail,x,y+0.45,-0.22,opening,0.043,0.045);
        const bars=Math.ceil(opening/0.15);
        for(let k=1;k<bars;k++)box(upper,M.rail,x-opening/2+k*opening/bars,y+0.94,-0.22,0.018,0.94,0.019);
        box(upper,M.trim,x,y+2.65,0.06,opening,0.042,0.072);

        posts(upper, x, opening, y + 1.88, 2.22, 0.044);
        for (const offset of [0.8, 1.69, 2.98]) {
          box(upper, M.trim, x, y + offset, 0.058, opening, 0.061, 0.086);
        }
        glazing(upper, M.pane, x, y + 1.88, 0.077, opening, 2.18);
      }
    }
  }
  hallWall(west,18.2,3.05,true);
  hallWall(southReturn,18.8,0,false);
  glazedFloors(west,18.2,6);
  glazedFloors(southReturn,18.8,6);

  // The two ground corridors meet behind the inside corner of the glazed L.
  const corner=group(scene,-11.0,0,12.55);
  box(corner,M.tile,0,0.037,0,3.22,0.105,3.22);
  box(corner,M.ceiling,0,3.15,0,3.24,0.15,3.24);
  box(corner,M.plaster,-1.63,1.54,0,0.16,3.09,3.28);
  box(corner,M.plaster,0,1.54,1.63,3.31,3.09,0.16);
  box(corner,M.wood,0,0.58,1.53,3.24,0.98,0.07);
  board(corner,0,1.79,1.48,1.83,0.97,'collage');
  downlight(corner,0,0);
  // Short enclosed cross-hall seen through the timber opening. Its depth is an estimate.
  const passage=group(west,-6.6,0,-3.21);
  box(passage,M.tile,0,0.037,-2.68,2.56,0.105,5.4);
  box(passage,M.purple,-0.78,0.093,-2.66,0.13,0.006,5.33);
  box(passage,M.ceiling,0,3.15,-2.68,2.61,0.15,5.42);
  for(const sign of [-1,1]){
    const wallGroup=group(passage,sign*1.31,0,-2.7,-sign*Math.PI/2);
    box(wallGroup,M.felt,0,1.58,0,5.4,3.15,0.14);
    box(wallGroup,M.wood,0,0.61,0.087,5.4,1.04,0.062);
    board(wallGroup,0.12,1.81,0.10,3.15,1.15,sign<0?'directory':'collage');
  }
  for(const z of [-1.1,-3.35,-4.8])downlight(passage,0,z);
  for(const x of [-0.98,0,0.98])box(passage,M.trim,x,1.48,-5.32,0.055,2.78,0.08);
  glazing(passage,M.pane,0,1.49,-5.34,2.46,2.79);
  box(passage,M.trim,0,2.77,-5.32,2.58,0.07,0.09);
  face(passage,surface.film,0,1.07,-5.29,2.46,0.1);
  // Red-clad end block visible beyond the science entrance.
  const endBlock=group(scene,-10.97,0,-9.55), endUpper=group(endBlock);
  upperFloors.push(endUpper);
  for(const [p,y,h] of [[endBlock,1.79,3.58],[endUpper,9.94,12.72]]){
    box(p,M.plaster,0,y,0,3.23,h,4.59);
    box(p,M.brickRed,1.62,y,-0.37,0.19,h,2.07);
    for(let j=0.22;j<h;j+=0.24)box(p,M.red,1.723,y-h/2+j,-0.37,0.014,0.014,2.07);
  }
  box(endUpper,M.brickRed,1.60,16.64,-0.37,0.29,0.69,2.12);
  box(endUpper,M.sill,1.61,17.02,-0.37,0.34,0.08,2.20);
  // At the solid end of the first-floor corridor, the service doors have louvred lower panels.
  const service=group(scene,10.96,0,10.95);
  box(service,M.tile,0,0.037,1.6,3.14,0.105,3.22);
  box(service,M.ceiling,0,3.15,1.6,3.14,0.15,3.22);
  box(service,M.plaster,0,1.57,-0.07,3.2,3.15,0.14);
  box(service,M.plaster,1.56,1.57,1.60,0.14,3.15,3.2);
  const cabinetWall=group(service,0,0,3.21,Math.PI);
  box(cabinetWall,M.plaster,0,1.56,0,3.24,3.13,0.14);
  box(cabinetWall,M.coolDado,0,0.61,0.09,3.24,1.02,0.08);
  board(cabinetWall,0.58,1.54,0.16,0.67,0.80,'fireCase');
  board(cabinetWall,0.58,0.84,0.16,0.67,0.56,'fireLower');
  box(cabinetWall,M.pipe,1.08,1.6,0.19,0.09,3.05,0.085);
  downlight(service,0,1.55);exitSign(cabinetWall,0.99,2.62,0.46,0.37);
  for(const x of [-0.69,0.69]){
    box(service,M.sill,x,1.23,0.037,1.26,2.34,0.085);
    box(service,M.trim,x+0.43,1.06,0.11,0.13,0.033,0.07);
    for(let j=0;j<10;j++)box(service,M.grey,x,0.30+j*0.032,0.09,0.56,0.013,0.018);
  }
  box(west,M.plaster,9.15,1.56,-1.6,0.14,3.12,3.24);
  const cornerUpper=group(corner);upperFloors.push(cornerUpper);
  for(let floor=0;floor<4;floor++){
    const y=3.6+floor*3.08;
    box(cornerUpper,M.tile,0,y+0.09,0,3.25,0.2,3.25);
    box(cornerUpper,M.ceiling,0,y+3.015,0,3.25,0.14,3.25);
    box(cornerUpper,M.plaster,-1.63,y+1.54,0,0.15,3.08,3.29);
    box(cornerUpper,M.plaster,0,y+1.54,1.63,3.28,3.08,0.15);
  }
  box(cornerUpper,M.roof,0,15.98,0,3.26,0.2,3.26);
  for(const [x,z] of [[0,12.3],[-11,-1.20],[-11,8.35]]){
    const practical=new THREE.PointLight(0xffdda6,13,8.5,2);
    practical.position.set(x,2.78,z);scene.add(practical);
  }
  function indoorPalm(x,z,height){
    const planter=new THREE.Mesh(new THREE.CylinderGeometry(0.24,0.17,0.47,24),M.ceramic);
    planter.position.set(x,0.33,z);scene.add(planter);
    const blades=[],uv=[],triangles=[];
    for(let i=0;i<46;i++){
      const angle=i*2.40, radius=0.2+random()*0.26, rise=height*(0.7+random()*0.38);
      const base=blades.length/3,dx=Math.cos(angle),dz=Math.sin(angle);
      for(let j=0;j<=7;j++){
        const s=j/7,r=radius*s*s,w=0.034*Math.sin(Math.PI*s);
        const y=0.53+rise*s-0.39*s*s*s;
        for(const sign of [-1,1]){blades.push(x+dx*r-sign*dz*w,y,z+dz*r+sign*dx*w);uv.push((sign+1)/2,s);}
        if(j){const k=base+j*2;triangles.push(k-2,k-1,k,k,k-1,k+1);}
      }
    }
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.Float32BufferAttribute(blades,3));geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geom.setIndex(triangles);geom.computeVertexNormals();
    const leaf=new THREE.Mesh(geom,color(0x4d703c,0.8,{side:THREE.DoubleSide}));scene.add(leaf);
  }
  indoorPalm(-11.98,9.78,1.55);indoorPalm(8.83,13.54,1.68);



  function masonryWing(parent) {
    const length = 23;
    const height = 3.19;
    const upper = group(parent);
    upperFloors.push(upper);
    for (let floor = 0; floor < 5; floor++) {
      const level = floor ? upper : parent;
      const y = floor * height;
      box(level, M.wall, 0, y + height * 0.5, -1.58, length, height, 3.16);
      box(level, M.grey, 0, y + 0.49, 0.026, length, 0.98, 0.10);
      for (let pier = 0; pier <= 5; pier++) {
        box(level, M.brickRed, -length / 2 + pier * length / 5, y + height * 0.5, 0.109, 0.93, height, 0.24);
        box(level,M.red,-length/2+pier*length/5+0.09,y+height*0.5,0.235,0.045,height,0.03);
      }
      for (let bay = 0; bay < 10; bay++) {
        const x = -length / 2 + (bay + 0.5) * length / 10;
        const lit = (floor * 3 + bay * 7) % 9 < 6;
        box(level, M.grey, x, y + 1.78, 0.056, 1.66, 1.59, 0.085);
        box(level, lit ? M.litWindow : M.darkWindow, x, y + 1.79, 0.109, 1.53, 1.45, 0.032);
        posts(level, x, 1.53, y + 1.79, 1.47, 0.137);
        for (const offset of [1.06, 2.18, 2.52]) box(level, M.trim, x, y + offset, 0.133, 1.59, 0.052, 0.065);
        box(level, M.sill, x, y + 1.027, 0.13, 1.75, 0.075, 0.24);
        if (lit) {
          box(level, M.paper, x - 0.47, y + 1.59, 0.124, 0.34, 1.04, 0.009);
          box(level, M.light, x + 0.26, y + 2.36, 0.129, 0.47, 0.034, 0.01);
        }
      }
    }
    box(upper, M.red, 0, 16.05, 0.097, length + 0.32, 0.55, 0.30);
    box(upper, M.roof, 0, 15.99, -1.57, length, 0.17, 3.16);
  }
  masonryWing(east);

  // Open ground-level passage with a second row of columns and an upper link.
  paving([[-9.39,-11.45],[9.39,-11.45],[9.39,-14.64],[-9.39,-14.64]],0.024);
  box(connector,M.tile,0,0.048,-1.61,18.8,0.062,3.12);
  box(connector,M.ceiling,0,3.12,-1.37,18.78,0.18,3.04);
  box(connector,M.grey,0,3.4,0.14,18.78,0.67,0.36);
  for(const x of [-9,-5.5,-1.85,1.86,5.55,9]){
    for(const z of [-0.22,-2.86])box(connector,M.wall,x,1.55,z,0.41,3.04,0.47);
    downlight(connector,x,-1.64,3.017);
  }
  const bridge=group(connector);upperFloors.push(bridge);
  box(bridge,M.ceiling,0,6.74,-1.4,18.91,0.25,3.28);
  box(bridge,M.wall,0,6.58,0.10,18.86,0.63,0.25);
  box(bridge,M.wall,0,4.00,0.10,18.86,0.53,0.25);
  for(let j=0;j<10;j++){
    const x=-8.46+j*1.88;
    glazing(bridge,M.pane,x,5.19,-0.04,1.84,1.91);
    box(bridge,M.trim,x-0.92,5.17,0.015,0.055,1.97,0.08);
    box(bridge,M.rail,x,4.64,-0.23,1.88,0.045,0.05);
    for(let k=0;k<10;k++)box(bridge,M.rail,x-0.87+k*0.18,4.43,-0.23,0.015,0.40,0.019);
  }
  // The board-lined passage projects beyond the footprint of the first draft.
  box(scene,M.foundation,-15.22,-0.15,8.45,5.43,0.2,2.9);
  box(scene,M.plinth,-15.22,-0.38,8.45,5.36,0.42,2.83);
}
