/**
 * Data-driven PBR material finish classifier & specular diagnostic pass
 * (`src/engine/lighting/materials.js`).
 *
 * Accepts `{ library, survey, bySource?, refinements? }` via `config` so zero
 * room-specific JSON files are imported inside `src/engine/lighting/`.
 */

const installed = new WeakMap();

export const DEFAULT_SOURCE_RULES = [
  [/^台面 ·|米白覆面|讲台实测标识面/, 'laminate-top'],
  [/^台边 ·/, 'laminate-edge'],
  [/^桌板底面/, 'board-underside'],
  [/^金黄聚合木色椅壳|^椅背压筋/, 'chair-shell'],
  [/^暖灰烤漆钢管|^压制钢片底板|^T形轻钢龙骨|^灯具或格栅/, 'powder-coated-steel'],
  [/^锌镀紧固件/, 'metal-exposed'],
  [/^消光银铝/, 'metal-satin'],
  [/^机身深银灰|^掌托烟银|^掌托低对比边线/, 'device-alloy'],
  [/^水平腰线|^讲台实测胡桃木面|^讲台侧面深胡桃木|^背板深色胡桃木|^门外截段 \/ 护边/, 'wood-varnish'],
  [/^讲台木板断面|^木口与企口/, 'wood-edge'],
  [/^耐磨地坪|^门外局部 \/ 浅色地坪|^褐色踢脚/, 'floor-resilient'],
  [/^暖灰乳胶漆|^下墙 \/|^灯带与低位横梁|^墙体切面|^切片背面|^门外截段 \/ 中性墙面/, 'wall-eggshell'],
  [/^矿纤吊顶板|^吊顶嵌条|^回风深色喉口/, 'mineral-tile'],
  [/^平板灯 \/|^板灯 \/ 乳白/, 'diffuser'],
  [/^屏面原色/, 'screen-lit'],
  [/^深色显示玻璃边/, 'screen-bezel'],
  [/^未亮深玻璃/, 'dark-device-face'],
  [/^PET透明瓶体|^透灰瓶底|^前排瓶体半透灰/, 'pet-clear'],
  [/^深琥珀色小瓶/, 'amber-bottle'],
  [/^青蓝软塑|^雾透浅青盖|^透青盒边/, 'bottle-colored'],
  [/^酒红色磨光杯套|^杯底暗红/, 'lacquered-flask'],
  [/^紫色塑封纸巾套|^浅紫皱折膜|^无色包装膜|^透明袋折面局部原色|^半透蓝色印线/, 'film'],
  [/曲面实测织物|^实际黑白外套|^柔软黑织带|^深蓝缎面布/, 'woven-cloth'],
  [/^纸张叠边|^双面薄纸|^淡灰白纸页|^桌面纸张|^浅灰蓝卷材|^泛白册页|^浅灰册缝|^淡黄色折纸盒边/, 'paper'],
  [/^黄色包装局部|实测米金卷标签|实测绕标|实测环带|^白色方册局部|^淡紫册边/, 'printed-stock'],
  [/^深灰弹性脚套|^炭黑软胶|^近黑胶边|^煤灰包胶薄边/, 'rubber'],
  [/^暖灰白书斗|^书斗内腔|^挂篮鼠尾草绿|^篮内深灰细杆|^橙色短端|^黑色磨砂椭圆壳|^瓶头淡紫|^暗粉小端|^橙色锥帽|^按键原色|^红色拧盖|^红盖下环|^保温杯盖|^淡蓝白顶|^风口调节标|^透袋浅橙色物/, 'plastic-matte'],
];

export const DEFAULT_REFINEMENTS = [
  ['交互显示屏 · 中央嵌入', 'display', '关闭状态玻璃面板', 'front', 'screen-off'],
  ['左滑动书写白板', 'board', '瓷白板面', 'front', 'whiteboard'],
  ['右滑动书写白板', 'board', '瓷白板面', 'front', 'whiteboard'],
  ['斜门执手及铰链', 'metal', '门轴', 'rod', 'metal-exposed'],
  ['前侧深窗洞与铝框', 'pane', '带浅纹散光窗面', 'box', 'glass-frosted'],
  ['前侧深窗洞与铝框', 'paint', '实木饰面下窗台', 'box', 'wood-varnish'],
  ['后侧深窗洞与铝框', 'paint', '实木饰面下窗台', 'box', 'wood-varnish'],
  ['台面 · 白瓶与蓝色旋盖', 'paint', '蓝色旋盖', 'rod', 'plastic-matte'],
  ['指针挂钟', 'metal', '带侧沿表壳', 'disc', 'powder-coated-steel'],
  ['演示墙 · 金属轨道和背架', 'metal', '黑板背架', 'box', 'powder-coated-steel'],
];

