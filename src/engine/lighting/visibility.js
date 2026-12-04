/**
 * Data-driven spatial shadows & baked emitter visibility (`src/engine/lighting/visibility.js`).
 *
 * Accepts all baked PNG/JSON assets via `config`:
 *   `{ accessURL, placedReturn, areaURL, rampURL, reliefURL, bake, furniture, floorSelector? }`
 * so zero room-specific assets live inside `src/engine/lighting/`.
 */

const active = new WeakMap();
const LF = String.fromCharCode(10);
const glsl = (...lines) => lines.join(LF);
const bounded = (v, fallback) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback);
const DEFAULT_FLOOR_SELECTOR = /耐磨地坪|连续斑点面/;

function appendProgram(T, material, suffix, fn) {
  const old = material.onBeforeCompile, oldKey = material.customProgramCacheKey;
  const before = oldKey?.call(material) ?? '';
  material.onBeforeCompile = function (shader, renderer) {
    old?.call(this, shader, renderer);
    fn(shader);
  };
  material.customProgramCacheKey = function () {
    return (oldKey && oldKey !== T.Material.prototype.customProgramCacheKey ? oldKey.call(this) : before) + '|room-visibility-calibrated-v3:' + suffix;
  };
  material.needsUpdate = true;
}

function modifyChunk(shader, marker, source, rewrite) {
  const key = '#include <' + marker + '>';
  const edited = rewrite(source);
  if (edited === source) throw new Error('空间遮影：Three.js 着色器标记不匹配：' + marker);
  if (shader.fragmentShader.includes(key)) shader.fragmentShader = shader.fragmentShader.replace(key, () => edited);
  else shader.fragmentShader = rewrite(shader.fragmentShader);
}

const aoLine = 'float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;';
const floorAOLine = glsl(
  'vec3 roomA = texture2D(aoMap, vAoMapUv).rgb;',
  'vec2 activeBounce=roomVisibilityState.xy*vec2(.46,.54);',
  'float ambientOcclusion = mix(1.0,dot(roomA.gb,activeBounce)/max(.000001,activeBounce.x+activeBounce.y),roomVisibilityState.z);'
);
const objectAOLine = 'float ambientOcclusion = mix(1.0, texture2D(aoMap,vAoMapUv).r, roomVisibilityState.z * aoMapIntensity);';
const floorPars = glsl(
  'uniform sampler2D roomEmitterAtlas; uniform mat4 roomVisibilityFromWorld;',
  'float roomEmitterVisibility(vec3 viewCentre, vec3 northLED, vec3 southLED, vec3 west, vec3 east) {',
  ' vec3 w = (roomVisibilityFromWorld * vec4(cameraPosition + viewCentre * mat3(viewMatrix),1.0)).xyz;',
  ' float v = 1.0, sourceOn = 1.0;',
  ' if (w.y > 2.48 && abs(w.x)<2.60) {',
  '   vec3 row = w.z < 0.0 ? northLED : southLED;',
  '   v = w.x < -.89 ? row.r : (w.x < 1.00 ? row.g : row.b); sourceOn=step(.000001,roomVisibilityState.y);',
  ' } else if (w.x < -2.85) {',
  '   v = w.z > 0.0 ? west.b : (w.y < 1.80 ? west.r : west.g); sourceOn=step(.000001,roomVisibilityState.x);',
  ' } else if (w.x > 2.85) {',
  '   v = w.z < 0.0 ? east.r : east.g; sourceOn=step(.000001,roomVisibilityState.x);',
  ' }',
  ' return mix(1.0,v,roomVisibilityState.z*sourceOn);',
  '}'
);

