# Campus model

This project reconstructs the campus as interactive Three.js scenes from photographs and video. The aim is to represent recognizable buildings, spaces, and their connections in as much detail as the supplied material supports.

## Models

- [Entrance forecourt, Buildings A and D](Areas/campus-front-gate.html) covers the front gate and gatehouse, forecourt, A Building facade and entrance lobby, the connecting frontage, and D Building's glazed frontage and first-floor lobby. Use the view buttons and the reference panel to compare the model with labeled photographs and selected video frames.
- [Teaching building courtyard](Areas/campus-courtyard.html) covers the central courtyard, garden, and surrounding corridors, including an upper gallery.

The models are separate HTML files with Three.js and reference images embedded. Open either HTML file directly in a browser with WebGL enabled. The front-gate model provides preset views, orbit controls outdoors, and fixed interior viewpoints with drag-to-look. Its reference panel links each supplied A and D photograph and selected video frames to a model view.

## Evidence and limitations

The current front-gate model uses the labeled A and D photographs and frames selected from the front-gate video. The previous courtyard model draws on photographs and video of the courtyard and corridors. Source material is stored locally in `materials/`, which is ignored by Git.

Building A is the main teaching building at the left of the forecourt when facing the buildings. Building D is the lower building to its right, with rounded glazed ends. The A entrance lobby has an honor display on the left and a campus miniature on the right. In D, the anniversary display faces the entrance, the curved window and I ♥ WFLA letters are to the left, and the kiosk is on the right.

The models are visual reconstructions. Dimensions, some connections, rooflines, and unseen surfaces are approximate. Areas outside the available views may be left empty until more evidence is available. People in the source material are excluded from the models.

## Project layout

- `Areas/` contains the standalone interactive HTML models.
- `materials/` contains local source photos and video. Its contents are not tracked.
- `package.json` declares Three.js and Vite dependencies. The current HTML files can be opened without installing them.

Camera navigation instructions and model notes are available within each scene.
