# Build pipeline

Loam ships through `npx skills add` and `/plugin install`, neither of which run `npm install`. So the cloned repo must be self-contained: hooks and MCP server entrypoints need to run with no `node_modules` materializing in the user's tree. The build bundles every entrypoint with esbuild and vendors the runtime deps under `dist/`. **`dist/` is committed.**

## How `npm run build` works

`npm run build` invokes `node scripts/build.mjs`, which:

1. Cleans `dist/`.
2. Bundles each entrypoint with esbuild (`--platform=node --bundle --format=cjs --target=node18 --external:better-sqlite3 --sourcemap`):
   - `hooks/{reviewer,memory-inject,curator-scheduler,session-indexer}.js`
   - `mcp-server/index.js`
   - `mcp-server/src/lib/db.js` (kept as a separate bundle because `hooks/session-indexer.js` resolves it dynamically at runtime)
   - `mcp-server-honcho/index.js`
3. Copies static plugin assets into `dist/`: `.claude-plugin/`, `.mcp.json`, `hooks/hooks.json`, `commands/`, `skills/`, `lib/setup-merge.js`, `README.md`, `LICENSE`.
4. Vendors runtime native deps under `dist/node_modules/`: `better-sqlite3`, `bindings`, `file-uri-to-path`, `@modelcontextprotocol/sdk`. Node's resolver picks these up when the bundles `require('better-sqlite3')` or `require('@modelcontextprotocol/sdk/...')` from inside `dist/`.
5. Writes a minimal `dist/package.json` so Node treats `dist/` as a CommonJS root.

Set `LOAM_MINIFY=1` to enable minification (off by default to keep stack traces readable in v0). Sourcemaps are always emitted.

## Why `${CLAUDE_PLUGIN_ROOT}` works unchanged

`.mcp.json` and `hooks/hooks.json` use `${CLAUDE_PLUGIN_ROOT}/mcp-server/index.js` and `${CLAUDE_PLUGIN_ROOT}/hooks/<name>.js`. Claude Code sets `CLAUDE_PLUGIN_ROOT` to the install directory; if that directory is `dist/`, the existing relative paths resolve correctly. No path rewriting in the build step.

## What `dist/` contains

```
dist/
  .claude-plugin/        plugin + marketplace manifests
  .mcp.json              MCP server registration
  commands/              slash command markdown
  skills/                SKILL.md
  hooks/
    hooks.json
    reviewer.js          (bundled + .map)
    memory-inject.js     (bundled + .map)
    curator-scheduler.js (bundled + .map)
    session-indexer.js   (bundled + .map)
  mcp-server/
    index.js             (bundled + .map)
    src/lib/db.js        (bundled + .map; loaded by session-indexer at runtime)
  mcp-server-honcho/
    index.js             (bundled + .map)
  lib/setup-merge.js     (copied; invoked by /learning-loop-setup)
  node_modules/          vendored runtime deps (better-sqlite3, bindings, file-uri-to-path, @modelcontextprotocol)
  package.json           minimal CJS marker
  README.md
  LICENSE
```

## Native binary strategy

We ship **option (a) — `--external:better-sqlite3`** with the build host's prebuilt copied into `dist/node_modules/better-sqlite3/`. This means:

- **Same-platform users** (currently win32-x64, since the developer box is Windows) can run the bundle as-is.
- **Cross-platform users** (macOS, Linux) must run `npm install --omit=dev` once after cloning to materialize the right `better_sqlite3.node` for their ABI.

We chose this over downloading prebuilt tarballs from the better-sqlite3 GitHub releases because the download/extract path is more complex (requires `tar`, ABI version table, and reliable network in CI) and bringing it in for a v1 build would have crowded out other work. The CI matrix in `.github/workflows/build.yml` builds on all three platforms, so over time `dist/node_modules/better-sqlite3/build/Release/better_sqlite3.node` will get a binary for each target by virtue of whoever ran the release build last. Follow-up: switch to multi-arch vendoring with a runtime loader that picks based on `process.platform` + `process.arch`.

## Testing the bundle

Memory-inject smoke test (should print the `additionalContext` JSON):

```bash
LOAM_PLUGIN_ROOT="$(pwd)/dist" node dist/hooks/memory-inject.js < test/fixtures/stop-hook-payload.json
```

PowerShell equivalent:

```powershell
$env:LOAM_PLUGIN_ROOT = "$pwd\dist"
Get-Content test\fixtures\stop-hook-payload.json | node dist\hooks\memory-inject.js
```

Reviewer hook (set `LOAM_DISABLE_SPAWN=1` to skip the actual subprocess spawn):

```bash
LOAM_PLUGIN_ROOT="$(pwd)/dist" LOAM_DISABLE_SPAWN=1 node dist/hooks/reviewer.js < test/fixtures/stop-hook-payload.json
```

## CI

`.github/workflows/build.yml` runs on push to `main` and on PRs against `main`. Matrix: `windows-latest`, `macos-latest`, `ubuntu-latest`. Steps: `npm ci` → `npm run build` → `npm test` → `git diff --exit-code dist/`. The diff check fails if a contributor forgot to rebuild and commit `dist/`.