function relieveObservedBase(T, mat, gainMap, bake) {
  const source = mat.map;
  if (!bake.reflectanceRelief?.used || typeof document === 'undefined' || !source?.image || !source.name.startsWith('观察到的地坪色斑')) return false;
  const width = source.image.width, height = source.image.height;
  if (!width || !height) return false;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !ctx.getImageData) return false;
  ctx.drawImage(gainMap.image, 0, 0, width, height);
  const mask = ctx.getImageData(0, 0, width, height).data;
  ctx.drawImage(source.image, 0, 0, width, height);
  const original = ctx.getImageData(0, 0, width, height), rgb = original.data;
  const table = new Uint8Array(256 * 256), cap = bake.reflectanceRelief.linearGainCap - 1;
  for (let code = 0; code < 256; code++) {
    const s = code / 255, linear = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    for (let g = 0; g < 256; g++) {
      const v = linear * (1 + (cap * g) / 255), srgb = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
      table[(g << 8) + code] = Math.min(255, Math.round(srgb * 255));
    }
  }
  for (let i = 0; i < rgb.length; i += 4) {
    const j = mask[i] << 8;
    if (j) {
      rgb[i] = table[j + rgb[i]];
      rgb[i + 1] = table[j + rgb[i + 1]];
      rgb[i + 2] = table[j + rgb[i + 2]];
    }
  }
  ctx.putImageData(original, 0, 0);
  const result = source.clone();
  result.source = new T.Source(canvas);
  result.name = '地坪实测色斑与微粒 / 限幅剥离同向低频暗化';
  result.needsUpdate = true;
  mat.map = result;
  return true;
}

function installFloor(T, mat, textures, stateUniform, asset, bake) {
  const { access, emitters } = textures;
  const fromWorld = { value: new T.Matrix4() }, lastMatrix = new T.Matrix4(), oldRender = mat.onBeforeRender;
  mat.onBeforeRender = function (...args) {
    oldRender?.apply(this, args);
    if (!lastMatrix.equals(asset.matrixWorld)) {
      lastMatrix.copy(asset.matrixWorld);
      fromWorld.value.copy(lastMatrix).invert();
    }
  };
  mat.aoMap = access;
  mat.aoMapIntensity = 1;
  mat.userData.roomFloorOcclusion = {
    representation: '11 geometric area visibilities; short/medium hemisphere access and separate calibrated window/ceiling indirect-return channels',
    portable: 'glTF occlusionTexture.R stores a bounded default-day diffuse accessibility.',
    basis: 'Floor UV0: u=(x+3.405)/6.835, v=1-(z+3.420)/6.825',
  };
  const span = (bake.size / (2 * (bake.size + 2 * bake.gutter))).toFixed(12);
  const guard = (bake.gutter / (2 * (bake.size + 2 * bake.gutter))).toFixed(12);
  const sample = glsl(
    '#ifdef USE_AOMAP',
    'vec2 roomTile = clamp(vAoMapUv,vec2(0.0),vec2(1.0))*' + span + '+' + guard + ';',
    'vec3 roomNorthLED=texture2D(roomEmitterAtlas,roomTile+vec2(0.0,0.5)).rgb;',
    'vec3 roomSouthLED=texture2D(roomEmitterAtlas,roomTile+vec2(0.5,0.5)).rgb;',
    'vec3 roomWest=texture2D(roomEmitterAtlas,roomTile).rgb;',
    'vec3 roomEast=texture2D(roomEmitterAtlas,roomTile+vec2(0.5,0.0)).rgb;',
    '#endif'
  );
  const assign = 'rectAreaLight = rectAreaLights[ i ];';
  appendProgram(T, mat, 'floor', (shader) => {
    shader.uniforms.roomVisibilityState = stateUniform;
    shader.uniforms.roomEmitterAtlas = { value: emitters };
    shader.uniforms.roomVisibilityFromWorld = fromWorld;
    const main = 'void main() {';
    shader.fragmentShader = shader.fragmentShader.replace(main, () => glsl('uniform vec3 roomVisibilityState;', floorPars, main));
    modifyChunk(shader, 'lights_fragment_begin', T.ShaderChunk.lights_fragment_begin, (chunk) =>
      chunk
        .replace('RectAreaLight rectAreaLight;', () => glsl('RectAreaLight rectAreaLight;', sample))
        .replace(assign, () => glsl(assign, '#ifdef USE_AOMAP', 'rectAreaLight.color *= roomEmitterVisibility(rectAreaLight.position,roomNorthLED,roomSouthLED,roomWest,roomEast);', '#endif'))
    );
    modifyChunk(shader, 'aomap_fragment', T.ShaderChunk.aomap_fragment, (chunk) => chunk.replace(aoLine, floorAOLine));
  });
}

