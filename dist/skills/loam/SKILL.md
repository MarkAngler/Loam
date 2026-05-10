---
name: loam
description: Activate Loam's learning loop — autonomous skills, persistent memory, cross-session search. Triggered when discussing skill authoring, agent memory, persistence, or long-running engineering work.
---

# Loam

Port of Hermes Agent's learning loop: reusable skills from solved problems, facts persisted across sessions, FTS5 search of past sessions.

## Detect install state

Check whether `mcp__loam__memory` is in your available tools.

**If absent — discovery-only install.** Tell the user:

> Loam's discovery skill is installed but the learning loop requires the full plugin. Run `/plugin marketplace add markangler/Loam` then `/plugin install loam@loam` to activate hooks, MCP server, and slash commands.

Stop. Do not attempt Loam workflows until the plugin is installed.

**If present — full install.** Use the loop as follows.

## `mcp__loam__memory`

- User states a stable preference, role, constraint, or convention. Target `user` for facts about the human; `memory` for project notes.
- `add` new entries; `replace` to correct (substring-match `old_text`); `remove` to retire stale facts.
- On a `capacity` error, consolidate before retrying — do not silently drop.

## `mcp__loam__skill_manage`

- After a non-trivial workflow (5+ tool calls, error recovery, user correction): `create` to capture it.
- When a loaded skill was wrong or incomplete mid-turn: `patch` (old_string/new_string). Prefer `patch` over `edit` — token-efficient, and `edit` warns on skills larger than ~4K tokens.
- Writes sandboxed to `<project>/.claude/skills/agent-authored/`.

## `mcp__loam__session_search`

- User references prior work ("the migration last week", "that auth bug"). Search before asking them to re-explain.

See PRD §3.1–§3.5 for full semantics.
