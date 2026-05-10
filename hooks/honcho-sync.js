#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { logDir } = require('./lib/paths');

function logLine(msg) {
  try {
    const dir = logDir('honcho-sync');
    fs.appendFileSync(path.join(dir, 'honcho-sync.log'), `${new Date().toISOString()} ${msg}\n`);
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

function deriveText(msg) {
  if (!msg) return '';
  if (typeof msg.content === 'string') return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content
      .map((p) => (typeof p === 'string' ? p : p && typeof p.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join('\n');
  }
  if (typeof msg.text === 'string') return msg.text;
  return '';
}

async function readLastTurn(transcriptPath) {
  let lastUser = null;
  let lastAssistant = null;
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(transcriptPath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    rl.on('line', (line) => {
      if (line.trim().length === 0) return;
      let obj;
      try { obj = JSON.parse(line); } catch { return; }
      const role = obj.role || (obj.message && obj.message.role) || obj.type;
      const body = obj.message || obj;
      const text = deriveText(body);
      if (!text) return;
      if (role === 'user') lastUser = text;
      else if (role === 'assistant') lastAssistant = text;
    });
    rl.on('close', resolve);
    rl.on('error', reject);
    stream.on('error', reject);
  });
  return { lastUser, lastAssistant };
}

async function main() {
  if (process.env.LOAM_DISABLE_HONCHO === '1') process.exit(0);

  const raw = readStdin();
  if (raw.trim().length === 0) process.exit(0);

  let payload;
  try { payload = JSON.parse(raw); }
  catch { logLine('malformed-stdin'); process.exit(0); }

  const sessionId = typeof payload.session_id === 'string' ? payload.session_id : null;
  const transcriptPath = typeof payload.transcript_path === 'string' ? payload.transcript_path : null;
  if (!sessionId || !transcriptPath) { logLine('missing-fields'); process.exit(0); }
  if (!fs.existsSync(transcriptPath)) { logLine(`transcript-missing:${transcriptPath}`); process.exit(0); }

  const client = tryLoadHonchoClient();
  if (!client || !client.isConfigured()) process.exit(0);

  let turn;
  try {
    turn = await readLastTurn(transcriptPath);
  } catch (e) {
    logLine(`transcript-read-failed:${e && e.message}`);
    process.exit(0);
  }

  if (!turn.lastUser && !turn.lastAssistant) { logLine('no-turn-content'); process.exit(0); }

  const result = await client.sync({
    sessionId,
    userText: turn.lastUser || '',
    assistantText: turn.lastAssistant || '',
    timestamp: new Date().toISOString(),
  });
  if (!result || !result.ok) logLine(`sync-skipped:${result && result.reason}`);
  else logLine(`sync-ok:added=${result.value && result.value.added}`);
  process.exit(0);
}

main().catch((e) => { logLine(`fatal:${e && e.message}`); process.exit(0); });