function installSolid(T, mat, ramp, stateUniform) {
  mat.aoMap = ramp;
  mat.aoMapIntensity = 1;
  mat.userData.roomAssemblyOcclusion = 'Standard occlusionTexture: intra-assembly cosine-ray AO plus fitted indirect-return loss at placed shells/drawers sheltering beneath measured desktops.';
  appendProgram(T, mat, 'assembly', (shader) => {
    shader.uniforms.roomVisibilityState = stateUniform;
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', () => glsl('uniform vec3 roomVisibilityState;', 'void main() {'));
    modifyChunk(shader, 'aomap_fragment', T.ShaderChunk.aomap_fragment, (chunk) => chunk.replace(aoLine, objectAOLine));
  });
}

function placedGeometry(T, node, assetInverse, slot, placedReturn, furniture) {
  if (slot === 'deck') return null;
  const id = node.parent?.parent?.userData?.id, record = placedReturn[slot]?.[id];
  const original = node.geometry, p = original.getAttribute('position'), count = p?.count;
  if (count !== furniture[slot].count) return null;
  const m = assetInverse.clone().multiply(node.matrixWorld), v = new T.Vector3();
  const matches = !!record && [0, count >> 1, count - 1].every((k, i) => v.fromBufferAttribute(p, k).applyMatrix4(m).distanceTo(new T.Vector3(...record.anchor[i])) <= 0.001);
  const g = new T.BufferGeometry();
  g.name = original.name;
  g.setIndex(original.index);
  for (const [k, a] of Object.entries(original.attributes)) g.setAttribute(k, a);
  for (const batch of original.groups) g.addGroup(batch.start, batch.count, batch.materialIndex);
  g.boundingBox = original.boundingBox;
  g.boundingSphere = original.boundingSphere;
  return { geometry: g, matches, table: matches ? { ...furniture[slot], data: record.data } : furniture[slot] };
}

function verifiedVertexUV(T, g, table, cache) {
  if (cache.has(g)) return cache.get(g);
  const p = g.getAttribute('position'), n = table.count, idx = [0, Math.floor(n / 2), n - 1];
  if (!p || p.count !== n || g.getAttribute('uv1') || idx.some((k, i) => {
    const q = table.check[i];
    return Math.max(Math.abs(q[0] - p.getX(k)), Math.abs(q[1] - p.getY(k)), Math.abs(q[2] - p.getZ(k))) > 0.00003;
  })) {
    cache.set(g, false);
    return false;
  }
  const bytes = Uint8Array.from(atob(table.data), (c) => c.charCodeAt(0));
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    uv[2 * i] = (bytes[i] + 0.5) / 256;
    uv[2 * i + 1] = 0.5;
  }
  const channel = g.hasAttribute('uv') ? 1 : 0;
  g.setAttribute(channel ? 'uv1' : 'uv', new T.BufferAttribute(uv, 2));
  cache.set(g, channel);
  return channel;
}

export async function applySpatialShadows(T, asset, renderer, config) {
  if (!active.has(asset)) {
    const promise = attach(T, asset, renderer, config).catch((e) => { active.delete(asset); throw e; });
    active.set(asset, promise);
  }
  return active.get(asset);
}

