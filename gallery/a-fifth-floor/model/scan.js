import scanUrl from '../assets/scan/a503.bin';

// Registered Spirula sample: signed 16-bit XYZ (1/4000 m), six symmetric
// covariance entries (1/3e6 m²), then the four original SH0/alpha bytes.
export function classroomScan(T, scene, renderer, redraw) {
  const abort = new AbortController();
  let points, pending, wanted = false;
  const direction = new T.Vector3(), last = new T.Vector3();
  const bins = new Uint32Array(2048);
  let depths;
  function unpack(buffer) {
    const data = new DataView(buffer), stride = 22, count = data.byteLength / stride;
    if (!Number.isInteger(count) || !count) throw new Error('Invalid registered classroom splat');
    const pos = new Float32Array(count*3), diag = pos.slice(), cross = pos.slice();
    const ink = new Uint8Array(count*4), order = new Uint32Array(count);
    for (let i=0;i<count;i++) {
      const b=i*stride;
      for(let j=0;j<3;j++) {
        pos[i*3+j]=data.getInt16(b+j*2,true)/4000;
        diag[i*3+j]=data.getInt16(b+6+j*2,true)/3e6;
        cross[i*3+j]=data.getInt16(b+12+j*2,true)/3e6;
      }
      for(let j=0;j<4;j++) ink[i*4+j]=data.getUint8(b+18+j);
      order[i]=i;
    }
    depths = new Uint16Array(count);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(pos,3));
    geo.setAttribute('diagonal',new T.BufferAttribute(diag,3));
    geo.setAttribute('crossCov',new T.BufferAttribute(cross,3));
    geo.setAttribute('ink',new T.BufferAttribute(ink,4,true));
    geo.setIndex(new T.BufferAttribute(order,1).setUsage(T.DynamicDrawUsage));
    const material = new T.ShaderMaterial({
      transparent:true, depthWrite:false, uniforms:{heightPx:{value:1}},
      vertexShader:`
        attribute vec3 diagonal, crossCov;
        attribute vec4 ink;
        uniform float heightPx;
        varying vec4 rgba;
        varying vec3 conic;
        varying float sprite;
        void main(){
          vec4 view = modelViewMatrix * vec4(position,1.);
          gl_Position = projectionMatrix * view;
          mat3 cov = mat3(diagonal.x,crossCov.x,crossCov.y,crossCov.x,diagonal.y,crossCov.z,crossCov.y,crossCov.z,diagonal.z);
          mat3 R = mat3(modelViewMatrix);
          cov = R * cov * transpose(R);
          float depth = max(.025,-view.z);
          float f = .5 * heightPx * projectionMatrix[1][1] / depth;
          vec3 jx = f*vec3(1.,0.,view.x/depth), jy = f*vec3(0.,1.,view.y/depth);
          float a=dot(jx,cov*jx)+.34, b=dot(jx,cov*jy), c=dot(jy,cov*jy)+.34;
          conic=vec3(c,-b,a)/max(.001,a*c-b*b);
          sprite=clamp(5.6*sqrt(max(.12,.5*(a+c)+sqrt(.25*(a-c)*(a-c)+b*b))),1.,96.);
          gl_PointSize=sprite; rgba=ink;
        }`,
      fragmentShader:`
        varying vec4 rgba;
        varying vec3 conic;
        varying float sprite;
        void main(){
          vec2 p=(gl_PointCoord-.5)*vec2(sprite,-sprite);
          float e=-.5*(conic.x*p.x*p.x+2.*conic.y*p.x*p.y+conic.z*p.y*p.y);
          float a=rgba.a*exp(min(0.,e));
          if(a<.012) discard;
          gl_FragColor=vec4(rgba.rgb,a);
        }`,
    });
    points=new T.Points(geo,material);
    points.name='A503 registered Gaussians'; points.visible=wanted;
    scene.add(points); redraw?.();
  }
  return {
    setVisible(value) {
      wanted=value;
      if (points) points.visible=value;
      else if (value && !pending) {
        pending=fetch(scanUrl,{signal:abort.signal}).then(r=>{
          if(!r.ok) throw new Error('Classroom splat HTTP '+r.status);
          return r.arrayBuffer();
        }).then(buffer=>{ if(!abort.signal.aborted) unpack(buffer); }).catch(error=>{
          pending=null;
          if(!abort.signal.aborted) console.error('Classroom splat could not be loaded',error);
        });
      }
    },
    get visible() { return Boolean(points?.visible); },
    sort(camera) {
      if(!points?.visible) return;
      points.material.uniforms.heightPx.value=renderer.domElement.height;
      camera.getWorldDirection(direction);
      if(last.dot(direction)>.9999) return;
      last.copy(direction); bins.fill(0);
      const geo=points.geometry, pos=geo.attributes.position.array;
      for(let i=0;i<depths.length;i++) {
        const k=i*3, d=pos[k]*direction.x+pos[k+1]*direction.y+pos[k+2]*direction.z;
        const bucket=Math.max(0,Math.min(2047,Math.floor(1024-d*80)));
        depths[i]=bucket; bins[bucket]++;
      }
      let cursor=0;
      for(let k=0;k<bins.length;k++){const n=bins[k];bins[k]=cursor;cursor+=n;}
      for(let i=0;i<depths.length;i++) geo.index.array[bins[depths[i]]++]=i;
      geo.index.needsUpdate=true;
    },
    dispose() {
      abort.abort();
      if(points){scene.remove(points);points.geometry.dispose();points.material.dispose();}
    },
  };
}
