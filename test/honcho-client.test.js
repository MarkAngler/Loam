'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const client = require('../mcp-server-honcho/src/lib/honcho-client');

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

function freshHome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-honcho-client-'));
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  process.env.HOME = dir;
  process.env.USERPROFILE = dir;
  return dir;
}

function writeSettings(home, body) {
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(body));
}

function makeFakeSdk(behavior) {
  return class FakeHoncho {
    constructor(opts) {
      this.opts = opts;
      this._calls = [];
      behavior.constructed && behavior.constructed.push(opts);
    }
    async session(id) {
      const sdk = this;
      return {
        id,
        async context(opts) {
          sdk._calls.push(['session.context', id, opts]);
          if (behavior.contextDelayMs) await new Promise((r) => setTimeout(r, behavior.contextDelayMs));
          if (behavior.contextThrows) throw new Error('boom');
          return behavior.contextReturn;
        },
        async addMessages(messages) {
          sdk._calls.push(['session.addMessages', id, messages]);
          return messages.map((m, i) => ({ id: `msg-${i}`, ...m }));
        },
        async search(q, opts) {
          sdk._calls.push(['session.search', id, q, opts]);
          return behavior.searchReturn || [];
        },
      };
    }
    async peer(id) {
      const sdk = this;
      return {
        id,
        async setMetadata(meta) {
          sdk._calls.push(['peer.setMetadata', id, meta]);
        },
      };
    }
    async scheduleDream(opts) {
      this._calls.push(['scheduleDream', opts]);
    }
  };
}

test('returns not_configured when memory.provider is not honcho-bundled', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); client._resetCacheForTests(); });
  const home = freshHome();
  delete process.env.LOAM_DISABLE_HONCHO;
  delete process.env.HONCHO_BASE_URL;
  writeSettings(home, { memory: { provider: 'none' } });
  client._resetCacheForTests();

  const result = await client.injectContext({ sessionId: 's1' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'not_configured');
});

test('returns not_configured when memory.provider is honcho-bundled but base_url is empty', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); client._resetCacheForTests(); });
  const home = freshHome();
  delete process.env.LOAM_DISABLE_HONCHO;
  delete process.env.HONCHO_BASE_URL;
  writeSettings(home, { memory: { provider: 'honcho-bundled' }, honcho: { base_url: '' } });
  client._resetCacheForTests();

  const result = await client.sync({ sessionId: 's1', userText: 'x' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'not_configured');
});

test('LOAM_DISABLE_HONCHO=1 forces not_configured even when settings opt in', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); client._resetCacheForTests(); });
  const home = freshHome();
  process.env.LOAM_DISABLE_HONCHO = '1';
  writeSettings(home, { memory: { provider: 'honcho-bundled' }, honcho: { base_url: 'http://localhost:8000' } });
  client._resetCacheForTests();

  const result = await client.injectContext({ sessionId: 's1' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'not_configured');
});

test('injectContext serializes session context into text', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); client._resetCacheForTests(); });
  const home = freshHome();
  delete process.env.LOAM_DISABLE_HONCHO;
  writeSettings(home, {
    memory: { provider: 'honcho-bundled' },
    honcho: { base_url: 'http://localhost:8000', workspace_id: 'loam' },
  });
  const fakeBehavior = {
    contextReturn: {
      summary: { content: 'Discussed Honcho integration scope.' },
      peerRepresentation: 'User prefers terse responses.',
      peerCard: ['async-friendly', 'TS expert'],
      messages: [],
    },
  };
  client._setSdkForTests(makeFakeSdk(fakeBehavior));

  const result = await client.injectContext({ sessionId: 'sess-1' });
  assert.equal(result.ok, true);
  assert.match(result.value.text, /Summary: Discussed Honcho/);
  assert.match(result.value.text, /Representation: User prefers terse/);
  assert.match(result.value.text, /async-friendly/);
});

test('timeout returns reason=timeout without throwing', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); client._resetCacheForTests(); });
  const home = freshHome();
  delete process.env.LOAM_DISABLE_HONCHO;
  writeSettings(home, {
    memory: { provider: 'honcho-bundled' },
    honcho: { base_url: 'http://localhost:8000' },
  });
  client._setSdkForTests(makeFakeSdk({ contextDelayMs: 1500 }));

  const t0 = Date.now();
  const result = await client.injectContext({ sessionId: 'sess-1' });
  const elapsed = Date.now() - t0;
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'timeout');
  assert.ok(elapsed < 1200, `inject should respect 500ms timeout, took ${elapsed}ms`);
});

