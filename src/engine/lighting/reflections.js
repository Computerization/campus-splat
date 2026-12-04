import { probeSamplerGLSL, exportProbeEquirectHDR } from './probes.js';

const slots = (mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]);
const include = (name) => '#include <' + name + '>';
const VARYING = 'varying vec3 vRoomReflectionWorld;';
const installed = new WeakMap();

// Matching project_vertex, including instancing, batching and deformation.
const WORLD_VERTEX = /* glsl */ `
  vec4 roomWorld = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    roomWorld = batchingMatrix * roomWorld;
  #endif
  #ifdef USE_INSTANCING
    roomWorld = instanceMatrix * roomWorld;
  #endif
  vRoomReflectionWorld = (modelMatrix * roomWorld).xyz;
`;

const ROOM_RADIANCE = /* glsl */ `
  uniform sampler2D uRoomProbe;
  uniform vec3 uRoomMin, uRoomMax, uRoomAnchor;
  uniform mat4 uWorldToRoom, uRoomToWorld;
  uniform float uRoomHasProbe, uRoomSpec, uRoomProbeGain;

  // Correct the specular ray against all six FINITE boundaries. Box and
  // anchor are local to the GLB root, while the capture is world-aligned.
  vec3 roomRadiance(vec3 V, vec3 N, float rough) {
    if (uRoomHasProbe < 0.5) return vec3(0.0);
    vec3 r = inverseTransformDirection(normalize(mix(reflect(-V, N), N, rough * rough)), viewMatrix);
    vec3 o = clamp((uWorldToRoom * vec4(vRoomReflectionWorld, 1.0)).xyz, uRoomMin, uRoomMax);
    vec3 d = mat3(uWorldToRoom) * r;
    vec3 positive = step(vec3(0.0), d);
    vec3 safe = mix(vec3(-1.0), vec3(1.0), positive) * max(abs(d), vec3(1e-6));
    vec3 t = (mix(uRoomMin, uRoomMax, positive) - o) / safe;
    vec3 p = o + d * max(0.0, min(t.x, min(t.y, t.z)));
    vec3 corrected = mat3(uRoomToWorld) * (p - uRoomAnchor);
    vec3 direction = length(corrected) > 1e-6 ? normalize(corrected) : r;
    // A broad lobe is not a single box hit; blend back to the angular axis.
    direction = mix(direction, r, smoothstep(0.38, 0.92, rough));
    return uRoomProbeGain * room_textureCubeUV(uRoomProbe, direction, rough).rgb;
  }
`;

const PLANE_FRAGMENT = /* glsl */ `
  uniform sampler2D uRoomMirror;
  uniform mat4 uRoomProject;
  uniform float uRoomHasMirror, uRoomFootprintPx;
  uniform vec2 uRoomRTSize;
  vec3 roomPlaneRadiance(float rough, vec3 fallback) {
    if (uRoomHasMirror < 0.5) return fallback;
    vec4 h = uRoomProject * vec4(vRoomReflectionWorld, 1.0);
    vec2 uv = h.xy / h.w * 0.5 + 0.5;
    vec2 pixel = max(abs(dFdx(uv)), abs(dFdy(uv))) * uRoomRTSize;
    // Convert microfacet alpha to a cone in this off-axis frustum. Include
    // the main-view pixel footprint too, so distant displays do not alias.
    float cone = max(1.0, rough * rough * uRoomFootprintPx);
    float lod = log2(max(cone, max(pixel.x, pixel.y)));
    vec2 s = 0.29 * cone / uRoomRTSize;
    vec3 c = 0.40 * textureLod(uRoomMirror, uv, lod).rgb;
    c += 0.15 * (textureLod(uRoomMirror, uv+s, lod).rgb + textureLod(uRoomMirror, uv-s, lod).rgb
               + textureLod(uRoomMirror, uv+vec2(s.x,-s.y), lod).rgb + textureLod(uRoomMirror, uv+vec2(-s.x,s.y), lod).rgb);
    return mix(c, fallback, smoothstep(0.46, 0.82, rough));
  }
`;

