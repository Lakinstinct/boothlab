# BoothLab

[![build](https://github.com/Lakinstinct/boothlab/actions/workflows/build.yml/badge.svg)](https://github.com/Lakinstinct/boothlab/actions/workflows/build.yml)

Source only. Build, run and test instructions are below.

## Requirements

Node.js 20 or newer.

## Build and run

```
npm install
npm start
```

## Test

```
npm test
npm run smoke
```

`npm run smoke` opens the app, drives it without a person at the keyboard, and writes proof images to a temporary folder. On a headless machine run it under a virtual display: `xvfb-run -a npm run smoke`.

## Layout

```
electron/       desktop shell and the capture service
app/            renderer: HTML, CSS, editor, template engine, theme
app/vendor/     Fabric.js, copied from npm so the app has no build step
app/assets/     bundled demo assets and test frames
templates/      bundled layout files
resources/      the bundled camera layer, filled by npm run camera:fetch
scripts/        test runner and the vendored-file refresh
test/           node:test suites
```

## Licence

GPL-3.0-or-later. See `LICENSE`. Third-party components and their licences are listed in `THIRD_PARTY.md`. Changes are recorded in `CHANGELOG.md`.
