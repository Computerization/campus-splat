import lawnURL from '../assets/site/lawn.jpg';
import deckURL from '../assets/site/deck.jpg';

// X runs along the facade, Z into the garden. Values are relative to the 3.2-unit bay, not survey metres.
const L=-6.875,R=6.875,B=-.068,F=4.50;
const left=z=>-1.48+.145*(z-B),right=z=>2.18-.035*(z-B);
function prng(seed){return ()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
function buffer(T,p,ix,uv,col){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));if(col)g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setIndex(ix);g.computeVertexNormals();return g;}
function mesh(T,parent,g,m,n){const o=new T.Mesh(g,m);o.name=n;o.castShadow=o.receiveShadow=true;parent.add(o);return o;}
function box(T,p,name,x,y,z,w,h,d,mat){const o=mesh(T,p,new T.BoxGeometry(w,h,d),mat,name);o.position.set(x,y,z);return o;}
function topY(x,z){return -.055+.012*Math.sin(.9*x-.3*z)*Math.sin(2.2*z)+.007*Math.cos(1.7*x+z);}
const dryAt=(x,z)=>Math.min(1,Math.max(Math.exp(-((x+4.3)**2/5.52)-((z-3.75)**2/3.31)),Math.exp(-((x-4.92)**2/2.96)-((z-3.93)**2/3.42)))*1.18);
function turf(T,parent,tex){
 const p=[],uv=[],ix=[];const nx=92,nz=36;
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const x=L+(R-L)*i/nx,z=B+(F-B)*j/nz;p.push(x,topY(x,z),z);uv.push(i/nx,1-j/nz);if(j&&i){const a=j*(nx+1)+i;ix.push(a-nx-2,a-1,a,a-nx-2,a,a-nx-1);}}
 const mat=new T.MeshStandardMaterial({map:tex,roughness:1,metalness:0});mat.name='原片取样 · 草坪与踏损土斑';mesh(T,parent,buffer(T,p,ix,uv),mat,'草坪 / 细微起伏');
 const soil=new T.MeshStandardMaterial({color:0x51483c,roughness:1});box(T,parent,'剖切面 · 土层',0,-.203,(F+B)/2,R-L,.234,F-B,soil);
 // Small asymmetric grass tufts in true 3D. Worn sections retain exposed soil.
 const q=[],qi=[];const rng=prng(8902);for(let h=0;h<5;h++){const a=h*2.40+.3,w=.0035+.002*rng(),d=.014+.026*rng(),tall=.018+.026*rng(),x=Math.cos(a)*.014,z=Math.sin(a)*.014;let n=q.length/3;let dx=Math.cos(a),dz=Math.sin(a);q.push(x-dz*w,0,z+dx*w,x+dz*w,0,z-dx*w,x+dx*d*.3+dz*w*.65,tall*.68,z+dz*d*.3-dx*w*.65,x+dx*d*.3-dz*w*.65,tall*.68,z+dz*d*.3+dx*w*.65,x+dx*d,tall,z+dz*d);qi.push(n,n+1,n+2,n,n+2,n+3,n+3,n+2,n+4);}
 const gm=new T.MeshStandardMaterial({color:0xffffff,side:T.DoubleSide,roughness:.9});gm.name='草尖 · 哑光';const grass=new T.InstancedMesh(buffer(T,q,qi),gm,4600);grass.name='草地 / 离散叶簇';const o=new T.Object3D(),c=new T.Color();let count=0;
 for(let it=0;it<5750&&count<4600;it++){let x=L+.015+(R-L-.03)*rng(),z=B+.03+(F-B-.06)*rng();if(x>left(z)-.025&&x<right(z)+.025||rng()<dryAt(x,z)*.9)continue;o.position.set(x,topY(x,z)-.003,z);o.rotation.set(0,rng()*6.28,0);o.scale.setScalar(.44+rng()*.90);o.updateMatrix();grass.setMatrixAt(count,o.matrix);c.setHex([0x607743,0x536940,0x6c7849,0x818958,0x566a37][~~(rng()*5)]);grass.setColorAt(count++,c);}
 grass.count=count;grass.receiveShadow=true;parent.add(grass);
}
function boards(T,parent,tex){
 const rng=prng(99071),p=[],uv=[],ix=[],cols=[];const darker=new T.Color();
 const quad=(a,b,c,d,uvs,shade)=>{const n=p.length/3;p.push(...a,...b,...c,...d);uv.push(...uvs);ix.push(n,n+1,n+2,n,n+2,n+3);for(let k=0;k<4;k++)cols.push(shade,shade,shade);};
 const texMat=new T.MeshStandardMaterial({map:tex,vertexColors:true,metalness:.015,roughness:.46});texMat.name='深酒红户外铺板 / 现场木纹';const nr=36,step=(F-B)/nr;
 for(let i=0;i<nr;i++){
  const z=B+i*step+.0025, z2=B+(i+1)*step-.0025, l=left(z)+.021,r=right(z)-.021,l2=left(z2)+.021,r2=right(z2)-.021, yy=-.010+(rng()-.5)*.002, dark=.90+rng()*.10;
  const a=[l,yy,z],b=[l2,yy,z2],c=[r2,yy,z2],d=[r,yy,z];let t=rng()*.78,s=.074+rng()*.075,u0=(rng()-.5)*.27;
  quad(a,b,c,d,[u0,t,u0,t+s,1+u0,t+s,1+u0,t],dark);
  const e=[l2,yy-.008,z2+.002],f=[r2,yy-.008,z2+.002],g=[r,yy-.008,z-.002],h=[l,yy-.008,z-.002];
  quad(b,e,f,c,[0,.1,0,.11,1,.11,1,.1],dark*.73);quad(d,g,h,a,[1,.7,1,.69,0,.69,0,.7],dark*.72);
  quad(e,[l2,-.081,z2+.002],[r2,-.081,z2+.002],f,[0,.2,0,.28,1,.28,1,.2],.54);quad(a,h,e,b,[0,0,0,.04,1,.04,1,0],.6);quad(c,f,g,d,[0,0,0,.04,1,.04,1,0],.61);
 }
 mesh(T,parent,buffer(T,p,ix,uv,cols),texMat,'木栈道 / 逐块切削铺板、倒角与板缝');
 const edgeMat=new T.MeshStandardMaterial({color:0x523739,roughness:.55});for(const fn of [left,right]){let d=new T.Vector3(fn(F)-fn(B),0,F-B);let e=box(T,parent,'栈道窄封边',(fn(B)+fn(F))/2,-.043,(F+B)/2,.035,.071,d.length(),edgeMat);e.rotation.y=Math.atan2(d.x,d.z);}
}
function hedge(T,parent){
 const rng=prng(231117),v=(x,y,z)=>new T.Vector3(x,y,z),o=new T.Object3D(),up=v(0,1,0),leafM=[],leafC=[],branchM=[],branchC=[],pipM=[];
 function branch(a,b,r,col){a=a.clone();b=b.clone();a.y*=.82;b.y*=.82;const v1=b.clone().sub(a);o.position.copy(a).lerp(b,.5);o.quaternion.setFromUnitVectors(up,v1.clone().normalize());o.scale.set(r,v1.length(),r);o.updateMatrix();branchM.push(o.matrix.clone());branchC.push(col);}
 const leafPal=[0x263b32,0x304b39,0x405941,0x455e46,0x2c493d,0x506a4b,0x526b50,0x617155],fresh=[0x77934d,0x829957,0x6a884a,0x859250];
 function foliage(center,radii,N){for(let i=0;i<N;i++){
  const a=rng()*2*Math.PI,psi=2*rng()-1,rad=.62+.38*Math.cbrt(rng()),circle=Math.sqrt(1-psi*psi);let dx=Math.cos(a)*circle,dz=Math.sin(a)*circle;
  const x=center.x+rad*dx*radii.x,z=center.z+rad*dz*radii.z;let y=center.y+rad*psi*radii.y;y=Math.min(y,.59+.027*Math.sin(4*x)+.014*Math.cos(7*z)+rng()*.022)*.82;
  const size=.044+.054*rng();o.position.set(x,y,z);o.rotation.set((.4+rng()*1.28)*(rng()<.5?-1:1),a+rng()*.8,(rng()-.5)*2.4,'YXZ');o.scale.set(size*(.70+rng()*.42),size,size);o.updateMatrix();leafM.push(o.matrix.clone());leafC.push(rng()<.08&&y>.50?fresh[~~(rng()*fresh.length)]:leafPal[~~(rng()*leafPal.length)]);
 }}
 // Each plant has a visible branching crown. Cluster centre heights follow the clipped hedge line,
 // leaving trunks and gaps beneath (as visible in the 01:01 approach).
 for(const [lo,hi] of [[L+.045,-1.54],[2.24,R-.045]]){
  const n=Math.ceil((hi-lo)/.47);
  for(let j=0;j<n;j++){
   const x=lo+(hi-lo)*(j+.5)/n+(rng()-.5)*.09, z=1.40+.12*Math.sin(x*1.42)+(rng()-.5)*.14;
   const base=v(x,-.055,z), fork=v(x+(rng()-.5)*.09,.171+rng()*.063,z+(rng()-.5)*.10);branch(base,fork,.015+rng()*.010,0x574c40);
   for(let s=0;s<6;s++){
    const a=s*1.07+j*.73,dx=Math.sin(a),dz=Math.cos(a),ext=.115+.09*rng(),end=v(Math.max(lo+.035,Math.min(hi-.035,fork.x+ext*dx)),.378+rng()*.093,fork.z+ext*dz);
    branch(fork,end,.006+rng()*.007,0x5a4e41);const tip=end.clone().add(v(.075*dx,.072+rng()*.055,.08*dz));branch(end,tip,.0045,0x7e704e);foliage(tip,v(.143+rng()*.052,.115+rng()*.067,.14+rng()*.045),112+~~(rng()*36));
    if(s%2===0){const low=end.clone();low.y-=.096+rng()*.056;low.z+=.039*dz;foliage(low,v(.17,.12,.17),77+~~(rng()*27));}
   }
  }
 }
 const leafPts=[0,0,0, -.19,.22,0,-.232,.52,-.035,-.156,.76,-.065,0,1,-.14,.157,.77,-.067,.233,.51,-.033,.19,.21,0,0,.48,.065];
 const li=[];for(let i=0;i<8;i++)li.push(i,(i+1)%8,8);const vc=[];for(let i=0;i<9;i++){const q=i===8?1.12:i<4?.91:.97;vc.push(q,q,q);}
 const leafmat=new T.MeshStandardMaterial({color:0xffffff,roughness:.57,metalness:0,side:T.DoubleSide,vertexColors:true});leafmat.name='绿篱 / 折叶与新梢';const m=new T.InstancedMesh(buffer(T,leafPts,li,null,vc),leafmat,leafM.length);m.name='修剪绿篱 / 独立弯曲叶片';const c=new T.Color();leafM.forEach((v,i)=>{m.setMatrixAt(i,v);m.setColorAt(i,c.setHex(leafC[i]));});m.castShadow=m.receiveShadow=true;parent.add(m);
 const bark=new T.MeshStandardMaterial({color:0xffffff,roughness:1});bark.name='绿篱 / 枝干';const twigs=new T.InstancedMesh(new T.CylinderGeometry(.52,1,1,6),bark,branchM.length);twigs.name='绿篱 / 主茎与分叉';branchM.forEach((v,i)=>{twigs.setMatrixAt(i,v);twigs.setColorAt(i,c.setHex(branchC[i]));});twigs.castShadow=twigs.receiveShadow=true;parent.add(twigs);
}
export async function makeSite(T,renderer){
 const grp=new T.Group();grp.name='03 · 栈道与庭院近景';const loader=new T.TextureLoader();const [lawn,deck]=await Promise.all([loader.loadAsync(lawnURL),loader.loadAsync(deckURL)]);for(const t of [lawn,deck]){t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);}lawn.name='实拍 02 · 草地取样';deck.name='实拍 02 · 木纹取样';deck.wrapS=T.MirroredRepeatWrapping;
 turf(T,grp,lawn);boards(T,grp,deck);hedge(T,grp);return grp;
}
