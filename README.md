# WFLA Campus Modelling (v2 Multi-Scene Gallery Architecture)

Modular, AI-friendly Three.js 3D campus & architectural reconstruction platform featuring a decoupled **`gallery/`** multi-scene registry, a two-tier **`src/engine/lighting/`** pipeline, a room-agnostic **`src/engine/prefab/`** instancing engine (`campus-scene/1.0`), a dual-target **`esbuild`** bundler (`dist/web/` + tree-shaken single-file offline `dist/portable/<id>.html`), and built-in Agent CLI tools.

> The original standalone models remain available alongside the modular gallery. They include newer navigation fixes and can still be opened directly.

---

## Gallery Scenes (`gallery/index.json`)

| Scene ID | Title | Lighting Tier | Description |
| :--- | :--- | :--- | :--- |
| **`campus-overview`** | Campus Overview | `standard` | Full campus exterior (front gate & forecourt, Buildings A/D, playground & track, central courtyard garden). Bit-exact parity with `master:campus.html` (`608,784` Matrix4 floats `maxDiff=0`, `130/130` SHA-256 assets). |
| **`boardwalk-entrance`** | 内院 · 木栈道入口 | `standard` | Four-bay architectural courtyard boardwalk & 2F/3F glazed corridors with real-photo comparison, cutaway view, and parallax sweep. |
| **`classroom-5f`** | 五楼教室 · 实物与光影 | `physical-baked` | High-precision 5th-floor classroom interior (29 measured desks/chairs, wall fixtures, props) running the full Tier-2 physical-baked lighting, spatial visibility shadows, 3D bounce field, and box-projected PMREM + planar screen reflections. |

---

## Standalone models

The original [connected campus](campus.html), [courtyard](Areas/campus-courtyard.html), [front gate](Areas/campus-front-gate.html), [playground](Areas/campus-playground.html), and [A Building fifth floor](Areas/campus-a-fifth-floor.html) open directly in a WebGL-capable browser. The fifth-floor standalone model includes two classrooms, connecting galleries, the lift and stair landings, video references, and a classroom splat comparison. The gallery classroom is a separate reconstruction.

Use W/A/S/D to move, Space to rise, Shift to descend, drag to look or orbit, and scroll or pinch to zoom. The source videos and PLY are in the ignored `materials/` directory. Dimensions and connections outside the recorded views are approximate.

The imported gallery omitted the classroom material profiles. The gallery classroom currently uses its original materials while retaining the rest of its lighting setup. Its appearance may differ from the contributor's calibrated version until that file is supplied.

## Architecture Overview

- **Decoupled `gallery/<id>/` scenes**: Every scene is completely self-contained (`scene.manifest.json`, `index.js`, `model/` or `zones/`, `assets/`) and exports one uniform `createGalleryScene(T, renderer, options)` contract. Adding a new room or zone never touches unrelated scenes.
- **Unified Gallery Viewer (`src/viewer/`)**: Automatically discovers scenes from `gallery/index.json`, switches scenes via dropdown or `?scene=<id>` with full GPU disposal, exposes `window.__gallery` for automation, and dynamically mounts the Tier-2 **Lighting / Shadow / Reflection** toggle panel ONLY when the active scene provides a `lighting` controller (`classroom-5f`).
- **Two-tier `src/engine/lighting/` (100% asset-free)**:
  - **Tier 1 (`standard`)**: Lightweight Hemisphere + Directional sun + optional PMREM env probe (`src/engine/lighting/standard.js`).
  - **Tier 2 (`physical-baked`)**: Finite-area `RectAreaLight`s, PBR finish classifier, 11-emitter floor visibility, wall-contact AO, 3D surface bounce/proximity transport, and box-projected PMREM + off-axis planar reflections (`src/engine/lighting/{rig,materials,visibility,wall-contact,transport,reflections,probes}.js`). Because all bake textures live inside `gallery/<id>/assets/`, `standard`-tier portable builds tree-shake Tier-2 bakes completely out (`campus-overview.html = 7.22 MiB`, `boardwalk-entrance.html = 4.92 MiB`).
- **Generic Entity/Prefab engine (`src/engine/prefab/`)**: Multi-part `InstancedMesh` batching (`PrefabRegistry`, `SceneInstancer`, `MountResolver`, `atlasMaterial`, `manifestAdapter`) wired via a zero-overhead `instances[]` hook in every scene.
- **Dual-target esbuild pipeline (`tools/build.mjs`)**:
  - **Target A (`dist/web/`)**: Code-split ESM web viewer with Gallery Switcher + incrementally synced external `assets/`.
  - **Target B (`dist/portable/<id>.html`)**: Tree-shaken single-file offline HTML (plus `dist/portable/campus.html` alias for `campus-overview`) with strict offline CSP and Three.js MIT license — zero server required (`file://`).
- **Agent & Contributor CLI (`tools/`)**: Scaffold new scenes (`new-scene`), audit geometry/floor/wall/Z-fighting in Node (`audit-geometry`), capture 6-view labeled contact sheets in 1 Headless Chrome pass (`contact-sheet`), and run full asset/syntax/parity verification (`verify`, `test:prefab`).
- **Contributor & AI Agent Handbook**: See **[`CONTRIBUTING.md`](./CONTRIBUTING.md)** for full authoring, PRNG, Prefab, Lighting, and Visual QA rules.

