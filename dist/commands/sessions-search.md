---
name: sessions-search
description: Search across past Claude Code sessions via FTS5.
argument-hint: <query>
---

You are running `/sessions-search`. Wrap the Loam MCP `session_search` tool.

## Steps

1. Treat `$ARGUMENTS` as the literal search query. If it is empty after trimming, print `Usage: /sessions-search <query>` and exit.
2. Call the MCP tool `mcp__loam__session_search` with:
   - `query`: the trimmed `$ARGUMENTS` string
   - `project_scope`: `'current'`
   - `max_results`: `10`
3. Render the results:
   - If the response is empty or has zero hits, print `No matches in this project.` and exit.
   - Otherwise, for each result print one entry of the form:
     ```
     [<session_id> · <ts>]
     <snippet>
     ```
     Separate entries with a blank line. Preserve the order returned by the tool (it is already FTS5-ranked).

## Constraints

- Do not paraphrase or re-rank the snippets — the auxiliary summarizer in the tool already handled that.
- Do not call any other tool. If `mcp__loam__session_search` is unavailable, print `Loam MCP server not connected — install the plugin via /plugin install loam@loam and restart.`
