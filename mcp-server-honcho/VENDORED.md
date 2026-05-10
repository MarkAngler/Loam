# Honcho MCP Server — Provenance

## Status: stub (upstream integration pending)

No upstream Honcho project currently ships an MCP server that implements the
`MemoryProvider` ABC defined in PRD §3.5.b. This directory therefore ships a
no-op stub that satisfies the ABC tool surface so Loam can wire `loam-honcho`
into `.mcp.json` today and swap in a real implementation later without a
configuration change.

## Upstream survey (2026-05-09)

| Repo / package | License | Why not vendorable as-is |
|---|---|---|
| [`plastic-labs/honcho`](https://github.com/plastic-labs/honcho) @ `a4ae372932b064d8b9bdcf2d6a2c4faec4169162` (2026-05-06) | Apache-2.0 | The Honcho server itself — a FastAPI/Postgres backend, not an MCP server. Out of scope for a Node-only plugin. |
| [`plastic-labs/honcho-node-core`](https://github.com/plastic-labs/honcho-node-core) @ `57a8915371b1db9b8c1cea4ffba372f72c96e919` (2026-01-13), npm `@honcho-ai/core` | Apache-2.0 | Auto-generated (Stainless) TypeScript SDK. Includes a `packages/mcp-server` that exposes raw REST endpoints for API exploration, not the `MemoryProvider` ABC. Requires hosted Honcho credentials. |
| [`plastic-labs/claude-honcho`](https://github.com/plastic-labs/claude-honcho) @ `0813ebdce4f4f1387afe66c3181fdbd53edfed0a` (2026-04-09) | MIT | Bun-only Claude Code plugin. Tool surface (`search` / `chat` / `create_conclusion` / `get_config` / `set_config`) does not match the `MemoryProvider` ABC. Hard-depends on the hosted Honcho service via API key. |
| `mcp.honcho.dev` (remote service, invoked via `npx mcp-remote`) | proprietary | Hosted SaaS endpoint. Not vendorable. Requires a Honcho API key. |

License compatibility note: Loam ships under MIT. The two licenses encountered
above (MIT and Apache-2.0) are both compatible. If a future vendoring lands,
preserve the upstream `LICENSE` file alongside the vendored sources and add a
NOTICE if Apache-2.0.

## What this stub does

`index.js` registers five MCP tools, one per `MemoryProvider` ABC method:

- `inject_context`
- `prefetch`
- `sync`
- `extract_on_end`
- `mirror_write`

Each tool returns `{ok: true, stub: true, ...}` and performs no I/O. The tool
modules under `src/tools/` are loaded lazily — `tools/list` returns descriptors
only; the implementations are `require`d on first `tools/call`. Users on
`memory.provider != 'honcho-bundled'` therefore pay only the cost of starting a
Node process and registering five descriptor objects.

All future filesystem state must live under the directory returned by
`src/lib/paths.js#honchoDataDir()` (`HONCHO_DATA_DIR`, set by `.mcp.json` to
`<project>/.claude/honcho`).

## Follow-up: integrating the real Honcho client

When an upstream Honcho MCP server lands that implements the `MemoryProvider`
ABC — or when we decide to wrap `@honcho-ai/sdk` ourselves — replace each
`src/tools/<name>.js` `handle()` with the real call. Track upstream progress at:

- <https://github.com/plastic-labs/honcho/issues>
- <https://docs.honcho.dev/v3/guides/integrations/mcp>
- <https://www.npmjs.com/package/@honcho-ai/sdk>

The contract that downstream code (Loam hooks, `.mcp.json`) depends on is the
five tool names and their argument shapes documented in each
`src/tools/<name>.js` `descriptor`. Preserve those when swapping in the real
implementation.
