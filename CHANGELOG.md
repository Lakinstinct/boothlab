# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

## [Unreleased]

### Planned
- Camera capture: a capture screen that puts a shot into the selected slot.
- Caption text from collage files drawn on the canvas.
- Print layout and paper calibration.

## [0.1.0] - 2025-12-25

First test build: the app shell, the template engine and the canvas editor.

### Added
- Electron app shell with a template list, canvas stage, inspector, status bar, menus and file dialogs.
- Template engine with two readers: Photobooth Project collage JSON (including arithmetic slot geometry such as `"x * 0.02"`) and BoothLab template JSON. Both normalise to one model and are validated before a template loads.
- Canvas editor on Fabric.js: one clipping rectangle per slot, cover-fit photo placement, drag to pan, wheel or slider to zoom, clamped so a slot is never left with a gap.
- Layout mode: move, resize and rotate slot rectangles, with exact values in the inspector.
- Undo and redo across layout edits, photo placement and photo framing.
- PNG export at template resolution in 1x, 2x or 4x, with the frame overlay drawn on top.
- Save template, including which photo sits in which slot.
- Light, dark and system themes.
- Nine bundled layouts: one demo strip and eight Photobooth Project collage files under their MIT licence.
- Caption-safe demo assets: the overlay text is measured to fit its band and the test frames keep their caption centred, so nothing is clipped at 1x, 2x or 4x.
- Test suites for the expression parser, the template engine, the geometry, the history stack and every bundled template, plus a smoke test that drives the editor with real input events and writes proof images.

### Known gaps
- No camera, no printing, no installer, no auto-update.
- Caption text in collage files is parsed and kept, but not drawn.
- HEIC and TIFF depend on the platform build's image support.
