/**
 * Generic `campus-scene/1.0` manifest utilities and zero-overhead viewer mount hook.
 *
 * Completely room-agnostic: handles manifest validation, surface normalization,
 * multi-unit tiling, and conditional compilation of `manifest.instances[]` into a
 * Three.js Scene/Group.
 */
import * as THREE from 'three';
import { SceneInstancer } from './SceneInstancer.js';

export const SCHEMA_VERSION = 'campus-scene/1.0';
const VALID_KINDS = new Set(['campus-root', 'exterior-zone', 'interior-room']);

/**
 * Normalizes a surface definition block (`floorY`, `ceilingY`, `walls`).
 * Accepts either structured wall objects (`{ origin, right, up?, normal, length?, width?, height? }`)
 * or compact 3-tuples (`[origin, right, normal]`).
 */
export function normalizeSurfaces(rawSurfaces = {}) {
  const walls = {};
  if (rawSurfaces?.walls && typeof rawSurfaces.walls === 'object') {
    for (const [wallId, raw] of Object.entries(rawSurfaces.walls)) {
      if (Array.isArray(raw)) {
        const [origin, right, normal] = raw;
        walls[wallId] = { origin, right, up: [0, 1, 0], normal };
      } else if (raw && typeof raw === 'object') {
        const span = raw.length ?? raw.width ?? null;
        walls[wallId] = {
          origin: raw.origin,
          right: raw.right,
          up: raw.up ?? [0, 1, 0],
          normal: raw.normal,
          ...(span !== null ? { length: span, width: span } : {}),
          ...(raw.height !== undefined ? { height: raw.height } : {}),
        };
      }
    }
  }
  return {
    floorY: rawSurfaces?.floorY ?? 0,
    ...(rawSurfaces?.ceilingY !== undefined ? { ceilingY: rawSurfaces.ceilingY } : {}),
    walls,
  };
}

/**
 * Constructs a valid `campus-scene/1.0` space manifest object.
 */
export function createSpaceManifest({
  spaceId,
  kind = 'exterior-zone',
  worldTransform = { pos: [0, 0, 0], yaw: 0 },
  rngSeed = null,
  bounds = null,
  surfaces = {},
  instances = [],
  meta = {},
}) {
  if (!spaceId || typeof spaceId !== 'string') {
    throw new Error('createSpaceManifest: `spaceId` must be a non-empty string.');
  }
  if (!VALID_KINDS.has(kind)) {
    throw new Error(`createSpaceManifest: invalid kind "${kind}".`);
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    spaceId,
    kind,
    worldTransform,
    ...(rngSeed !== null ? { rngSeed } : {}),
    ...(bounds ? { bounds } : {}),
    surfaces: normalizeSurfaces(surfaces),
    instances,
    ...(Object.keys(meta).length ? { meta } : {}),
  };
}

/**
 * Validates structural conformance of a `campus-scene/1.0` manifest.
 * Returns `{ valid: boolean, errors: string[] }`.
 */