---

## Directory Structure

```text
Threejs-Campus-Modelling/
├── CONTRIBUTING.md                     # Contributor & AI agent workflow rules, PRNG, Prefab & Lighting guide
├── index.html                          # Unified Gallery Viewer HTML shell template
├── package.json                        # ESM config & dev/build/verify/agent CLI scripts
├── gallery/
│   ├── index.json                      # Master scene registry (drives viewer switcher & CLI tools)
│   ├── campus-overview/                # Campus exterior (zones/, data/, assets/, scene.manifest.json, index.js)
│   ├── boardwalk-entrance/             # Courtyard boardwalk (model/, assets/, scene.manifest.json, index.js)
│   └── classroom-5f/                   # 5F classroom interior (model/, assets/, lighting-config.js, scene.manifest.json, index.js)
├── src/
│   ├── engine/
│   │   ├── rng.js                      # Deterministic 32-bit LCG PRNG (`createRng`, save/restore)
│   │   ├── materials.js                # Shared CanvasTexture / TextureLoader / PBR helpers
│   │   ├── batcher.js                  # Shared InstancedMesh batchers & primitives
│   │   ├── prefab/                     # Generic room-agnostic Entity/Prefab instancing & mount engine
│   │   └── lighting/                   # Unified two-tier lighting engine (standard + physical-baked, 0 scene assets)
│   ├── prefabs/                        # Contributor prefab registry (`index.js`) & authoring guide (`README.md`)
│   └── viewer/                         # Unified Gallery Viewer (`app.js`, `style.css`)
├── tools/
│   ├── build.mjs                       # Dual-target esbuild bundler (`--target web|portable|all --scene <id|all>`)
│   ├── dev.mjs                         # Local HTTP dev server (`[--scene <id>]`) + auto-rebuild
│   ├── new-scene.mjs                   # Scene scaffolder (`<id> [--dry-run]`)
│   ├── audit-geometry.mjs              # Node Three.js geometry/floor/wall-mount/Z-fight auditor (`--scene <id> [--json]`)
│   ├── contact-sheet.mjs               # Headless Chrome CDP 6-view Visual QA contact sheet (`--scene <id> [--views 6] [--out path]`)
│   ├── verify.mjs                      # Multi-scene asset, syntax, contract & master-parity verifier (`[--scene <id|all>]`)
│   └── verify-prefab.mjs               # Generic Entity/Prefab & MountResolver test suite
└── dist/                               # Gitignored build outputs (`dist/web/`, `dist/portable/`, `dist/contact-sheets/`)
```

---

## Quick Start & CLI Commands

Requires **Node.js >= 18** (Python 3 + Pillow + Chrome/Chromium for `contact-sheet`).

```bash
# Install dependencies (three + esbuild)
npm install

# Start local dev server (http://127.0.0.1:5173 with live gallery switcher)
npm run dev
node tools/dev.mjs --scene classroom-5f

# Dual-target builds
npm run build                                               # dist/web/ (all) + dist/portable/<id>.html (all)
npm run build:web                                           # Code-split web viewer -> dist/web/
npm run build:portable                                      # All single-file portable HTMLs -> dist/portable/
node tools/build.mjs --target portable --scene classroom-5f # Tree-shaken single scene portable HTML

# Agent CLI tools
npm run new-scene -- my-new-room --dry-run                  # Preview scaffolding a new gallery scene
npm run audit-geometry -- --scene classroom-5f              # Floor-contact, wall-mount & coplanar Z-fight audit
npm run contact-sheet -- --scene campus-overview --views 6  # Capture 6 labeled views into 1 contact-sheet JPEG

# Mandatory verification suites
npm run verify                                              # All 3 scenes: manifests, assets, syntax, builds & master parity
node tools/verify.mjs --scene classroom-5f                  # Verify a single scene
npm run test:prefab                                         # Generic Entity/Prefab & MountResolver test suite (23 checks)
```

---

## Key Rules for Contributors & AI Agents

> Full details in **[`CONTRIBUTING.md`](./CONTRIBUTING.md)**.

1. **Scope edits to one `gallery/<id>/` directory** — never inspect or edit generated files under `dist/`.
2. **Zero Base64 `data:image/` in `src/` or `gallery/` source files** — store real binary `.jpg`/`.png`/`.webp` files under `gallery/<id>/assets/`.
3. **PRNG isolation**: Allocate a fresh `createRng(zoneSeed)` for every new scene/zone; preserve legacy `save()`/`restore()` checkpoints inside `campus-overview` Gate sub-zones.
4. **Use `contact-sheet` + `audit-geometry` during iteration**: Run `audit-geometry` (sub-second Node check) before rendering, and inspect 6 views in a single `contact-sheet` image instead of 6 separate screenshots.
5. **Verify before every commit**: Run `npm run build && npm run verify && npm run test:prefab`.
