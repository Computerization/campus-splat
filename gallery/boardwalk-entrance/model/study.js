import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { makeEntry } from './entry.js';
import { makeUpper } from './upper.js';
import { makeGalleries } from './galleries.js';
import { makeSite } from './site.js';
import { galleryViews, gallerySweep as parallax } from './preview-views.js';
import envURL from '../assets/site/court-light.jpg';
import frames from '../assets/references/views.json';
import facade from '../assets/references/facade.jpg';
import entrance from '../assets/references/entrance.jpg';
import windowDetail from '../assets/references/window.jpg';
import soffitView from '../assets/references/soffit.json';
import soffit from '../assets/references/soffit.jpg';

const pics={facade,entrance,window:windowDetail};
export async function createStudy(T,renderer){
 const root=new T.Scene();root.name='内院入口 / 现场光照演示';
 const asset=new T.Group();asset.name='内院木栈道入口 · 四跨局部';root.add(asset);
 const [entry,upper,galleries,site,probe]=await Promise.all([makeEntry(T,renderer),makeUpper(T,renderer),makeGalleries(T,renderer),makeSite(T,renderer),new T.TextureLoader().loadAsync(envURL)]);
 // One-sided neutral cards at the lateral survey cuts prevent the white studio from
 // showing THROUGH the fixed windows. Viewed from the open ends, the corridor remains inspectable.
 const lining=new T.MeshStandardMaterial({name:'样段侧界 · 中性内衬（非实测墙）',color:0x88838a,roughness:.97,side:T.FrontSide});
 for(const sign of [-1,1]){const cap=new T.Mesh(new T.PlaneGeometry(3.17,2.96),lining);cap.name='剖切边界 / 非实测墙';cap.position.set(sign*6.874,1.48,-1.765);cap.rotation.y=-sign*Math.PI/2;cap.receiveShadow=true;entry.add(cap);}
 upper.userData.sectionShell=true;
 asset.add(upper,galleries,entry,site);asset.userData={title:'内院木栈道入口 / 四跨立面样段',source:'用户实拍，第二段；01:00.7–01:14.4。反射及地面材质取样来自同一庭院。',units:'relative; one bay set to 3.2 working units. Not surveyed.',revision:2,scope:'Two shared upper galleries (not per-window rooms). Their use is confirmed by the owner; rear-wall fittings, lighting and depth use the ground-floor corridor as a reference. Not a measured survey.'};
 probe.name='庭院反拍 / 低频光色';probe.colorSpace=T.SRGBColorSpace;probe.mapping=T.EquirectangularReflectionMapping;root.environment=probe;root.environmentIntensity=.38;
 const hemi=new T.HemisphereLight(0xe9f0ff,0xdbe0ed,2.30);hemi.name='柔和的天空与地面反照';root.add(hemi);
 const key=new T.DirectionalLight(0xf2f6ff,1.68);key.name='庭院漫射日光';key.position.set(-8.8,17,13);key.target.position.set(0,3.5,0);key.castShadow=true;
 key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-12,right:12,bottom:-11,top:11,near:1,far:46});key.shadow.normalBias=.012;key.shadow.bias=-.00013;key.shadow.radius=2.2;root.add(key,key.target);
 // Presentation-only ground and contact falloff: omitted from both the model and GLB.
 const plane=new T.Mesh(new T.PlaneGeometry(52,52),new T.ShadowMaterial({color:0x34362e,opacity:.14,depthWrite:false}));plane.rotation.x=-Math.PI/2;plane.position.y=-.326;plane.receiveShadow=true;plane.name='展示地面 / 不导出';root.add(plane);
 const aoCanvas=document.createElement('canvas');aoCanvas.width=512;aoCanvas.height=256;const ctx=aoCanvas.getContext('2d');const ao=ctx.createImageData(512,256);
 for(let y=0;y<256;y++)for(let x=0;x<512;x++){const dx=Math.max(0,Math.abs(x-255.5)-137)/38,dz=Math.max(0,Math.abs(y-127.5)-53)/24;const i=(y*512+x)*4;ao.data[i]=58;ao.data[i+1]=61;ao.data[i+2]=52;ao.data[i+3]=Math.round(48*Math.exp(-dx*dx-dz*dz));}
 ctx.putImageData(ao,0,0);const aot=new T.CanvasTexture(aoCanvas);aot.colorSpace=T.SRGBColorSpace;const contact=new T.Mesh(new T.PlaneGeometry(25,13),new T.MeshBasicMaterial({map:aot,transparent:true,depthWrite:false}));contact.name='展示接触阴影 / 不导出';contact.rotation.x=-Math.PI/2;contact.position.set(0,-.324,.65);root.add(contact);
 // The inspection path keeps one point on the window nearly fixed on screen. Its
 // room, including the rear doors, is never moved. This makes depth easy to test.
 const views=[...galleryViews,...frames.map(({asset,...v})=>({...v,reference:pics[asset]})),{...soffitView,reference:soffit}];
 async function makeGLB(){
  const e=new GLTFExporter(), portable=asset.clone(true);const clear=new T.MeshStandardMaterial({name:'玻璃 / 标准 glTF 回退',color:0x8a9d9e,transparent:true,opacity:.19,metalness:.11,roughness:.15,side:T.DoubleSide,depthWrite:false});
  const convert=m=>m?.gltfFallback || (m?.isShaderMaterial?clear:m);
  // Three permits slightly over-white finish highlights; glTF COLOR_0 is bounded to [0,1].
  // Clamp the portable copy only, leaving the live brushed-metal finish unchanged.
  const adjusted=[];portable.traverse(o=>{if(o.userData.sectionShell)o.visible=true;if(!o.isMesh)return;o.material=Array.isArray(o.material)?o.material.map(convert):convert(o.material);const a=o.geometry.getAttribute('color');if(a?.array?.some(v=>v<0||v>1)){o.geometry=o.geometry.clone();const c=o.geometry.getAttribute('color');for(let i=0;i<c.array.length;i++)c.array[i]=Math.max(0,Math.min(1,c.array[i]));adjusted.push(o.geometry);}});portable.updateWorldMatrix(true,true);
  let data;try{data=await e.parseAsync(portable,{binary:true,onlyVisible:true,maxTextureSize:2048});}finally{clear.dispose();adjusted.forEach(g=>g.dispose());}
  return new Blob([data],{type:'model/gltf-binary'});
 }
 async function exportGLB(){
  const blob=await makeGLB(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='内院木栈道入口_贯通走廊版.glb';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),45000);return {bytes:blob.size};
 }
 return {root,exportGLB,makeGLB,parallax,setSection:open=>{upper.visible=!open;},background:0xe1e3dc,title:'内院 · 木栈道入口',subtitle:'修订 02  /  二、三层贯通走廊',description:'楼上两层均为沿着四跨窗带贯通的走廊。窗后没有按窗分割的照片或房间盒。室内用途已由拍摄者确认；门的位置、装修、灯距和进深参考一楼推定，未实测。',stats:['2 条贯通长廊','8 樘透明外窗','4 个实拍对照'],views,orbit:{near:.09,far:110,minDistance:.40,maxDistance:42,minPolarAngle:.10,maxPolarAngle:Math.PI*.56}};
}
