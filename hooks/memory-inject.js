#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { projectRoot, logDir } = require('./lib/paths');

const MEMORY_LIMIT = 2200;
const USER_LIMIT = 1375;

function logLine(msg) {
  try {
    const dir = logDir('memory-inject');
    fs.appendFileSync(path.join(dir, 'memory-inject.log'), `${new Date().toISOString()} ${msg}\n`);
  } catch {}
}

function readOrStub(file, limit) {
  try {
    const buf = fs.readFileSync(file, 'utf8');
    return buf.length > limit ? buf.slice(0, limit) : buf;
  } catch (e) {
    if (e && e.code === 'ENOENT') {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, '');
      } catch (writeErr) {
        logLine(`stub-write-failed:${file}:${writeErr && writeErr.message}`);
      }
      return '';
    }
    logLine(`read-failed:${file}:${e && e.message}`);
    return '';
  }
}

function main() {
  const root = projectRoot();
  const memDir = path.join(root, '.claude', 'memory');
  const memoryText = readOrStub(path.join(memDir, 'MEMORY.md'), MEMORY_LIMIT);
  const userText = readOrStub(path.join(memDir, 'USER.md'), USER_LIMIT);

  const additionalContext =
    `<loam-memory>\n${memoryText}\n</loam-memory>\n<loam-user>\n${userText}\n</loam-user>`;

  const out = {
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext,
    },
  };
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

try {
  main();
} catch (e) {
  logLine(`fatal:${e && e.message}`);
  process.exit(0);
}
