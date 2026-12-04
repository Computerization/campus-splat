/**
 * PrefabRegistry — Room-agnostic registry for multi-part, multi-material reusable
 * 3D prefabs conforming to the `campus-scene/1.0` PrefabDef contract.
 *
 * Each PrefabDef owns shared BufferGeometries & shared Materials ONCE, allowing
 * SceneInstancer to compile arbitrarily many placements into minimal THREE.InstancedMesh batches.
 */
import * as THREE from 'three';

const VALID_ANCHORS = new Set(['floor', 'wall', 'ceiling', 'center']);

export class PrefabRegistry {
  constructor() {
    /** @type {Map<string, object>} */
    this._prefabs = new Map();
    /** @type {Map<string, THREE.Material>} */
    this._materials = new Map();
  }

  /**
   * Registers a shared named material so multiple prefabs reference the exact same GPU material.
   */
  registerMaterial(key, material) {
    if (!key || !material) {
      throw new Error(`PrefabRegistry.registerMaterial: invalid key/material (${key})`);
    }
    this._materials.set(key, material);
    return material;
  }

  getMaterial(key) {
    return this._materials.get(key) ?? null;
  }

  hasMaterial(key) {
    return this._materials.has(key);
  }

  listMaterials() {
    return [...this._materials.entries()].map(([key, material]) => ({ key, material }));
  }

  /**
   * Registers a `campus-scene/1.0` PrefabDef:
   * {
   *   id: string,
   *   version?: string,
   *   anchor: 'floor' | 'wall' | 'ceiling' | 'center',
   *   nominalBounds?: { w: number, h: number, d: number },
   *   wallSeating?: { backEmbedMm: number, frontProudMm: number, visibleMinMm: number },
   *   parts: Array<{
   *     partId: string,
   *     name?: string,
   *     group?: string,
   *     geometry: THREE.BufferGeometry,
   *     material: THREE.Material,
   *     localMatrix?: THREE.Matrix4,
   *     colorable?: boolean,
   *     baseColor?: THREE.Color | number | string,
   *     tintScale?: number,
   *     uvMode?: 'shared' | 'atlas-rect',
   *     castShadow?: boolean,
   *     receiveShadow?: boolean,
   *     inferred?: boolean,
   *   }>,
   *   computePartTransforms?: (inst, nominal, T) => Record<string, THREE.Matrix4>,
   *   resolvePartColor?: (part, inst, T) => THREE.Color | null,
   *   resolvePartUvRect?: (part, inst) => [number, number, number, number] | null,
   * }
   */
  register(def) {
    if (!def || typeof def.id !== 'string' || !def.id.trim()) {
      throw new Error('PrefabRegistry.register: prefab must have a non-empty string `id`.');
    }
    if (this._prefabs.has(def.id)) {
      throw new Error(`PrefabRegistry.register: duplicate prefab id "${def.id}".`);
    }
    const anchor = def.anchor ?? 'floor';
    if (!VALID_ANCHORS.has(anchor)) {
      throw new Error(`PrefabRegistry.register(${def.id}): invalid anchor "${anchor}".`);
    }
    if (!Array.isArray(def.parts) || def.parts.length === 0) {
      throw new Error(`PrefabRegistry.register(${def.id}): prefab must declare at least 1 part.`);
    }

    const seenParts = new Set();
    const normalizedParts = def.parts.map((part, idx) => {
      if (!part.partId || typeof part.partId !== 'string') {
        throw new Error(`PrefabRegistry.register(${def.id}): part[${idx}] missing string partId.`);
      }
      if (seenParts.has(part.partId)) {
        throw new Error(`PrefabRegistry.register(${def.id}): duplicate partId "${part.partId}".`);
      }
      seenParts.add(part.partId);

      if (!part.geometry || !part.geometry.isBufferGeometry) {
        throw new Error(`PrefabRegistry.register(${def.id}.${part.partId}): missing valid BufferGeometry.`);
      }
      if (!part.material || !part.material.isMaterial) {
        throw new Error(`PrefabRegistry.register(${def.id}.${part.partId}): missing valid Material.`);
      }

      if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
      if (!part.geometry.boundingSphere) part.geometry.computeBoundingSphere();

      const localMatrix = part.localMatrix
        ? part.localMatrix.clone()
        : new THREE.Matrix4();

      const baseColor = part.baseColor !== undefined
        ? (part.baseColor.isColor ? part.baseColor.clone() : new THREE.Color(part.baseColor))
        : null;

      return {
        partId: part.partId,
        name: part.name ?? part.partId,
        group: part.group ?? 'root',
        geometry: part.geometry,
        material: part.material,
        localMatrix,
        colorable: Boolean(part.colorable),
        baseColor,
        tintScale: part.tintScale ?? 1.0,
        uvMode: part.uvMode ?? 'shared',
        castShadow: part.castShadow ?? true,
        receiveShadow: part.receiveShadow ?? true,
        inferred: Boolean(part.inferred),
      };
    });

    const nominalBox = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    for (const p of normalizedParts) {
      tmpBox.copy(p.geometry.boundingBox).applyMatrix4(p.localMatrix);
      nominalBox.union(tmpBox);
    }
    const size = new THREE.Vector3();
    nominalBox.getSize(size);

    const normalized = {
      id: def.id,
      version: def.version ?? '1.0.0',
      anchor,
      nominalBounds: def.nominalBounds ?? { w: size.x, h: size.y, d: size.z },
      nominalBox,
      wallSeating: def.wallSeating ?? null,
      parts: normalizedParts,
      computePartTransforms: def.computePartTransforms ?? null,
      resolvePartColor: def.resolvePartColor ?? null,
      resolvePartUvRect: def.resolvePartUvRect ?? null,
      meta: def.meta ?? {},
    };

    this._prefabs.set(def.id, normalized);
    return normalized;
  }

  get(id) {
    const def = this._prefabs.get(id);
    if (!def) {
      throw new Error(`PrefabRegistry.get: unknown prefab "${id}". Registered: [${[...this._prefabs.keys()].join(', ')}]`);
    }
    return def;
  }

  has(id) {
    return this._prefabs.has(id);
  }

  list() {
    return [...this._prefabs.values()];
  }

  /**
   * Disposes all unique geometries and materials owned by registered prefabs and shared catalog.
   */
  dispose() {
    const geos = new Set();
    const mats = new Set(this._materials.values());
    for (const def of this._prefabs.values()) {
      for (const p of def.parts) {
        geos.add(p.geometry);
        mats.add(p.material);
      }
    }
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    this._prefabs.clear();
    this._materials.clear();
  }
}