// Derive the actual rectangular front from its selected DRAW GROUP, never from
// the mesh bounding box: on the original wall batch that box includes the case.
function panelQuad(T, node, slot) {
  const geo = node.geometry, p = geo?.attributes.position, idx = geo?.index;
  if (!p) return null;
  const count = idx?.count ?? p.count;
  const groups = Array.isArray(node.material) ? geo.groups.filter((g) => g.materialIndex === slot) : [{ start: 0, count }];
  const pts = [], n = new T.Vector3(), t = new T.Vector3();
  for (const g of groups) {
    const stop = Math.min(count, g.start + g.count);
    for (let i = g.start; i + 2 < stop; i += 3) {
      const tri = [0, 1, 2].map((k) => new T.Vector3().fromBufferAttribute(p, idx ? idx.getX(i + k) : i + k));
      if (n.lengthSq() < 1e-14) n.subVectors(tri[1], tri[0]).cross(t.subVectors(tri[2], tri[0]));
      pts.push(...tri);
    }
  }
  if (!pts.length || n.lengthSq() < 1e-14) return null;
  n.normalize();
  const y = Math.abs(n.y) < 0.92 ? new T.Vector3(0, 1, 0) : new T.Vector3(0, 0, 1);
  const x = new T.Vector3().crossVectors(y, n).normalize();
  y.crossVectors(n, x).normalize();
  const c = n.dot(pts[0]);
  let l = Infinity, r = -Infinity, b = Infinity, u = -Infinity;
  for (const pt of pts) {
    if (Math.abs(pt.dot(n) - c) > 0.0008) return null;
    const a = pt.dot(x), h = pt.dot(y);
    l = Math.min(l, a); r = Math.max(r, a); b = Math.min(b, h); u = Math.max(u, h);
  }
  if (r - l < 1e-5 || u - b < 1e-5) return null;
  const corners = [[l, b], [r, b], [r, u], [l, u]].map(([a, h]) =>
    n.clone().multiplyScalar(c).addScaledVector(x, a).addScaledVector(y, h)
  );
  return { node, slot, material: slots(node)[slot], corners, aspect: (r - l) / (u - b) };
}

/**
 * Box-projected half-float CubeUV environment probe + off-axis planar reflection
 * for reflective flat displays/glass. Generic across any interior room.
 */
