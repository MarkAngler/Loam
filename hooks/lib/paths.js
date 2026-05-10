'use strict';

const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

function projectRoot() {
  const raw = process.env.CLAUDE_PROJECT_DIR && process.env.CLAUDE_PROJECT_DIR.length > 0
    ? process.env.CLAUDE_PROJECT_DIR
    : process.cwd();
  return path.resolve(raw);
}

function homeClaudeDir() {
  return path.join(os.homedir(), '.claude');
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

function lockDir() {
  return ensureDir(path.join(os.homedir(), '.claude', 'locks'));
}

function logDir(component) {
  return ensureDir(path.join(os.homedir(), '.claude', 'logs', 'loam', component));
}

module.exports = { projectRoot, homeClaudeDir, lockDir, logDir };
