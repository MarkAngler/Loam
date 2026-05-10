---
name: learning-loop-setup
description: One-shot scaffolder — writes auxiliary.* into ~/.claude/settings.json, activates Honcho, sets curator defaults. Idempotent.
---

You are running `/learning-loop-setup`. Idempotently scaffold the Loam configuration block into the user-scope `~/.claude/settings.json`. Resolve `~` via Node `os.homedir()`; never assume a literal `~` path.

## Steps

1. Read existing `~/.claude/settings.json` via `node -e`:
   ```
   node -e "const f=require('os').homedir()+'/.claude/settings.json';const fs=require('fs');process.stdout.write(fs.existsSync(f)?fs.readFileSync(f,'utf8'):'{}')"
   ```
2. Parse the JSON. Inspect `auxiliary`:
   - If `auxiliary` is **absent**, or `auxiliary.reviewer` and `auxiliary.curator` are absent: skip the prompt, proceed to step 4.
   - If `auxiliary.reviewer.model` or `auxiliary.curator.model` is set to something **other than** `claude-haiku-4-5`, or `auxiliary.session_search.provider` / `auxiliary.extractor.provider` is set to something other than `auto`: print the existing values and ask `auxiliary.* already configured with non-default values. Overwrite with Loam defaults? [y/N]`.
3. Wait for the user's reply. On `y`/`Y`, proceed. On anything else, print `Setup cancelled — existing auxiliary.* preserved.` and exit.
4. Run the merge via the shared helper. Use the `Bash` tool with the project plugin root:
   ```
   node -e "require('${CLAUDE_PLUGIN_ROOT}/lib/setup-merge.js').run()"
   ```
   This script:
   - Reads existing `~/.claude/settings.json` (or `{}` if absent)
   - If existing was non-empty, copies it to `~/.claude/settings.json.bak-<utc-iso>` (timestamp uses `:` and `.` replaced with `-`)
   - Deep-merges (top-level keys: `auxiliary`, `memory`, `curator`) preserving sibling keys
   - If the merged result deep-equals existing, prints `Already configured (no changes).` and exits without writing
   - Otherwise writes via `<file>.tmp` + atomic `rename`, prints `Wrote auxiliary, memory, curator blocks to <file>`
5. Relay the script's stdout verbatim. Do not paraphrase.

## Block written

The merge inserts these top-level keys (existing siblings under each are preserved, listed keys are replaced):

- `auxiliary.reviewer = { provider: 'anthropic', model: 'claude-haiku-4-5' }`
- `auxiliary.curator = { provider: 'anthropic', model: 'claude-haiku-4-5' }`
- `auxiliary.session_search = { provider: 'auto' }`
- `auxiliary.extractor = { provider: 'auto' }`
- `memory.provider = 'honcho-bundled'`
- `curator = { enabled: true, interval_hours: 168, min_idle_hours: 2, stale_after_days: 30, archive_after_days: 90 }`

## Constraints

- Never call the merge script without first checking step 2's guard. The guard is the only thing protecting a user's bespoke `auxiliary.*` from being silently clobbered.
- The merge script writes to **user scope** (`~/.claude/settings.json`), not project scope. Do not confuse with `<project>/.claude/settings.json`.
- The script is idempotent — running it twice produces no second backup and no rewrite.