function identify(o, src, bySource) {
  const name = src.name || '';
  const group = o.parent?.name || '';
  if (name.startsWith('墙件 / ')) {
    const type = name.slice('墙件 / '.length);
    switch (type) {
      case 'metal':
        if (group.includes('交互显示屏')) return 'screen-bezel';
        if (group.includes('斜门执手')) return 'powder-coated-steel';
        if (group.includes('侧橙底通告')) return 'metal-exposed';
        if (/滑动书写白板|演示墙 · 金属轨道|指针挂钟/.test(group)) return 'metal-satin';
        if (/小杯与有线设备/.test(group)) return 'plastic-matte';
        return 'powder-coated-steel';
      case 'board':
        if (group.includes('滑动书写白板')) return 'board-underside';
        if (group.includes('指针挂钟')) return 'printed-stock';
        return 'chalkboard';
      case 'display': return 'screen-bezel';
      case 'wood': return /开放柜|矮柜/.test(group) ? 'laminate-top' : 'wood-varnish';
      case 'pane': return 'glass-clear';
      case 'smoke': return 'glass-smoked';
      case 'clear': return 'glass-clear';
      case 'fabric': return group.includes('卷帘') ? 'roller-cloth' : group.includes('软木') ? 'cork' : 'woven-cloth';
      case 'paper':
      case 'ink': return 'printed-stock';
      case 'pages': return /独立竖放档夹|三只便携小物/.test(group) ? 'printed-stock' : 'paper';
      case 'wire': return group.includes('垂落红布') ? 'woven-cloth' : group.includes('卷帘') ? 'plastic-matte' : 'rubber';
      case 'paint':
        if (/深窗洞|上悬横窗/.test(group)) return 'wall-eggshell';
        if (group.includes('白瓶与蓝色旋盖')) return 'bottle-colored';
        return 'plastic-matte';
      default: return null;
    }
  }
  if (name === '近黑胶边') {
    if (/窄黑屏幕边框|凹槽|转轴节/.test(o.name)) return 'screen-bezel';
    if (/提环/.test(o.name)) return 'woven-cloth';
  }
  if (name === '掌托烟银' && o.name === '触控板') return 'plastic-matte';
  if (name === '消光银铝' && o.name === '浅色凹线') return 'plastic-matte';
  for (const [test, id] of bySource) if (test.test(name)) return id;
  return null;
}

function buildRegionMap(survey, refinements) {
  const regionMap = new Map();
  if (!survey?.parts || !Array.isArray(refinements)) return regionMap;
  for (const [g, m, n, mode, id] of refinements) {
    const key = g + '|墙件 / ' + m;
    const list = regionMap.get(key) || [];
    for (const sp of survey.parts.filter((p) => p.g === g && p.m === m && p.n === n)) {
      let box;
      if (mode === 'rod') box = [0, 1, 2].flatMap((i) => [Math.min(sp.a[i], sp.b[i]) - sp.r, Math.max(sp.a[i], sp.b[i]) + sp.r]);
      else if (mode === 'disc') {
        const [x, y, z] = sp.at;
        box = [x - sp.r, x + sp.r, y - sp.r, y + sp.r, z - sp.thick, z];
      } else {
        box = [...sp.v];
        if (mode === 'front') box[4] = box[5];
      }
      list.push({ id, box, front: mode === 'front' });
    }
    regionMap.set(key, list);
  }
  return regionMap;
}

function classifyTriangles(geometry, regions, base) {
  const pos = geometry.attributes.position, idx = geometry.index, count = idx ? idx.count : pos.count;
  const groups = [], keys = [base], eps = 2e-5;
  for (let i = 0; i < count; i += 3) {
    const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
    const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
    const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
    const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
    const l = Math.min(ax, bx, cx), r = Math.max(ax, bx, cx);
    const u = Math.min(ay, by, cy), v = Math.max(ay, by, cy);
    const k = Math.min(az, bz, cz), f = Math.max(az, bz, cz);
    let id = base;
    for (const q of regions) {
      const s = q.box;
      if (l < s[0] - eps || r > s[1] + eps || u < s[2] - eps || v > s[3] + eps || k < s[4] - eps || f > s[5] + eps) continue;
      if (q.front && (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) <= 0) continue;
      id = q.id;
      break;
    }
    let slot = keys.indexOf(id);
    if (slot === -1) { slot = keys.length; keys.push(id); }
    const last = groups.at(-1);
    if (last?.materialIndex === slot) last.count += 3;
    else groups.push({ start: i, count: 3, materialIndex: slot });
  }
  return { groups, keys };
}

function physicalFrom(T, src) {
  const m = new T.MeshPhysicalMaterial();
  if (src.isMeshPhysicalMaterial) m.copy(src);
  else {
    T.MeshStandardMaterial.prototype.copy.call(m, src);
    m.defines = { STANDARD: '', PHYSICAL: '' };
  }
  return m;
}

