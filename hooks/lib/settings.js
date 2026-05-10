'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { homeClaudeDir } = require('./paths');

const cache = new Map();

function readJsonByMtime(file) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return {};
  }
  const key = `${file}|${stat.mtimeMs}|${stat.size}`;
  const hit = cache.get(file);
  if (hit && hit.key === key) return hit.value;
  let value = {};
  try {
    const raw = fs.readFileSync(file, 'utf8');
    value = raw.trim().length === 0 ? {} : JSON.parse(raw);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) value = {};
  } catch {
    value = {};
  }
  cache.set(file, { key, value });
  return value;
}

function deepMerge(base, overlay) {
  if (overlay === null || typeof overlay !== 'object' || Array.isArray(overlay)) return overlay ?? base;
  if (base === null || typeof base !== 'object' || Array.isArray(base)) return { ...overlay };
  const out = { ...base };
  for (const k of Object.keys(overlay)) {
    const a = base[k];
    const b = overlay[k];
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
      out[k] = deepMerge(a, b);
    } else {
      out[k] = b;
    }
  }
  return out;
}

function readLayered(projectRoot) {
  const userFile = path.join(homeClaudeDir(), 'settings.json');
  const projectFile = path.join(projectRoot, '.claude', 'settings.json');
  return deepMerge(readJsonByMtime(userFile), readJsonByMtime(projectFile));
}

function getModel(merged, slot, fallback) {
  return merged && merged.auxiliary && merged.auxiliary[slot] && merged.auxiliary[slot].model
    ? merged.auxiliary[slot].model
    : fallback;
}

module.exports = { readLayered, getModel };
