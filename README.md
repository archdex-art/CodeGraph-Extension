# CodeGraph Companion

A VS Code client for **CodeGraph** — brings a running CodeGraph
server's health score, symbol-level code intelligence, and deterministic
7-agent remediation swarm directly into the editor: real Problems-panel
diagnostics, callers/callees/impact/cycle/dead-code lookups from the
command palette, verified fix diffs, and Graph-RAG context generation.

**This is a standalone client extension.** It talks to CodeGraph purely
over its REST API (`http://localhost:4000` by default) and never imports
from or modifies the CodeGraph repository's source — the two projects are
fully decoupled; if CodeGraph's API contract changes, only this
extension's `src/api/types.ts`/`src/api/client.ts` need updating.

## What it does

| Feature | Command | Backed by |
|---|---|---|
| Health score in the status bar | — (auto) | `GET /api/repos/:id` |
| Connect a workspace to a repo (auto-detects git remote, or index fresh) | `CodeGraph: Connect Workspace to a Repo` | `GET /api/repos`, `POST /api/index` |
| Run the agent swarm → real Problems-panel diagnostics + sidebar tree | `CodeGraph: Run Agent Swarm` | `GET /api/repos/:id/agents` |
| Symbol search (live, as you type) | `CodeGraph: Search Symbols` | `/intel?op=search` |
| Callers / callees / impact of the symbol under your cursor | `CodeGraph: Show Callers/Callees/Impact` | `/intel?op=callers\|callees\|impact` |
| Circular dependencies, dead code, hub symbols | `CodeGraph: Find Cycles/Dead Code/Hubs` | `/intel?op=cycles\|deadcode\|hubs` |
| Generate a verified fix (sandboxed, re-indexed, real unified diff) | `CodeGraph: Generate Verified Fix` | `POST /api/repos/:id/fix` |
| Graph-RAG context for a task (seeded, expanded, token-budgeted prompt) | `CodeGraph: Generate Graph-RAG Context for Task` | `/intel?op=context` |
| Open the full report (3 visualizations, built-in editor) | `CodeGraph: Open Full Report in Browser` | deep link to `/repos/:id` |

The three rich visualizations (Architecture flowchart, Circle-pack,
Network) and the built-in Monaco editor are CodeGraph's own polished,
already-built web UI — this extension deliberately doesn't try to
re-implement them in a webview. It focuses on what only an IDE-native
integration can give you: diagnostics in the Problems panel, jump-to-symbol
from the command palette, and native diff viewing.

## Setup

1. **Run a CodeGraph server** (see `../CodeGraph/README.md`):
   ```bash
   cd ../CodeGraph/app
   npm install
   npm run dev              # http://localhost:4000
   ```
2. **Build this extension**:
   ```bash
   npm install
   npm run package          # tsc typecheck + esbuild bundle -> bundle/extension.js
   ```
3. **Run it** — press **F5** in VS Code (uses `.vscode/launch.json`, builds first via the `codegraph: build` task) to open an Extension Development Host, or package + install a `.vsix` (see below).
4. In the dev host, open the repo you want CodeGraph on, then run **CodeGraph: Connect Workspace to a Repo**. It will:
   - detect your workspace's git `origin` remote and offer to link it to a matching already-indexed repo, or
   - let you pick from every repo already indexed on the server, or
   - index a new repo by git URL, or
   - (if the server allows local access — true by default outside `NODE_ENV=production`) index this workspace folder directly.
5. Run **CodeGraph: Run Agent Swarm** to populate the Problems panel and the **CodeGraph → Findings** sidebar.

## Settings

| Setting | Default | Purpose |
|---|---|---|
| `codegraph.serverUrl` | `http://localhost:4000` | Base URL of your CodeGraph server |
| `codegraph.basicAuthUser` / `codegraph.basicAuthPassword` | empty | Only needed if the server has `CG_BASIC_AUTH_PASSWORD` set |
| `codegraph.requestTimeoutMs` | `15000` | Timeout for ordinary requests (Run Agent Swarm / Generate Fix use longer timeouts automatically — they run synchronously server-side and can take tens of seconds to minutes) |

## Known limitations (honest, not hidden)

- **Single-root workspaces only.** Multi-root workspace support (linking each folder to a different repo) isn't implemented — the extension always operates against `workspaceFolders[0]`.
- **Diagnostics assume your local working tree matches what CodeGraph indexed.** Findings/symbols carry repo-relative `file`/`line` from CodeGraph's own server-side clone; if you've since edited or pulled, line numbers can drift. Re-run **Connect** → re-index (or **Refresh**) after a pull.
- **"Symbol at cursor" is a heuristic, not exact.** The API only returns `line`/`endLine` per symbol (no column-level ranges), so `showCallers`/`showCallees`/`showImpact` pick the smallest symbol range containing the cursor, falling back to the nearest preceding symbol. Verified accurate against a real 123-symbol repo (`expressjs/express`) during development, but it is not LSP-grade resolution.
- **Cycle navigation is name-based.** `GET /intel?op=cycles` returns symbol *names*, not ids (a server-side API characteristic, not a client limitation) — jumping to a cycle member re-resolves the first name against the already-loaded symbol graph, which can pick the wrong symbol if multiple functions share a name.
- **No GitHub OAuth import flow.** CodeGraph's "sign in with GitHub to browse your private repos" flow is a full browser OAuth redirect dance designed for its own frontend; this extension only supports the primary "paste a public git URL" and "index a local folder" flows. `Generate Verified Fix`'s optional real-PR mode does accept a personal access token, entered once via a password-masked input box and never persisted.

## Development

```bash
npm install
npm run build     # tsc typecheck -> dist/ (never executed directly)
npm run bundle     # esbuild -> bundle/extension.js (the artifact that actually runs)
npm test           # vitest — 32 tests over pure logic: API client (mocked fetch),
                    # job polling (injected delay, no real timers), symbol-at-cursor
                    # heuristic, finding->diagnostic-severity mapping, git URL matching
npm run lint
```

Verified during development against a live CodeGraph server indexing
`expressjs/express` end-to-end (123 symbols, 94 resolved calls, 14 cycles,
49 dead functions, 69 agent findings — matching CodeGraph's own published
benchmarks exactly) — every API method in `src/api/client.ts` was exercised
against real responses, not just the vendored type contract.

### Project layout
```
src/
  api/          client.ts (HTTP client, mockable via global fetch) + types.ts (vendored API contract)
  commands/     one file per command group (connect, intel, agents, context, misc)
  treeView/     Findings sidebar TreeDataProvider
  session.ts     central state: linked repo, cached RepoDetail/RemediationPlan, client lifecycle
  config.ts       typed settings reader
  repoLink.ts      workspace<->repoId persistence (workspaceState)
  repoMatching.ts   git URL normalization + matching (pure, unit-tested)
  gitRemote.ts       `git remote get-url origin` detection
  indexing.ts         job-polling state machine (pure, unit-tested)
  diagnostics.ts       Finding[] -> Problems-panel DiagnosticCollection
  findingSeverity.ts    Finding -> diagnostic severity/message mapping (pure, unit-tested)
  symbolAtCursor.ts      cursor -> nearest symbol heuristic (pure, unit-tested)
  statusBar.ts            health-score status bar item
  extension.ts             activation entry point
```

## License

MIT — see `LICENSE`.