export function applyRoomMaterials(T, asset, renderer, config = {}) {
  if (installed.has(asset)) return installed.get(asset);
  const library = config.library;
  if (!library?.profiles) {
    throw new Error('applyRoomMaterials: config.library with `profiles` is required.');
  }
  const { profiles, deduplication = {} } = library;
  const bySource = config.bySource ?? DEFAULT_SOURCE_RULES;
  const refinements = config.refinements ?? DEFAULT_REFINEMENTS;
  const regionMap = buildRegionMap(config.survey, refinements);

  const recordedFamily = (m) => {
    const id = m?.userData?.roomFinish?.family;
    return typeof id === 'string' && Object.hasOwn(profiles, id) ? id : null;
  };

  function inferParameters(m, src, id) {
    const rec = profiles[id];
    m.setValues(rec.pbr);
    const info = {
      family: id,
      label: rec.label,
      confidence: rec.confidence,
      sourceMaterial: src.name,
      source: 'SH0 / inferred finish',
      roughness: m.roughness,
      metalness: m.metalness,
      ior: m.ior,
      specularIntensity: m.specularIntensity,
      clearcoat: m.clearcoat,
    };
    if (rec.planar) info.planar = rec.planar;
    if (rec.untexturedColor && !m.map && !m.vertexColors) m.color.set(rec.untexturedColor);
    if (id === 'screen-off' && deduplication.offPanel) {
      info.dedup = 'offPanel';
      info.observation = deduplication.offPanel.inputPatch;
      m.map = null;
      m.color.set(deduplication.offPanel.substrate);
      m.emissiveMap = null;
      m.emissive.set(0);
    } else if (id === 'screen-lit' && deduplication.litPanel) {
      info.dedup = 'litPanel';
      info.observation = src.emissiveMap?.name || src.map?.name;
      m.emissiveMap = src.emissiveMap || src.map;
      m.map = null;
      m.color.set(deduplication.litPanel.substrate);
      m.emissive.set(0xffffff);
      m.emissiveIntensity = deduplication.litPanel.emissionGain;
    }
    if (id.startsWith('glass-')) {
      info.dedup = 'window';
      info.observation = src.map?.name;
      m.map = null;
    }
    if (m.transmission > 0) {
      m.transparent = false;
      m.opacity = 1;
      m.depthWrite = true;
    }
    m.userData.roomFinish = info;
  }

  function configure(src, id, uniform) {
    const m = physicalFrom(T, src);
    if (!recordedFamily(src)) inferParameters(m, src, id);
    const previous = src.onBeforeCompile;
    const key = src.customProgramCacheKey();
    m.onBeforeCompile = function (shader, r) {
      previous.call(this, shader, r);
      shader.uniforms.roomSpecularPass = uniform;
      if (shader.fragmentShader.includes('uniform float roomSpecularPass;')) return;
      shader.fragmentShader = 'uniform float roomSpecularPass;\n' + shader.fragmentShader.replace(
        '#include <transmission_fragment>',
        '#include <transmission_fragment>\n' +
          'totalSpecular *= roomSpecularPass;\n' +
          '#ifdef USE_CLEARCOAT\nclearcoatSpecularDirect *= roomSpecularPass; clearcoatSpecularIndirect *= roomSpecularPass;\n#endif\n' +
          '#ifdef USE_SHEEN\nsheenSpecularDirect *= roomSpecularPass; sheenSpecularIndirect *= roomSpecularPass;\n#endif'
      );
    };
    m.customProgramCacheKey = () => key + '|roomFinishSpecularPass/v1';
    return m;
  }

  const uniform = { value: 1 };
  const cache = new WeakMap();
  function material(src, id) {
    if (!id || !Object.hasOwn(profiles, id) || !src?.isMeshStandardMaterial) return src;
    let variants = cache.get(src);
    if (!variants) { variants = new Map(); cache.set(src, variants); }
    if (!variants.has(id)) variants.set(id, configure(src, id, uniform));
    return variants.get(id);
  }

  asset.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (Array.isArray(o.material)) {
      o.material = o.material.map((s) => (s ? material(s, recordedFamily(s) || identify(o, s, bySource)) : s));
      return;
    }
    const src = o.material;
    if (!src.isMeshStandardMaterial) return;
    const tagged = recordedFamily(src);
    if (tagged) { o.material = material(src, tagged); return; }
    const base = identify(o, src, bySource);
    const regions = regionMap.get(o.parent?.name + '|' + src.name);
    if (base && regions?.length && o.userData.components && !o.geometry.groups.length) {
      const { groups, keys } = classifyTriangles(o.geometry, regions, base);
      if (keys.length > 1) {
        for (const g of groups) o.geometry.addGroup(g.start, g.count, g.materialIndex);
        o.material = keys.map((k) => material(src, k));
        return;
      }
    }
    o.material = material(src, base);
  });

  void renderer;
  const api = { profiles, setReflections(enabled) { uniform.value = enabled ? 1 : 0; } };
  installed.set(asset, api);
  return api;
}
