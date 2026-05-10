---
name: learning-loop-setup
description: One-shot scaffolder — writes auxiliary.* and curator defaults into ~/.claude/settings.json, then optionally configures Honcho cross-session memory. Idempotent.
---

You are running `/learning-loop-setup`. Idempotently scaffold the Loam configuration block into the user-scope `~/.claude/settings.json`, then offer to opt in to Honcho cross-session memory. Resolve `~` via Node `os.homedir()`; never assume a literal `~` path.

## Phase 1 — Loam baseline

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

## Phase 2 — Honcho opt-in

6. Inspect the parsed settings from step 1 (or re-read after step 4). If `memory.provider === 'honcho-bundled'` and `honcho.base_url` is non-empty, print `Honcho is already configured (base_url=<value>).` and skip to step 10.
7. Ask: `Enable Honcho cross-session user modeling? [y/N]`. Honcho is a self-hosted memory backend — the user must have the Honcho Docker stack running locally before they can use it. If `n` (or anything other than `y`/`Y`), print `Honcho not enabled — memory.provider stays "none".` and skip to step 10.
8. On `y`, prompt for each value (accept defaults on empty input):
   - `Honcho base URL [http://localhost:8000]:`
   - `Honcho API key (optional, leave empty for self-hosted dev) []:`
   - `Workspace ID [loam]:`
   - `User peer ID [default-user]:`
   - `AI peer ID [loam-agent]:`
9. Run the Honcho merge:
   ```
   node -e "const m=require('${CLAUDE_PLUGIN_ROOT}/lib/setup-merge.js');m.run({block: m.honchoBlock({base_url:'<base>',api_key:'<key>',workspace_id:'<ws>',peer_id_user:'<u>',peer_id_ai:'<a>'})})"
   ```
   Substitute the user's answers (use single quotes; escape any embedded single quotes by closing/opening — `'\''`). Relay stdout verbatim.
10. Print the closing tip:
    ```
    Setup complete. To run Honcho locally:
      git clone https://github.com/plastic-labs/honcho.git
      cd honcho && docker compose up -d
    Then verify the API at http://localhost:8000/health.
    ```

## Block written

Phase 1 inserts these top-level keys (existing siblings under each are preserved, listed keys are replaced):

- `auxiliary.reviewer = { provider: 'anthropic', model: 'claude-haiku-4-5' }`
- `auxiliary.curator = { provider: 'anthropic', model: 'claude-haiku-4-5' }`
- `auxiliary.session_search = { provider: 'auto' }`
- `auxiliary.extractor = { provider: 'auto' }`
- `memory.provider = 'none'`
- `curator = { enabled: true, interval_hours: 168, min_idle_hours: 2, stale_after_days: 30, archive_after_days: 90 }`

Phase 2 (only if user opts in) overlays:

- `memory.provider = 'honcho-bundled'`
- `honcho = { base_url, api_key, workspace_id, peer_id_user, peer_id_ai }`

## Constraints

- Never call the merge script without first checking step 2's guard. The guard is the only thing protecting a user's bespoke `auxiliary.*` from being silently clobbered.
- The merge script writes to **user scope** (`~/.claude/settings.json`), not project scope. Do not confuse with `<project>/.claude/settings.json`.
- The script is idempotent — running it twice produces no second backup and no rewrite.
- Honcho is opt-in. Default `memory.provider` is `'none'`; the agent never speaks to a Honcho server unless the user has explicitly configured `honcho.base_url`.
