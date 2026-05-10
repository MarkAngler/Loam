#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { logDir } = require('./lib/paths');

function logLine(msg) {
  try {
    const dir = logDir('honcho-prefetch');
    fs.appendFileSync(path.join(dir, 'honcho-prefetch.log'), `${new Date().toISOString()} ${msg}\n`);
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

function emitNoOp() {
  process.stdout.write(JSON.stringify({ continue: true }));
  process.exit(0);
}

async function main() {
  const raw = readStdin();
  if (raw.trim().length === 0) emitNoOp();

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    logLine('malformed-stdin');
    emitNoOp();
    return;
  }

  const sessionId = typeof payload.session_id === 'string' ? payload.session_id : null;
  const prompt = typeof payload.prompt === 'string' ? payload.prompt : '';
  if (!prompt || prompt.length === 0) emitNoOp();

  const client = tryLoadHonchoClient();
  if (!client || !client.isConfigured()) emitNoOp();

  let block = '';
  try {
    const result = await client.prefetch({ sessionId, query: prompt });
    if (result && result.ok && result.value && typeof result.value.text === 'string' && result.value.text.length > 0) {
      block = `<loam-honcho-prefetch>\n${result.value.text}\n</loam-honcho-prefetch>`;
    } else if (result && !result.ok) {
      logLine(`skipped:${result.reason}`);
    }
  } catch (e) {
    logLine(`prefetch-failed:${e && e.message}`);
  }

  if (block.length === 0) emitNoOp();

  const out = {
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      additionalContext: block,
    },
  };
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

main().catch((e) => {
  logLine(`fatal:${e && e.message}`);
  process.exit(0);
});
