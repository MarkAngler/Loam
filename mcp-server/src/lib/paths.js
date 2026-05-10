'use strict';

const path = require('path');

function projectRoot() {
  return process.env.CLAUDE_PROJECT_DIR || process.cwd();
}

function agentAuthoredDir(root) {
  return path.join(root, '.claude', 'skills', 'agent-authored');
}

function memoryDir(root) {
  return path.join(root, '.claude', 'memory');
}

function dbPath(root) {
  return path.join(root, '.claude', 'state.db');
}

function usagePath(root) {
  return path.join(root, '.claude', 'skills', '.usage.json');
}

module.exports = {
  projectRoot,
  agentAuthoredDir,
  memoryDir,
  dbPath,
  usagePath,
};
