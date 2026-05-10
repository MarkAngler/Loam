# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build, test, and run

- `npm run build` — bundles entrypoints with esbuild into `dist/`. **`dist/` is committed**; CI runs `git diff --exit-code dist/` and fails if you forgot to rebuild after a code change. Set `LOAM_MINIFY=1` to minify (off by default for readable stack traces).
- `npm run build:check` — build dry-run.
- `npm test` — runs `node --test test/*.test.js`. Run a single file with `node --test test/<name>.test.js`.
- `npm run test:latency` — reviewer hook latency benchmark (target: p95 internal < 50ms).
- `npm run lint` — `eslint hooks mcp-server/src`.
- `npm run format` — `prettier --write .`.

Smoke-test the bundled hooks against fixtures (PowerShell shown; the BUILD.md has the bash equivalent):

```powershell
$env:LOAM_PLUGIN_ROOT = "$pwd\dist"
Get-Content test\fixtures\stop-hook-payload.json | node dist\hooks\memory-inject.js
$env:LOAM_DISABLE_SPAWN = "1"  # skip subprocess spawn for reviewer
Get-Content test\fixtures\stop-hook-payload.json | node dist\hooks\reviewer.js
```

## What this repo ships

A Claude Code plugin that adds a five-mechanism learning loop. The repo is the source; `dist/` is the shipped artifact. Two distribution channels:
- `npx skills add markangler/Loam` lands a discovery `SKILL.md` only — does not activate the loop.
- `/plugin marketplace add markangler/Loam` + `/plugin install loam@loam` installs the full plugin (hooks + MCP servers + commands).

After install, users run `/learning-loop-setup` once per machine to scaffold `auxiliary.*` and `curator.*` into `~/.claude/settings.json`.

## Architecture

Three independent surfaces are wired together by Claude Code's plugin system. Understanding how they hand off is essential before changing any of them.

### 1. Hooks (`hooks/`) — single-shot Node scripts run by Claude Code

All hooks must exit fast (target p95 < 50ms internal for non-Honcho work) and never crash a session — they swallow errors and `exit(0)`. They read JSON from stdin and may write JSON to stdout (memory-inject and honcho-prefetch both do — their `additionalContext` blocks are what make memory visible to the agent).

- `memory-inject.js` (SessionStart) — reads `<project>/.claude/memory/{MEMORY,USER}.md`, returns them wrapped in `<loam-memory>`/`<loam-user>` tags via `hookSpecificOutput.additionalContext`. Files are stubbed to empty if missing. Limits are hardcoded: MEMORY=2200, USER=1375 chars (clipped, not rejected). When `memory.provider === 'honcho-bundled'`, additionally races a 500ms call to `honcho-client.injectContext()` and appends a `<loam-honcho>` block on success — fail-open if the SDK is missing, the call times out, or returns an error.
- `honcho-prefetch.js` (UserPromptSubmit) — when Honcho is configured, runs a 300ms semantic search against the user's prompt and splices results in as `<loam-honcho-prefetch>`. Otherwise emits `{continue: true}` with no additionalContext. Hard-skips when `LOAM_DISABLE_HONCHO=1` or the provider is not honcho-bundled.
- `reviewer.js` (Stop) — claims a per-session lock at `~/.claude/locks/reviewer-<sid>.lock`, then detaches a `claude -p` subprocess with `--allowedTools mcp__loam__memory,mcp__loam__skill_manage,Read` to scan the just-finished turn for things worth persisting. The hook itself returns immediately; the subprocess runs in the background. **Also detaches `node hooks/honcho-sync.js`** (with the same payload piped to stdin) which reads the just-finished user/assistant turn from the transcript and pushes it into Honcho via `session.addMessages()`.
- `curator-scheduler.js` (SessionStart) — gated weekly job. On every session start, reads `<project>/.claude/skills/.curator-state.json`, checks the interval (default 168h) and idle gate (default 2h), and if eligible: applies phase-1 transitions (active→stale at 30d, stale→archived at 90d, with a real directory move into `.archive/`), takes a tar.gz snapshot into `.curator-backups/` (retains last 5), then detaches a `claude -p` curator subprocess.
- `session-indexer.js` (SessionEnd) — reads the JSONL transcript, normalizes messages, writes them to `<project>/.claude/state.db` via `mcp-server/src/lib/db.js`. Idempotent: if the session already has `ended_at`, returns immediately. **Loads `db.js` dynamically** (`require(plugin_root + '/mcp-server/src/lib/db.js')`) — this is why `db.js` is bundled as its own esbuild entrypoint in `scripts/build.mjs`. Also detaches `node hooks/honcho-extract.js` which calls `client.scheduleDream()` to trigger Honcho's background consolidation.
- `honcho-sync.js` and `honcho-extract.js` — fire-and-forget child scripts spawned by reviewer / session-indexer. They are NOT registered as hooks themselves; they run in the background after their parent hook returns.

Reviewer, curator, honcho-sync, and honcho-extract all spawn detached subprocesses via `hooks/lib/spawn.js` (cross-spawn). Set `LOAM_DISABLE_SPAWN=1` in tests to short-circuit the spawn. `LOAM_DISABLE_HONCHO=1` is the kill switch specifically for Honcho code paths (forces `not_configured` return from the shared client and skips the detach calls).

### 2. MCP server (`mcp-server/`) — three tools

Stdio MCP server registered via `.mcp.json`. Tool registry is the constant `TOOLS` map in [mcp-server/index.js](mcp-server/index.js); add a new tool by exporting `{ descriptor, handle }` from `src/tools/<name>.js` and adding it there.

