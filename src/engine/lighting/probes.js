/** Local, half-float CubeUV probes for Three r180. Everything is off-tree.
 * No photo/panorama is an input. A material's normal scene.environment, if
 * present, is reserved for its low-frequency diffuse irradiance. */

// Use THREE's own roughness->GGX mip relationship. The seed and the room atlas
// can have different dimensions; an independently namespaced sampler is crucial.
export function probeSamplerGLSL(T, size) {
  const src = T.ShaderChunk.cube_uv_reflection_fragment;
  const end = src.lastIndexOf('#endif');
  return src.slice(src.indexOf('#ifdef ENVMAP_TYPE_CUBE_UV') + '#ifdef ENVMAP_TYPE_CUBE_UV'.length, end)
    .replace(/\b(cubeUV_\w+|getFace|getUV|bilinearCubeUV|roughnessToMip|textureCubeUV)\b/g, 'room_$1')
    .replace(/\bCUBEUV_MAX_MIP\b/g, Math.log2(size).toFixed(1))
    .replace(/\bCUBEUV_TEXEL_WIDTH\b/g, (1 / (3 * Math.max(size, 16 * 7))).toPrecision(12))
    .replace(/\bCUBEUV_TEXEL_HEIGHT\b/g, (1 / (4 * size)).toPrecision(12));
}

/** Radiance RGBE in scanline RLE (literal packets), +X, rows ordered north to
 * south. Accepted by RGBELoader/Blender, unlike saving Three's packed CubeUV
 * layout as though it were an equirectangular photograph. */
function rgbeFile(bytes, w, h) {
  const head = new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ' + h + ' +X ' + w + '\n');
  const out = new Uint8Array(head.length + h * (4 + 4 * (w + Math.ceil(w / 128))));
  out.set(head);
  let i = head.length;
  for (let y = h - 1; y >= 0; y--) {
    out.set([2, 2, w >> 8, w & 255], i);
    i += 4;
    for (let c = 0; c < 4; c++) {
      for (let x = 0; x < w;) {
        const len = Math.min(128, w - x);
        out[i++] = len;
        for (let n = 0; n < len; n++, x++) out[i++] = bytes[(y * w + x) * 4 + c];
      }
    }
  }
  return new Blob([out], { type: 'application/octet-stream' });
}

/** Export the last actual room capture, not the seed. Use only on explicit
 * export; transient LDR target stores integer RGBE bytes, NOT clamped light. */
export function exportProbeEquirectHDR(T, renderer, texture, probeSize, width = 512) {
  const w = Math.max(16, Math.min(2048, Math.round(width / 2) * 2));
  const h = w / 2;
  const geo = new T.PlaneGeometry(2, 2);
  const mat = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: T.NoBlending,
    uniforms: { roomTex: { value: texture } },
    vertexShader: 'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: probeSamplerGLSL(T, probeSize) +
      'uniform sampler2D roomTex; varying vec2 st; void main(){' +
      'float lon=(st.x-.5)*6.28318530718,lat=(st.y-.5)*3.14159265359;' +
      'vec3 dir=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));' +
      'vec3 rgb=max(room_bilinearCubeUV(roomTex,dir,' + Math.log2(probeSize).toFixed(1) + '),vec3(0.));' +
      'float m=max(rgb.r,max(rgb.g,rgb.b)); if(m<1e-30){gl_FragColor=vec4(0.);return;}' +
      'float e=floor(log2(m))+1.; gl_FragColor=vec4(min(vec3(255.),floor(rgb*exp2(8.-e))),e+128.)/255.; }',
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  const rt = new T.WebGLRenderTarget(w, h, { depthBuffer: false, type: T.UnsignedByteType, colorSpace: T.NoColorSpace });
  const prev = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace();
  const mip = renderer.getActiveMipmapLevel();
  const xr = renderer.xr.enabled;
  try {
    renderer.xr.enabled = false;
    renderer.setRenderTarget(rt);
    renderer.render(mesh, new T.OrthographicCamera());
    const pixels = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, pixels);
    return rgbeFile(pixels, w, h);
  } finally {
    renderer.setRenderTarget(prev, face, mip);
    renderer.xr.enabled = xr;
    rt.dispose();
    mat.dispose();
    geo.dispose();
  }
}
