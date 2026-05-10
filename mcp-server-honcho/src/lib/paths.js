'use strict';

const os = require('os');
const path = require('path');

function projectRoot() {
  return process.env.CLAUDE_PROJECT_DIR || process.cwd();
}

function honchoDataDir() {
  if (process.env.HONCHO_DATA_DIR) {
    return process.env.HONCHO_DATA_DIR;
  }
  return path.join(projectRoot(), '.claude', 'honcho');
}

function homeDir() {
  return os.homedir();
}

module.exports = {
  projectRoot,
  honchoDataDir,
  homeDir,
};
