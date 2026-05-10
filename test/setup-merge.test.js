'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { run, LOAM_BLOCK, honchoBlock, HONCHO_DEFAULTS } = require('../lib/setup-merge');

function freshTmpHome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-setup-'));
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  return dir;
}

function captureLog() {
  const lines = [];
  return { log: (msg) => lines.push(String(msg)), lines };
}

function listBackups(home) {
  const dir = path.join(home, '.claude');
  return fs.readdirSync(dir).filter((n) => n.startsWith('settings.json.bak-'));
}

test('merge preserves existing siblings and writes Loam block', () => {
  const home = freshTmpHome();
  const settingsFile = path.join(home, '.claude', 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ theme: 'dark' }, null, 2));

  const cap = captureLog();
  const result = run({ home, log: cap.log });

  assert.equal(result.changed, true);
  assert.equal(result.file, settingsFile);
  assert.ok(result.backup, 'expected a backup file path');
  assert.ok(fs.existsSync(result.backup), 'backup file should exist on disk');

  const written = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  assert.equal(written.theme, 'dark', 'preexisting siblings preserved');
  assert.deepEqual(written.auxiliary, LOAM_BLOCK.auxiliary);
  assert.deepEqual(written.memory, LOAM_BLOCK.memory);
  assert.deepEqual(written.curator, LOAM_BLOCK.curator);

  assert.ok(cap.lines.some((l) => l.includes('Wrote auxiliary, memory, curator')));
});

test('second run is idempotent — no new backup, no rewrite, prints already-configured', () => {
  const home = freshTmpHome();
  const settingsFile = path.join(home, '.claude', 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ theme: 'dark' }, null, 2));

  run({ home, log: () => {} });
  const backupsAfterFirst = listBackups(home);
  assert.equal(backupsAfterFirst.length, 1, 'first run produces one backup');
  const fileMtimeAfterFirst = fs.statSync(settingsFile).mtimeMs;

  const cap = captureLog();
  const result = run({ home, log: cap.log });

  assert.equal(result.changed, false);
  assert.equal(result.backup, null);
  assert.deepEqual(listBackups(home), backupsAfterFirst, 'no new backup created');
  assert.equal(
    fs.statSync(settingsFile).mtimeMs,
    fileMtimeAfterFirst,
    'settings.json was not rewritten',
  );
  assert.ok(
    cap.lines.some((l) => l.includes('Already configured')),
    'expected idempotent log line',
  );
});

test('first run on missing settings.json creates file without backup', () => {
  const home = freshTmpHome();
  const settingsFile = path.join(home, '.claude', 'settings.json');
  assert.equal(fs.existsSync(settingsFile), false);

  const result = run({ home, log: () => {} });

  assert.equal(result.changed, true);
  assert.equal(result.backup, null, 'no backup when no preexisting file');
  assert.equal(fs.existsSync(settingsFile), true);
  assert.deepEqual(listBackups(home), []);
});

test('default LOAM_BLOCK ships memory.provider="none" — Honcho is opt-in', () => {
  assert.equal(LOAM_BLOCK.memory.provider, 'none');
});

test('honchoBlock returns honcho-bundled provider plus honcho config with defaults', () => {
  const block = honchoBlock();
  assert.equal(block.memory.provider, 'honcho-bundled');
  assert.deepEqual(block.honcho, HONCHO_DEFAULTS);
});

test('honchoBlock(overrides) merges into defaults', () => {
  const block = honchoBlock({ base_url: 'http://my-host:9000', api_key: 'secret' });
  assert.equal(block.honcho.base_url, 'http://my-host:9000');
  assert.equal(block.honcho.api_key, 'secret');
  assert.equal(block.honcho.workspace_id, 'loam');
});

test('running with honchoBlock merges honcho keys without clobbering existing siblings', () => {
  const home = freshTmpHome();
  const settingsFile = path.join(home, '.claude', 'settings.json');
  run({ home, log: () => {} });
  const beforeHoncho = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  assert.equal(beforeHoncho.memory.provider, 'none');

  const result = run({ home, log: () => {}, block: honchoBlock({ base_url: 'http://test:8000' }) });
  assert.equal(result.changed, true);

  const afterHoncho = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  assert.equal(afterHoncho.memory.provider, 'honcho-bundled', 'provider flipped');
  assert.equal(afterHoncho.honcho.base_url, 'http://test:8000');
  assert.equal(afterHoncho.honcho.workspace_id, 'loam');
  assert.deepEqual(afterHoncho.auxiliary, LOAM_BLOCK.auxiliary, 'auxiliary preserved');
  assert.deepEqual(afterHoncho.curator, LOAM_BLOCK.curator, 'curator preserved');
});
