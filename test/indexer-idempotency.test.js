'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const REAL_PLUGIN_ROOT = path.resolve(__dirname, '..');
const REAL_HOOKS = path.join(REAL_PLUGIN_ROOT, 'hooks');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

const FAKE_DB = `'use strict';
const fs = require('node:fs');
const path = require('node:path');

function open(projectRoot) {
  const dir = path.join(projectRoot, '.claude');
  fs.mkdirSync(dir, { recursive: true });
  const dbPath = path.join(dir, 'state.json');
  let data = { sessions: {}, messages: {} };
  if (fs.existsSync(dbPath)) {
    try { data = JSON.parse(fs.readFileSync(dbPath, 'utf8')); } catch {}
  }
  const handle = {
    _path: dbPath,
    _data: data,
    prepare(sql) {
      return {
        get: (id) => {
          if (/FROM sessions WHERE id/.test(sql)) return handle._data.sessions[id] || null;
          return null;
        },
      };
    },
    close() { fs.writeFileSync(handle._path, JSON.stringify(handle._data)); },
  };
  return handle;
}

function upsertSession(db, { id, projectPath, startedAt, parentSessionId }) {
  db._data.sessions[id] = db._data.sessions[id] || { id, project_path: projectPath, started_at: startedAt, ended_at: null, parent_session_id: parentSessionId || null };
}

function markSessionEnded(db, id, endedAt) {
  if (db._data.sessions[id]) db._data.sessions[id].ended_at = endedAt;
}

function insertMessage(db, m) {
  const k = m.sessionId + '#' + m.idx;
  if (!db._data.messages[k]) db._data.messages[k] = m;
}

function transaction(db, fn) { fn(); fs.writeFileSync(db._path, JSON.stringify(db._data)); }

function getSession(db, id) { return db._data.sessions[id] || null; }

module.exports = { SCHEMA_VERSION: 1, open, upsertSession, markSessionEnded, insertMessage, transaction, getSession };
`;

function setupFakePlugin() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-plugin-'));
  copyDir(REAL_HOOKS, path.join(root, 'hooks'));
  const dbDir = path.join(root, 'mcp-server', 'src', 'lib');
  fs.mkdirSync(dbDir, { recursive: true });
  fs.writeFileSync(path.join(dbDir, 'db.js'), FAKE_DB);
  return root;
}

function makeTranscript(dir, sid) {
  const lines = [];
  for (let i = 0; i < 12; i++) {
    lines.push(JSON.stringify({
      session_id: sid,
      role: i % 2 === 0 ? 'user' : 'assistant',
      message: { role: i % 2 === 0 ? 'user' : 'assistant', content: `turn ${i} content body` },
      timestamp: new Date(Date.now() - (12 - i) * 1000).toISOString(),
    }));
  }
  const file = path.join(dir, `${sid}.jsonl`);
  fs.writeFileSync(file, lines.join('\n') + '\n');
  return file;
}

function runIndexer(pluginRoot, projectRoot, payload, home) {
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    CLAUDE_PLUGIN_ROOT: pluginRoot,
    CLAUDE_PROJECT_DIR: projectRoot,
    PATH: process.env.PATH,
  };
  const start = process.hrtime.bigint();
  const r = spawnSync(process.execPath, [path.join(pluginRoot, 'hooks', 'session-indexer.js')], {
    env,
    input: JSON.stringify(payload),
    encoding: 'utf8',
    windowsHide: true,
  });
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  return { ms, status: r.status, stderr: r.stderr };
}

test('indexer is idempotent and second run is fast', { timeout: 30_000 }, () => {
  const pluginRoot = setupFakePlugin();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-home-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-proj-'));
  const transcriptsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-tr-'));

  const sid = 'idempotency-sid-1';
  const transcript = makeTranscript(transcriptsDir, sid);
  const payload = { session_id: sid, transcript_path: transcript };

  const first = runIndexer(pluginRoot, project, payload, home);
  assert.strictEqual(first.status, 0, `first run failed: ${first.stderr}`);

  const dbFile = path.join(project, '.claude', 'state.json');
  assert.ok(fs.existsSync(dbFile), 'state file should exist after first run');
  const after1 = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const session1 = after1.sessions[sid];
  assert.ok(session1, 'session row should exist');
  assert.ok(session1.ended_at != null, 'session should be marked ended');
  const messageCount1 = Object.keys(after1.messages).filter((k) => k.startsWith(sid + '#')).length;
  assert.ok(messageCount1 > 0, 'messages should be inserted');

  const second = runIndexer(pluginRoot, project, payload, home);
  assert.strictEqual(second.status, 0, `second run failed: ${second.stderr}`);
  const after2 = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const messageCount2 = Object.keys(after2.messages).filter((k) => k.startsWith(sid + '#')).length;
  assert.strictEqual(messageCount2, messageCount1, 'message count should be unchanged on idempotent re-run');
  assert.ok(second.ms < 200, `second run should be fast (got ${second.ms.toFixed(1)}ms)`);
});
