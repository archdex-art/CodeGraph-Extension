# Contributing to CodeGraph Local

Thanks for considering a contribution. This is a small, standalone VS Code extension — the workflow is intentionally lightweight.

## Setup

```bash
npm install
```

## Development loop

Press **F5** in VS Code (or run the "Run CodeGraph Local" launch config) to build (`npm run package`, via the `codegraph: build` task) and open an Extension Development Host with this repo loaded.

For a tight edit/rebuild loop without relaunching the host:

```bash
node esbuild.config.mjs --watch
```

## Before opening a PR

Run the same checks CI runs, in this order:

```bash
npm run build      # tsc -b — strict typecheck of src/
npx tsc --noEmit -p webview-ui/tsconfig.json   # typecheck the webview UI
npm run lint        # eslint src --ext .ts
npm test            # vitest run — engine + protocol unit tests
npm run bundle       # esbuild -> bundle/extension.js and media/webview.js
```

All five must pass cleanly (`ci.yml` runs the same sequence on every push/PR to `master`).

## Code conventions

- `src/tsconfig.json` is `strict` with `noUncheckedIndexedAccess` and `noImplicitOverride` — keep new code compiling clean under both, and avoid `any` (`@typescript-eslint/no-explicit-any` is a lint warning, not an error, but treat it as one).
- The engine (`src/engine/**`) is pure, dependency-injected logic with no `vscode` import — keep it that way so it stays unit-testable without the Extension Development Host. `vscode` API usage belongs in `src/commands/**`, `src/extension.ts`, `src/statusBar.ts`, `src/diagnostics.ts`, and `src/treeView/**`.
- New engine logic should ship with a colocated `*.test.ts` (see any existing `src/engine/*.test.ts` for the estabished `describe`/`it` style — fixtures are built as plain object literals, not mocking frameworks).
- Match the existing code style (the repo has no Prettier config; follow the formatting already present in the file you're editing).

## Commit messages

Write a clear, descriptive summary of what changed and why — see `git log` for the existing style. There's no enforced prefix convention (no Conventional Commits requirement).

## Reporting bugs / requesting features

Open a [GitHub issue](https://github.com/archdex-art/CodeGraph-Extension/issues) using the provided templates.
