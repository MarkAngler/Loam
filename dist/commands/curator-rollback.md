---
name: curator-rollback
description: Revert agent-authored skills to the most recent .curator-backups snapshot.
---

You are running `/curator-rollback`. This is a destructive operation — it overwrites the current `agent-authored/` skill tree with a tarball snapshot. Require explicit user confirmation before extracting.

## Steps

1. Resolve the project root: prefer `$CLAUDE_PROJECT_DIR`, else `cwd`.
2. Locate the lex-max directory under `<project>/.claude/skills/.curator-backups/`. Use `ls -1` and pick the lexicographically largest name (ISO timestamps sort chronologically).
   - If the directory does not exist or is empty, print `No backups found in <path>.` and exit.
3. The snapshot tarball is `<backup-dir>/skills.tar.gz`. If it is missing, print `Snapshot tarball missing: <path>` and exit.
4. Build a summary diff against `<project>/.claude/skills/agent-authored/`:
   - List tarball entries: `tar -tzf <tarball>` — strip leading `agent-authored/`.
   - List current files: relative paths under `agent-authored/`.
   - Compute counts only:
     - added (in tarball, not in current)
     - removed (in current, not in tarball)
     - modified (in both, content hash differs — use `tar -xzOf <tarball> <entry>` piped to a hash, compare against `sha256sum` of the working copy)
   - Print a single block:
     ```
     Rollback preview
       Source:   <backup-dir>
       Added:    <N>
       Removed:  <N>
       Modified: <N>
     ```
   - Do not print full file diffs — counts only.
5. Prompt the user: `Restore from <backup-dir>? [y/N]`. **Wait for the user's reply.** Do not assume yes. Treat anything other than a literal `y` or `Y` (with optional surrounding whitespace) as cancellation.
6. On `y`/`Y`:
   - Extract: `tar -xzf <tarball> -C <project>/.claude/skills/`. The tarball is rooted at `agent-authored/`, so this replaces (not merges) the directory contents at the file level. If extraction fails, surface the error and stop.
   - Append a record to `<project>/.claude/skills/.curator-state.json` under `rollbacks` (initialize as `[]` if absent): `{"at": "<utc-iso-now>", "restored_from": "<backup-dir-basename>"}`. Read, mutate, write back atomically (`.tmp` + rename).
   - Print: `Rolled back to <backup-dir-basename>.`
7. On anything else: print `Rollback cancelled.` and exit.

## Constraints

- Never run the rollback without an explicit `y`/`Y` confirmation in this turn. Do not infer consent from earlier messages.
- Use `Bash` only for `ls`, `tar`, `sha256sum`, and `mv`/`cp` for the state-file atomic write. No `rm -rf` — `tar -xzf` overwrites in place.
- All paths absolute. Quote any path containing spaces.
