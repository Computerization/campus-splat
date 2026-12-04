/**
 * Data-driven wall-receiver UV1 contact shadow injector (`src/engine/lighting/wall-contact.js`).
 *
 * Injects baked wall-fixture near-field AO (R) and split-source visibility (G/B) onto
 * interior wall receiver meshes. All bake textures and room bounds are passed via `config`
 * so zero scene assets are hardcoded inside `src/engine/lighting/`.
 */
const sideIndex = { zn: 0, xp: 1, zp: 2, xn: 3 };
const limit = (v, a, b) => Math.max(a, Math.min(b, v));

const DEFAULT_WALL_RECEIVER_RE = /暖灰乳胶漆|下墙 . 砂杏|水平腰线|褐色踢脚|木口与企口/;

export async function applyWallContact(T, asset, renderer, config) {
  const {
    mapURL,
    atlas,
    wallGroupMatch = '内墙与实际开洞',
    materialMatcher = DEFAULT_WALL_RECEIVER_RE,
    bounds = { minX: -3.405, maxX: 3.43, minZ: -3.42, maxZ: 3.405 },
  } = config;

  const map = await new T.TextureLoader().loadAsync(mapURL);
  map.name = '附壁阴影 / 近场半球与分光源可见度';
  map.colorSpace = T.NoColorSpace;
  map.channel = 1;
  map.anisotropy = Math.min(6, renderer?.capabilities?.getMaxAnisotropy?.() || 1);

  const installed = new Set();
  const TW = atlas.width + atlas.pad * 2;
  const TH = atlas.height + atlas.pad * 2;
  const spanX = bounds.maxX - bounds.minX;
  const spanZ = bounds.maxZ - bounds.minZ;
  let receivers = 0;

  asset.traverse((o) => {
    if (!o.isMesh || !o.parent?.name?.includes(wallGroupMatch)) return;
    const side = Object.keys(sideIndex).find((k) => o.parent.name.endsWith(k));
    if (!side) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const relevant = mats.filter((m) => {
      const n = m.userData?.roomFinish?.sourceMaterial || m.name;
      return materialMatcher.test(n);
    });
    if (!relevant.length) return;

    const p = o.geometry.getAttribute('position');
    const i = sideIndex[side];
    const col = i % 2;
    const row = Math.floor(i / 2);
    const uv = new Float32Array(p.count * 2);
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j);
      const y = p.getY(j);
      const z = p.getZ(j);
      const u = [
        (x - bounds.minX) / spanX,
        (z - bounds.minZ) / spanZ,
        (bounds.maxX - x) / spanX,
        (bounds.maxZ - z) / spanZ,
      ][i];
      uv[j * 2] = (col * TW + atlas.pad + limit(u, 0, 1) * atlas.width) / (2 * TW);
      uv[j * 2 + 1] = 1 - (row * TH + atlas.pad + (1 - limit(y / atlas.heightRange, 0, 1)) * atlas.height) / (2 * TH);
    }
    o.geometry.setAttribute('uv1', new T.BufferAttribute(uv, 2));
    for (const m of relevant) {
      if (m.userData.roomWallContact && m.aoMap) continue;
      m.aoMap = map;
      m.aoMapIntensity = 1;
      m.userData.roomWallContact = {
        revision: 3,
        description: 'Nearby wall attachments / ray-traced solid mesh profiles; default red-channel occlusion is portable.',
        uv: 1,
      };
      m.needsUpdate = true;
      installed.add(m);
    }
    receivers++;
  });

  if (!receivers) throw new Error('Missing actual wall receivers for contact bake');

  return {
    setState(s) {
      for (const m of installed) m.aoMapIntensity = s.shadows ? 1 : 0;
    },
    details: { receiverMeshes: receivers, materialCount: installed.size, ...atlas },
    dispose: () => map.dispose(),
  };
}
