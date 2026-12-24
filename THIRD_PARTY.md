# Third-party components

BoothLab is distributed under GPL-3.0-or-later. It bundles or links the components below. Their licences are compatible with that, and their notices are kept here.

| Component | Version | Licence | Used for | Where |
| --- | --- | --- | --- | --- |
| Electron | 45.x | MIT | desktop shell, Chromium renderer | `package.json` |
| Chromium | bundled with Electron | BSD-3-Clause and others | rendering engine inside Electron | `node_modules/electron` |
| Node.js | bundled with Electron | MIT | main process runtime | `node_modules/electron` |
| Fabric.js | 7.4.0 | MIT | canvas editor, clipping rectangles, export | `app/vendor/fabric.mjs` (sha256 `ec0f61439be4c27722f9857033b3ed5d3bad8a96a1f4285a78525b3d6047f252`) |
| Photobooth Project collage layouts | dev branch, 2025-12 | MIT, Copyright (c) 2016 Andre Rinas | bundled layout files in `templates/` | `templates/LICENSE-PhotoboothProject.txt` |

Fabric.js is a development dependency: the renderer imports the vendored browser build in `app/vendor/fabric.mjs`, so nothing from `node_modules` ships with the app. Refresh the vendored file with `npm run vendor:fabric`. Fabric's own optional Node-side dependencies (`jsdom`, `canvas`) are never loaded by the app.

The demo overlay (`app/assets/overlay-demo.png`) and the test photos (`app/assets/test-*.jpg`) were generated for this project and carry the project licence.

## Note on the licence choice

The project is GPL-3.0-or-later because the booth is meant to bundle GPL components (image processing and camera libraries) as the build grows. Starting under the same licence keeps that simple: everything that links into the app is compatible from the first commit.