async function attach(T, asset, renderer, config) {
  const {
    accessURL,
    placedReturn,
    areaURL,
    rampURL,
    reliefURL,
    bake,
    furniture,
    floorSelector = DEFAULT_FLOOR_SELECTOR,
  } = config;

  const loader = new T.TextureLoader();
  const [access, emitters, ramp, relief] = await Promise.all(
    [accessURL, areaURL, rampURL, reliefURL].map((url) => loader.loadAsync(url))
  );
  for (const map of [access, emitters, ramp]) {
    map.colorSpace = T.NoColorSpace;
    map.wrapS = map.wrapT = T.ClampToEdgeWrapping;
  }
  access.name = '空间遮蔽 / 标准AO · 窗返光 · 顶灯返光';
  emitters.name = '投光可见度 / 六LED · 三西窗 · 两东侧开口';
  ramp.name = '家具内角 / 标准线性遮蔽';
  access.channel = 0;
  emitters.channel = 0;
  ramp.channel = 1;
  const aniso = Math.min(4, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
  access.anisotropy = emitters.anisotropy = aniso;
  ramp.generateMipmaps = false;
  ramp.minFilter = ramp.magFilter = T.LinearFilter;
  const baseRamp = ramp.clone();
  baseRamp.channel = 0;
  baseRamp.name += ' / UV0';
  baseRamp.needsUpdate = true;
  const ramps = [baseRamp, ramp];

  asset.updateWorldMatrix(true, true);
  const assetInverse = asset.matrixWorld.clone().invert();
  const stateUniform = { value: new T.Vector3(1, 1, 1) };
  const installed = new Set();
  const seenGeometry = new WeakMap();
  const details = {
    method: '11 geometric area visibilities, source-separated fitted floor return and surveyed desk-canopy AO',
    floorResolution: [bake.size, bake.size],
    areaSamples: bake.samples,
    aoSamples: bake.aoSamples,
    triangles: bake.triangleCount,
    floorMeshes: 0,
    baseReliefApplied: false,
    reflectanceFit: bake.reflectanceRelief,
    assemblyMeshes: { tray: 0, shell: 0, deck: 0 },
    placedReturnMeshes: 0,
    skippedGeometry: 0,
    sourceSHA256: bake.sourceSHA256,
  };

  asset.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;
    const slots = Array.isArray(node.material) ? node.material : [node.material];
    if (floorSelector.test(node.name) || slots.some((m) => floorSelector.test(m?.name ?? ''))) {
      for (const m of slots) {
        if (m?.isMeshStandardMaterial && !installed.has(m)) {
          details.baseReliefApplied = relieveObservedBase(T, m, relief, bake) || details.baseReliefApplied;
          installFloor(T, m, { access, emitters }, stateUniform, asset, bake);
          installed.add(m);
        }
      }
      details.floorMeshes++;
      return;
    }
    const slot = node.name.includes('浅抽斗') ? 'tray' : node.name.includes('双曲椅座') ? 'shell' : node.name.includes('圆角高压板') ? 'deck' : null;
    if (!slot) return;
    const placed = placedGeometry(T, node, assetInverse, slot, placedReturn, furniture);
    const channel = verifiedVertexUV(T, placed?.geometry ?? node.geometry, placed?.table ?? furniture[slot], seenGeometry);
    if (channel === false) { details.skippedGeometry++; return; }
    if (placed) {
      node.geometry = placed.geometry;
      if (placed.matches) details.placedReturnMeshes++;
    }
    for (let i = 0; i < slots.length; i++) {
      const m = slots[i];
      if (!m?.isMeshStandardMaterial || installed.has(m) || (slot === 'deck' && i !== 2)) continue;
      installSolid(T, m, ramps[channel], stateUniform);
      installed.add(m);
    }
    details.assemblyMeshes[slot]++;
  });

  if (!details.floorMeshes) throw new Error('空间遮影：未找到实测地坪材质/UV。');
  const state = { daylight: 1, ceiling: 1, shadows: true };
  function setState(next = {}) {
    state.daylight = bounded(next.daylight, state.daylight);
    state.ceiling = bounded(next.ceiling, state.ceiling);
    if (typeof next.shadows === 'boolean') state.shadows = next.shadows;
    stateUniform.value.set(state.daylight, state.ceiling, state.shadows ? 1 : 0);
  }
  function dispose() {
    active.delete(asset);
    access.dispose();
    emitters.dispose();
    ramp.dispose();
    baseRamp.dispose();
    relief.dispose();
  }
  return { setState, details, dispose };
}
