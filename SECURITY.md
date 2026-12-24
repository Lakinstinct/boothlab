# Security

## Reporting

Open a private security advisory on the repository. Please do not open a public issue for a vulnerability.

## Posture in this build

- The renderer runs with `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`. It has no Node access; every file operation goes through the preload bridge and a narrow set of IPC handlers.
- The renderer loads local files only, under a Content-Security-Policy that allows no remote script, style or image origins.
- Links that would open a new window are handed to the operating system's browser and never loaded in the app.
- Template and asset paths coming from the renderer are resolved and rejected if they escape the application folder.
- Layout expressions are evaluated by a small arithmetic parser. There is no `eval`, no `Function` and no `vm` in the codebase.
- Templates are validated before they load: a slot that is empty, outside the canvas or of zero size stops the load with a message.

## Dependencies

The app ships with no third-party JavaScript from `node_modules`: the renderer imports the vendored Fabric.js browser build, and Electron supplies the runtime. `npm audit --omit=dev` reports no vulnerabilities.

A full `npm audit` does report advisories in Fabric.js's optional Node-side dependencies (`jsdom` and its `parse5`), which Fabric installs for server-side rendering. The app never loads that code path; the vendored file is the browser build. Refresh the vendored file only from a pinned Fabric.js version, with `npm run vendor:fabric`.

## Known gaps

- Builds are not code signed yet, so a downloaded build carries no publisher signature.
- There is no auto-update channel yet. When one is added it must verify a signature before applying anything.
- The file dialogs accept any path the operator picks. That is deliberate, and it means the app reads whatever is selected.
