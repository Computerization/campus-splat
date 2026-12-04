# Campus model

This project reconstructs the campus as interactive Three.js scenes from photographs and video. The aim is to represent recognizable buildings, spaces, and their connections in as much detail as the supplied material supports.

## Models

- [Connected campus](campus.html) brings the forecourt, playground, and courtyard garden into one scene. Choose **Walk the route** to follow the route between them.
- [Entrance forecourt, Buildings A and D](Areas/campus-front-gate.html) covers the front gate and gatehouse, forecourt, A Building facade and entrance lobby, the connecting frontage, and D Building's glazed frontage and first-floor lobby. Use the view buttons and the reference panel to compare the model with labeled photographs and selected video frames.
- [Teaching building courtyard](Areas/campus-courtyard.html) covers the central courtyard, garden, and surrounding corridors, including an upper gallery.
- [Playground](Areas/campus-playground.html) includes the courts, running track, glazed gallery approach, and garden passage. Its reference panel contains selected frames from the playground video.

The models embed Three.js and their reference images. Open any HTML file directly in a browser with WebGL enabled. Use W/A/S/D to move, Space to rise, and Shift to descend. Drag to look around in ground-level views, or drag to orbit in overview views. Scroll or pinch to zoom. The connected campus and playground include touch arrows and a guided walk.

## Evidence and limitations

The front-gate model uses labeled A and D photographs and frames selected from the front-gate video. The courtyard model draws on photographs and video of the courtyard and corridors. The playground model uses frames from the playground video. Source material is stored locally in `materials/`, which is ignored by Git.

Building A is the main teaching building at the left of the forecourt when facing the buildings. Building D is the lower building to its right, with rounded glazed ends. The A entrance lobby has an honor display on the left and a campus miniature on the right. In D, the anniversary display faces the entrance, the curved window and I ♥ WFLA letters are to the left, and the kiosk is on the right.

The models are visual reconstructions. Dimensions, some connections, rooflines, and unseen surfaces are approximate. The gate-to-playground distance and connecting strip in the combined model are estimates. Areas outside the available views may be left empty until more evidence is available. People in the source material are excluded from the models.

## Project layout

- `Areas/` contains the standalone interactive HTML models.
- `campus.html` combines the modeled areas into a single scene.
- `materials/` contains local source photos and video. Its contents are not tracked.
- `package.json` declares Three.js and Vite dependencies. The current HTML files can be opened without installing them.

Camera navigation instructions and model notes are available within each scene.
