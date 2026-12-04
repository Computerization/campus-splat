import { Reflector } from 'three/addons/objects/Reflector.js';
import { contains } from './navigation.js';

export function polishedTiles(T, asset, spans) {
  const pos=[];
  for(const [x0,x1,z0,z1] of spans) {
    // A single reflector in local XY; local Y is world -Z after rotation.
    for(const [x,z] of [[x0,z1],[x1,z1],[x1,z0],[x0,z1],[x1,z0],[x0,z0]]) pos.push(x,-z,0);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  const reflector=new Reflector(geometry,{ textureWidth:320,textureHeight:256,multisample:0,clipBias:.002,
    shader:{
      uniforms:Reflector.ReflectorShader.uniforms,
      vertexShader:Reflector.ReflectorShader.vertexShader,
      fragmentShader:`
        uniform sampler2D tDiffuse;
        varying vec4 vUv;
        void main(){
          vec2 uv=vUv.xy/vUv.w;
          vec3 light=vec3(0.);
          for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++)
            light+=texture2D(tDiffuse,uv+vec2(float(i)/320.,float(j)/256.)*1.5).rgb;
          gl_FragColor=vec4(light/9.,.16);
          #include <colorspace_fragment>
        }`,
    },
  });
  reflector.name='Glazed corridor floor'; reflector.rotation.x=-Math.PI/2;
  reflector.position.y=.003; reflector.material.transparent=true; reflector.material.depthWrite=false;
  reflector.renderOrder=1; asset.add(reflector);
  return {
    update(camera,enabled) {
      const p=camera.position;
      reflector.visible=enabled && p.y>.12 && spans.some(r=>contains(r,p.x,p.z,.6));
    },
    dispose(){asset.remove(reflector);reflector.dispose();geometry.dispose();},
  };
}
