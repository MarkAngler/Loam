'use strict';

const path = require('node:path');
const Module = require('node:module');

function loadCrossSpawn() {
  const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT
    ? path.resolve(process.env.CLAUDE_PLUGIN_ROOT)
    : path.resolve(__dirname, '..', '..');
  const candidates = [
    path.join(pluginRoot, 'node_modules', 'cross-spawn'),
    path.join(pluginRoot, 'mcp-server', 'node_modules', 'cross-spawn'),
  ];
  for (const c of candidates) {
    try {
      const req = Module.createRequire(path.join(c, 'package.json'));
      return req(c);
    } catch {}
  }
  return require('cross-spawn');
}

module.exports = { loadCrossSpawn };
