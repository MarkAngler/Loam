# Loam

A learning loop for Claude Code — autonomous skills from experience, in-session improvement, persistence nudges, cross-session search, and bundled Honcho user modeling.

Loam is the Claude Code port of [Hermes Agent](https://github.com/NousResearch/hermes-agent)'s five self-improvement mechanisms, packaged as a single installable plugin.

## What Loam ships

- **Memory tool** — agent-managed `MEMORY.md` and `USER.md` per project, frozen into the system prompt at session start.
- **`skill_manage` tool** — six actions (create, patch, edit, delete, write_file, remove_file) for the agent to author and refine its own skills.
- **`session_search` tool** — FTS5-backed search across all your past Claude Code sessions in this project.
- **Per-turn reviewer** — a `Stop` hook that backgrounds a headless `claude -p` to decide what to persist after each turn.
- **Curator** — a weekly background pass that consolidates, archives, and prunes agent-authored skills with a snapshot/rollback safety net.
- **Honcho** — bundled MCP server for cross-session user modeling.

See [prd.html](./prd.html) for the full specification.

## Install

Loam ships via two channels:

### Quick discovery (skills.sh)

```
npx skills add markangler/Loam
```

This lands a discovery `SKILL.md` in `~/.claude/skills/loam/`. **It does not activate the learning loop** — for that you need the marketplace install below. The discovery skill is a redirect that tells Claude what to do next.

### Full activation (Claude Code marketplace)

```
/plugin marketplace add markangler/Loam
/plugin install loam@loam
```

Then, in any project where you want Loam active:

```
/learning-loop-setup
```

This idempotently scaffolds the `auxiliary.*` model routing and `curator.*` defaults into your `~/.claude/settings.json` (with a timestamped backup).

Verify with:

```
/memory-show
/curator-status
```

## What gets installed

- A bundled MCP server (`mcp-server/`) registering `skill_manage`, `memory`, `session_search`.
- A bundled Honcho MCP server (`mcp-server-honcho/`).
- Three hooks (Node.js): Stop (reviewer), SessionStart (memory inject + curator gate), SessionEnd (session indexer).
- Five slash commands: `/curator-status`, `/curator-rollback`, `/memory-show`, `/sessions-search`, `/learning-loop-setup`.
- One auto-loaded skill at `skills/loam/SKILL.md`.

## Project layout (after installing in a project)

```
<project>/.claude/
├── memory/
│   ├── MEMORY.md                # 2200 char limit
│   └── USER.md                  # 1375 char limit
├── skills/
│   ├── agent-authored/<name>/SKILL.md
│   ├── .archive/                # curator destination
│   ├── .usage.json              # telemetry sidecar
│   ├── .curator-state.json
│   └── .curator-backups/
└── state.db                     # SQLite + FTS5 session index
```

User-level config lives at `~/.claude/settings.json` (auxiliary model routing, curator defaults).

## Removing Loam

```
/plugin uninstall loam@loam
/plugin marketplace remove markangler/Loam
npx skills remove markangler/Loam
```

Optionally clean the per-project state:

```
rm -rf <project>/.claude/{memory,skills/agent-authored,skills/.archive,skills/.usage.json,skills/.curator-state.json,skills/.curator-backups,state.db}
```

Restore your previous global settings:

```
mv ~/.claude/settings.json.bak-<utc-iso> ~/.claude/settings.json
```

## License

MIT — see [LICENSE](./LICENSE).
