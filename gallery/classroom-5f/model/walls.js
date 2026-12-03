/** Fixed evidence from the 2M-Gaussian classroom scan. Wall-local X runs to
 * the viewer's right, Y up, +Z into the room. No wall shell, cabinet facade
 * image, environment photograph, or splat renderer is included here. */
import atlasURL from '../assets/lighting/wall-diffuse.jpg';
import survey from '../assets/walls/components.json';
import {reviseBoardParts} from './board-profile.js';
import {keepOldWallDetail,makeWallDetails} from './wall-details.js';

export async function makeWalls(T, renderer) {
  const atlas=await new T.TextureLoader().loadAsync(atlasURL);
  atlas.name='墙面构件 · 分深度实测材质图集';atlas.colorSpace=T.SRGBColorSpace;
  atlas.anisotropy=Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()||4);
  const root=new T.Group();root.name='固定构件 / 柜体及观测物';
  const settings={paper:[.86,0],board:[.46,.035],metal:[.38,.35],wood:[.66,.015],paint:[.68,.02],fabric:[.97,0],display:[.38,.13],ink:[.82,0],pane:[.32,.04,.78],smoke:[.34,.07,.68],wire:[.55,.08],pages:[.86,0],clear:[.24,.1,.12]};
  const mats={};for(const [k,[roughness,metalness,alpha]] of Object.entries(settings)){
    const opts={map:atlas,vertexColors:true,roughness,metalness};
    if(alpha){Object.assign(opts,{transparent:true,opacity:alpha,depthWrite:false});}
    const m=new T.MeshStandardMaterial(opts);m.name='墙件 / '+k;mats[k]=m;
  }
  const W=survey.atlas[0],H=survey.atlas[1],frames={},groups=new Map(),batches=new Map(),cache=new Map();
  for(const [s,[o,u,d]] of Object.entries(survey.frames)){
    const g=new T.Group();g.name=({zn:'演示前墙 -Z',zp:'海报后墙 +Z',xn:'卷帘与藏书 -X',xp:'门窗 +X',door:'斜开木门 / 回归斜面'})[s]||s;
    g.position.fromArray(o);g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(...u),new T.Vector3(0,1,0),new T.Vector3(...d)));root.add(g);frames[s]=g;
  }
  function clr(v){let c=cache.get(v);if(!c){c=new T.Color(v??'#ffffff');cache.set(v,c);}return [c.r,c.g,c.b];}
  function coords(key,x=0,y=0){const p=survey.patches[key||'white'];const [l,r,b,t]=p.box,[px,py,w,h]=p.xywh;const a=key?Math.min(1,Math.max(0,(x-l)/(r-l))):.5,d=key?Math.min(1,Math.max(0,(y-b)/(t-b))):.5;return [(px+.5+a*(w-1))/W,1-(py+.5+(1-d)*(h-1))/H];}
  function batch(sp){const head=sp.wall+'|'+sp.g;let g=groups.get(head);if(!g){g=new T.Group();g.name=sp.g;frames[sp.wall].add(g);groups.set(head,g);}const id=head+'|'+sp.m;let b=batches.get(id);if(!b){b={g,m:sp.m,p:[],c:[],uv:[],i:[],names:new Set()};batches.set(id,b);}b.names.add(sp.n);return b;}
  function add(b,points,tri,co,key,project,vertexColor=null){const j=b.p.length/3,C=key?[1,1,1]:clr(co);for(let i=0;i<points.length;i++){const p=points[i];b.p.push(...p);let color=vertexColor?vertexColor[i]:C;if(b.occlusion){const [k,f,a]=b.occlusion;const smooth=Math.min(1,Math.max(0,(p[2]-k)/(f-k)));color=color.map(v=>v*(a+(1-a)*smooth));}b.c.push(...color);b.uv.push(...coords(key,...(project?project(p):[0,0])));}for(const k of tri)b.i.push(j+k);}
  const face=(b,ps,col,key,proj)=>add(b,ps,[0,1,2,0,2,3],col,key,proj),uvFace=p=>[p[0],p[1]],uvDeck=p=>[p[0],-p[2]];
  for(const sp of reviseBoardParts(survey.parts).filter(keepOldWallDetail)){const b=batch(sp),co=sp.c||'#ffffff',key=sp.tex;b.occlusion=sp.ao||null;
    if(sp.type==='box'){
      const [l,r,y,t,k,f]=sp.v,top=sp.top;
      face(b,[[l,y,f],[r,y,f],[r,t,f],[l,t,f]],sp.frontColor||co,key,uvFace);
      face(b,[[r,y,k],[l,y,k],[l,t,k],[r,t,k]],co,sp.back,uvFace);
      face(b,[[l,t,f],[r,t,f],[r,t,k],[l,t,k]],sp.topColor||co,top,uvDeck);
      face(b,[[l,y,k],[r,y,k],[r,y,f],[l,y,f]],co);
      face(b,[[r,y,f],[r,y,k],[r,t,k],[r,t,f]],co);
      face(b,[[l,y,k],[l,y,f],[l,t,f],[l,t,k]],co);
    }else if(sp.type==='poly'){
      let pts=sp.points;if(T.ShapeUtils.area(pts.map(p=>new T.Vector2(...p)))<0)pts=[...pts].reverse();
      const tri=T.ShapeUtils.triangulateShape(pts.map(p=>new T.Vector2(...p)),[]).flat();const F=pts.map(p=>[...p,sp.front]),B=pts.map(p=>[...p,sp.back]);add(b,F,tri,co,key,uvFace);add(b,B,[...tri].reverse(),co);
      for(let j=0;j<pts.length;j++){const k=(j+1)%pts.length;const cover=pts[k][0]<pts[j][0]-.0002?sp.cover:null;face(b,[F[j],B[j],B[k],F[k]],co,cover,uvDeck);}
    }else if(sp.type==='vessel'){
      const [x,y,z]=sp.at,[rx,rz]=sp.radius,coI=sp.inside||co;const shape=sp.rect?[[-.87,1],[.87,1],[1,.86],[1,-.86],[.87,-1],[-.87,-1],[-1,-.86],[-1,.86]]:Array.from({length:40},(_,i)=>[Math.sin(i/40*6.283185),Math.cos(i/40*6.283185)]);const ring=(scale,v)=>shape.map(([a,c])=>[x+a*rx*scale,v,z+c*rz*scale]);const F=ring(sp.scale||.81,y),U=ring(1,sp.y1),L=ring(.941,sp.y1),I=ring((sp.scale||.81)*.94,y+.022);
      for(let i=0;i<F.length;i++){let j=(i+1)%F.length,tex=(shape[i][1]+shape[j][1])*.5>.57?key:null;face(b,[F[i],F[j],U[j],U[i]],co,tex,uvFace);face(b,[U[i],U[j],L[j],L[i]],co);face(b,[L[i],L[j],I[j],I[i]],coI);if(!sp.rimOnly){add(b,[[x,y+.022,z],I[i],I[j]],[0,1,2],coI);add(b,[[x,y,z],F[j],F[i]],[0,1,2],co);}}
    }else if(sp.type==='plan'){
      let pts=sp.points;if(T.ShapeUtils.area(pts.map(p=>new T.Vector2(...p)))<0)pts=[...pts].reverse();
      const tri=T.ShapeUtils.triangulateShape(pts.map(p=>new T.Vector2(...p)),[]).flat(),U=pts.map(p=>[p[0],sp.y1,p[1]]),L=pts.map(p=>[p[0],sp.y0,p[1]]);add(b,U,[...tri].reverse(),co,key,uvDeck);add(b,L,tri,co);
      for(let i=0;i<U.length;i++){let j=(i+1)%U.length;face(b,[U[j],L[j],L[i],U[i]],co);}
    }else if(sp.type==='cloth'){
      const [l,r,y,t]=sp.v,[nx,ny]=sp.size,P=[],B=[],tri=[];for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){let idx=j*nx+i,x=l+(r-l)*i/(nx-1),v=y+(t-y)*j/(ny-1),d=sp.depth[idx];P.push([x,v,d]);B.push([x,v,d-sp.thick]);if(i+1<nx&&j+1<ny)tri.push(idx,idx+1,idx+nx+1,idx,idx+nx+1,idx+nx);}
      add(b,P,tri,co,key,uvFace);add(b,B,[...tri].reverse(),co);
      const loop=[];for(let i=0;i<nx;i++)loop.push(i);for(let j=1;j<ny;j++)loop.push(j*nx+nx-1);for(let i=nx-2;i>=0;i--)loop.push((ny-1)*nx+i);for(let j=ny-2;j>0;j--)loop.push(j*nx);
      for(let j=0;j<loop.length;j++){const m=loop[j],n=loop[(j+1)%loop.length];face(b,[P[m],B[m],B[n],P[n]],co);}
    }else if(sp.type==='disc'){
      const [x,y,z]=sp.at,r=sp.r,ri=sp.inner||0,N=sp.seg||64;for(let i=0;i<N;i++){let a=Math.PI*2*i/N,q=Math.PI*2*(i+1)/N;
        function p(rad,ang,dep){return [x+Math.cos(ang)*rad,y+Math.sin(ang)*rad,dep];}
        const A=p(r,a,z),Q=p(r,q,z),I=p(ri,a,z),J=p(ri,q,z),K=z-sp.thick;
        if(ri)face(b,[I,A,Q,J],co,key,uvFace);else add(b,[[x,y,z],A,Q],[0,1,2],co,key,uvFace);
        face(b,[A,p(r,a,K),p(r,q,K),Q],co);
        if(ri){face(b,[J,p(ri,q,K),p(ri,a,K),I],co);face(b,[p(ri,q,K),p(r,q,K),p(r,a,K),p(ri,a,K)],co);}
        else add(b,[[x,y,K],p(r,q,K),p(r,a,K)],[0,1,2],co);
      }
    }else if(sp.type==='rod'){
      const a=new T.Vector3(...sp.a),e=new T.Vector3(...sp.b),n=e.clone().sub(a),len=n.length();if(!len)continue;n.normalize();const geom=new T.CylinderGeometry(sp.r1||sp.r,sp.r,len,sp.seg||16,1,false),mt=new T.Matrix4().compose(a.clone().lerp(e,.5),new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),n),new T.Vector3(1,1,1));geom.applyMatrix4(mt);const pos=geom.getAttribute('position'),ps=[];for(let i=0;i<pos.count;i++)ps.push([pos.getX(i),pos.getY(i),pos.getZ(i)]);add(b,ps,geom.index.array,co);geom.dispose();
    }else if(sp.type==='mesh'){
      const vs=sp.vertices,colors=sp.colors?.map(q=>clr((q[0]<<16)|(q[1]<<8)|q[2]));add(b,vs,sp.faces.flat(),co,key,uvFace,colors);
    }
  }
  for(const x of batches.values()){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(x.p,3));g.setAttribute('color',new T.Float32BufferAttribute(x.c,3));g.setAttribute('uv',new T.Float32BufferAttribute(x.uv,2));g.setIndex(x.i);g.computeVertexNormals();g.computeBoundingSphere();const m=new T.Mesh(g,mats[x.m]);m.name=x.names.size===1?[...x.names][0]:x.g.name+' / '+x.m;m.userData.components=[...x.names];m.receiveShadow=!mats[x.m].transparent;m.castShadow=!mats[x.m].transparent&&!['paper','wire'].includes(x.m);x.g.add(m);
  }
  root.add(await makeWallDetails(T,renderer));
  root.userData.survey='Four calibrated orthographic wall frames; individual component material windows and completed hidden faces.';return root;
}
