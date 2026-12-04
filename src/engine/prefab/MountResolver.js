/**
 * MountResolver — Resolves semantic `floor`, `wall`, and `ceiling` mounts against
 * surface definitions (`surfaces: { floorY, ceilingY, walls }`), mathematically
 * guaranteeing that wall fixtures cannot float or Z-fight (minimum proud clearance >= 1.5mm
 * for flush/planar faces, or seated rear embed <= 0 with front thickness >= 1.5mm for
 * 3D wall housings).
 */
import * as THREE from 'three';

export const MIN_PROUD_MM = 1.5;
export const DEFAULT_MAX_WALL_EMBED_MM = 15.0;
export const DEFAULT_MAX_STANDOFF_MM = 25.0;

/**
 * Normalizes a wall plane definition from either:
 *  - Structured object: `{ origin: [x,y,z], right: [x,y,z], up?: [x,y,z], normal: [x,y,z], length?, width?, height? }`
 *  - Compact tuple: `[origin, right, normal]`
 */
export function normalizeWallPlane(wallId, raw) {
  let originArr, rightArr, upArr, normalArr, width = null, height = null;
  if (Array.isArray(raw)) {
    [originArr, rightArr, normalArr] = raw;
    upArr = [0, 1, 0];
  } else if (raw && typeof raw === 'object') {
    originArr = raw.origin;
    rightArr = raw.right;
    normalArr = raw.normal;
    upArr = raw.up ?? [0, 1, 0];
    width = raw.width ?? raw.length ?? null;
    height = raw.height ?? null;
  } else {
    throw new Error(`MountResolver: invalid wall definition for "${wallId}".`);
  }

  const origin = new THREE.Vector3(...originArr);
  const right = new THREE.Vector3(...rightArr).normalize();
  const normal = new THREE.Vector3(...normalArr).normalize();
  const up = new THREE.Vector3(...upArr).normalize();

  // Verify right-handed orthonormal frame: right x up == normal
  const cross = new THREE.Vector3().crossVectors(right, up);
  const det = cross.dot(normal);
  const orthoRU = Math.abs(right.dot(up));
  const orthoRN = Math.abs(right.dot(normal));
  const orthoUN = Math.abs(up.dot(normal));
  if (det < 0.999 || orthoRU > 1e-4 || orthoRN > 1e-4 || orthoUN > 1e-4) {
    throw new Error(
      `MountResolver: wall "${wallId}" basis is not right-handed orthonormal ` +
      `(det=${det.toFixed(5)}, dots=[${orthoRU.toFixed(5)}, ${orthoRN.toFixed(5)}, ${orthoUN.toFixed(5)}]).`
    );
  }

  const basisMatrix = new THREE.Matrix4().makeBasis(right, up, normal);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(basisMatrix);

  return {
    wallId,
    origin,
    right,
    up,
    normal,
    width,
    length: width,
    height,
    basisMatrix,
    quaternion,
  };
}

export class MountResolver {
  /**
   * @param {object} surfaces - `{ floorY?: number, ceilingY?: number, walls?: Record<string, WallDef> }`
   * @param {object} [options] - `{ strict?: boolean, minProudMm?: number }`
   */
  constructor(surfaces = {}, options = {}) {
    this.floorY = surfaces.floorY ?? 0;
    this.ceilingY = surfaces.ceilingY ?? null;
    this.strict = Boolean(options.strict);
    this.minProudMm = options.minProudMm ?? MIN_PROUD_MM;

    /** @type {Map<string, ReturnType<typeof normalizeWallPlane>>} */
    this.walls = new Map();
    if (surfaces.walls) {
      for (const [wallId, raw] of Object.entries(surfaces.walls)) {
        this.walls.set(wallId, normalizeWallPlane(wallId, raw));
      }
    }
  }

  getWall(wallId) {
    const w = this.walls.get(wallId);
    if (!w) {
      throw new Error(`MountResolver: unknown wallId "${wallId}". Known walls: [${[...this.walls.keys()].join(', ')}]`);
    }
    return w;
  }

