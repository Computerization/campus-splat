import * as THREE from 'three';

/**
 * Shared material and procedural/image texture helpers used across campus zones.
 */
export function createMaterialFactory(textures, onAssetLoaded = () => {}) {
  function canvasMap(w, h, paint) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    paint(c.getContext('2d'), w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function imageMap(id) {
    const url = textures[id];
    if (!url) throw new Error(`Missing texture asset "${id}"`);
    const tex = new THREE.TextureLoader().load(url, onAssetLoaded);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function material(name, color, options = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.83, ...options });
    m.name = name;
    return m;
  }

  function mapMaterial(name, map, options = {}) {
    return material(name, 0xffffff, { map, ...options });
  }

  function textMap(w, h, paint) {
    return mapMaterial('Painted lettering', canvasMap(w, h, paint), {
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  return { canvasMap, imageMap, material, mapMaterial, textMap };
}
