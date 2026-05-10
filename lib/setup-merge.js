'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const LOAM_BLOCK = {
  auxiliary: {
    reviewer: { provider: 'anthropic', model: 'claude-haiku-4-5' },
    curator: { provider: 'anthropic', model: 'claude-haiku-4-5' },
    session_search: { provider: 'auto' },
    extractor: { provider: 'auto' },
  },
  memory: { provider: 'none' },
  curator: {
    enabled: true,
    interval_hours: 168,
    min_idle_hours: 2,
    stale_after_days: 30,
    archive_after_days: 90,
  },
};

const HONCHO_DEFAULTS = {
  base_url: 'http://localhost:8000',
  api_key: '',
  workspace_id: 'loam',
  peer_id_user: 'default-user',
  peer_id_ai: 'loam-agent',
};

function honchoBlock(overrides) {
  const honcho = { ...HONCHO_DEFAULTS, ...(overrides || {}) };
  return {
    memory: { provider: 'honcho-bundled' },
    honcho,
  };
}

function settingsPath(home) {
  return path.join(home || os.homedir(), '.claude', 'settings.json');
}

function readExisting(file) {
  if (!fs.existsSync(file)) return {};
  const raw = fs.readFileSync(file, 'utf8');
  if (raw.trim().length === 0) return {};
  const parsed = JSON.parse(raw);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  return parsed;
}

function mergeBlock(existing, block) {
  const merged = { ...existing };
  for (const k of Object.keys(block)) {
    const prior = existing[k] && typeof existing[k] === 'object' && !Array.isArray(existing[k])
      ? existing[k]
      : {};
    merged[k] = { ...prior, ...block[k] };
  }
  return merged;
}

function backupName(file, now) {
  const stamp = (now || new Date()).toISOString().replace(/[:.]/g, '-');
  return `${file}.bak-${stamp}`;
}

function run({ home, now, block, log } = {}) {
  const file = settingsPath(home);
  const existing = readExisting(file);
  const effective = block || LOAM_BLOCK;
  const merged = mergeBlock(existing, effective);
  const print = log || ((msg) => console.log(msg));

  if (JSON.stringify(merged) === JSON.stringify(existing)) {
    print('Already configured (no changes).');
    return { changed: false, file, backup: null };
  }

  let backup = null;
  if (Object.keys(existing).length > 0) {
    backup = backupName(file, now);
    fs.copyFileSync(file, backup);
  }

  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(merged, null, 2));
  fs.renameSync(tmp, file);
  print(`Wrote auxiliary, memory, curator blocks to ${file}`);
  return { changed: true, file, backup };
}

module.exports = {
  run,
  mergeBlock,
  readExisting,
  settingsPath,
  backupName,
  honchoBlock,
  LOAM_BLOCK,
  HONCHO_DEFAULTS,
};