export async function installRoomReflections(T, scene, asset, renderer, options = {}) {
  if (!renderer?.isWebGLRenderer || !scene?.isScene || !asset?.isObject3D) {
    throw new TypeError('Room reflections need a Three.js WebGLRenderer, Scene and Object3D.');
  }
  const existing = installed.get(asset);
  if (existing) {
    if (existing.renderer !== renderer || existing.scene !== scene) {
      throw new Error('Dispose the previous reflection rig before moving this asset to another renderer or scene.');
    }
    return existing.api;
  }
  const vector = (a) => (a?.isVector3 ? a.clone() : new T.Vector3(...a));
  const probeSize = 2 ** Math.floor(Math.log2(Math.min(256, Math.max(64, options.probeSize ?? 128))));
  const cacheLimit = Math.max(1, Math.min(4, options.cacheLimit ?? 3));
  const planeWidth = Math.max(128, Math.min(1024, Math.round(options.planarWidth ?? 512)));
  const picked = options.isPanel ?? ((m) => m?.userData?.roomFinish?.planar === 'front-display');
  const state = { reflections: true, daylight: true, ceiling: true, shadows: true, cutaway: false, surface: 'original' };
  const cache = new Map(), hooks = new Map(), neutralSurfaces = new Set();
  let panel = null, sentinel = null;
  asset.traverse((o) => {
    if (!o.isMesh) return;
    slots(o).forEach((m, i) => {
      if (!sentinel && m?.isMeshStandardMaterial) sentinel = { node: o, slot: i, material: m };
      if (!panel && m?.isMeshStandardMaterial && picked(m, o, i)) panel = panelQuad(T, o, i);
    });
  });
  const planeHeight = Math.max(64, Math.min(1024, Math.round(planeWidth / (panel?.aspect ?? 1.78))));
  const uniform = (value) => ({ value });
  const u = {
    uRoomMin: uniform(vector(options.bounds?.min ?? [-3.405, 0, -3.42])),
    uRoomMax: uniform(vector(options.bounds?.max ?? [3.43, 2.805, 3.405])),
    uRoomAnchor: uniform(vector(options.probePosition ?? [0, 1.55, 0.025])),
    uWorldToRoom: uniform(new T.Matrix4()),
    uRoomToWorld: uniform(new T.Matrix4()),
    uRoomProbe: uniform(null),
    uRoomHasProbe: uniform(0),
    uRoomSpec: uniform(1),
    uRoomProbeGain: uniform(options.probeGain ?? 1),
    uRoomMirror: uniform(null),
    uRoomHasMirror: uniform(0),
    uRoomProject: uniform(new T.Matrix4()),
    uRoomFootprintPx: uniform(1),
    uRoomRTSize: uniform(new T.Vector2(planeWidth, planeHeight)),
  };
  const body = probeSamplerGLSL(T, probeSize) + '\n' + ROOM_RADIANCE;
  function patch(m) {
    if (!m?.isMeshStandardMaterial || hooks.has(m)) return;
    const old = m.onBeforeCompile, oldKey = m.customProgramCacheKey;
    const defaultKey = oldKey === T.Material.prototype.customProgramCacheKey;
    const mirror = m === panel?.material;
    const shaderKey = ':room-radiance-r180.3:' + probeSize + ':' + Number(mirror);
    const key = function () {
      return (defaultKey ? old.toString() : oldKey.call(this)) + shaderKey;
    };
    const hook = function (shader, r) {
      old.call(this, shader, r);
      Object.assign(shader.uniforms, u);
      shader.vertexShader = VARYING + '\n' + shader.vertexShader.replace(include('worldpos_vertex'), include('worldpos_vertex') + '\n' + WORLD_VERTEX);
      shader.fragmentShader = VARYING + '\n' + shader.fragmentShader
        .replace(include('common'), include('common') + '\n' + body + '\n' + (mirror ? PLANE_FRAGMENT : ''))
        .replace(include('lights_fragment_end'), [
          'radiance=roomRadiance(geometryViewDir,geometryNormal,material.roughness);',
          ...(mirror ? ['radiance=roomPlaneRadiance(material.roughness,radiance);'] : []),
          '#ifdef USE_CLEARCOAT',
          'clearcoatRadiance=roomRadiance(geometryViewDir,geometryClearcoatNormal,material.clearcoatRoughness);',
          ...(mirror ? ['clearcoatRadiance=roomPlaneRadiance(material.clearcoatRoughness,clearcoatRadiance);'] : []),
          '#endif',
          include('lights_fragment_end'),
          'reflectedLight.indirectSpecular*=uRoomSpec;',
          'float roomDirect=uRoomSpec' + (mirror ? '*(1.-uRoomHasMirror)' : '') + ';',
          'reflectedLight.directSpecular*=roomDirect;',
          '#ifdef USE_CLEARCOAT',
          'clearcoatSpecularDirect*=roomDirect; clearcoatSpecularIndirect*=uRoomSpec;',
          '#endif',
          '#ifdef USE_SHEEN',
          'sheenSpecularDirect*=roomDirect; sheenSpecularIndirect*=uRoomSpec;',
          '#endif',
        ].join('\n'));
    };
    hooks.set(m, { old, oldKey, hook, key });
    m.onBeforeCompile = hook;
    m.customProgramCacheKey = key;
    m.needsUpdate = true;
  }
  const bind = () => asset.traverse((o) => { if (o.isMesh) slots(o).forEach(patch); });
  bind();

  const mirrorCamera = new T.PerspectiveCamera(), frustum = new T.Frustum(), vp = new T.Matrix4();
  const corners = [0, 1, 2, 3].map(() => new T.Vector3()), normal = new T.Vector3(), up = new T.Vector3(), right = new T.Vector3();
  const center = new T.Vector3(), eye = new T.Vector3(), tmp = new T.Vector3(), probeWorld = new T.Vector3(), sphere = new T.Sphere();
  const lastRoot = new T.Matrix4();
  let generator, cube, cubeCamera, rt, currentKey = null, active = null, busy = false, disposed = false;
  const counts = { probeCaptures: 0, planarCaptures: 0, cacheReuses: 0 };
  const info = { pass: 'not rendered', lastMirrorEye: null };

  const invalidate = () => {
    for (const target of cache.values()) target.dispose();
    cache.clear();
    active = null;
    currentKey = null;
    u.uRoomProbe.value = null;
    u.uRoomHasProbe.value = 0;
    u.uRoomHasMirror.value = 0;
  };
  renderer.domElement?.addEventListener('webglcontextrestored', invalidate);

  function selectProbe() {
    const key = [state.daylight, state.ceiling, state.shadows].join('/');
    if (currentKey === key && active) return;
    if (cache.has(key)) {
      active = cache.get(key);
      cache.delete(key);
      cache.set(key, active);
      counts.cacheReuses++;
    } else {
      u.uRoomHasProbe.value = 0;
      u.uRoomHasMirror.value = 0;
      u.uRoomProbe.value = null;
      generator ??= new T.PMREMGenerator(renderer);
      const span = u.uRoomMin.value.distanceTo(u.uRoomMax.value) * asset.matrixWorld.getMaxScaleOnAxis();
      if (!cube) {
        cube = new T.WebGLCubeRenderTarget(probeSize, {
          type: T.HalfFloatType,
          colorSpace: T.LinearSRGBColorSpace,
          generateMipmaps: false,
          minFilter: T.LinearFilter,
          magFilter: T.LinearFilter,
        });
        cubeCamera = new T.CubeCamera(0.01, 32, cube);
      }
      for (const c of cubeCamera.children) {
        c.near = Math.max(0.001, span * 0.001);
        c.far = Math.max(1, span * 3);
        c.updateProjectionMatrix();
      }
      cubeCamera.position.copy(probeWorld);
      cubeCamera.update(renderer, scene);
      let reuse = null;
      if (cache.size >= cacheLimit) {
        const k = cache.keys().next().value;
        reuse = cache.get(k);
        cache.delete(k);
      }
      active = generator.fromCubemap(cube.texture, reuse);
      active.texture.name = '教室实几何 / ' + key + ' / GGX HDR';
      cache.set(key, active);
      counts.probeCaptures++;
    }
    currentKey = key;
    u.uRoomProbe.value = active.texture;
    u.uRoomHasProbe.value = 1;
  }

  function renderPlane(camera) {
    u.uRoomHasMirror.value = 0;
    if (!panel || !camera.isPerspectiveCamera) return 'room probe only';
    if (slots(panel.node)[panel.slot] !== panel.material || !camera.layers.test(panel.node.layers)) return 'inspection material/layer';
    for (let p = panel.node; p; p = p.parent) if (!p.visible) return 'hidden display';
    panel.node.updateWorldMatrix(true, false);
    corners.forEach((q, i) => q.copy(panel.corners[i]).applyMatrix4(panel.node.matrixWorld));
    right.subVectors(corners[1], corners[0]);
    up.subVectors(corners[3], corners[0]);
    normal.crossVectors(right, up).normalize();
    up.normalize();
    center.copy(corners[0]).lerp(corners[2], 0.5);
    eye.setFromMatrixPosition(camera.matrixWorld);
    const dist = tmp.subVectors(eye, center).dot(normal);
    if (dist <= 0.001) return 'eye behind display';
    sphere.center.copy(center);
    sphere.radius = Math.max(...corners.map((p) => p.distanceTo(center)));
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    if (!frustum.intersectsSphere(sphere)) return 'display outside view';
    if (!rt) {
      rt = new T.WebGLRenderTarget(planeWidth, planeHeight, {
        type: T.HalfFloatType,
        colorSpace: T.LinearSRGBColorSpace,
        minFilter: T.LinearMipmapLinearFilter,
        magFilter: T.LinearFilter,
        generateMipmaps: true,
        depthBuffer: true,
        stencilBuffer: false,
      });
      rt.texture.name = '关闭显示屏 / 实时线性镜像相机';
    }
    mirrorCamera.position.copy(eye).addScaledVector(normal, -2 * dist);
    mirrorCamera.up.copy(up);
    mirrorCamera.lookAt(tmp.copy(mirrorCamera.position).add(normal));
    mirrorCamera.updateMatrixWorld();
    mirrorCamera.layers.mask = camera.layers.mask;
    let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity;
    corners.forEach((p) => {
      tmp.copy(p).applyMatrix4(mirrorCamera.matrixWorldInverse);
      l = Math.min(l, tmp.x); r = Math.max(r, tmp.x); b = Math.min(b, tmp.y); t = Math.max(t, tmp.y);
    });
    const pad = 0.14, w = r - l, h = t - b;
    l -= pad * w; r += pad * w; b -= pad * h; t += pad * h;
    const near = dist + Math.max(0.00015, w * 0.00025), k = near / dist, far = Math.max(near + 30, camera.far);
    mirrorCamera.near = near;
    mirrorCamera.far = far;
    mirrorCamera.projectionMatrix.makePerspective(l * k, r * k, t * k, b * k, near, far, camera.coordinateSystem, camera.reversedDepth);
    mirrorCamera.projectionMatrixInverse.copy(mirrorCamera.projectionMatrix).invert();
    u.uRoomProject.value.multiplyMatrices(mirrorCamera.projectionMatrix, mirrorCamera.matrixWorldInverse);
    const bounce = u.uRoomMin.value.distanceTo(u.uRoomMax.value) * 0.42 * asset.matrixWorld.getMaxScaleOnAxis();
    u.uRoomFootprintPx.value = (planeWidth / (r - l)) * dist * bounce / (dist + bounce);
    const old = panel.material.visible;
    u.uRoomMirror.value = null;
    panel.material.visible = false;
    try {
      renderer.setRenderTarget(rt);
      renderer.state.buffers.depth.setMask(true);
      renderer.clear();
      renderer.render(scene, mirrorCamera);
    } finally {
      panel.material.visible = old;
    }
    u.uRoomMirror.value = rt.texture;
    u.uRoomHasMirror.value = 1;
    counts.planarCaptures++;
    info.lastMirrorEye = mirrorCamera.position.toArray();
    return 'planar + room probe';
  }

  function beforeRender(camera, surface = state.surface) {
    if (disposed || busy || !camera?.isCamera) return false;
    const variant = surface?.surface ?? surface;
    const orig = !sentinel || slots(sentinel.node)[sentinel.slot] === sentinel.material;
    if (!orig || variant !== 'original') {
      const tag = variant !== 'original' ? variant : 'material replacement';
      if (!neutralSurfaces.has(tag)) { bind(); neutralSurfaces.add(tag); }
    }
    const skip = !orig || variant !== 'original' || scene.overrideMaterial
      ? 'diagnostic material'
      : state.cutaway || renderer.clippingPlanes?.length
        ? 'section'
        : !state.reflections
          ? 'reflections off'
          : null;
    u.uRoomSpec.value = skip ? 0 : 1;
    if (skip) {
      u.uRoomHasMirror.value = 0;
      u.uRoomHasProbe.value = 0;
      info.pass = skip;
      return false;
    }
    busy = true;
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const xr = renderer.xr.enabled, auto = renderer.shadowMap.autoUpdate, needs = renderer.shadowMap.needsUpdate;
    const clear = renderer.autoClear, tone = renderer.toneMapping, background = scene.background, transmission = renderer.transmissionResolutionScale;
    try {
      asset.updateWorldMatrix(true, false);
      camera.updateWorldMatrix(true, false);
      if (!lastRoot.equals(asset.matrixWorld)) { invalidate(); lastRoot.copy(asset.matrixWorld); }
      u.uRoomToWorld.value.copy(asset.matrixWorld);
      u.uWorldToRoom.value.copy(asset.matrixWorld).invert();
      probeWorld.copy(u.uRoomAnchor.value).applyMatrix4(asset.matrixWorld);
      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.autoClear = true;
      renderer.toneMapping = T.NoToneMapping;
      renderer.transmissionResolutionScale = Math.min(transmission, 0.5);
      selectProbe();
      u.uRoomHasProbe.value = 1;
      info.pass = renderPlane(camera);
      return true;
    } finally {
      renderer.setRenderTarget(target, face, mip);
      renderer.xr.enabled = xr;
      renderer.shadowMap.autoUpdate = auto;
      renderer.shadowMap.needsUpdate = needs;
      renderer.autoClear = clear;
      renderer.toneMapping = tone;
      renderer.transmissionResolutionScale = transmission;
      scene.background = background;
      busy = false;
    }
  }

  function setState(patchObj = {}) {
    for (const k of Object.keys(state)) if (patchObj[k] !== undefined) state[k] = patchObj[k];
  }

  function diagnostics() {
    return {
      ...counts,
      ...info,
      probeSize,
      cacheEntries: cache.size,
      sourceKey: currentKey,
      probeWorld: probeWorld.toArray(),
      diffuseFromRoomProbe: 0,
      probeGain: u.uRoomProbeGain.value,
      planar: panel
        ? {
            object: panel.node.name,
            slot: panel.slot,
            roughness: panel.material.roughness,
            corners: panel.corners.map((x) => x.clone().applyMatrix4(panel.node.matrixWorld).toArray()),
            texture: [planeWidth, planeHeight],
            near: mirrorCamera.near,
          }
        : null,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    installed.delete(asset);
    renderer.domElement?.removeEventListener('webglcontextrestored', invalidate);
    invalidate();
    rt?.dispose();
    cube?.dispose();
    generator?.dispose();
    for (const [m, rec] of hooks) {
      if (m.onBeforeCompile === rec.hook) m.onBeforeCompile = rec.old;
      if (m.customProgramCacheKey === rec.key) m.customProgramCacheKey = rec.oldKey;
      m.needsUpdate = true;
    }
    hooks.clear();
  }

  const api = {
    beforeRender,
    setState,
    invalidate,
    dispose,
    getDiagnostics: diagnostics,
    getProbeTexture: () => active?.texture ?? null,
    exportProbeHDR: (width = 512) => {
      if (!active || disposed || busy || currentKey !== [state.daylight, state.ceiling, state.shadows].join('/')) {
        throw new Error('Render the wanted source state in original material mode before exporting its room HDR.');
      }
      if (!Number.isFinite(width)) throw new RangeError('HDR width must be finite.');
      return exportProbeEquirectHDR(T, renderer, active.texture, probeSize, width);
    },
  };
  installed.set(asset, { scene, renderer, api });
  return api;
}
