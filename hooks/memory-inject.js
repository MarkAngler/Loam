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

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function tryLoadHonchoClient() {
  const root = process.env.CLAUDE_PLUGIN_ROOT
    ? path.resolve(process.env.CLAUDE_PLUGIN_ROOT)
    : path.resolve(__dirname, '..');
  const candidate = path.join(root, 'mcp-server-honcho', 'src', 'lib', 'honcho-client.js');
  if (!fs.existsSync(candidate)) return null;
  try {
    return require(candidate);
  } catch (e) {
    logLine(`honcho-require-failed:${e && e.message}`);
    return null;
  }
}

async function fetchHonchoBlock(sessionId) {
  const client = tryLoadHonchoClient();
  if (!client || !client.isConfigured()) return '';
  try {
    const result = await client.injectContext({ sessionId });
    if (!result || !result.ok) {
      logLine(`honcho-inject-skipped:${result && result.reason}`);
      return '';
    }
    const text = result.value && result.value.text;
    return typeof text === 'string' ? text : '';
  } catch (e) {
    logLine(`honcho-inject-failed:${e && e.message}`);
    return '';
  }
}

async function main() {
  const root = projectRoot();
  const memDir = path.join(root, '.claude', 'memory');
  const memoryText = readOrStub(path.join(memDir, 'MEMORY.md'), MEMORY_LIMIT);
  const userText = readOrStub(path.join(memDir, 'USER.md'), USER_LIMIT);

  let sessionId = null;
  const raw = readStdin();
  if (raw.trim().length > 0) {
    try {
      const payload = JSON.parse(raw);
      if (typeof payload.session_id === 'string') sessionId = payload.session_id;
    } catch {}
  }

  const honchoText = await fetchHonchoBlock(sessionId);

  const blocks = [
    `<loam-memory>\n${memoryText}\n</loam-memory>`,
    `<loam-user>\n${userText}\n</loam-user>`,
  ];
  if (honchoText.length > 0) {
    blocks.push(`<loam-honcho>\n${honchoText}\n</loam-honcho>`);
  }

  const out = {
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: blocks.join('\n'),
    },
  };
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

main().catch((e) => {
  logLine(`fatal:${e && e.message}`);
  process.exit(0);
});
