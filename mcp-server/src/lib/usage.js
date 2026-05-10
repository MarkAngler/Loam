'use strict';

const fs = require('fs');
const path = require('path');
const lockfile = require('proper-lockfile');
const { usagePath } = require('./paths');

function ensureFile(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, '{}', 'utf8');
  }
}

function readJson(file) {
  const raw = fs.readFileSync(file, 'utf8');
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

function writeJsonAtomic(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function defaultEntry() {
  const now = new Date().toISOString();
  return {
    view_count: 0,
    use_count: 0,
    patch_count: 0,
    created_at: now,
    last_used_at: now,
    state: 'active',
    pinned: false,
  };
}

async function update(projectRoot, skillName, mutator) {
  const file = usagePath(projectRoot);
  ensureFile(file);
  const release = await lockfile.lock(file, {
    retries: { retries: 25, minTimeout: 20, maxTimeout: 200, factor: 1.5 },
    stale: 10000,
  });
  try {
    const data = readJson(file);
    const current = data[skillName] || defaultEntry();
    const next = mutator({ ...current });
    data[skillName] = next;
    writeJsonAtomic(file, data);
    return next;
  } finally {
    await release();
  }
}

function read(projectRoot) {
  const file = usagePath(projectRoot);
  if (!fs.existsSync(file)) return {};
  return readJson(file);
}

async function setPin(projectRoot, skillName, pinned) {
  return update(projectRoot, skillName, (entry) => {
    entry.pinned = Boolean(pinned);
    return entry;
  });
}

module.exports = { update, read, setPin };
