# Reusable Prefabs (`src/prefabs/`)

This directory holds reusable 3D entity definitions compiled by the generic instancing engine in [`src/engine/prefab/`](../engine/prefab/index.js) (`campus-scene/1.0`).

> **Scope rule**: Define each entity **once** as a shared geometry + shared material `PrefabDef`, then place any number of copies declaratively in `instances[]` inside any scene's `gallery/<id>/scene.manifest.json` (e.g. [`gallery/campus-overview/scene.manifest.json`](../../gallery/campus-overview/scene.manifest.json)). Never clone materials or geometries per instance.

---

## 1. Anchor & Coordinate Conventions

All prefabs use **right-handed, Y-up, meters** coordinates:

| Anchor | Origin `(0, 0, 0)` | Forward / Outward | Notes |
| :--- | :--- | :--- | :--- |
| `'floor'` | Ground contact center (`Y = 0`) | `+Z` front | Lowest feet/pads must touch `Y = 0` (`min.y ≈ 0`). |
| `'wall'` | Wall finish datum (`Z = 0`) | `+Z` into room / outward from wall | `+X` = viewer's right (`along`), `+Y` = world up (`height`). |
| `'ceiling'` | Ceiling contact (`Y = 0`, drops along `-Y`) | `+Z` front | Mounted relative to `surfaces.ceilingY - dropMm / 1000`. |
| `'center'` | Bounding-box center | `+Z` front | Only for free-floating / symmetric props. |

### Wall-Mount Anti-Floating & Anti-Z-Fighting Invariants (`MountResolver`)
- **Flush / thin fixtures** (signs, notice boards, panels with local `minZ = 0`): always mount with `proudMm >= 1.5` (default `MountResolver` auto-clamps `< 1.5mm` to `1.5mm`, and `strictMounts: true` throws).
- **Seated 3D housings** (clocks, switches, wall boxes): extend a rear mounting lip slightly into the wall (`minZ = -0.00065`, i.e., `-0.65mm`) or specify `embedMm > 0` while keeping the visible front surface `>= 1.5mm` proud — mathematically eliminating both light-leak floating gaps and coplanar Z-fighting.

---

## 2. Minimal Prefab Example (`src/prefabs/campusBench.js`)

```js
import * as THREE from 'three';

export function registerCampusBenchPrefab(registry, T = THREE) {
  const frameMat = registry.getMaterial('bench_steel')
    ?? registry.registerMaterial('bench_steel', new T.MeshStandardMaterial({
      color: '#4b5058', roughness: 0.45, metalness: 0.35,
    }));

  // Use neutral white (0xffffff) on `colorable` materials so `setColorAt()`
  // works cleanly for both `colorShift` and arbitrary per-instance `tint`.
  const slatMat = registry.getMaterial('bench_slat')
    ?? registry.registerMaterial('bench_slat', new T.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.62, metalness: 0.02,
    }));

  const legsGeo = new T.BoxGeometry(1.5, 0.42, 0.44);
  legsGeo.translate(0, 0.21, 0); // floor contact at Y = 0

  const seatGeo = new T.BoxGeometry(1.6, 0.05, 0.48);
  seatGeo.translate(0, 0.445, 0);

  return registry.register({
    id: 'campus-bench',
    version: '1.0.0',
    anchor: 'floor',
    nominalBounds: { w: 1.6, h: 0.47, d: 0.48 },
    parts: [
      { partId: 'legs', group: 'legs', geometry: legsGeo, material: frameMat },
      {
        partId: 'slats',
        group: 'seat',
        geometry: seatGeo,
        material: slatMat,
        colorable: true,
        baseColor: '#b9824a',
        tintScale: 1.0,
      },
    ],
    // Optional: non-uniform parametric sub-frames (still 1 InstancedMesh per part!)
    computePartTransforms(inst, nominal, Three = T) {
      const len = inst.params?.length ?? nominal.w;
      const sx = len / nominal.w;
      return {
        legs: new Three.Matrix4().makeScale(sx, 1, 1),
        seat: new Three.Matrix4().makeScale(sx, 1, 1),
      };
    },
  });
}
```

### Advanced Part Features
- **Per-instance color (`setColorAt`)**: set `colorable: true`, `baseColor`, and optional `tintScale` on a part; pass `colorShift: -0.05` (luminance multiplier `1 + shift`) or `tint: '#3b82f6'` on the placement instance.
- **Per-instance texture atlas UV (`aUvRect`)**: call `enableInstancedAtlasUv(material)`, set `uvMode: 'atlas-rect'` on the part (with normalized `[0, 1]` UVs), and pass `uvRect: [u0, v0, su, sv]` (or compute via `gridAtlasUvRect()` in `resolvePartUvRect`).
- **Nested `attachments[]`**: attach optional child prefabs (e.g., plaque on a bench or planter on a ledge) relative to the parent instance's root frame.

---

## 3. Two-Step Live Wiring into Any Gallery Scene

1. **Register the prefab** in [`src/prefabs/index.js`](./index.js) inside `registerCampusPrefabs(registry, T)`.
2. **Add placements** to `instances[]` in `gallery/<id>/scene.manifest.json`:

```json
{
  "id": "forecourt/bench-01",
  "prefab": "campus-bench",
  "mount": { "type": "floor", "x": -12.5, "z": 18.0, "yaw": 0 },
  "params": { "length": 1.8 },
  "tint": "#a87442"
}
```

Each gallery scene's `index.js` calls `mountManifestInstances()` automatically for any non-empty `instances[]` (and adds **zero** nodes or draw calls when `instances` is empty `[]`).

Run `npm run test:prefab` and `npm run verify` before committing. See [`CONTRIBUTING.md`](../../CONTRIBUTING.md) for full repository rules.
