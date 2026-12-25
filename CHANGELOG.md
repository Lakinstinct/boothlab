# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2025-12-25

- Capture service in the desktop shell: source detection and a route chain of libgphoto2 over PTP, then Windows Portable Devices, then a video input, with a watched folder and a generated-frame source beside it.
- Capture screen: source picker with setup state, live view, countdown, shutter, shot strip, and the shot going straight into the next free slot of the open layout.
- The camera layer is bundled under `resources/camera/<platform>/`, filled by `npm run camera:fetch` from a manifest with a verified sha256, and used as a child process rather than a system install.
- Tests for the route chain, the device parsers, the libgphoto2 driver against a stand-in binary, and the watched-folder route end to end.

## [0.1.0] - 2025-12-25

- First test build.
- Fixed the test run on Windows: test files are resolved by `scripts/run-tests.mjs` instead of relying on shell glob expansion.
- Fixed the bundled demo assets so captions stay inside their bands at 1x, 2x and 4x.
