'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TOOL_NAMES = ['inject_context', 'prefetch', 'sync', 'extract_on_end', 'mirror_write'];

const ENV_KEYS = [
  'HOME', 'USERPROFILE', 'LOAM_DISABLE_HONCHO',
  'HONCHO_BASE_URL', 'HONCHO_API_KEY', 'HONCHO_WORKSPACE_ID',
  'HONCHO_PEER_ID_USER', 'HONCHO_PEER_ID_AI',
];

function snapshotEnv() {
  const snap = {};
  for (const k of ENV_KEYS) snap[k] = process.env[k];
  return snap;
}

function restoreEnv(snap) {
  for (const k of ENV_KEYS) {
    if (snap[k] === undefined) delete process.env[k];
    else process.env[k] = snap[k];
  }
}

test('every tool exposes a descriptor with name + non-empty description + object inputSchema', () => {
  for (const name of TOOL_NAMES) {
    const tool = require(`../mcp-server-honcho/src/tools/${name}`);
    assert.equal(tool.descriptor.name, name);
    assert.ok(typeof tool.descriptor.description === 'string' && tool.descriptor.description.length > 0);
    assert.equal(tool.descriptor.inputSchema.type, 'object');
    assert.equal(typeof tool.handle, 'function');
  }
});

test('tool handlers return not_configured when Honcho is unset', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); });
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-honcho-tools-'));
  fs.mkdirSync(path.join(tmpHome, '.claude'), { recursive: true });
  process.env.HOME = tmpHome;
  process.env.USERPROFILE = tmpHome;
  delete process.env.LOAM_DISABLE_HONCHO;
  delete process.env.HONCHO_BASE_URL;

  const client = require('../mcp-server-honcho/src/lib/honcho-client');
  client._resetCacheForTests();

  for (const name of TOOL_NAMES) {
    const tool = require(`../mcp-server-honcho/src/tools/${name}`);
    const result = await tool.handle('/tmp/ignored', { session_id: 's', query: 'q', key: 'k', value: 'v' });
    assert.equal(result.ok, false, `${name} should fail-open`);
    assert.equal(result.reason, 'not_configured', `${name} should report not_configured`);
  }
});

test('tool handlers delegate to client (with injected fake SDK)', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); });
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-honcho-tools-'));
  fs.mkdirSync(path.join(tmpHome, '.claude'), { recursive: true });
  fs.writeFileSync(
    path.join(tmpHome, '.claude', 'settings.json'),
    JSON.stringify({
      memory: { provider: 'honcho-bundled' },
      honcho: { base_url: 'http://localhost:8000', workspace_id: 'loam' },
    }),
  );
  process.env.HOME = tmpHome;
  process.env.USERPROFILE = tmpHome;
  delete process.env.LOAM_DISABLE_HONCHO;

  const client = require('../mcp-server-honcho/src/lib/honcho-client');
  class FakeSdk {
    async session(id) {
      return {
        id,
        async context() { return { summary: { content: 's' }, peerRepresentation: 'r', peerCard: ['c'], messages: [] }; },
        async addMessages(msgs) { return msgs.map((m, i) => ({ id: `m-${i}`, ...m })); },
        async search() { return [{ peerId: 'p', content: 'hit-1' }]; },
      };
    }
    async peer() { return { async setMetadata() {} }; }
    async scheduleDream() {}
  }
  client._setSdkForTests(FakeSdk);

  const inject = require('../mcp-server-honcho/src/tools/inject_context');
  const injectResult = await inject.handle(null, { session_id: 's' });
  assert.equal(injectResult.ok, true);
  assert.match(injectResult.value.text, /Summary: s/);

  const prefetch = require('../mcp-server-honcho/src/tools/prefetch');
  const pf = await prefetch.handle(null, { session_id: 's', query: 'hello' });
  assert.equal(pf.ok, true);
  assert.equal(pf.value.matchCount, 1);

  const sync = require('../mcp-server-honcho/src/tools/sync');
  const sr = await sync.handle(null, { session_id: 's', user_text: 'u', assistant_text: 'a' });
  assert.equal(sr.ok, true);
  assert.equal(sr.value.added, 2);

  const extract = require('../mcp-server-honcho/src/tools/extract_on_end');
  const er = await extract.handle(null, { session_id: 's' });
  assert.equal(er.ok, true);

  const mirror = require('../mcp-server-honcho/src/tools/mirror_write');
  const mr = await mirror.handle(null, { key: 'memory_md', value: 'note' });
  assert.equal(mr.ok, true);
});
