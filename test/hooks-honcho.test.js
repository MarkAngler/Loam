'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const MEMORY_INJECT = path.join(ROOT, 'hooks', 'memory-inject.js');
const PREFETCH = path.join(ROOT, 'hooks', 'honcho-prefetch.js');

function freshTmpHome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-hooks-honcho-'));
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  return dir;
}

function writeSettings(home, body) {
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(body));
}

function runHook(scriptPath, payload, env) {
  const result = spawnSync(process.execPath, [scriptPath], {
    input: JSON.stringify(payload),
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: 5000,
  });
  return result;
}

test('memory-inject ships loam-memory and loam-user blocks when Honcho is disabled', () => {
  const home = freshTmpHome();
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-proj-'));

  const result = runHook(MEMORY_INJECT, { session_id: 's1' }, {
    HOME: home,
    USERPROFILE: home,
    CLAUDE_PROJECT_DIR: projectDir,
    CLAUDE_PLUGIN_ROOT: ROOT,
    LOAM_DISABLE_HONCHO: '1',
  });

  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout);
  assert.match(out.hookSpecificOutput.additionalContext, /<loam-memory>/);
  assert.match(out.hookSpecificOutput.additionalContext, /<loam-user>/);
  assert.doesNotMatch(out.hookSpecificOutput.additionalContext, /<loam-honcho>/);
});

test('memory-inject fails open when Honcho is configured but unreachable', () => {
  const home = freshTmpHome();
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-proj-'));
  writeSettings(home, {
    memory: { provider: 'honcho-bundled' },
    honcho: { base_url: 'http://127.0.0.1:1', workspace_id: 'loam' },
  });

  const t0 = Date.now();
  const result = runHook(MEMORY_INJECT, { session_id: 's2' }, {
    HOME: home,
    USERPROFILE: home,
    CLAUDE_PROJECT_DIR: projectDir,
    CLAUDE_PLUGIN_ROOT: ROOT,
  });
  const elapsed = Date.now() - t0;

  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout);
  assert.match(out.hookSpecificOutput.additionalContext, /<loam-memory>/);
  assert.match(out.hookSpecificOutput.additionalContext, /<loam-user>/);
  assert.ok(elapsed < 3000, `memory-inject should not block on unreachable Honcho — took ${elapsed}ms`);
});

test('honcho-prefetch returns continue-only when Honcho is disabled', () => {
  const home = freshTmpHome();
  const result = runHook(PREFETCH, { session_id: 's3', prompt: 'something' }, {
    HOME: home,
    USERPROFILE: home,
    CLAUDE_PLUGIN_ROOT: ROOT,
    LOAM_DISABLE_HONCHO: '1',
  });

  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout);
  assert.equal(out.continue, true);
  assert.equal(out.hookSpecificOutput, undefined);
});

test('honcho-prefetch returns continue-only when prompt is empty', () => {
  const home = freshTmpHome();
  const result = runHook(PREFETCH, { session_id: 's3', prompt: '' }, {
    HOME: home,
    USERPROFILE: home,
    CLAUDE_PLUGIN_ROOT: ROOT,
  });

  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout);
  assert.equal(out.continue, true);
});
