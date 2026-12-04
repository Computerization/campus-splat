import manifest from './scene.manifest.json';
import { installStandardLighting } from '../../src/engine/lighting/standard.js';
import { mountManifestInstances } from '../../src/engine/prefab/index.js';
import { createCampusPrefabRegistry } from '../../src/prefabs/index.js';
import { startConstruction } from './model/construction.js';
import { registerFurniture } from './model/furniture.js';
import { classrooms } from './model/classrooms.js';
import { galleries } from './model/galleries.js';
import { landings } from './model/landings.js';
import { plantFactory } from './model/fixtures.js';
import { navigation, contains } from './model/navigation.js';
import { classroomScan } from './model/scan.js';
import { polishedTiles } from './model/polish.js';
import { views, references } from './views.js';
import reflectionUrl from './assets/surfaces/a503-reflection.webp';

function furnitureShadows(T, asset, instances) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d'), grad = g.createRadialGradient(32,32,0,32,32,32);
  grad.addColorStop(0,'rgba(46,36,23,.30)'); grad.addColorStop(.5,'rgba(46,36,23,.21)'); grad.addColorStop(1,'rgba(46,36,23,0)');
  g.fillStyle = grad; g.fillRect(0,0,64,64);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshBasicMaterial({name:'Furniture contact shadows',map,transparent:true,depthWrite:false});
  const geometry = new T.PlaneGeometry().rotateX(-Math.PI/2);
  const mesh = new T.InstancedMesh(geometry,material,instances.length);
  mesh.name = 'Soft shadows under feet and runners';
  const transform = new T.Object3D();
  instances.forEach(({prefab,mount},i)=>{
    const desk = prefab === 'student-desk';
    transform.position.set(mount.x,desk ? .004 : .006,mount.z);
    transform.rotation.y=mount.yaw || 0;
    transform.scale.set(desk ? .94 : .61,1,desk ? .72 : .64);
    transform.updateMatrix(); mesh.setMatrixAt(i,transform.matrix);
  });
  mesh.renderOrder = 1; asset.add(mesh);
}

function disposeModel(root) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse(node=>{
    if (node.geometry) geometries.add(node.geometry);
    if (node.isInstancedMesh) node.dispose();
    if (node.material) materials.add(node.material);
  });
  for(const mat of materials) {
    for(const value of Object.values(mat)) if(value?.isTexture) textures.add(value);
    mat.dispose();
  }
  for(const g of geometries) g.dispose();
  for(const t of textures) t.dispose();
}

export async function createGalleryScene(T, renderer, {requestRender} = {}) {
  const scene = new T.Scene(), asset = new T.Group();
  scene.name = manifest.title; asset.name = 'Connected fifth floor'; scene.add(asset);
  const build = startConstruction(T,renderer,asset);
  const plant = plantFactory(build.c,manifest.rngSeed);
  classrooms(build.c);
  galleries(build.c,plant);
  landings(build.c,plant);
  build.finish();

  const registry = createCampusPrefabRegistry();
  registerFurniture(T,registry,build.m);
  mountManifestInstances(asset,manifest,registry);
  furnitureShadows(T,asset,manifest.instances);
  const rig = installStandardLighting(T,scene,asset,renderer,{
    background:0xdce2e1,
    hemi:{sky:0xfffdf6,ground:0xe8ded2,intensity:1.65},
    sun:{color:0xfff4df,intensity:1.04,position:[12,20,6],castShadow:false},
  });
  const probe = new T.TextureLoader().load(reflectionUrl);
  probe.mapping = T.EquirectangularReflectionMapping;
  probe.colorSpace = T.SRGBColorSpace;
  scene.environment = probe;
  scene.environmentIntensity = .44;
  const bounce = new T.DirectionalLight(0xd6e4fb,.57);
  bounce.position.set(-12,7,-13); scene.add(bounce);
  const nav = navigation(build,manifest.instances);
  const scan = classroomScan(T,scene,renderer,requestRender);
  const polish = polishedTiles(T,asset,build.polished);
  let cut = false, comparing = false;

  return {
    id:manifest.id, title:manifest.title, subtitle:manifest.subtitle, lightingTier:manifest.lightingTier,
    scene, asset, bounds:manifest.bounds, walkBounds:manifest.bounds, walkFloorAt:nav.walkFloorAt,
    canWalkAt(x,z) {
      return nav.canWalkAt(x,z) && (!comparing || contains([-.10,6.95,-6.45,-.06],x,z));
    },
    orbit:{minDistance:1.6,maxDistance:150,maxPolarAngle:Math.PI*.49},
    views,references, defaultViewId:'a503',
    shortcuts:[{label:'A503',viewId:'a503',alwaysVisible:true},{label:'Main gallery',viewId:'main-gallery'},
      {label:'Stairs',viewId:'stairs'},{label:'Cutaway',viewId:'cutaway'}],
    notes:[
      'Walk through both classroom doors, along the window galleries and onto the filmed stairs. Drag to look, use W/A/S/D to move and Space or Shift to change height. Use the whole-floor cutaway to orbit.',
      'References links each view to a frame from one of the five videos. A503 and A503 · Gaussian scan share a camera. Desk rows and light positions in A503 follow horizontal sections through the registered classroom capture.',
      'Gallery lengths, the window-room furniture spacing and the lengths of the stair flights are estimates. The model ends at the limits of the footage.',
    ],
    onViewChange(view) {
      cut=view.id==='cutaway'; comparing=view.id==='splat';
      build.layers.roof.group.visible=!cut; build.layers.exterior.group.visible=!cut;
      scan.setVisible(comparing);
      scene.background.set(cut ? 0xe6e3db : comparing ? 0x484b49 : 0xdce2e1);
      requestRender?.();
    },
    beforeRender(camera) {
      asset.visible=!scan.visible; scan.sort(camera);
      polish.update(camera,!cut && !comparing);
    },
    dispose() {
      scan.dispose(); polish.dispose(); rig.dispose(); probe.dispose();
      disposeModel(asset);
    },
  };
}
