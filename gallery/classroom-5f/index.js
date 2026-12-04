/**
 * Gallery Scene Entry: `classroom-5f` (Tier-2 Physical-Baked Interior)
 *
 * Implements the unified `createGalleryScene(T, renderer, options)` contract
 * while preserving 100% original geometry, 11 finite-area emitters, baked
 * visibility/wall-contact/3D surface transport, and box-projected PMREM +
 * off-axis planar reflections.
 */
import { makeEnvelope } from './model/envelope.js';
import { makeFurniture } from './model/furniture.js';
import { makeWalls } from './model/walls.js';
import { makeProps } from './model/props.js';
import { canWalkAt, nearestWalkPoint } from './model/clearance.js';
import { installSceneLighting } from '../../src/engine/lighting/index.js';
import { mountManifestInstances } from '../../src/engine/prefab/index.js';
import { createCampusPrefabRegistry } from '../../src/prefabs/index.js';
import { classroomLightingConfig } from './lighting-config.js';
import sceneManifest from './scene.manifest.json';

import frame from './assets/frame.json';
import detailViews from './assets/fixtures-v3/inspection.json';
import clockSource from './assets/fixtures-v3/clock-source.jpg';
import switchesSource from './assets/fixtures-v3/switches-source.jpg';
import legacy from './assets/references/poses.json';
import lowSource from './assets/references/low.jpg';
import safeViews from './assets/cameras-v2/poses.json';
import screenViews from './assets/cameras-v2/optics-poses.json';
import mainImg from './assets/cameras-v2/main.jpg';
import teachingImg from './assets/cameras-v2/teaching.jpg';
import windowImg from './assets/cameras-v2/window.jpg';
import aisleImg from './assets/cameras-v2/aisle.jpg';
import screenLImg from './assets/cameras-v2/screenL.jpg';
import screenRImg from './assets/cameras-v2/screenR.jpg';

const photos = {
  main: mainImg,
  teaching: teachingImg,
  window: windowImg,
  aisle: aisleImg,
  screenL: screenLImg,
  screenR: screenRImg,
};

function disposeObjectTree(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        materials.add(m);
        for (const val of Object.values(m)) {
          if (val && val.isTexture) textures.add(val);
        }
      }
    }
  });
  if (root.environment && root.environment.isTexture) textures.add(root.environment);
  for (const g of geometries) g.dispose?.();
  for (const m of materials) m.dispose?.();
  for (const t of textures) t.dispose?.();
}

