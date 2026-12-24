# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2025-12-25

- Capture service in the desktop shell: source detection, route selection, and four capture routes (gphoto2, digiCamControl, a watched folder, and a generated-frame source for machines with no camera).
- Capture screen: source picker with setup state, live view, countdown, shutter, shot strip, and the shot going straight into the next free slot of the open layout.
- Capture settings stored beside the app data: watched folder, digiCamControl path, countdown length.
- Tests for the route decision and the device parsers.

## [0.1.0] - 2025-12-25

- First test build.
- Fixed the test run on Windows: test files are resolved by `scripts/run-tests.mjs` instead of relying on shell glob expansion.
- Fixed the bundled demo assets so captions stay inside their bands at 1x, 2x and 4x.