- `mcp__loam__skill_manage` — six actions (create/patch/edit/delete/write_file/remove_file). All writes are confined to `<projectRoot>/.claude/skills/agent-authored/<name>/` via `containedPath()` in `src/lib/schemas.js`. Path containment is the security boundary; tests in `test/mcp-tools.test.js` verify it.
- `mcp__loam__memory` — `add`/`replace`/`remove` against `MEMORY.md`/`USER.md`. Returns `capacity` errors at 2200/1375 chars; the agent is expected to consolidate, not silently drop.
- `mcp__loam__session_search` — FTS5 query against `state.db`'s `messages_fts` virtual table.

The `state.db` schema (sessions, messages, messages_fts + triggers) lives in `mcp-server/src/lib/db.js` with a `schema_version` table. Migrations are append-only `if (current < N)` blocks.

`src/lib/security.js` runs prompt-injection rules over text the agent might persist into MEMORY.md. Patterns are deny-listed regex; trips return `{ ok: false, reason: 'rule:<id>' }`.

### 3. Honcho MCP server (`mcp-server-honcho/`) — bundled cross-session memory provider

Separate stdio MCP server (`loam-honcho`) registered in `.mcp.json`. Five tools (`inject_context`, `prefetch`, `sync`, `extract_on_end`, `mirror_write`). Tool modules are **lazy-loaded** in `index.js` via `loadTool(name)` — descriptors are resolved either from the loaded module or from a hardcoded `DESCRIPTORS` fallback.

All five tool handlers and every hook that talks to Honcho go through `mcp-server-honcho/src/lib/honcho-client.js` — the single point of contact with `@honcho-ai/sdk`. The client (a) reads config from `~/.claude/settings.json` (provider gate + honcho.* keys, with `HONCHO_*` env-var overrides), (b) wraps each SDK call in a `Promise.race` against a per-method timeout, and (c) catches all errors, returning `{ok: false, reason: 'not_configured'|'timeout'|'call_failed'|'sdk_missing'}`. `honcho-client.js` is bundled as its own esbuild entrypoint so cross-process callers (loam memory tool, hooks) can `require()` it via `${CLAUDE_PLUGIN_ROOT}` resolution. The loam memory tool fires `mirrorWrite()` after every successful add/replace/remove. Vendoring + opt-in setup docs in `mcp-server-honcho/VENDORED.md`.

### Project-vs-user scope

Two sets of state — never confuse them:

- **Per-project** (`<project>/.claude/`): `memory/{MEMORY,USER}.md`, `skills/agent-authored/`, `skills/.archive/`, `skills/.usage.json`, `skills/.curator-state.json`, `skills/.curator-backups/`, `state.db`, `honcho/`.
- **Per-user** (`~/.claude/`): `settings.json` (auxiliary models + curator defaults — written by `/learning-loop-setup`), `locks/`, `logs/loam/`. Use `hooks/lib/paths.js` for hooks (resolves `CLAUDE_PROJECT_DIR` with cwd fallback) and `mcp-server/src/lib/paths.js` for the MCP server. **Do not hardcode `~`** — always resolve via `os.homedir()`.

### `${CLAUDE_PLUGIN_ROOT}` indirection

`.mcp.json` and `hooks/hooks.json` reference `${CLAUDE_PLUGIN_ROOT}/...`. Claude Code sets this to the install directory at runtime — usually `dist/` once installed. The build pipeline does not rewrite paths; it just keeps the `dist/` layout identical to repo layout, so the `${...}` references resolve unchanged. When adding a new hook or MCP entrypoint, mirror this convention rather than computing a path some other way.

### Build pipeline gotchas

The shipped `dist/` must run with **no `npm install`** in the user's tree. Consequences:
- esbuild bundles every entrypoint with `--external:better-sqlite3,@honcho-ai/sdk` (native binary cannot be bundled; SDK is vendored to keep one copy in `dist/node_modules/`).
- `scripts/build.mjs` vendors `better-sqlite3`, `bindings`, `file-uri-to-path`, `@modelcontextprotocol/sdk`, and `@honcho-ai/sdk` (which carries its nested `zod`) into `dist/node_modules/`.
- `dist/package.json` is emitted as `{ type: 'commonjs' }` so Node treats `dist/` as a CJS root.
- `mcp-server/src/lib/db.js` is bundled as a separate entrypoint because `hooks/session-indexer.js` does a dynamic `require(plugin_root + '/mcp-server/src/lib/db.js')`. If you reorganize that path, update `scripts/build.mjs` ENTRYPOINTS and the dynamic require together.
- Native binary strategy is per-host: the build host's prebuilt `.node` ships in `dist/node_modules/better-sqlite3/build/Release/`. Cross-platform users must `npm install --omit=dev`. The CI matrix (`.github/workflows/build.yml`) builds on win/mac/linux.

## Project conventions

- The repo has two layered rule sets in `.claude/rules/` — [Reasoning.md](.claude/rules/Reasoning.md) (constraint-first reasoning, multi-part instruction compliance, self-audit) and [rules.md](.claude/rules/rules.md) (production-ready code rules, KISS/YAGNI/DRY, testing, security). These are project instructions; follow them.
- All hooks: `'use strict'`, `require('node:fs')` style imports, return-early on missing inputs, log to `~/.claude/logs/loam/<component>/<component>.log` via `logDir()`, never throw to the caller.
- MCP tool handlers return `{ ok: boolean, ... }` shapes; `toMcpResult` in each server's `index.js` flips the `isError` flag based on `ok`.
- Conventional Commits for messages (`feat:`, `fix:`, `refactor:`, etc.); never reference Claude/Anthropic/AI in commit messages (per `.claude/rules/rules.md`).
