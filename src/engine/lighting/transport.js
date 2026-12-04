/**
 * Data-driven finite-area direct visibility and 3D diffuse bounce/proximity transport
 * (`src/engine/lighting/transport.js`).
 *
 * Accepts `{ layout, descriptor, atlasURL, volume, proximity, proximityBounds? }` via `config`
 * so zero room-specific assets are imported inside `src/engine/lighting/`.
 */

const tag = '#include <lights_fragment_begin>';
const keyDir = 'rectAreaLight = rectAreaLights[ i ];';

function buildTransportParameters(layout, descriptor, volume, proximity, proximityBounds) {
  const COUNT = layout.sources.length;
  const pMin = proximityBounds?.min ?? [-3.405, 0.005, -3.42];
  const pSpan = proximityBounds?.span ?? [6.835, 2.795, 6.825];
  const vSpan = volume.max.map((v, i) => (v - volume.min[i]).toFixed(4));

  return `
varying vec3 vFieldPosition;
uniform highp sampler3D roomProximity;uniform highp sampler3D roomBounceCube;uniform sampler2D roomShadowAngular;uniform vec4 roomEmitters[${COUNT}];uniform vec2 roomExtents[${COUNT}];uniform vec3 roomSwitches;uniform mat4 roomFieldFromWorld;
float finiteAreaVisibility(int index,vec3 p,vec3 surfaceNormal){
 if(roomSwitches.z<.001)return 1.;
 vec4 e=roomEmitters[index];vec2 sz=roomExtents[index];bool upper=abs(e.w)<.5;
 vec3 nu=upper?vec3(1,0,0):vec3(0,0,1),nv=upper?vec3(0,0,1):vec3(0,1,0),nn=upper?vec3(0,-1,0):vec3(e.w,0,0);
 vec3 d0=p-e.xyz;float dist0=length(d0),normalL=dot(nn,d0);
 if(normalL<=.001 || dot(surfaceNormal,d0)>.012 || dist0<.032)return 1.;
 float value=0.;
 for(int s=0;s<4;s++){
  float fs=float(s);vec2 sign2=vec2(mod(fs,2.)*2.-1.,floor(fs*.5)*2.-1.);
  vec2 pos=(sz*sign2)*.288675135;vec3 dir=d0-nu*pos.x-nv*pos.y;float dist=length(dir);
  vec2 uv=vec2(dot(dir,nu),dot(dir,nv))/(dist+normalL)*.5+.5;
  uv=clamp(uv,vec2(.5/${descriptor.tile}.),vec2(1.-.5/${descriptor.tile}.));float k=float(index*4+s);
  vec2 st=(vec2(mod(k,${descriptor.cols}.),${descriptor.rows - 1}.-floor(k/${descriptor.cols}.))+uv)/vec2(${descriptor.cols}.,${descriptor.rows}.);
  vec3 dep=texture2D(roomShadowAngular,st).rgb;float mu=${descriptor.far}*dot(dep.rg,vec2(65280./65535.,255./65535.)),sd=dep.b*dep.b*${descriptor.stdevMax}.;
  float slope=1.-abs(dot(surfaceNormal,dir/max(.01,dist)));float bias=.011+(.0031+.010*slope*slope)*dist;
  float delta=max(0.,dist-mu-bias);float sigma2=max(sd*sd,.000032);float cheby=sigma2/(delta*delta+sigma2);value+=smoothstep(.085,.965,cheby);
 }
 return mix(1.,value*.25,roomSwitches.z);
}
vec3 bounceLobe(vec3 q,vec3 n,int groupID){
 vec3 i=vec3(n.x>=0.?0.:1.,n.y>=0.?2.:3.,n.z>=0.?4.:5.)+float(groupID)*6.;
 float rz=${volume.nz}.,z=q.z*rz;vec3 wt=n*n;vec3 h=vec3(q.xy,(z+i.x*rz)/(12.*rz));vec3 c=wt.x*texture(roomBounceCube,h).rgb;
 h.z=(z+i.y*rz)/(12.*rz);c+=wt.y*texture(roomBounceCube,h).rgb;h.z=(z+i.z*rz)/(12.*rz);c+=wt.z*texture(roomBounceCube,h).rgb;return c*${volume.range};
}
float roomMediumAccess(vec3 p,vec3 n){
 vec3 dim=vec3(${proximity.nx}.,${proximity.ny}.,${proximity.nz}.),q=clamp((p+n*.095-vec3(${pMin.join(',')}))/vec3(${pSpan.join(',')}),0.,1.);
 q=(q*(dim-1.)+.5)/dim;vec3 i=vec3(n.x>=0.?0.:1.,n.y>=0.?2.:3.,n.z>=0.?4.:5.);
 vec3 w=n*n;float o=w.x*texture(roomProximity,vec3(q.xy,(q.z+i.x)/6.)).r+w.y*texture(roomProximity,vec3(q.xy,(q.z+i.y)/6.)).r+w.z*texture(roomProximity,vec3(q.xy,(q.z+i.z)/6.)).r;
 return 1.-roomSwitches.z*clamp(.80*(o-.055),0.,.65);
}
vec3 measuredReturn(vec3 p,vec3 n){
 vec3 dim=vec3(${volume.nx}.,${volume.ny}.,${volume.nz}.);
 vec3 q=clamp((p-vec3(${volume.min.join(',')}))/vec3(${vSpan.join(',')}),0.,1.);q=(q*(dim-1.)+.5)/dim;
 float day=.46*roomSwitches.x,led=.54*roomSwitches.y;return (day*bounceLobe(q,n,1)+led*bounceLobe(q,n,0))/max(.000001,day+led);
}
`;
}

