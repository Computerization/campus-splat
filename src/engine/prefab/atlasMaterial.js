/**
 * Per-instance texture atlas UV remapping for THREE.InstancedMesh (Three.js r180+).
 *
 * Allows a single shared BufferGeometry + single MeshStandardMaterial to sample
 * distinct sub-rectangles (`aUvRect = vec4(u0, v0, su, sv)`) of a shared atlas
 * texture per instance in 1 WebGL draw call.
 */

export const ATLAS_UV_ATTR = 'aUvRect';

/**
 * Generic uniform-grid texture atlas UV rect helper.
 * Maps canonical `[0, 1] x [0, 1]` local UVs to `[u0, v0, su, sv]` for tile `tileId`.
 *
 * @param {number} tileId - Zero-based tile index in row-major order.
 * @param {object} spec - Atlas layout specification:
 *   `{ cols, rows, texW?, texH?, cellW?, cellH?, padX?, padY?, innerW?, innerH?, flipV? }`
 * @returns {[number, number, number, number]} `[u0, v0, su, sv]`
 */
export function gridAtlasUvRect(tileId, spec) {
  const {
    cols,
    rows,
    texW = cols,
    texH = rows,
    cellW = texW / cols,
    cellH = texH / rows,
    padX = 0,
    padY = 0,
    innerW = cellW - 2 * padX,
    innerH = cellH - 2 * padY,
    flipV = true,
  } = spec;

  const total = cols * rows;
  const id = ((tileId % total) + total) % total;
  const col = id % cols;
  const row = Math.floor(id / cols);

  const u0 = (col * cellW + padX) / texW;
  const su = innerW / texW;
  const v0 = flipV
    ? 1.0 - (row * cellH + padY) / texH
    : (row * cellH + padY) / texH;
  const sv = flipV ? -innerH / texH : innerH / texH;
  return [u0, v0, su, sv];
}

/**
 * Pure CPU equivalent of the GPU shader transform for verification & tests.
 */
export function evaluateAtlasUv(uNorm, vNorm, uvRect) {
  return [
    uvRect[0] + uNorm * uvRect[2],
    uvRect[1] + vNorm * uvRect[3],
  ];
}

/**
 * Patches a MeshStandardMaterial / MeshPhysicalMaterial via `onBeforeCompile`
 * so instanced meshes carrying an `aUvRect` InstancedBufferAttribute remap
 * `vMapUv` per instance without cloning geometry or materials.
 */
export function enableInstancedAtlasUv(material) {
  if (material.userData.__instancedAtlasUvPatched) return material;
  material.userData.__instancedAtlasUvPatched = true;
  material.userData.atlasUvAttribute = ATLAS_UV_ATTR;

  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <uv_pars_vertex>',
        `#include <uv_pars_vertex>
#ifdef USE_INSTANCING
  attribute vec4 ${ATLAS_UV_ATTR};
#endif`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
#if defined( USE_MAP ) && defined( USE_INSTANCING )
  vMapUv = ( mapTransform * vec3( ${ATLAS_UV_ATTR}.xy + MAP_UV * ${ATLAS_UV_ATTR}.zw, 1.0 ) ).xy;
#endif`
      );
  };

  material.customProgramCacheKey = () => 'campus-instanced-atlas-uv-v1';
  material.needsUpdate = true;
  return material;
}
