/** Inner-court entrance, reconstructed from the second supplied walk-through.
 * Datum: y=0 at the threshold, +z is the court. One upper structural bay = 3.2.
 * Nothing in this module extends the lawn, deck or lighting rig.
 */
import atlasURL from '../assets/entry/interior.webp';
import reflectionURL from '../assets/entry/courtyard-reflection.webp';
import filmURL from '../assets/entry/safety-film.webp';
import atlasInfo from '../assets/entry/layout.json';

export async function makeEntry(THREE,renderer) {
  const T=THREE, root=new T.Group(); root.name='首层 · 庭院开门与横廊';
  const loader=new T.TextureLoader();
  const [atlas,reflection,film]=await Promise.all([atlasURL,reflectionURL,filmURL].map(url=>loader.loadAsync(url)));
  const aniso=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()||4);
  for (const tex of [atlas,reflection,film]) {tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=aniso;}
  film.wrapS=T.RepeatWrapping;
  const pbr=(properties)=>new T.MeshStandardMaterial({vertexColors:true,...properties});
  const materials={
    matte:pbr({roughness:.87,metalness:.015}),
    paint:pbr({roughness:.43,metalness:.19}),
    metal:pbr({roughness:.37,metalness:.51}),
    seal:pbr({roughness:.82,metalness:.015}),
    wood:pbr({roughness:.62,metalness:.025}),
    photo:new T.MeshBasicMaterial({map:atlas,vertexColors:true,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}),
    // The printed side is *inside* on the fixed windows. Folding both doors
    // out through almost 180 degrees presents the legible side to the court.
    film:new T.MeshBasicMaterial({map:film,side:T.DoubleSide,transparent:true,opacity:.92,depthWrite:false,toneMapped:false}),
    lens:new T.MeshBasicMaterial({color:0x8b9b9a,transparent:true,opacity:.065,side:T.DoubleSide,depthWrite:false,toneMapped:false}),
    // A directionally sampled reflection of the real reverse view at 70.10s.
    // Project the reflected ray onto a distant court plane: reflections shift
    // with eye position; no second photograph of these windows or frames.
    glass:new T.ShaderMaterial({uniforms:{court:{value:reflection}},side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,
      vertexShader:[
        'varying vec3 vW; varying vec3 vN;',
        'void main(){ vec4 p=modelMatrix*vec4(position,1.); vW=p.xyz;',
        'vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*p;}'
      ].join(' '),fragmentShader:[
        'uniform sampler2D court; varying vec3 vW; varying vec3 vN;',
        'void main(){vec3 V=normalize(cameraPosition-vW); vec3 n=normalize(vN);',
        'if(dot(n,V)<0.) n=-n; vec3 r=reflect(-V,n); float c=clamp(dot(V,n),0.,1.);',
        'float F=pow(1.-c,3.); float outwards=smoothstep(-.12,.18,r.z);',
        'vec2 p=vW.xy+r.xy*(15.-vW.z)/max(.23,r.z);',
        'vec2 uv=vec2(.50-(p.x-.3)*.032,.275+(p.y-1.2)*.057);',
        'float fit=smoothstep(-.08,.06,uv.x)*smoothstep(-.08,.06,1.-uv.x)*smoothstep(-.13,.08,uv.y)*smoothstep(-.12,.05,1.-uv.y);',
        'vec3 a=texture2D(court,clamp(uv,vec2(.006),vec2(.994))).rgb;',
        'vec3 sky=vec3(.29,.37,.39); a=mix(sky,a,fit);',
        'float refl=outwards*(.064+.52*F);float alpha=.293+.32*F;',
        'vec3 col=mix(vec3(.021,.033,.036),a,refl/max(alpha,.001));',
        'gl_FragColor=vec4(clamp(col,0.,1.),alpha);',
        '#include <colorspace_fragment>',
        '}'
      ].join('\n')})
  };
  for (const k of ['glass','lens','film']) materials[k].forceSinglePass=true;
  for (const k of ['glass','lens']) materials[k].userData.glazing=true;
  const order={lens:1,glass:3,film:6};
  const labels={matte:'矿物面与衬板',paint:'粉末涂装铝型材',metal:'五金与细压边',seal:'胶条、接缝与阴影口',wood:'木套与实木边',photo:'分片矫正实拍',film:'金色防撞贴 · 独立印刷面',glass:'镀层玻璃 · 庭院实拍反射',lens:'室内深窗面'};
  const full=[[0,0],[1,0],[1,1],[0,1]], colorCache=new Map();
  let batch,group,local=null;
  function begin(name) { group=new T.Group();group.name=name;root.add(group);batch={}; }
  function color(hex) {let c=colorCache.get(hex);if(!c){c=new T.Color(hex);colorCache.set(hex,c);}return c;}
  function posed(p){if(!local)return p;const [x,y,z]=p,[a,b,ox,oz]=local;return [ox+a*x-b*z,y,oz+b*x+a*z];}
  function q(key,pts,col=0xffffff,uv=full) {
    const b=batch[key]||(batch[key]={p:[],c:[],u:[],i:[]});const n=b.p.length/3;
    for(let j=0;j<4;j++){const clr=color(Array.isArray(col)?col[j]:col);b.p.push(...posed(pts[j]));b.c.push(clr.r,clr.g,clr.b);b.u.push(...uv[j]);}
    b.i.push(n,n+1,n+2,n,n+2,n+3);
  }
  function done(){for(const [key,b] of Object.entries(batch)){
    if(!b.i.length)continue;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));g.setAttribute('uv',new T.Float32BufferAttribute(b.u,2));g.setIndex(b.i);g.computeVertexNormals();g.computeBoundingSphere();
    const m=new T.Mesh(g,materials[key]);m.name=labels[key];m.renderOrder=order[key]||0;m.receiveShadow=!order[key]&&key!=='photo';
    // Trim extrusions and door/shelf blocks can cast; don't allocate shadow
    // passes for every decal or glass/photo face.
    m.castShadow=['paint','matte','wood'].includes(key);group.add(m);
  }}
  // Box uses (left,right,bottom,top,back,front), facing the courtyard at +z.
  function box(k,l,r,b,t,back,front,col){if(!(r>l&&t>b&&front>back))return;
    q(k,[[l,b,front],[r,b,front],[r,t,front],[l,t,front]],col);
    q(k,[[r,b,back],[l,b,back],[l,t,back],[r,t,back]],col);
    q(k,[[l,t,front],[r,t,front],[r,t,back],[l,t,back]],col);
    q(k,[[l,b,back],[r,b,back],[r,b,front],[l,b,front]],col);
    q(k,[[r,b,front],[r,b,back],[r,t,back],[r,t,front]],col);
    q(k,[[l,b,back],[l,b,front],[l,t,front],[l,t,back]],col);
  }
  function face(k,l,r,b,t,z,col=0xffffff,uv=full){q(k,[[l,b,z],[r,b,z],[r,t,z],[l,t,z]],col,uv);}
  function surround(k,l,r,b,t,d,zb,zf,col,base=true){
    box(k,l,l+d,b,t,zb,zf,col);box(k,r-d,r,b,t,zb,zf,col);
    box(k,l+d,r-d,t-d,t,zb,zf,col);if(base)box(k,l+d,r-d,b,b+d,zb,zf,col);
  }
  function uvTile(key,u,v){const [x,y,w,h]=atlasInfo.tiles[key],[aw,ah]=atlasInfo.size;
    return [(x+.5+u*(w-1))/aw,1-(y+.5+v*(h-1))/ah];}
  function section(key,u0=0,v0=0,u1=1,v1=1){return [uvTile(key,u0,v1),uvTile(key,u1,v1),uvTile(key,u1,v0),uvTile(key,u0,v0)];}
  function photo(key,l,r,b,t,z,crop,shade=0xffffff){face('photo',l,r,b,t,z+.0018,shade,section(key,...(crop||[])));}
  function disc(k,center,axis,length,r,col,n=12){
    // Capped regular cylinders with a watertight side surface; hinges, door
    // lever bosses and the shallow ceiling lenses share a handful of batches.
    const [X,Y,Z]=center,ring=(theta,h)=>{const a=r*Math.cos(theta),b=r*Math.sin(theta);return axis==='z'?[X+a,Y+b,Z+h]:axis==='y'?[X+a,Y+h,Z-b]:[X+h,Y+a,Z+b];};
    const axisPt=(h)=>axis==='z'?[X,Y,Z+h]:axis==='y'?[X,Y+h,Z]:[X+h,Y,Z];const lo=-length/2,hi=length/2;
    for(let j=0;j<n;j++){const a=2*Math.PI*j/n,b=2*Math.PI*(j+1)/n;
      q(k,[ring(a,lo),ring(b,lo),ring(b,hi),ring(a,hi)],col);
      q(k,[axisPt(hi),ring(a,hi),ring(b,hi),axisPt(hi)],col);
      q(k,[axisPt(lo),ring(b,lo),ring(a,lo),axisPt(lo)],col);
    }
  }
  function pose(ox,oz,angle,fn){const rad=angle*Math.PI/180;local=[Math.cos(rad),Math.sin(rad),ox,oz];fn();local=null;}
  const L=-6.875,R=6.875, ZG=-.105,ZF=-3.09,ZB=-3.38;
  const AL=0xf5f6f3,EDGE=0xd1d4d2,SEAL=0x333535;
  const cut=[L,-6.70,-5.19,-3.67,-2.22,-.64,1.41,3.13,4.77,6.39,R];
  const transom=2.439,top=3.44;

  begin('01 · 门槛、横廊地面与结构上皮');
  box('matte',L,R,-.105,-.003,ZB,-.067,0xaaa8a5);
  // Subtle linoleum/terrazzo grain from the actual floor, tiled on a single
  // merged plane. No invented paving grid: the real corridor reads as seamless.
  const floorA=-3.36,floorB=-.237;
  for(let x=L;x<R-.0001;x+=.9)for(let z=floorA;z<floorB-.0001;z+=.9){
    const xr=Math.min(R,x+.9),zf=Math.min(floorB,z+.9);
    q('photo',[[x,0,zf],[xr,0,zf],[xr,0,z],[x,0,z]],0xffffff,section('floor',0,0,(xr-x)/.9,(zf-z)/.9));
  }
  box('matte',L,R,-.005,.001,floorB,-.075,0x82748d);
  box('metal',-.607,1.374,-.005,.007,-.114,-.055,0xbab9b6);
  for(const z of [-.109,-.087,-.069])box('seal',-.60,1.38,.007,.008,z,z+.003,0x75787a);
  // Continuous top all the way back to the survey cut; the lower face is the
  // corridor ceiling. An actual return beam explains the light stripe behind
  // the high windows without painting frosting on every pane.
  box('matte',L,R,2.96,3.429,ZB,-.115,0xc7c7be);
  box('matte',L,R,2.70,3.43,-.715,-.238,0xbebfbb);
  box('matte',L,R,2.693,2.71,-.719,-.244,0xb2b2ac);
  face('matte',L,R,2.70,3.427,-.237,[0xe0e0d8,0xe0e0d8,0xb4b4b0,0xb4b4b0]);
  box('matte',L,R,3.427,3.435,ZB,-.11,0xc7c7c1);
  for(const x of [-5.27,-2.23,1.1,4.34])box('seal',x,x+.006,2.956,2.961,-2.98,-1.30,0x777975);
  for(const x of [-4.0,-.7,2.62,5.91]){
    disc('metal',[x,2.954,-1.72],'y',.012,.077,0xc2c1b6,20);
    disc('matte',[x,2.947,-1.72],'y',.006,.059,0xd7d4be,20);
  }
  done();

  begin('02 · 木门、消防柜和化学展墙');
  const panelTop=1.247,railTop=1.385;
  const doors=[{l:-2.31,r:-.697,mirror:true},{l:.704,r:2.317,mirror:false}];
  const cwL=4.10,cwR=5.99,cwB=2.038,cwT=2.534;
  // Backing is behind slots, not coplanar with the wooden front. The return
  // wall is itself broken for door and clerestory openings.
  box('matte',L,R,0,2.97,ZB,ZB+.018,0x484645);
  function wall(l,r,b,t){if(r-l<.0001||t-b<.0001)return;
    if(b<panelTop)box('matte',l,r,b,Math.min(t,panelTop),ZB+.012,ZF,0x796f74);
    if(t>panelTop){
      const lo=Math.max(b,panelTop);box('matte',l,r,lo,t,ZB+.012,ZF,0x978e8d);
      // The opposite wall is in shade. This low-frequency falloff belongs to
      // the corridor finish, not to the courtyard lights or exterior glass.
      const wc=y=>new T.Color(0xa89a97).lerp(new T.Color(0x827c7d),Math.max(0,Math.min(1,(y-panelTop)/(2.97-panelTop)))).getHex();
      face('matte',l,r,lo,t,ZF+.0013,[wc(lo),wc(lo),wc(t),wc(t)]);
    }
    if(b<railTop&&t>panelTop)for(const [x0,x1] of [[l,Math.min(r,-.27)],[Math.max(l,.566),r]]){
      if(x1<=x0)continue;
      box('wood',x0,x1,Math.max(b,panelTop),Math.min(railTop,t),ZF,ZF+.041,0x986741);
      box('wood',x0,x1,Math.max(b,panelTop)+.008,Math.min(railTop,t)-.076,ZF+.041,ZF+.049,0xab774b);
    }
  }
  const xs=[L,doors[0].l,doors[0].r,doors[1].l,doors[1].r,cwL,cwR,R];
  for(let i=0;i<xs.length-1;i++){const a=xs[i],b=xs[i+1];
    if(i===1||i===3)wall(a,b,2.61,2.97);
    else if(i===5){wall(a,b,0,cwB);wall(a,b,cwT,2.97);}
    else wall(a,b,0,2.97);
  }
  // Mineral-faced lower wall, sampled on its own surface, with narrow wood
  // dado visibly proud of the felt; these continue behind the display plaques.
  for(const [a,b] of [[L,-2.31],[-.697,-.27],[.566,.704],[2.317,R]]){
    for(let x=a;x<b-.0001;x+=1.08){const xr=Math.min(b,x+1.08);photo('felt',x,xr,.011,panelTop-.008,ZF+.001,[0,0,(xr-x)/1.08,1]);}
    for(let x=a;x<b-.0001;x+=1.45){const xr=Math.min(b,x+1.45);photo('timber',x,xr,panelTop+.065,railTop-.008,ZF+.042,[0,0,(xr-x)/1.45,1],0xe0d8cd);}
  }
  const WCOL=0x885734;
  function roomDoor({l,r,mirror}) {
    const frame=.086,gap=.012,leafW=.975,hi=2.503,bot=.032;
    const ax=mirror?r-frame-leafW:l+frame, bx=ax+leafW;
    const sl=mirror?l+frame:bx+.091,sr=mirror?ax-.091:r-frame;
    const sill=1.195;
    surround('wood',l,r,0,2.61,frame,ZF-.055,ZF+.083,WCOL,false);
    box('wood',mirror?sr:bx,mirror?ax:sl,.004,2.61-frame,ZF-.07,ZF+.085,0x94623a);
    box('wood',sl,sr,0,.045,ZF-.066,ZF+.07,0x8d5d38);
    box('wood',sl,sr,sill-.04,sill+.045,ZF-.077,ZF+.075,0x94613b);
    for(const [a,b,key] of [[.045,sill-.04,'sidebottom'],[sill+.045,2.61-frame,'sidetop']]){
      surround('wood',sl,sr,a,b,.018,ZF-.074,ZF+.031,0x6f4a31);
      photo(key,sl+.009,sr-.009,a+.009,b-.009,ZF-.105,mirror?[1,0,0,1]:undefined,mirror?0xdfd9cb:0xffffff);
      face('lens',sl+.014,sr-.014,a+.014,b-.014,ZF-.058);
    }
    const z=ZF+.004, B=bot+gap,H=hi-B;
    // Rectified source slots, top down. Cut the wood into actual stiles / rails;
    // the little room views are recessed 10 cm with wood-lined returns.
    const slots=[[.140,.727,.129,.217],[.134,.735,.340,.436],[.139,.748,.563,.657],[.158,.771,.780,.882]];
    const X=u=>ax+u*leafW,Y=v=>hi-v*H;
    const U=(a,b)=>mirror?[1-b,1-a]:[a,b];
    function patch(u0,u1,v0,v1){if(u1<=u0||v1<=v0)return;
      const [a,b]=U(u0,u1);box('wood',X(a),X(b),Y(v1),Y(v0),z-.046,z,0x714b34);
      photo('door',X(a),X(b),Y(v1),Y(v0),z+.0008,mirror?[u1,v0,u0,v1]:[u0,v0,u1,v1],mirror?0xe5ded5:0xffffff);
    }
    let prev=0;
    slots.forEach(([u0,u1,v0,v1],i)=>{patch(0,1,prev,v0);patch(0,u0,v0,v1);patch(u1,1,v0,v1);prev=v1;
      const [a,b]=U(u0,u1);const l=X(a),r=X(b),bt=Y(v1),tp=Y(v0);
      surround('wood',l,r,bt,tp,.004,z-.073,z-.004,0x5c4538);
      if(mirror)photo('lightsL',l-.015,r+.015,bt-.025,tp+.025,z-.112,[0,i/4,1,(i+1)/4]);
      else photo('door',l-.016,r+.016,bt-.027,tp+.027,z-.112,[u0+.02,v0+.007,u1-.017,v1-.009]);
      face('lens',l,r,bt,tp,z-.035);
    });patch(0,1,prev,1);
    const lx=mirror?ax+.085:bx-.085,sg=mirror?1:-1,hy=1.054;
    disc('metal',[lx,hy,z+.014],'z',.024,.033,0x3c322c);
    disc('metal',[lx,hy-.065,z+.010],'z',.017,.024,0x493a31);
    box('metal',Math.min(lx,lx+.092*sg),Math.max(lx,lx+.092*sg),hy-.014,hy+.010,z+.032,z+.055,0x403931);
    disc('metal',[lx,hy,z+.031],'z',.043,.017,0x483b31);
  }
  for (const d of doors)roomDoor(d);
  // Two recessed cabinet leaves on a common rust-red surround; keep the
  // bilingual 119 / extinguisher artwork as separate rectified face crops.
  const fl=-.27,fr=.566,split=1.093,ft=2.092,fb=.287;
  box('wood',fl,fr,fb,ft,ZF+.001,ZF+.032,0x75523f);
  for(const [a,b,key] of [[fb+.013,split-.009,'fire2'],[split+.009,ft-.012,'fire1']]){
    box('paint',fl+.013,fr-.013,a,b,ZF+.032,ZF+.047,0x8f6654);
    photo(key,fl+.014,fr-.014,a+.002,b-.002,ZF+.049);
  }
  for(const yy of [.647,1.515]){
    box('metal',fr-.107,fr-.073,yy-.046,yy+.047,ZF+.049,ZF+.061,0xa9a39a);
    box('seal',fr-.093,fr-.076,yy-.032,yy+.035,ZF+.060,ZF+.062,0x6a6863);
  }
  // Real upper inside windows: concrete opening, reveals, two dark lights.
  surround('paint',cwL,cwR,cwB,cwT,.033,ZF-.090,ZF+.018,0xc5c4bc);
  const mid=(cwL+cwR)*.5;
  box('paint',mid-.022,mid+.022,cwB+.03,cwT-.03,ZF-.075,ZF+.018,0xb9b9b4);
  for(const [l,r,key] of [[cwL+.033,mid-.022,'clerestoryL'],[mid+.022,cwR-.031,'clerestoryR']]){
    surround('seal',l,r,cwB+.033,cwT-.033,.009,ZF-.079,ZF-.047,SEAL);
    photo(key,l-.008,r+.008,cwB+.021,cwT-.023,ZF-.123);
    face('lens',l+.008,r-.008,cwB+.041,cwT-.041,ZF-.066);
  }
  function display(key,l,r,b,t,depth,crop){
    box('matte',l,r,b,t,ZF+.002,ZF+depth,0x746d72);
    photo(key,l+.002,r-.002,b+.002,t-.002,ZF+depth+.0009,crop);
  }
  // Wide-shot back-wall projection locates the inside window centre seam
  // at x~5.0; the dark felt / lettering begins beside the wood sidelight,
  // the pale wheel is below those windows, then a purple pinboard follows.
  const boardL=2.321,boardT=2.47,boardB=railTop+.008;
  display('title',boardL,cwL,boardB,boardT,.035);
  display('wheel',cwL,cwR,boardB,cwB,.033);
  // Only the first portion of the right pinboard lies in this four-bay cut.
  display('end',cwR+.002,R-.005,boardB,2.438,.038,[0,0,.68,1]);
  // Actual mounted classroom photos, wheel and sample cards are extruded a
  // few millimetres from the board rather than printed repeatedly on backing.
  const mounted=(key,l,r,b,t,[u0,v0,u1,v1],d)=>display(key,l+(r-l)*u0,l+(r-l)*u1,t-(t-b)*v1,t-(t-b)*v0,d);
  mounted('chemPhotos',boardL,cwL,boardB,boardT,[.11,.639,.807,.909],.0405);
  mounted('chemWheel',cwL,cwR,boardB,cwB,[.050,.106,.546,.927],.044);
  mounted('chemCards',cwL,cwR,boardB,cwB,[.58,.103,.996,.887],.041);
  // The left exhibit was seen only through glass. Separate documented print
  // islands on felt; slight gaps occupy the sight lines obscured by mullions.
  box('matte',L+.012,-2.335,railTop+.001,2.36,ZF+.003,ZF+.023,0x756e70);
  photo('felt',L+.014,-2.337,railTop+.003,2.358,ZF+.024,undefined,0xeee7e6);
  const papers=[['paperA',L+.037,-5.889,1.425,2.100],['paperB',-5.851,-4.793,1.429,2.152],['paperC',-4.769,-3.982,1.427,2.161],['paperV',-3.948,-2.479,1.405,2.421]];
  for(const [key,l,r,b,t] of papers)display(key,l,r,b,t,.035);

  // The two green exit signs seen THROUGH the edge panes project to x ~-7.45
  // and +7.27 on this rear wall. Both are beyond the 6.875 survey cut.
  done();

  begin('03 · 固定玻璃窗与可启亮窗');
  box('paint',L,R,top-.030,top,-.181,-.040,EDGE);
  box('paint',L,R,transom-.033,transom+.035,-.174,-.043,AL);
  // The threshold does not continue as a metal sill *across* the through-opening.
  for(const [l,r] of [[L,cut[5]],[cut[6],R]]){
    box('paint',l,r,0,.045,-.173,-.034,AL);
    box('metal',l,r,.006,.014,-.043,-.025,EDGE);
  }
  cut.slice(1,-1).forEach((x,i)=>{
    const jamb=i===4||i===5,hw=jamb?.037:.033;
    box('paint',x-hw,x+hw,0,top,-.174,-.044,AL);
    box('metal',x-hw+.002,x-hw+.007,0,top,-.050,-.041,0xbfc3c1);
  });
  for(const x of [L,R])box('paint',x===L?x:x-.017,x===L?x+.017:x,.002,top,-.163,-.054,EDGE);
  const filmMid=1.205, filmHeight=.136, repeat=.746;
  function strip(l,r,lo,hi,z,sign,offset=0){const u0=sign*l/repeat+offset,u1=sign*r/repeat+offset;
    face('film',l,r,lo,hi,z,0xffffff,[[u0,0],[u1,0],[u1,1],[u0,1]]);}
  function pane(l,r,b,t,z=ZG,isVent=false){
    // Double shadow lines and thin glazing bead, not photographic dark frames.
    surround('seal',l,r,b,t,.014,z-.022,z+.013,SEAL);
    surround('paint',l+.0015,r-.0015,b+.0015,t-.0015,.005,z-.024,z+.017,0xbfc3c2);
    face('glass',l+.008,r-.008,b+.008,t-.008,z);
    if(isVent){box('metal',(l+r)/2-.035,(l+r)/2+.035,b+.015,b+.032,z-.007,z+.023,0x989c9b);}
  }
  for(let i=0;i<cut.length-1;i++){
    const l=cut[i]+(i===0?.017:.032),r=cut[i+1]-(i===cut.length-2?.017:.032);
    if(i!==5){pane(l,r,.045,transom-.032);strip(l+.014,r-.014,filmMid-filmHeight/2,filmMid+filmHeight/2,ZG-.001,-1,.31);}
    if(i===2||i===6){const b=transom+.036,t=top-.031;
      surround('seal',l,r,b,t,.017,-.133,-.075,SEAL);
      surround('paint',l+.013,r-.013,b+.012,t-.012,.059,-.147,-.039,AL);
      surround('metal',l+.020,r-.020,b+.022,t-.022,.005,-.045,-.035,EDGE);
      pane(l+.071,r-.071,b+.071,t-.071,-.105,true);
    }else pane(l,r,transom+.035,top-.03);
  }
  done();

  begin('04 · 向外回折的双扇 · 铰链与执手');
  group.userData={leftOpenDegrees:174,rightOpenDegrees:173,notes:'The free stiles lie in front of the adjacent fixed glass, not in the opening.'};
  // Door frame depth/edge stops survive side inspection. Two close hinges
  // near each head and a third lower on the stile occur in 73.18/73.67 s.
  const aL=-.609,aR=1.377;
  box('paint',aL-.011,aL+.041,.008,transom-.032,-.139,-.024,0xcaccc6);
  box('paint',aR-.025,aR+.016,.008,transom-.032,-.139,-.024,0xcaccc6);
  box('paint',aL+.020,aR-.010,transom-.069,transom-.027,-.144,-.029,AL);
  box('seal',aL+.039,aL+.051,.007,transom-.051,-.130,-.092,SEAL);
  box('seal',aR-.039,aR-.026,.007,transom-.051,-.130,-.092,SEAL);
  box('seal',aL+.03,aR-.024,transom-.075,transom-.064,-.123,-.071,SEAL);
  function folding(o,len,angle,left){
    const l=left?-len:0,r=left?0:len;
    pose(o,-.018,angle,()=>{
      const b=.024,t=transom-.070,w=.076;
      surround('paint',l,r,b,t,w,-.028,.033,AL);
      surround('metal',l+.003,r-.003,b+.003,t-.003,.004,-.030,.035,0xa5aaa9);
      surround('seal',l+w,r-w,b+w,t-w,.014,-.022,.015,0x454949);
      surround('paint',l+w+.001,r-w-.001,b+w+.001,t-w-.001,.006,-.020,.019,0xbdc2c1);
      face('glass',l+w+.009,r-w-.009,b+w+.009,t-w-.009,-.0008);
      strip(l+w+.012,r-w-.012,filmMid-filmHeight/2+.003,filmMid+filmHeight/2+.003,.001,1,left?1.46:.04);
      // Paint & gasket at the meeting stile, and the small drainage slits.
      box('seal',left?l:r-.007,left?l+.007:r,b+.01,t-.01,-.027,.015,0x515351);
      for(const u of [l+.16,r-.16])box('seal',u-.017,u+.017,b+.020,b+.027,.033,.034,0x8d8f88);
      const free=left?l+.033:r-.033,hy=1.139;
      if(left){
        for(const side of [-1,1]){
          const z=side*.036;
          box('metal',free-.014,free+.014,hy-.078,hy+.031,z-.003,z+.003,0xc1c7c5);
          disc('seal',[free,hy-.045,z+side*.002],'z',.006,.009,0x4b5050);
          disc('metal',[free,hy,z+side*.022],'z',.044,.014,0xbfc5c4);
          box('paint',free-.009,free+.126,hy-.010,hy+.012,z+side*.045-.009,z+side*.045+.009,0xd3d6d2);
        }
      } else {
        for(const y of [.18,t-.18]){box('metal',free-.012,free+.012,y-.048,y+.046,-.030,-.028,0x949896);box('seal',free-.004,free+.004,y-.027,y+.026,-.032,-.029,0x555856);}
      }
    });
    for(const y of [.256,1.927,2.170]){
      // Hinge plates and alternating barrel knuckles acquired in 73.18s.
      const dir=left?1:-1,plateA=o-.003*dir,plateB=o+.035*dir;
      box('metal',Math.min(plateA,plateB),Math.max(plateA,plateB),y-.051,y+.051,-.032,-.015,0xc6cac4);
      box('metal',o-.043,o+.031,y-.034,y+.035,-.011,.002,0xced0cc);
      for(const [lo,hi] of [[-.058,-.028],[-.025,.026],[.029,.059]])disc('metal',[o,y+(lo+hi)/2,.002],'y',hi-lo,.013,0xd3d3c9,12);
      for(const sy of [-.032,0,.032])disc('seal',[o+.023*dir,y+sy,.004],'z',.003,.0041,0x606364,8);
    }
  }
  folding(aL-.011,.989,-6,true);folding(aR+.013,.989,7,false);
  done();

  begin('05 · 出挑玻璃小雨篷及侧托');
  // Photographs at 71/72.6s show a GREEN GLASS EDGE visible past the
  // silver front purlin, two horizontal side outriggers and clear area to the
  // wall. The overhead is not an opaque porch box or a printed sign.
  const cL=-.69,cR=1.452,back=-.078,tip=.623,beamB=2.459,beamT=2.569;
  for(const x of [cL+.043,cR-.042]){
    box('paint',x-.031,x+.031,beamB+.007,beamT-.007,back,tip,0xb8bdbd);
    box('metal',x-.045,x+.045,beamB-.010,beamT+.008,back-.025,back+.012,0xa9adad);
    for(const y of [beamB+.014,beamT-.021])disc('metal',[x,y,back+.015],'z',.013,.008,0x707877,8);
  }
  box('paint',cL,cR,beamB,beamT,tip-.060,tip,0xc6c9c6);
  box('metal',cL,cR,beamB-.006,beamB+.005,tip-.065,tip+.002,0x9a9fa1);
  box('metal',cL-.022,cR+.022,beamT-.002,beamT+.013,tip-.068,tip-.058,0xaeb4b1);
  const pL=cL-.096,pR=cR+.105,pB=back-.005,pT=tip+.103,y=beamT+.022;
  q('glass',[[pL,y,pT],[pR,y,pT],[pR,y,pB],[pL,y,pB]]);
  const edgeC=0x708f88;
  box('paint',pL,pR,y-.010,y,pT-.007,pT,edgeC);
  box('paint',pL,pL+.007,y-.009,y,pB,pT,edgeC);
  box('paint',pR-.007,pR,y-.009,y,pB,pT,edgeC);
  for(const x of [cL+.04,cR-.04])for(const z of [back+.08,tip-.06]){
    disc('seal',[x,y-.011,z],'y',.015,.018,0x68716e);
    disc('metal',[x,y+.003,z],'y',.006,.015,0xb4bab7);
  }
  done();
  root.userData={source:'second supplied original, 60.7–74.7 s',lengths:'facade-relative working units, not a measured survey',glassZ:ZG,thresholdNoseZ:-.055,backCutZ:ZB,clearOpening:[-.558,1.338],wallTop:3.435};
  return root;
}