export function validateSpaceManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object') {
    return { valid: false, errors: ['Manifest must be an object.'] };
  }
  if (manifest.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`Expected schemaVersion "${SCHEMA_VERSION}", got "${manifest.schemaVersion}".`);
  }
  if (typeof manifest.spaceId !== 'string' || !manifest.spaceId.trim()) {
    errors.push('Manifest requires non-empty string `spaceId`.');
  }
  if (manifest.kind && !VALID_KINDS.has(manifest.kind)) {
    errors.push(`Invalid manifest kind "${manifest.kind}".`);
  }
  if (manifest.instances !== undefined && !Array.isArray(manifest.instances)) {
    errors.push('Manifest `instances` must be an array when provided.');
  }

  const seenIds = new Set();
  const checkInst = (inst, pathLabel) => {
    if (!inst || typeof inst !== 'object') {
      errors.push(`${pathLabel}: instance must be an object.`);
      return;
    }
    if (typeof inst.id !== 'string' || !inst.id.trim()) {
      errors.push(`${pathLabel}: missing non-empty string \`id\`.`);
    } else if (seenIds.has(inst.id)) {
      errors.push(`${pathLabel}: duplicate instance id "${inst.id}".`);
    } else {
      seenIds.add(inst.id);
    }
    if (typeof inst.prefab !== 'string' || !inst.prefab.trim()) {
      errors.push(`${pathLabel}: missing non-empty string \`prefab\`.`);
    }
    if (inst.mount) {
      if (!['floor', 'wall', 'ceiling'].includes(inst.mount.type)) {
        errors.push(`${pathLabel}: invalid mount.type "${inst.mount.type}".`);
      }
      if (inst.mount.type === 'wall' && typeof inst.mount.wallId !== 'string') {
        errors.push(`${pathLabel}: wall mount requires string \`wallId\`.`);
      }
    }
    if (Array.isArray(inst.attachments)) {
      inst.attachments.forEach((att, ai) => checkInst(
        { ...att, id: att.id ?? `${inst.id}#att-${ai}` },
        `${pathLabel}.attachments[${ai}]`
      ));
    }
  };

  for (let i = 0; i < (manifest.instances?.length ?? 0); i++) {
    checkInst(manifest.instances[i], `instances[${i}]`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Repeats a template space manifest across multiple world placements
 * (e.g., tiling repeating modular bays, floors, or outdoor furniture rows)
 * into a single flat manifest so SceneInstancer compiles all copies into 1 batch set.
 *
 * @param {object} templateManifest - Base `campus-scene/1.0` manifest with `instances[]`
 * @param {Array<{ idPrefix: string, pos?: [number,number,number], yaw?: number }>} placements
 */
export function tileSpaceManifest(templateManifest, placements, { spaceId = null } = {}) {
  const instances = [];
  const baseInstances = templateManifest.instances ?? [];
  const tmpV = new THREE.Vector3();

  for (const unit of placements) {
    const prefix = unit.idPrefix ?? '';
    const [ox, oy, oz] = unit.pos ?? [0, 0, 0];
    const unitYaw = unit.yaw ?? 0;
    const cosY = Math.cos(unitYaw);
    const sinY = Math.sin(unitYaw);

    const xformPoint = (x, y, z) => {
      tmpV.set(x * cosY + z * sinY + ox, y + oy, -x * sinY + z * cosY + oz);
      return [tmpV.x, tmpV.y, tmpV.z];
    };

    for (const src of baseInstances) {
      const cloned = structuredClone(src);
      cloned.id = `${prefix}${src.id}`;
      if (Array.isArray(cloned.attachments)) {
        cloned.attachments = cloned.attachments.map((att, ai) => ({
          ...att,
          id: `${prefix}${att.id ?? `${src.id}#att-${ai}`}`,
        }));
      }

      if (cloned.mount?.type === 'floor') {
        const [wx, wy, wz] = xformPoint(cloned.mount.x ?? 0, cloned.mount.yOffset ?? 0, cloned.mount.z ?? 0);
        cloned.mount.x = wx;
        cloned.mount.yOffset = wy;
        cloned.mount.z = wz;
        cloned.mount.yaw = (cloned.mount.yaw ?? 0) + unitYaw;
      } else if (Array.isArray(cloned.pos)) {
        cloned.pos = xformPoint(cloned.pos[0], cloned.pos[1], cloned.pos[2]);
        cloned.yaw = (cloned.yaw ?? 0) + unitYaw;
      } else if (!cloned.mount && !cloned.matrix) {
        cloned.pos = [ox, oy, oz];
        cloned.yaw = unitYaw;
      }

      instances.push(cloned);
    }
  }

  return createSpaceManifest({
    spaceId: spaceId ?? `${templateManifest.spaceId}-tiled-${placements.length}x`,
    kind: placements.length > 1 ? 'campus-root' : (templateManifest.kind ?? 'exterior-zone'),
    surfaces: templateManifest.surfaces ?? {},
    instances,
  });
}

/**
 * Zero-overhead viewer mount hook for `campus-scene/1.0` manifests.
 *
 * When `manifest.instances` is absent or empty (`[]`), returns `null` immediately
 * without instantiating a SceneInstancer or adding any Object3D to `target` —
 * preserving 100% scene-graph and draw-call parity with existing zones.
 *
 * When `manifest.instances` is non-empty, compiles all placements via `SceneInstancer`
 * and attaches `compiled.root` to `target`.
 */
export function mountManifestInstances(target, manifest, registry, options = {}) {
  const instances = manifest?.instances;
  if (!Array.isArray(instances) || instances.length === 0) {
    return null;
  }
  const instancer = new SceneInstancer(registry);
  const compiled = instancer.compile(manifest, {
    name: options.name ?? `Prefabs / ${manifest.spaceId ?? 'campus'}`,
    strictMounts: Boolean(options.strictMounts),
    auditMounts: Boolean(options.auditMounts),
  });
  if (target && typeof target.add === 'function') {
    target.add(compiled.root);
  }
  return compiled;
}
