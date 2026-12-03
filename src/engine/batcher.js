import * as THREE from 'three';

const pi = Math.PI;

/**
 * Shared InstancedMesh batcher and geometric primitives for Playground and Gate zones.
 */
export function createBatcher(scene) {
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 16);
  const round = new THREE.CylinderGeometry(1, 1, 1, 64);
  const rodGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  const ball = new THREE.SphereGeometry(1, 12, 8);
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const plane = new THREE.PlaneGeometry(1, 1);

  const batches = new Map();
  const transform = new THREE.Object3D();
  const unitY = new THREE.Vector3(0, 1, 0);

  function instance(geo, mat, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    transform.position.set(x, y, z);
    transform.scale.set(w, h, d);
    transform.rotation.set(rx, ry, rz, 'YXZ');
    transform.updateMatrix();
    const key = geo.id + '/' + mat.id;
    if (!batches.has(key)) batches.set(key, { geo, mat, items: [] });
    batches.get(key).items.push(transform.matrix.clone());
  }

  function box(m, x, y, z, w, h, d, ry = 0) {
    instance(cube, m, x, y, z, w, h, d, 0, ry);
  }

  function cylinder(m, x, y, z, r, h, rZ = r, geo = cyl) {
    instance(geo, m, x, y, z, r, h, rZ);
  }

  function globe(m, x, y, z, w, h, d) {
    instance(ball, m, x, y, z, w, h, d);
  }

  function panel(m, x, y, z, w, h, a = 0) {
    instance(plane, m, x, y, z, w, h, 1, 0, a);
  }

  function rod(m, a, b, r, geo = rodGeo) {
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const v = end.clone().sub(start);
    const q = new THREE.Quaternion().setFromUnitVectors(unitY, v.clone().normalize());
    const matrix = new THREE.Matrix4().compose(start.lerp(end, 0.5), q, new THREE.Vector3(r, v.length(), r));
    const key = geo.id + '/' + m.id;
    if (!batches.has(key)) batches.set(key, { geo, mat: m, items: [] });
    batches.get(key).items.push(matrix);
  }

  function mesh(geo, mat, cast = true) {
    const o = new THREE.Mesh(geo, mat);
    o.castShadow = cast && !mat.transparent;
    o.receiveShadow = true;
    scene.add(o);
    return o;
  }

  function flushBatches() {
    for (const { geo, mat, items } of batches.values()) {
      const m = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((v, i) => m.setMatrixAt(i, v));
      m.name = mat.name;
      m.castShadow = !mat.transparent && mat.userData.shadow !== false;
      m.receiveShadow = true;
      scene.add(m);
    }
    batches.clear();
  }

  function paving(m, x, z, w, d, y = 0.02) {
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-pi / 2);
    const uv = geo.attributes.uv;
    const unit = m.userData.tile || [w, d];
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (geo.attributes.position.getX(i) + x) / unit[0], -(geo.attributes.position.getZ(i) + z) / unit[1]);
    }
    const o = mesh(geo, m, false);
    o.position.set(x, y, z);
  }

  function polygon(m, outline, y) {
    const pts = outline.map(p => new THREE.Vector2(...p));
    const tri = THREE.ShapeUtils.triangulateShape(pts, []);
    const pos = [];
    const uv = [];
    const tile = m.userData.tile || [3, 3];
    for (const face of tri) {
      for (const idx of [...face].reverse()) {
        const [x, z] = outline[idx];
        pos.push(x, y, z);
        uv.push(x / tile[0], -z / tile[1]);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    mesh(geo, m, false);
  }

  function roundedRect(x0, z0, x1, z1, r) {
    const pts = [];
    for (const [x, z, a] of [[x1 - r, z1 - r, 0], [x0 + r, z1 - r, 90], [x0 + r, z0 + r, 180], [x1 - r, z0 + r, 270]]) {
      for (let i = 0; i <= 8; i++) {
        const ang = (a + (i * 90) / 8) * pi / 180;
        pts.push([x + Math.cos(ang) * r, z + Math.sin(ang) * r]);
      }
    }
    return pts;
  }

  function border(outline, m, y, h, width) {
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      box(m, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.hypot(dx, dz) + 0.018, h, width, -Math.atan2(dz, dx));
    }
  }

  return {
    cube, cyl, round, rodGeo, ball, rockGeo, plane,
    instance, box, cylinder, globe, panel, rod, mesh,
    flushBatches, paving, polygon, roundedRect, border,
  };
}

/**
 * Parent-scoped InstancedMesh batcher for Courtyard sub-groups (west, east, southReturn, connector, etc.).
 */
export function createParentBatcher(excludedShadowMaterials = []) {
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const plane = new THREE.PlaneGeometry(1, 1);
  const lightDisk = new THREE.CircleGeometry(0.072, 16);
  const transform = new THREE.Object3D();
  const batches = new Map();
  const excluded = new Set(excludedShadowMaterials);

  function group(parent, x = 0, y = 0, z = 0, rotation = 0) {
    const result = new THREE.Group();
    result.position.set(x, y, z);
    result.rotation.y = rotation;
    parent.add(result);
    return result;
  }

  function box(parent, material, x, y, z, width, height, depth, rotation = 0) {
    if (!batches.has(parent)) batches.set(parent, new Map());
    const items = batches.get(parent);
    if (!items.has(material)) items.set(material, []);
    transform.position.set(x, y, z);
    transform.scale.set(width, height, depth);
    transform.rotation.set(0, rotation, 0);
    transform.updateMatrix();
    items.get(material).push(transform.matrix.clone());
  }

  function glazing(parent, material, x, y, z, width, height) {
    const m = new THREE.Mesh(plane, material);
    m.position.set(x, y, z);
    m.scale.set(width, height, 1);
    parent.add(m);
  }

  function flushBoxes() {
    for (const [parent, materials] of batches) {
      for (const [material, matrices] of materials) {
        const m = new THREE.InstancedMesh(cube, material, matrices.length);
        matrices.forEach((matrix, i) => m.setMatrixAt(i, matrix));
        m.castShadow = !excluded.has(material);
        m.receiveShadow = true;
        parent.add(m);
      }
    }
    batches.clear();
  }

  return { cube, plane, lightDisk, transform, group, box, glazing, flushBoxes };
}
