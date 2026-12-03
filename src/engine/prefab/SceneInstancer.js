/**
 * SceneInstancer — Compiles a declarative `campus-scene/1.0` placement manifest
 * (`instances[]`, supporting nested `attachments[]`, semantic `mount`s, per-part
 * parametric transforms, per-instance `colorShift`/`tint`, and per-instance `uvRect`
 * atlas attributes) into minimal `THREE.InstancedMesh` batches.
 */
import {
  BufferGeometry,
  Color,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { MountResolver } from './MountResolver.js';
import { ATLAS_UV_ATTR } from './atlasMaterial.js';

const MATH_API = Object.freeze({ Matrix4, Quaternion, Vector3, Euler, Color });
const IDENTITY = new Matrix4();

function resolveColorValue(part, inst, prefab) {
  if (prefab.resolvePartColor) {
    const custom = prefab.resolvePartColor(part, inst, MATH_API);
    if (custom) return custom;
  }

  const base = part.baseColor
    ? part.baseColor.clone()
    : (part.material.color ? part.material.color.clone() : new Color(0xffffff));

  if (inst.tint !== undefined && inst.tint !== null) {
    let c;
    if (Array.isArray(inst.tint)) {
      const maxC = Math.max(...inst.tint);
      c = maxC > 1
        ? new Color().setRGB(inst.tint[0] / 255, inst.tint[1] / 255, inst.tint[2] / 255, SRGBColorSpace)
        : new Color(inst.tint[0], inst.tint[1], inst.tint[2]);
    } else {
      c = new Color(inst.tint);
    }
    return c.multiplyScalar(part.tintScale ?? 1.0);
  }

  if (typeof inst.colorShift === 'number' && Number.isFinite(inst.colorShift)) {
    return base.multiplyScalar(1 + inst.colorShift);
  }

  return base;
}

export class SceneInstancer {
  /**
   * @param {import('./PrefabRegistry.js').PrefabRegistry} registry
   */
  constructor(registry) {
    this.registry = registry;
  }

  /**
   * Compiles a `campus-scene/1.0` space manifest into a `THREE.Group` whose
   * children are `THREE.InstancedMesh` batches — one per unique `(prefabId, partId)`.
   *
   * @param {object} manifest - Space manifest `{ spaceId?, surfaces?, worldTransform?, instances: [] }`
   * @param {object} [options] - `{ strictMounts?: boolean, auditMounts?: boolean, name?: string }`
   */
  compile(manifest, options = {}) {
    const t0 = performance.now();
    const resolver = new MountResolver(manifest.surfaces ?? {}, {
      strict: Boolean(options.strictMounts),
    });

    const spaceRootMatrix = new Matrix4();
    if (manifest.worldTransform) {
      const wt = manifest.worldTransform;
      const pos = Array.isArray(wt.pos) ? new Vector3(...wt.pos) : new Vector3();
      const quat = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), wt.yaw ?? 0);
      const scale = Array.isArray(wt.scale) ? new Vector3(...wt.scale) : new Vector3(1, 1, 1);
      spaceRootMatrix.compose(pos, quat, scale);
    }

    /** @type {Map<string, { prefab: object, part: object, entries: Array<{ instanceId: string, matrix: Matrix4, color: Color | null, uvRect: number[] | null }> }>} */
    const buckets = new Map();
    const mountReports = [];
    const mountAudits = [];
    const instanceIndex = new Map();

    const pushInstance = (inst, parentMatrix = null) => {
      const prefab = this.registry.get(inst.prefab);
      let localRootMatrix;
      let mountReport;

      if (parentMatrix) {
        const pos = Array.isArray(inst.pos) ? new Vector3(...inst.pos) : new Vector3();
        const quat = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), inst.yaw ?? 0);
        const scale = Array.isArray(inst.scale) ? new Vector3(...inst.scale) : new Vector3(1, 1, 1);
        const rel = Array.isArray(inst.matrix)
          ? new Matrix4().fromArray(inst.matrix)
          : new Matrix4().compose(pos, quat, scale);
        localRootMatrix = parentMatrix.clone().multiply(rel);
        mountReport = { mode: 'attachment', adjusted: false };
      } else {
        const res = resolver.resolveInstanceRoot(inst, prefab);
        localRootMatrix = res.matrix;
        mountReport = res.mountReport;
      }

      const worldRootMatrix = parentMatrix
        ? localRootMatrix
        : spaceRootMatrix.clone().multiply(localRootMatrix);

      const partTransforms = prefab.computePartTransforms
        ? prefab.computePartTransforms(inst, prefab.nominalBounds, MATH_API)
        : null;

      if (options.auditMounts && !parentMatrix && inst.mount?.type === 'wall') {
        mountAudits.push(resolver.auditWallMount(inst, prefab, localRootMatrix, partTransforms));
      }

      mountReports.push({ id: inst.id, prefab: inst.prefab, ...mountReport });
      instanceIndex.set(inst.id, {
        prefabId: inst.prefab,
        rootMatrix: worldRootMatrix,
        localRootMatrix,
        partTransforms,
        mountReport,
      });

      for (const part of prefab.parts) {
        const bucketKey = `${prefab.id}::${part.partId}`;
        let bucket = buckets.get(bucketKey);
        if (!bucket) {
          bucket = { prefab, part, entries: [] };
          buckets.set(bucketKey, bucket);
        }

        const mat = worldRootMatrix.clone();
        if (partTransforms) {
          const gt = partTransforms[part.partId] ?? partTransforms[part.group];
          if (gt) mat.multiply(gt);
        }
        if (!part.localMatrix.equals(IDENTITY)) {
          mat.multiply(part.localMatrix);
        }

        const color = part.colorable ? resolveColorValue(part, inst, prefab) : null;
        let uvRect = null;
        if (part.uvMode === 'atlas-rect') {
          uvRect = inst.uvRect
            ?? (prefab.resolvePartUvRect ? prefab.resolvePartUvRect(part, inst) : null)
            ?? [0, 0, 1, 1];
        }

        bucket.entries.push({
          instanceId: inst.id,
          matrix: mat,
          color,
          uvRect,
        });
      }

      if (Array.isArray(inst.attachments)) {
        for (let ai = 0; ai < inst.attachments.length; ai++) {
          const att = inst.attachments[ai];
          pushInstance(
            {
              ...att,
              id: att.id ?? `${inst.id}#att-${ai}`,
            },
            worldRootMatrix
          );
        }
      }
    };

    const instances = manifest.instances ?? [];
    for (const inst of instances) {
      pushInstance(inst, null);
    }

    const root = new Group();
    root.name = options.name ?? `InstancedSpace / ${manifest.spaceId ?? 'unnamed'}`;
    root.userData = {
      schemaVersion: manifest.schemaVersion ?? 'campus-scene/1.0',
      spaceId: manifest.spaceId ?? 'unnamed',
      instanceCount: instances.length,
    };

    const batches = new Map();
    const uniqueGeometries = new Set();
    const uniqueMaterials = new Set();

    for (const [bucketKey, bucket] of buckets.entries()) {
      const { prefab, part, entries } = bucket;
      const count = entries.length;
      if (count === 0) continue;

      let geom = part.geometry;
      if (part.uvMode === 'atlas-rect') {
        // Lightweight wrapper sharing base vertex/normal/index TypedArrays with per-batch aUvRect
        geom = new BufferGeometry();
        for (const attrName of Object.keys(part.geometry.attributes)) {
          geom.setAttribute(attrName, part.geometry.getAttribute(attrName));
        }
        if (part.geometry.index) {
          geom.setIndex(part.geometry.index);
        }
        if (part.geometry.boundingBox) geom.boundingBox = part.geometry.boundingBox.clone();
        if (part.geometry.boundingSphere) geom.boundingSphere = part.geometry.boundingSphere.clone();
        const uvRectArray = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
          const r = entries[i].uvRect;
          uvRectArray[i * 4 + 0] = r[0];
          uvRectArray[i * 4 + 1] = r[1];
          uvRectArray[i * 4 + 2] = r[2];
          uvRectArray[i * 4 + 3] = r[3];
        }
        geom.setAttribute(ATLAS_UV_ATTR, new InstancedBufferAttribute(uvRectArray, 4));
      }

      const imesh = new InstancedMesh(geom, part.material, count);
      imesh.name = `${prefab.id}/${part.partId} (x${count})`;
      imesh.castShadow = part.castShadow;
      imesh.receiveShadow = part.receiveShadow;
      imesh.userData = {
        prefabId: prefab.id,
        partId: part.partId,
        partName: part.name,
        group: part.group,
        inferred: part.inferred,
        uvMode: part.uvMode,
        instanceIds: entries.map((e) => e.instanceId),
      };

      for (let i = 0; i < count; i++) {
        imesh.setMatrixAt(i, entries[i].matrix);
        if (part.colorable && entries[i].color) {
          imesh.setColorAt(i, entries[i].color);
        }
      }
      imesh.instanceMatrix.needsUpdate = true;
      if (imesh.instanceColor) {
        imesh.instanceColor.needsUpdate = true;
      }
      imesh.computeBoundingBox();
      imesh.computeBoundingSphere();

      root.add(imesh);
      batches.set(bucketKey, imesh);
      uniqueGeometries.add(part.geometry);
      uniqueMaterials.add(part.material);
    }

    root.updateMatrixWorld(true);
    const compileMs = performance.now() - t0;

    return {
      root,
      batches,
      instanceIndex,
      mountReports,
      mountAudits,
      stats: {
        compileMs,
        instanceCount: instances.length,
        totalEntitiesWithAttachments: instanceIndex.size,
        batchCount: batches.size,
        drawCalls: batches.size,
        uniqueGeometryCount: uniqueGeometries.size,
        uniqueMaterialCount: uniqueMaterials.size,
      },
    };
  }
}