test('SDK throw surfaces as call_failed without leaking the error', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); client._resetCacheForTests(); });
  const home = freshHome();
  delete process.env.LOAM_DISABLE_HONCHO;
  writeSettings(home, {
    memory: { provider: 'honcho-bundled' },
    honcho: { base_url: 'http://localhost:8000' },
  });
  client._setSdkForTests(makeFakeSdk({ contextThrows: true }));

  const result = await client.injectContext({ sessionId: 'sess-1' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'call_failed');
  assert.equal(result.message, 'boom');
});

test('sync sends both user and assistant messages with peer IDs from config', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); client._resetCacheForTests(); });
  const home = freshHome();
  delete process.env.LOAM_DISABLE_HONCHO;
  writeSettings(home, {
    memory: { provider: 'honcho-bundled' },
    honcho: {
      base_url: 'http://localhost:8000',
      peer_id_user: 'user-x',
      peer_id_ai: 'ai-x',
    },
  });
  const captured = { calls: [] };
  class CaptureSdk {
    async session() {
      const cap = captured;
      return {
        async addMessages(messages) {
          cap.calls.push(messages);
          return messages.map((m, i) => ({ id: `msg-${i}`, ...m }));
        },
      };
    }
    async peer() { return { async setMetadata() {} }; }
  }
  client._setSdkForTests(CaptureSdk);

  const result = await client.sync({
    sessionId: 's1',
    userText: 'hello',
    assistantText: 'hi',
    timestamp: '2026-05-10T00:00:00Z',
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.added, 2);
  assert.equal(captured.calls.length, 1);
  assert.equal(captured.calls[0][0].peerId, 'user-x');
  assert.equal(captured.calls[0][0].content, 'hello');
  assert.equal(captured.calls[0][1].peerId, 'ai-x');
  assert.equal(captured.calls[0][1].content, 'hi');
});

test('mirrorWrite forwards key/value to peer.setMetadata', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); client._resetCacheForTests(); });
  const home = freshHome();
  delete process.env.LOAM_DISABLE_HONCHO;
  writeSettings(home, {
    memory: { provider: 'honcho-bundled' },
    honcho: { base_url: 'http://localhost:8000', peer_id_user: 'user-y' },
  });
  const captured = { calls: [] };
  class CaptureSdk {
    async session() { return { async addMessages() { return []; } }; }
    async peer(id) {
      const cap = captured;
      return {
        id,
        async setMetadata(meta) { cap.calls.push([id, meta]); },
      };
    }
  }
  client._setSdkForTests(CaptureSdk);

  const result = await client.mirrorWrite({ key: 'memory_md', value: 'note one' });
  assert.equal(result.ok, true);
  assert.equal(captured.calls.length, 1);
  assert.equal(captured.calls[0][0], 'user-y');
  assert.deepEqual(captured.calls[0][1], { memory_md: 'note one' });
});

test('extractOnEnd schedules a dream task on the SDK', async (t) => {
  const snap = snapshotEnv();
  t.after(() => { restoreEnv(snap); client._resetCacheForTests(); });
  const home = freshHome();
  delete process.env.LOAM_DISABLE_HONCHO;
  writeSettings(home, {
    memory: { provider: 'honcho-bundled' },
    honcho: { base_url: 'http://localhost:8000', peer_id_user: 'user-z' },
  });
  const captured = { calls: [] };
  class CaptureSdk {
    async session() { return { async addMessages() { return []; } }; }
    async peer() { return { async setMetadata() {} }; }
    async scheduleDream(opts) { captured.calls.push(opts); }
  }
  client._setSdkForTests(CaptureSdk);

  const result = await client.extractOnEnd({ sessionId: 's-end' });
  assert.equal(result.ok, true);
  assert.equal(captured.calls.length, 1);
  assert.equal(captured.calls[0].observer, 'user-z');
  assert.equal(captured.calls[0].session, 's-end');
});
