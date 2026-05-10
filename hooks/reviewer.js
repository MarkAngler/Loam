#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { projectRoot, lockDir, logDir } = require('./lib/paths');
const { readLayered, getModel } = require('./lib/settings');
const { ALLOWED_REVIEWER } = require('./lib/tool-names');
const { loadCrossSpawn } = require('./lib/spawn');

const DEFAULT_MODEL = 'claude-haiku-4-5';
const MAX_TURNS = '12';

const RUBRIC_PROMPT = [
  'You are the Loam reviewer. Examine the just-completed turn(s) for reusable lessons.',
  'Use mcp__loam__memory to record durable preferences or facts (be terse, dedup against existing).',
  'Use mcp__loam__skill_manage to create or patch a skill when a generalizable procedure surfaced.',
  'If nothing is worth saving, exit silently. Do not chat.',
].join('\n');

function logLine(component, msg) {
  try {
    const dir = logDir(component);
    fs.appendFileSync(path.join(dir, `${component}.log`), `${new Date().toISOString()} ${msg}\n`);
  } catch {}
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === 'EPERM';
  }
}

function detachHonchoSync(rawPayload) {
  if (process.env.LOAM_DISABLE_SPAWN === '1') return;
  if (process.env.LOAM_DISABLE_HONCHO === '1') return;
  const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT
    ? path.resolve(process.env.CLAUDE_PLUGIN_ROOT)
    : path.resolve(__dirname, '..');
  const script = path.join(pluginRoot, 'hooks', 'honcho-sync.js');
  if (!fs.existsSync(script)) return;
  try {
    const spawn = loadCrossSpawn();
    const child = spawn(process.execPath, [script], {
      cwd: pluginRoot,
      detached: true,
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
      env: process.env,
    });
    child.on('error', () => {});
    if (child.stdin) {
      try { child.stdin.write(rawPayload); child.stdin.end(); } catch {}
    }
    child.unref();
  } catch (e) {
    logLine('reviewer', `honcho-sync-spawn-failed:${e && e.message}`);
  }
}

function tryClaimLock(lockFile) {
  if (fs.existsSync(lockFile)) {
    let prev = NaN;
    try {
      prev = parseInt(fs.readFileSync(lockFile, 'utf8').trim(), 10);
    } catch {}
    if (pidAlive(prev)) return false;
    try { fs.unlinkSync(lockFile); } catch {}
  }
  return true;
}

function main() {
  const t0 = process.hrtime.bigint();
  const reportTiming = () => {
    if (!process.env.LOAM_HOOK_TIMING) return;
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    try { process.stderr.write(`__LOAM_TIMING__ reviewer ${ms.toFixed(3)}\n`); } catch {}
  };
  process.on('exit', reportTiming);

  const raw = readStdin();
  let payload = {};
  try {
    payload = raw.trim().length === 0 ? {} : JSON.parse(raw);
  } catch {
    logLine('reviewer', 'malformed-stdin');
    process.exit(0);
  }
  const sid = typeof payload.session_id === 'string' && payload.session_id.length > 0
    ? payload.session_id.replace(/[^a-zA-Z0-9_.-]/g, '_')
    : null;
  if (!sid) {
    logLine('reviewer', 'missing-session-id');
    process.exit(0);
  }

  const lockFile = path.join(lockDir(), `reviewer-${sid}.lock`);
  if (!tryClaimLock(lockFile)) process.exit(0);

  detachHonchoSync(raw);

  const root = projectRoot();
  const merged = readLayered(root);
  const model = getModel(merged, 'reviewer', DEFAULT_MODEL);

  let logFd;
  try {
    const f = path.join(logDir('reviewer'), `${sid}.log`);
    logFd = fs.openSync(f, 'a');
  } catch {
    logFd = 'ignore';
  }

  if (process.env.LOAM_DISABLE_SPAWN === '1') {
    try { fs.writeFileSync(lockFile, String(process.pid)); } catch {}
    process.exit(0);
  }

  const spawn = loadCrossSpawn();
  const binary = process.env.LOAM_REVIEWER_BINARY || 'claude';
  let child;
  try {
    child = spawn(binary, [
      '-p', RUBRIC_PROMPT,
      '--allowedTools', ALLOWED_REVIEWER,
      '--model', model,
      '--max-turns', MAX_TURNS,
    ], {
      cwd: root,
      detached: true,
      stdio: ['ignore', logFd, logFd],
      windowsHide: true,
      env: process.env,
    });
  } catch (e) {
    logLine('reviewer', `spawn-failed:${e && e.message}`);
    try { fs.unlinkSync(lockFile); } catch {}
    process.exit(0);
  }

  try {
    fs.writeFileSync(lockFile, String(child.pid));
  } catch {}

  child.on('error', () => {});
  child.unref();
  process.exit(0);
}

main();
