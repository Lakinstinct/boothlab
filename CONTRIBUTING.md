# Contributing

## Workflow

1. Open an issue describing the change before writing code for anything larger than a fix.
2. Branch from `main`: `feat/<short-name>`, `fix/<short-name>` or `chore/<short-name>`.
3. Keep `main` for releases. Work lands through a pull request, never by pushing to `main` directly.
4. A pull request needs a description of the change, the tests that cover it, and the screenshots the change affects.
5. Commit before you publish or deploy anything, so a running build always has a commit behind it.

## Before opening a pull request

```
npm install
npm test
npm run smoke
```

`npm run smoke` opens the app, drives the editor and writes window screenshots and exported PNGs. Attach those to the pull request when the change is visual. On a headless machine, run it as `xvfb-run -a npm run smoke`.

## Code expectations

- Plain ES modules, no build step. The renderer runs from source.
- English only in code, comments, UI strings and commit messages.
- A new template format needs a reader in `app/src/template-engine.js`, a case in `test/template-engine.test.mjs`, and a bundled example.
- Geometry maths goes in `app/src/geometry.js` with a unit test, and stays free of canvas code.
- Third-party code is bundled, not rewritten. Add it to `THIRD_PARTY.md` with its version and licence.
- Keep the repository description-free: no product description, no screenshots, no feature list. Build and run instructions only.

## Licence

Contributions are accepted under GPL-3.0-or-later, the licence the project ships under.