export async function installSurfaceTransport(T, asset, renderer, config) {
  const { layout, descriptor, atlasURL, volume, proximity, proximityBounds, floorSelector = /耐磨地坪|连续斑点面/ } = config;
  const parameters = buildTransportParameters(layout, descriptor, volume, proximity, proximityBounds);

  const tex = await new T.TextureLoader().loadAsync(atlasURL);
  tex.name = '面光四点积分 / 全半球遮挡深度';
  tex.colorSpace = T.NoColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = tex.magFilter = T.LinearFilter;

  const raw = Uint8Array.from(atob(volume.rgba), (ch) => ch.charCodeAt(0));
  const grid = new T.Data3DTexture(raw, volume.nx, volume.ny, volume.nz * 12);
  grid.format = T.RGBAFormat;
  grid.type = T.UnsignedByteType;
  grid.minFilter = grid.magFilter = T.LinearFilter;
  grid.unpackAlignment = 1;
  grid.needsUpdate = true;
  grid.name = '室内一次反照 / 空间方向场';

  const occ = new T.Data3DTexture(Uint8Array.from(atob(proximity.r8), (c) => c.charCodeAt(0)), proximity.nx, proximity.ny, proximity.nz * 6);
  occ.format = T.RedFormat;
  occ.type = T.UnsignedByteType;
  occ.minFilter = occ.magFilter = T.LinearFilter;
  occ.unpackAlignment = 1;
  occ.needsUpdate = true;
  occ.name = '桌下/柜角 / 中程半球遮蔽';

  const uniform = (v) => ({ value: v });
  const u = {
    roomProximity: uniform(occ),
    roomShadowAngular: uniform(tex),
    roomBounceCube: uniform(grid),
    roomFieldFromWorld: uniform(new T.Matrix4()),
    roomSwitches: uniform(new T.Vector3(1, 1, 1)),
    roomEmitters: uniform(layout.sources.map((l) => new T.Vector4(...l.center, l.normal[0]))),
    roomExtents: uniform(layout.sources.map((l) => new T.Vector2(l.width, l.height))),
  };

  const seen = new Set();
  let floor = 0;
  asset.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m?.isMeshStandardMaterial || seen.has(m)) continue;
      seen.add(m);
      const useAtlas = !m.userData.roomFloorOcclusion && !floorSelector.test(m.name || '');
      if (!useAtlas) floor++;
      const old = m.onBeforeCompile, prev = m.customProgramCacheKey();
      m.onBeforeCompile = function (s, r) {
        old.call(this, s, r);
        Object.assign(s.uniforms, u);
        s.vertexShader = 'varying vec3 vFieldPosition; uniform mat4 roomFieldFromWorld;\n' +
          s.vertexShader.replace(
            '#include <project_vertex>',
            '#include <project_vertex>\n vec4 rfPos=vec4(transformed,1.);\n#ifdef USE_BATCHING\nrfPos=batchingMatrix*rfPos;\n#endif\n#ifdef USE_INSTANCING\nrfPos=instanceMatrix*rfPos;\n#endif\nvFieldPosition=(roomFieldFromWorld*modelMatrix*rfPos).xyz;'
          );
        s.fragmentShader = s.fragmentShader.replace('void main() {', () => parameters + '\nvoid main() {');
        const modify = (src) => {
          let z = src;
          const localN = 'normalize(mat3(roomFieldFromWorld)*inverseTransformDirection(geometryNormal,viewMatrix))';
          if (useAtlas) {
            const wall = !!m.userData.roomWallContact;
            if (wall) z = z.replace('RectAreaLight rectAreaLight;', () => 'RectAreaLight rectAreaLight;\n vec2 wallLocal=texture2D(aoMap,vAoMapUv).gb;');
            const v = 'finiteAreaVisibility(UNROLLED_LOOP_INDEX,vFieldPosition,' + localN + ')';
            const bounded = wall ? 'min(' + v + ',mix(1.,(UNROLLED_LOOP_INDEX<6?wallLocal.x:wallLocal.y),roomSwitches.z))' : v;
            z = z.replace(keyDir, () => keyDir + '\n if(dot(rectAreaLight.color,vec3(1.))>.0001)rectAreaLight.color*=' + bounded + ';');
          }
          const inh = '#if defined( RE_IndirectSpecular )';
          return z.replace(inh, () => '#if defined( RE_IndirectDiffuse )\nirradiance *= measuredReturn(vFieldPosition,' + localN + ')' + (useAtlas ? '*roomMediumAccess(vFieldPosition,' + localN + ')' : '') + ';\n#endif\n' + inh);
        };
        if (s.fragmentShader.includes(tag)) s.fragmentShader = s.fragmentShader.replace(tag, () => modify(T.ShaderChunk.lights_fragment_begin));
        else s.fragmentShader = modify(s.fragmentShader);
      };
      m.customProgramCacheKey = () => prev + '|native-surface-field-v3:' + Number(useAtlas) + ':' + Number(!!m.userData.roomWallContact);
      m.needsUpdate = true;
    }
  });

  void renderer;
  return {
    setState(s) {
      u.roomSwitches.value.set(s.daylight, s.ceiling, s.shadows ? 1 : 0);
    },
    update() {
      asset.updateWorldMatrix(true, false);
      u.roomFieldFromWorld.value.copy(asset.matrixWorld).invert();
    },
    details: {
      families: seen.size,
      floorUsesSeparateBake: floor,
      apertureRaysPerPixel: 4,
      hemisphereSamples: 44,
      bounceRays: volume.rays,
      mediumAmbientRays: proximity.rays,
      bounceSourceFraction: volume.validHitFraction,
    },
    dispose() {
      tex.dispose();
      grid.dispose();
      occ.dispose();
    },
  };
}