  /**
   * Resolves a placement instance's root world Matrix4 from either:
   *  - `inst.matrix` (16-element column-major array)
   *  - `inst.mount` (`floor` | `wall` | `ceiling`)
   *  - fallback `inst.pos`, `inst.yaw`, `inst.scale`
   *
   * Returns `{ matrix: THREE.Matrix4, mountReport: object }`.
   */
  resolveInstanceRoot(inst, prefab = null) {
    if (Array.isArray(inst.matrix) && inst.matrix.length === 16) {
      const matrix = new THREE.Matrix4().fromArray(inst.matrix);
      return { matrix, mountReport: { mode: 'matrix', adjusted: false } };
    }

    const scale = Array.isArray(inst.scale)
      ? new THREE.Vector3(...inst.scale)
      : new THREE.Vector3(1, 1, 1);

    if (inst.mount && typeof inst.mount === 'object') {
      const m = inst.mount;
      if (m.type === 'floor') return this._resolveFloorMount(m, inst, scale);
      if (m.type === 'wall') return this._resolveWallMount(m, inst, prefab, scale);
      if (m.type === 'ceiling') return this._resolveCeilingMount(m, inst, scale);
      throw new Error(`MountResolver: unsupported mount type "${m.type}" on instance "${inst.id}".`);
    }

    const pos = Array.isArray(inst.pos) ? new THREE.Vector3(...inst.pos) : new THREE.Vector3(0, this.floorY, 0);
    const yaw = inst.yaw ?? 0;
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const matrix = new THREE.Matrix4().compose(pos, quat, scale);
    return { matrix, mountReport: { mode: 'direct', adjusted: false } };
  }

  _resolveFloorMount(m, inst, scale) {
    const x = m.x ?? (Array.isArray(inst.pos) ? inst.pos[0] : 0);
    const z = m.z ?? (Array.isArray(inst.pos) ? inst.pos[2] : 0);
    const yOffset = m.yOffset ?? 0;
    const y = this.floorY + yOffset;
    const yaw = m.yaw ?? inst.yaw ?? 0;

    const pos = new THREE.Vector3(x, y, z);
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const matrix = new THREE.Matrix4().compose(pos, quat, scale);

    return {
      matrix,
      mountReport: {
        mode: 'floor',
        floorY: this.floorY,
        yOffset,
        adjusted: false,
      },
    };
  }

  _resolveCeilingMount(m, inst, scale) {
    if (this.ceilingY === null) {
      throw new Error(`MountResolver: ceiling mount on "${inst.id}" requires surfaces.ceilingY.`);
    }
    const x = m.x ?? (Array.isArray(inst.pos) ? inst.pos[0] : 0);
    const z = m.z ?? (Array.isArray(inst.pos) ? inst.pos[2] : 0);
    const dropMm = m.dropMm ?? 0;
    const y = this.ceilingY - dropMm / 1000;
    const yaw = m.yaw ?? inst.yaw ?? 0;

    const pos = new THREE.Vector3(x, y, z);
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const matrix = new THREE.Matrix4().compose(pos, quat, scale);

    return {
      matrix,
      mountReport: {
        mode: 'ceiling',
        ceilingY: this.ceilingY,
        dropMm,
        adjusted: false,
      },
    };
  }

  _resolveWallMount(m, inst, prefab, scale) {
    const wall = this.getWall(m.wallId);
    const along = m.along ?? 0;
    const height = m.height ?? 0;
    const roll = m.roll ?? 0;

    const localMinZ = prefab?.nominalBox ? prefab.nominalBox.min.z * scale.z : 0;
    const localMaxZ = prefab?.nominalBox ? prefab.nominalBox.max.z * scale.z : 0;
    const builtInBackEmbedMm = Math.max(0, -localMinZ * 1000);
    const prefabFrontMm = localMaxZ * 1000;

    const requestedEmbedMm = m.embedMm ?? null;
    const requestedProudMm = m.proudMm ?? null;

    let offsetMm = 0;
    let clamped = false;
    let seatingMode = 'proud';

    const hasBuiltInSeat = builtInBackEmbedMm > 0.05 && prefabFrontMm >= this.minProudMm;

    if (requestedEmbedMm !== null && requestedEmbedMm > 0) {
      seatingMode = 'seated';
      const totalEmbedMm = builtInBackEmbedMm > 0 ? Math.max(0, requestedEmbedMm - builtInBackEmbedMm) : requestedEmbedMm;
      offsetMm = -totalEmbedMm;
      const resultingFrontMm = prefabFrontMm + offsetMm;
      if (resultingFrontMm < this.minProudMm) {
        const msg = `MountResolver(${inst.id}): embedMm=${requestedEmbedMm} leaves front at ${resultingFrontMm.toFixed(2)}mm < ${this.minProudMm}mm (Z-fight risk).`;
        if (this.strict) throw new Error(msg);
        offsetMm = this.minProudMm - prefabFrontMm;
        clamped = true;
      }
    } else if (hasBuiltInSeat && (requestedProudMm === null || requestedProudMm === 0)) {
      seatingMode = 'seated';
      offsetMm = 0;
    } else {
      seatingMode = 'proud';
      const targetProud = requestedProudMm ?? this.minProudMm;
      if (targetProud < this.minProudMm) {
        const msg = `MountResolver(${inst.id}): proudMm=${targetProud} violates anti-Z-fighting minimum (${this.minProudMm}mm).`;
        if (this.strict) throw new Error(msg);
        offsetMm = this.minProudMm;
        clamped = true;
      } else {
        offsetMm = targetProud;
      }
    }

    const offsetM = offsetMm / 1000;
    const worldPos = wall.origin.clone()
      .addScaledVector(wall.right, along)
      .addScaledVector(wall.up, height)
      .addScaledVector(wall.normal, offsetM);

    const quat = wall.quaternion.clone();
    if (roll !== 0) {
      const rollQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll);
      quat.multiply(rollQ);
    }

