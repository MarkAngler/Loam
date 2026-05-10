'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const SCHEDULER = path.resolve(__dirname, '..', 'hooks', 'curator-scheduler.js');

function freshFixture() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-home-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-proj-'));
  const skillsDir = path.join(project, '.claude', 'skills');
  const agentDir = path.join(skillsDir, 'agent-authored');
  fs.mkdirSync(agentDir, { recursive: true });
  fs.writeFileSync(path.join(agentDir, 'sample-skill.md'), '# sample\nbody');

  const now = Date.now();
  const usage = {
    'sample-skill': {
      view_count: 1,
      use_count: 1,
      patch_count: 0,
      created_at: now - 40 * 86400_000,
      last_used_at: now - 35 * 86400_000,
      state: 'active',
      pinned: false,
    },
  };
  fs.writeFileSync(path.join(skillsDir, '.usage.json'), JSON.stringify(usage, null, 2));
  fs.writeFileSync(path.join(skillsDir, '.curator-state.json'), JSON.stringify({
    last_run_at: now - 8 * 86400_000,
    deferred_until: now - 1 * 86400_000,
    version: 1,
  }, null, 2));
  return { home, project, skillsDir };
}

test('curator phase 1 transitions active->stale at 30d and snapshots', { timeout: 30_000 }, () => {
  const { home, project, skillsDir } = freshFixture();
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    CLAUDE_PROJECT_DIR: project,
    CLAUDE_PLUGIN_ROOT: path.resolve(__dirname, '..'),
    PATH: process.env.PATH,
  };

  const result = spawnSync(process.execPath, [SCHEDULER], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.strictEqual(result.status, 0, `curator-scheduler exited ${result.status}: stderr=${result.stderr}`);

  const usage = JSON.parse(fs.readFileSync(path.join(skillsDir, '.usage.json'), 'utf8'));
  assert.strictEqual(usage['sample-skill'].state, 'stale', 'sample-skill should have transitioned to stale');

  const backupsRoot = path.join(skillsDir, '.curator-backups');
  assert.ok(fs.existsSync(backupsRoot), 'backups root should exist');
  const dirs = fs.readdirSync(backupsRoot);
  assert.ok(dirs.length >= 1, 'at least one backup snapshot should exist');
  const tarPath = path.join(backupsRoot, dirs[0], 'skills.tar.gz');
  assert.ok(fs.existsSync(tarPath), 'tar.gz snapshot file should exist');
  assert.ok(fs.statSync(tarPath).size > 0, 'tar.gz should not be empty');
});

test('curator first-run defer writes state and exits silent', { timeout: 30_000 }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-home-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-proj-'));
  const skillsDir = path.join(project, '.claude', 'skills');
  fs.mkdirSync(skillsDir, { recursive: true });

  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    CLAUDE_PROJECT_DIR: project,
    CLAUDE_PLUGIN_ROOT: path.resolve(__dirname, '..'),
    PATH: process.env.PATH,
  };
  const result = spawnSync(process.execPath, [SCHEDULER], { env, encoding: 'utf8', windowsHide: true });
  assert.strictEqual(result.status, 0);
  const state = JSON.parse(fs.readFileSync(path.join(skillsDir, '.curator-state.json'), 'utf8'));
  assert.ok(typeof state.last_run_at === 'number');
  assert.ok(typeof state.deferred_until === 'number');
  assert.ok(state.deferred_until > state.last_run_at);
});
