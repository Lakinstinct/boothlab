# Bundled camera layer

The app talks to cameras through libgphoto2, as a child process. The binary is
bundled here, never installed on the system:

```
resources/camera/<platform>/gphoto2[.exe]
```

`<platform>` is the Node platform name: `win32`, `linux`, `darwin`.

`npm run camera:fetch` fills this folder from `manifest.json`. An entry needs a
download URL and the sha256 of the archive; the script verifies the hash before
it unpacks anything, and refuses to run without one.

Nothing here is committed except this file and `manifest.json`. The Windows build
of gphoto2 is not something the project can produce itself, so the build machine
supplies it and records the hash it used.

## Licence

libgphoto2 is LGPL-2.1. It runs as a separate process, which keeps the app's own
code under its own licence and keeps the library replaceable: drop a different
build in this folder and the app uses it. Source for the exact build is linked in
`THIRD_PARTY.md`.
