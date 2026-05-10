# Honcho MCP Server — Provenance

## Status: live (self-hosted via `@honcho-ai/sdk`)

This server wraps the official `@honcho-ai/sdk` (npm) against a user-supplied
Honcho backend. The backend is the open-source `plastic-labs/honcho` stack — a
FastAPI/Postgres service the user runs locally via `docker compose`. No SaaS
dependency, no Honcho API key required by default (self-hosted dev mode ships
with `AUTH_USE_AUTH=false`).

## Running locally

```sh
git clone https://github.com/plastic-labs/honcho.git
cd honcho
docker compose -f docker-compose.yml.example up -d
# wait for http://localhost:8000/health to return 200
```

Then run `/learning-loop-setup` inside Claude Code and answer "y" to the Honcho
opt-in. Defaults point at `http://localhost:8000` with workspace `loam` and peers
`default-user` / `loam-agent`.

## Activation gate

The five MemoryProvider tools and every hook that reaches into Honcho are gated
on `~/.claude/settings.json` having both `memory.provider === 'honcho-bundled'`
and a non-empty `honcho.base_url`. Until the user opts in via setup, all five
tools return `{ok: false, reason: 'not_configured'}` and hooks ship local-only
output. The kill switch `LOAM_DISABLE_HONCHO=1` forces the not-configured path
even when settings opt in — useful for tests and CI.

## Tool ↔ SDK mapping

| Tool | SDK call |
|---|---|
| `inject_context` | `client.session(id).context({summary, tokens, peerTarget})` |
| `prefetch` | `client.session(id).search(query, {limit})` |
| `sync` | `client.session(id).addMessages([{peerId, content, metadata}])` |
| `extract_on_end` | `client.scheduleDream({observer, session})` |
| `mirror_write` | `client.peer(id).setMetadata({key: value})` |

The shared client lives at `src/lib/honcho-client.js`. It is the only point of
contact with `@honcho-ai/sdk` — every caller (the five tool handlers, the
SessionStart memory-inject hook, the UserPromptSubmit prefetch hook, the
detached `honcho-sync` and `honcho-extract` children, and the `loam-memory` MCP
tool's mirror-write side-effect) goes through it. The client wraps each call in
a per-method timeout (`Promise.race`) and catches all errors, returning
`{ok: false, reason: 'timeout'|'call_failed'|'not_configured'|'sdk_missing'}`.
No Honcho failure can crash a hook or a tool call.

## Build-time wiring

`@honcho-ai/sdk` is marked external in `scripts/build.mjs` and copied to
`dist/node_modules/@honcho-ai/` (recursive — bundles its nested `zod` along).
`honcho-client.js` ships as a separate esbuild entrypoint in
`dist/mcp-server-honcho/src/lib/` so cross-process consumers (loam memory tool,
hooks) can `require()` it via `${CLAUDE_PLUGIN_ROOT}` resolution at runtime.

## Upstream survey (2026-05-09)

| Repo / package | License | Why we chose / didn't choose it |
|---|---|---|
| [`plastic-labs/honcho`](https://github.com/plastic-labs/honcho) | Apache-2.0 | The backend — what users run in Docker. We talk to it via the SDK. |
| [`@honcho-ai/sdk`](https://www.npmjs.com/package/@honcho-ai/sdk) v2.1.1 | Apache-2.0 | **Used.** Pure-JS, accepts custom `baseURL`, exposes the workspace/peer/session/message primitives we need. |
| [`@honcho-ai/core`](https://www.npmjs.com/package/@honcho-ai/core) | Apache-2.0 | Lower-level Stainless-generated REST client. The higher-level SDK wraps it. |
| [`plastic-labs/claude-honcho`](https://github.com/plastic-labs/claude-honcho) | MIT | Bun-only Claude Code plugin with a different tool surface and hosted dependency. Not a fit for the bundled MemoryProvider ABC. |
| `mcp.honcho.dev` (hosted MCP) | proprietary | Hosted SaaS endpoint — incompatible with the self-host-first design. |

License compatibility: Loam ships under MIT; both vendored stacks (SDK and
backend) are Apache-2.0. The Apache `LICENSE` file ships inside the vendored
`dist/node_modules/@honcho-ai/sdk/` directory.
