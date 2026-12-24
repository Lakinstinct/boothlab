<p align="center">
  <img src="docs/logo.svg" width="96" height="96" alt="BoothLab logo">
</p>

# BoothLab

[![build](https://github.com/Lakinstinct/boothlab/actions/workflows/build.yml/badge.svg)](https://github.com/Lakinstinct/boothlab/actions/workflows/build.yml)

A desktop photo booth for events, built around a layout template engine and a print-scale canvas editor.

This is the first test build (0.1.0): the app shell, the template engine and the canvas editor. Camera capture, printing, packaging and an installer are not in it yet.

## Screenshots

These are captures from the app itself, taken by `npm run smoke`.

| Dark theme | Light theme |
| --- | --- |
| ![BoothLab in the dark theme](docs/screenshots/window-dark.png) | ![BoothLab in the light theme](docs/screenshots/window-light.png) |

| Export, bundled demo strip (600x1800 at 300 dpi) | Export, Photobooth Project 2x4 collage (1800x1200) |
| --- | --- |
| ![Exported demo strip](docs/screenshots/export-demo-strip.png) | ![Exported 2x4 collage](docs/screenshots/export-collage-2x4.png) |

## What this build does

- **App shell.** An Electron window with a template list, a canvas stage, an inspector and a status bar. Light, dark and system themes, warm white in light mode and near black in dark mode.
- **Template engine.** Reads two layout formats and normalises them to one model: canvas size, dpi, background colour, optional frame overlay, and one rectangle per photo slot.
  - Photobooth Project collage JSON, the format most open-source booths use. Slot geometry may be written as arithmetic against the canvas size (`"x*0.02"`, `"1.5 * y * 0.40812"`) and is evaluated by a small parser with no `eval`.
  - BoothLab template JSON, the same data with an explicit format version, dpi and overlay path.
- **Canvas editor.** Built on Fabric.js. Each slot is a clipping rectangle: a photo dropped into a slot is scaled to cover it, can be dragged to pan inside it, and zooms with the wheel or the inspector slider without ever showing a gap.
- **Layout mode.** Drag, resize or rotate slot rectangles; the inspector shows and edits exact x, y, width, height and rotation.
- **Undo and redo** across layout edits, photo placement and photo framing.
- **Export.** Renders the composite at template resolution, 1x, 2x or 4x, with the frame overlay on top.
- **Save template.** Writes the layout, including which photo sits in which slot, as BoothLab JSON.
- **Smoke test.** `npm run smoke` drives the editor without a person at the keyboard, on both a bundled template and a third-party collage file, and writes proof images (window screenshots and exported PNGs).

## What is not in this build

- No camera work: no capture, no tethering, no live view.
- No printing, no print routing, no paper calibration.
- No installer, no packaging, no auto-update.
- Caption text in collage files is parsed and kept, but not drawn on the canvas yet.
- HEIC and TIFF files can be picked in the file dialog; whether they decode depends on the Electron build's image support.

## Run it

Requires Node.js 20 or newer.

```
npm install
npm start
```

Tests (template engine, geometry, and every bundled template):

```
npm test
```

Smoke test, which opens the app, drives the editor and writes proof images to a temporary folder:

```
npm run smoke
```

On a headless Linux box, run it under a virtual display: `xvfb-run -a npm run smoke`.

## Template format

A BoothLab template is plain JSON:

```json
{
  "format": "boothlab.template/1",
  "name": "Demo strip, three up",
  "width": 600,
  "height": 1800,
  "dpi": 300,
  "background": { "color": "#F5F1EA" },
  "overlay": { "image": "app/assets/overlay-demo.png", "mode": "once" },
  "slots": [
    { "x": 18, "y": 18, "width": 564, "height": 594, "rotation": 0 }
  ]
}
```

Width and height are in pixels at the template's dpi, so a 600x1800 strip at 300 dpi is 2x6 inches. `overlay.image` is drawn above the photos and is where a printed frame, border or caption band lives.

A Photobooth Project collage file works as it is: a `layout` array of `[x, y, width, height, rotation, applyFrame]` entries, either as the root array or inside an extended object with `width`, `height`, `background_color` and `frame`. Bundled examples from that project are in `templates/` with its MIT licence beside them.

## Project layout

```
electron/       desktop shell: window, menus, file dialogs, smoke runner
app/            renderer: HTML, CSS, editor, template engine, theme
app/vendor/     Fabric.js, copied from npm so the app has no build step
app/assets/     demo overlay and the test photos the smoke test uses
templates/      bundled layouts, including third-party collage files
test/           node:test suites for the engine, the geometry and the templates
```

## Licence

GPL-3.0-or-later. See `LICENSE`. Third-party components and their licences are listed in `THIRD_PARTY.md`.

Changes are recorded in `CHANGELOG.md`. How to contribute, including the branch and pull request rules, is in `CONTRIBUTING.md`. Security posture and reporting are in `SECURITY.md`.

## Next milestone

Camera capture: a capture screen that drives a tethered camera, takes a shot, and hands it to the slot the operator picked, with the same template engine and editor behind it.
