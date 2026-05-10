---
name: curator-status
description: Inspect Loam curator state — last run, next run, skill counts, pinned, backups.
---

You are running the read-only `/curator-status` inspector. Do not invoke any tool that writes, deletes, or executes destructive commands. Allowed tools: `Read`, `Bash` (only `ls`).

## Steps

1. Resolve the project root: prefer `$CLAUDE_PROJECT_DIR`, else the current working directory.
2. Read `<project>/.claude/skills/.curator-state.json`. If missing, treat all fields as absent.
3. Read `<project>/.claude/skills/.usage.json`. If missing, treat skill counts as zero.
4. List entries in `<project>/.claude/skills/.curator-backups/` via `ls`. If absent, report none.

## Render

Print exactly one report. Keep it tight — counts and one-line items, no prose preamble.

```
Loam curator status

Last run:    <last_run_at ISO>  (<human delta, e.g. "3d 4h ago">)
Next run:    <last_run_at + interval_hours, gated by min_idle_hours>  (<eligible now | in 2d 17h>)
First run:   <"deferred — seeded last_run_at on first observation" if state.first_seen_at == last_run_at and rollbacks is empty, else "ran">

Skills (from .usage.json):
  active:   <count>
  stale:    <count>
  archived: <count>
  pinned:   <count>

Pinned:
  - <name>  (<state>, last_used_at <ts>)
  ...
  (or: none)

Recent backups (last 5, lex-desc):
  - <utc-iso-dirname>
  ...
  (or: none)
```

## Computation rules

- `interval_hours` defaults to 168 if not in settings; `min_idle_hours` defaults to 2.
- "eligible now" = `now >= last_run_at + interval_hours` (idle gate is checked at run time, so just report the schedule eligibility).
- For backups, sort directory names lexicographically descending and take the first 5. Names are UTC ISO strings, so lex order matches chronological order.
- Skill state counts come from `.usage.json` keyed-by-name objects; tally `state` values. `pinned: true` is counted independently.

If both `.curator-state.json` and `.usage.json` are absent, print:

```
Loam curator status: not yet initialized — no .curator-state.json or .usage.json found in <project>/.claude/skills/.
```