export async function createGalleryScene(T, renderer, options = {}) {
  const scene = new T.Scene();
  const asset = new T.Group();
  scene.name = '五楼教室复原 / 物理烘焙室内照明';
  asset.name = '教室 · 据实景重建的实体';
  asset.userData = {
    revision: 3,
    lighting: 'Finite area emitters; material/BRDF and source powers inferred from SH0 scan.',
    source: 'Calibrated SPZ v2 scan converted into editable triangle meshes.',
    axes: 'right-handed, Y-up; native scan units.',
  };

  const [envelope, furniture, walls, props] = await Promise.all([
    makeEnvelope(T, renderer),
    makeFurniture(T, renderer),
    makeWalls(T, renderer),
    makeProps(T, renderer),
  ]);
  asset.add(envelope, walls, furniture, props);

  // Zero-overhead declarative prefab hook (adds 0 nodes when instances[] is empty)
  let prefabRegistry = null;
  if (Array.isArray(sceneManifest.instances) && sceneManifest.instances.length > 0) {
    prefabRegistry = createCampusPrefabRegistry();
    mountManifestInstances(asset, sceneManifest, prefabRegistry);
  }

  scene.add(asset);

  const lighting = await installSceneLighting(T, scene, asset, renderer, classroomLightingConfig);

  const rawViews = [
    ...safeViews.map((v) => ({ ...v, group: '推荐 · 中部通道', reference: photos[v.id] })),
    ...screenViews.map((v) => ({ ...v, group: '光影检查 · 通道观察', reference: photos[v.id] })),
    {
      id: 'feet',
      label: '通道 · 地面软影',
      group: '光影检查 · 通道观察',
      position: [1.53, 1.58, 1.48],
      target: [0.57, 0.11, 0.18],
      fov: 57,
      aspect: 16 / 9,
      note: '位于通道，从站立高度看地面。打开「Lighting」可分别关闭/开启阴影与反射，比较桌下漫影与贴地脚垫。',
    },
    ...detailViews.map((v) => ({
      ...v,
      reference: v.id === 'clock' ? clockSource : v.id === 'switches' ? switchesSource : null,
    })),
    {
      ...legacy.find((v) => v.id === 'low'),
      label: '盲区示例 · 桌沿下方',
      group: '诊断 · 非日常参观',
      reference: lowSource,
      note: '故意保留的稀疏点云诊断位：实体对照查看书斗底、椅座反面与连杆。',
    },
    {
      ...legacy.find((v) => v.id === 'over'),
      group: '诊断 · 非日常参观',
      note: '教室水平剖视：临时切走上部以看清平面摆放，可配合光影开关检查全室分布。',
    },
  ];

  const views = rawViews.map((v, idx) => ({
    id: String(v.id || `view-${idx}`),
    label: String(v.label || v.id || `机位 ${idx + 1}`),
    group: v.group || '观察机位',
    position: v.position,
    target: v.target,
    fov: v.fov || 58,
    near: 0.012,
    far: 120,
    mode: 'orbit',
    menu: true,
    aspect: v.aspect ?? null,
    note: v.note || '',
    reference: v.reference || null,
  }));

  const references = views
    .filter((v) => typeof v.reference === 'string' && v.reference.length > 0)
    .map((v) => ({
      title: v.label,
      detail: v.note || '',
      viewId: v.id,
      group: v.group || '来源帧对照',
      credit: '实景扫描来源帧',
      image: v.reference,
    }));

  const shortcuts = [
    { label: '主视角', viewId: 'main', alwaysVisible: true },
    { label: '看讲台', viewId: 'teaching' },
    { label: '挂钟细节', viewId: 'clock' },
    { label: '教室剖视', viewId: 'over' },
  ];

  const bounds = {
    min: [frame.bounds.min[0], 0, frame.bounds.min[2]],
    max: [frame.bounds.max[0], 2.945, frame.bounds.max[2]],
  };
  const cutPlane = new T.Plane(new T.Vector3(0, -1, 0), 1.12);

  const onViewChange = (view) => {
    const cut = view?.id === 'over' || view?.label === '教室剖视';
    lighting.setCutaway(cut);
    if (renderer) renderer.clippingPlanes = cut ? [cutPlane] : [];
    envelope.traverse((o) => {
      if (o.userData.hideInSection) o.visible = !cut;
    });
    if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
    options.requestRender?.();
  };

  return {
    id: 'classroom-5f',
    title: '五楼教室 · 实物与光影',
    subtitle: '修订 03 / 物理烘焙光场、面光源可见度与实测家具',
    lightingTier: 'physical-baked',
    scene,
    asset,
    views,
    defaultViewId: 'main',
    shortcuts,
    references,
    landmarks: [],
    bounds,
    lighting,
    orbit: {
      minDistance: 0.05,
      maxDistance: 45,
      minPolarAngle: 0.05,
      maxPolarAngle: Math.PI * 0.95,
    },
    canWalkAt,
    nearestWalkPoint,
    walkBounds: { min: [-3.32, 0, -3.34], max: [3.32, 2.83, 3.33] },
    walkEyeY: 1.54,
    notes: [
      '基于 200 万点校准实景扫描重建的五楼教室实体模型（29 套独立课桌椅、贴墙挂钟与控制面板、讲台及教具）。',
      '启用 Tier-2 物理烘焙照明管线：11 组有限面积面光源、分光源可见度图集、三维一次反照体场、箱体投影 PMREM 探针与黑屏实时平面镜像。点击顶部「Lighting」可实时切换自然光/顶灯/阴影/反射。',
      '导入的素材缺少材质配置文件，目前沿用模型原有材质，效果可能与原项目的校准版本不同。',
    ],
    onViewChange,
    dispose() {
      if (renderer) renderer.clippingPlanes = [];
      lighting.dispose();
      prefabRegistry?.dispose?.();
      disposeObjectTree(scene);
    },
  };
}
