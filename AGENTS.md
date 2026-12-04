# Campus modeling guidance

## Goal and current progress

Reconstruct the campus in detailed interactive Three.js scenes using the supplied photographs and videos. Match the visible architecture, materials, features, and relationships between spaces. Ignore people and backpacks when modeling. Use multiple labeled photos and carefully selected video frames to establish each viewpoint and its connection to the existing model. Keep undocumented spaces empty when the available evidence does not support a reconstruction. Treat proportions and unseen connections as estimates and identify meaningful uncertainty.

`Areas/campus-courtyard.html` models the teaching building's central courtyard, garden, surrounding corridors, and upper gallery.

`Areas/campus-front-gate.html` models the front gate and gatehouse, paved forecourt, main teaching building frontage, connecting frontage, and D Building. It includes more detailed first-floor lobbies for A and D. Its embedded reference panel relates source photographs and video frames to camera views.

A is the main teaching building on the left when facing the buildings from the forecourt. Its entrance lobby has an honor alcove to the left, display tables along oak-paneled walls, and a glass-covered campus miniature on the right. D is the lower building to the right of A, recognizable by its rounded glazed ends and connecting glazed frontage. Inside D, the 1996–2026 display faces the entrance, the I ♥ WFLA letters are at the curved glazing to the left, and the kiosk is on the right. These identifications were confirmed by the user. Interior dimensions and exact connections beyond the visible areas remain approximate.

## Files and source material

- Before each new modeling task, copy the latest existing model or models into Past Versions/. Preserve earlier snapshots by using distinct names rather than overwriting them.
- Place standalone area models in Areas/.
- After completing each new model or area, update README.md to describe it and its controls and relevant limitations.
- Look for source photographs and video in `materials/`. This folder is ignored by Git.
- Unless otherwise indicated, use only the materials in the subfolder specified in the user's prompt. For example, if the user specifies `materials/Playground 1`, do not use materials from `materials/Garden 1` or `materials/Front Gate 1`.
- When source materials show conflicting elements at the same location, follow the source showing fewer elements. For example, if a photograph shows a fence and a video frame shows no fence at that position, omit the fence from the model.
- The existing HTML models embed Three.js and reference images and work when opened directly in a WebGL-capable browser. Preserve that standalone behavior for future area models unless the user requests a different setup.
- `node_modules/` is a local dependency directory. Temporary work under its cache is not a durable source of truth. Read the actual HTML before changing an existing model.
- `package.json` lists Three.js and Vite. Avoid requiring a server or network access for the existing standalone scenes.

## Interaction and presentation

Add W/A/S/D movement to every future modeling deliverable, with Space to move up and Shift to move down. Provide a usable camera height and movement speed, support simultaneous keys, stop movement when focus is lost, and avoid capturing keys while users interact with form controls. Keep movement compatible with the scene's other camera controls. Clearly describe the controls in the interface and verify them in a browser.

Use `Areas/campus-front-gate.html` as the visual reference for a consistent HTML demonstration style. Follow its light, restrained interface, red accent, title card, preset view buttons, accessible controls, responsive layout, and photo/video reference panel where those features fit the scene. Keep individual models easy to explore on desktop and mobile. When updating existing models, preserve their useful views and interactions.

For each modeling change, compare important landmarks and viewpoints with the original evidence, check the spatial relationships between photographed areas, and render the result in a browser. Verify navigation, reference links, mobile layout, and standalone loading when those behaviors are affected. Describe remaining uncertainty in the model or handoff.
