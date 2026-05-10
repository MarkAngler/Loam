#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { logDir } = require('./lib/paths');

function logLine(msg) {
  try {
    const dir = logDir('honcho-extract');
    fs.appendFileSync(path.join(dir, 'honcho-extract.log'), `${new Date().toISOString()} ${msg}\n`);
  } catch {}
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
    logLine(`require-failed:${e && e.message}`);
    return null;
  }
}

async function main() {
  if (process.env.LOAM_DISABLE_HONCHO === '1') process.exit(0);

  const raw = readStdin();
  if (raw.trim().length === 0) process.exit(0);

  let payload;
  try { payload = JSON.parse(raw); }
  catch { logLine('malformed-stdin'); process.exit(0); }

  const sessionId = typeof payload.session_id === 'string' ? payload.session_id : null;
  if (!sessionId) { logLine('missing-session-id'); process.exit(0); }

  const client = tryLoadHonchoClient();
  if (!client || !client.isConfigured()) process.exit(0);

  const result = await client.extractOnEnd({ sessionId });
  if (!result || !result.ok) logLine(`extract-skipped:${result && result.reason}`);
  else logLine(`extract-ok:${JSON.stringify(result.value || {})}`);
  process.exit(0);
}

main().catch((e) => { logLine(`fatal:${e && e.message}`); process.exit(0); });
