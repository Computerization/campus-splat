import { createStudy } from './model/study.js';
import sceneManifest from './scene.manifest.json';
import { mountManifestInstances } from '../../src/engine/prefab/index.js';
import { createCampusPrefabRegistry } from '../../src/prefabs/index.js';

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

export async function createGalleryScene(T, renderer) {
  const study = await createStudy(T, renderer);
  const scene = study.root;
  scene.background = new T.Color(study.background ?? 0xe1e3dc);

  // Locate the main model group (`内院木栈道入口 · 四跨局部`)
  const asset = scene.children.find((c) => c.isGroup) || scene;

  // Zero-overhead declarative prefab hook (adds 0 nodes when instances[] is empty)
  let prefabRegistry = null;
  if (Array.isArray(sceneManifest.instances) && sceneManifest.instances.length > 0) {
    prefabRegistry = createCampusPrefabRegistry();
    mountManifestInstances(asset, sceneManifest, prefabRegistry);
  }

  scene.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(asset);
  const bounds = box.isEmpty()
    ? sceneManifest.bounds
    : {
        min: box.min.toArray().map((n) => Number(n.toFixed(4))),
        max: box.max.toArray().map((n) => Number(n.toFixed(4))),
      };

  const views = study.views.map((v, idx) => ({
    id: v.label || `view-${idx}`,
    label: v.label || `机位 ${idx + 1}`,
    group: v.reference ? '实拍对照' : '三维检查',
    position: v.position,
    target: v.target,
    fov: v.fov || 45,
    near: study.orbit?.near ?? 0.09,
    far: study.orbit?.far ?? 110,
    mode: 'orbit',
    menu: true,
    section: Boolean(v.section),
    aspect: v.refAspect ?? v.aspect ?? null,
    note: v.note || '',
    stamp: v.stamp || '',
    reference: v.reference || null,
  }));

  const references = views
    .filter((v) => Boolean(v.reference))
    .map((v) => ({
      title: v.label,
      detail: v.note,
      viewId: v.id,
      group: '实拍对照',
      credit: v.stamp || '实拍 02',
      image: v.reference,
    }));

  const shortcuts = [
    { label: '样段全貌', viewId: '样段全貌', alwaysVisible: true },
    { label: '窗外看廊', viewId: '窗外看廊' },
    { label: '二层廊内', viewId: '二层廊内' },
    { label: '剖开窗带', viewId: '剖开窗带' },
  ];

  return {
    id: 'boardwalk-entrance',
    title: study.title || '内院 · 木栈道入口',
    subtitle: study.subtitle || '修订 02 / 二、三层贯通走廊',
    lightingTier: 'standard',
    scene,
    asset,
    views,
    defaultViewId: '样段全貌',
    shortcuts,
    references,
    landmarks: [],
    bounds,
    orbit: study.orbit || {
      minDistance: 0.4,
      maxDistance: 42,
      minPolarAngle: 0.1,
      maxPolarAngle: Math.PI * 0.56,
    },
    sweep: study.parallax
      ? {
          label: '横移看窗',
          stopLabel: '停止横移',
          viewId: study.parallax.view,
          from: study.parallax.from,
          to: study.parallax.to,
          target: study.parallax.target,
          durationMs: study.parallax.duration || 7400,
        }
      : null,
    notes: [
      study.description || '楼上两层均为沿着四跨窗带贯通的走廊，支持实拍对照与剖开窗带检查。',
      '拖动旋转，滚轮缩放，右键平移。打开「References」可按机位核对 4 帧实拍照片。',
    ],
    exportGLB: study.exportGLB,
    onViewChange(view) {
      study.setSection?.(Boolean(view?.section));
      if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
    },
    dispose() {
      prefabRegistry?.dispose?.();
      disposeObjectTree(scene);
    },
  };
}
