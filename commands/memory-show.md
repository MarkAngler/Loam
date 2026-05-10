---
name: memory-show
description: Dump project MEMORY.md and USER.md with character usage.
---

You are running `/memory-show`. Read-only. Do not create, modify, or delete files — that is the SessionStart hook's job.

## Steps

1. Resolve the project root: prefer `$CLAUDE_PROJECT_DIR`, else `cwd`.
2. Read `<project>/.claude/memory/MEMORY.md` (limit 2200 chars).
3. Read `<project>/.claude/memory/USER.md` (limit 1375 chars).

For each file:
- If it exists: count the characters of its raw contents (not lines), compute `pct = round(used / limit * 100)`, render the block below.
- If it is missing: render the missing-file line. Do not create it.

## Render

```
== MEMORY.md  (<used> / 2200 chars used, <pct>%) ==
<contents>

== USER.md  (<used> / 1375 chars used, <pct>%) ==
<contents>
```

For a missing file, replace its block with a single line:

```
MEMORY.md: not yet created (0 / 2200 chars)
```

or

```
USER.md: not yet created (0 / 1375 chars)
```

Render both blocks in order (MEMORY first, USER second), separated by a blank line. Do not add any commentary before or after.