    const matrix = new THREE.Matrix4().compose(worldPos, quat, scale);

    return {
      matrix,
      mountReport: {
        mode: 'wall',
        wallId: wall.wallId,
        seatingMode,
        along,
        height,
        requestedProudMm,
        requestedEmbedMm,
        effectiveOffsetMm: offsetMm,
        clamped,
      },
    };
  }

  /**
   * Mathematically audits a resolved wall-mounted instance by projecting EVERY vertex
   * of EVERY part into wall-plane coordinates `(along, height, signedDepth)`.
   */
  auditWallMount(inst, prefab, rootMatrix, partTransforms = null) {
    const wall = this.getWall(inst.mount.wallId);
    const invBasis = wall.basisMatrix.clone().transpose();
    const v = new THREE.Vector3();
    const m = new THREE.Matrix4();

    let minDepthM = Infinity;
    let maxDepthM = -Infinity;
    let minAlongM = Infinity;
    let maxAlongM = -Infinity;
    let minHeightM = Infinity;
    let maxHeightM = -Infinity;
    let verticesChecked = 0;

    const partDepths = [];

    for (const part of prefab.parts) {
      m.copy(rootMatrix);
      if (partTransforms) {
        const gt = partTransforms[part.partId] ?? partTransforms[part.group];
        if (gt) m.multiply(gt);
      }
      m.multiply(part.localMatrix);

      const posAttr = part.geometry.getAttribute('position');
      let pMinD = Infinity;
      let pMaxD = -Infinity;

      for (let i = 0; i < posAttr.count; i++) {
        v.fromBufferAttribute(posAttr, i).applyMatrix4(m).sub(wall.origin);
        v.applyMatrix4(invBasis);
        if (v.z < pMinD) pMinD = v.z;
        if (v.z > pMaxD) pMaxD = v.z;
        if (v.x < minAlongM) minAlongM = v.x;
        if (v.x > maxAlongM) maxAlongM = v.x;
        if (v.y < minHeightM) minHeightM = v.y;
        if (v.y > maxHeightM) maxHeightM = v.y;
        verticesChecked++;
      }

      if (pMinD < minDepthM) minDepthM = pMinD;
      if (pMaxD > maxDepthM) maxDepthM = pMaxD;
      partDepths.push({
        partId: part.partId,
        minDepthMm: pMinD * 1000,
        maxDepthMm: pMaxD * 1000,
      });
    }

    const minDepthMm = minDepthM * 1000;
    const maxDepthMm = maxDepthM * 1000;

    const isSeated = minDepthMm <= 0.05;
    const zeroFloating = isSeated
      ? (minDepthMm <= 0.05 && minDepthMm >= -DEFAULT_MAX_WALL_EMBED_MM)
      : (minDepthMm >= this.minProudMm - 1e-4 && minDepthMm <= DEFAULT_MAX_STANDOFF_MM);

    const frontClearanceOk = maxDepthMm >= this.minProudMm - 1e-4;
    const coplanarDangerParts = partDepths.filter(
      (p) => p.minDepthMm > -0.05 && p.maxDepthMm < this.minProudMm - 1e-4
    );
    const zeroZFighting = frontClearanceOk && coplanarDangerParts.length === 0;

    let withinWallBounds = true;
    if (wall.width !== null && (minAlongM < -0.01 || maxAlongM > wall.width + 0.01)) {
      withinWallBounds = false;
    }
    if (wall.height !== null && (minHeightM < -0.01 || maxHeightM > wall.height + 0.01)) {
      withinWallBounds = false;
    }

    return {
      id: inst.id,
      prefab: inst.prefab,
      wallId: wall.wallId,
      seatingType: isSeated ? 'seated-3d' : 'proud-standoff',
      minDepthMm,
      maxDepthMm,
      alongSpanM: [minAlongM, maxAlongM],
      heightSpanM: [minHeightM, maxHeightM],
      verticesChecked,
      zeroFloating,
      zeroZFighting,
      withinWallBounds,
      coplanarDangerParts,
      pass: zeroFloating && zeroZFighting && withinWallBounds,
    };
  }
}
