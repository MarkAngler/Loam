'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const db = require('../mcp-server/src/lib/db');

function makeProjectRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'loam-db-'));
}

function cleanup(root) {
  try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
}

test('db: schema migrates idempotently', () => {
  const root = makeProjectRoot();
  try {
    const conn = db.open(root);
    const v = conn.prepare('SELECT MAX(version) AS v FROM schema_version').get();
    assert.equal(v.v, db.SCHEMA_VERSION);
    conn.close();

    const conn2 = db.open(root);
    const v2 = conn2.prepare('SELECT COUNT(*) AS c FROM schema_version').get();
    assert.equal(v2.c, 1);
    conn2.close();
  } finally {
    cleanup(root);
  }
});

test('db: searchMessages returns ranked snippets with markers across 1000 messages / 10 sessions', () => {
  const root = makeProjectRoot();
  try {
    const conn = db.open(root);
    const now = Date.now();

    for (let s = 0; s < 10; s += 1) {
      const sessionId = `session-${s}`;
      db.upsertSession(conn, {
        id: sessionId,
        projectPath: root,
        startedAt: now - s * 1000,
        parentSessionId: null,
      });
    }

    const insertMany = conn.transaction(() => {
      let global = 0;
      for (let s = 0; s < 10; s += 1) {
        const sessionId = `session-${s}`;
        for (let i = 0; i < 100; i += 1) {
          const isAuthMsg = global % 37 === 0;
          const content = isAuthMsg
            ? `Working on auth migration step ${global} for the OAuth flow.`
            : `Generic message body number ${global} discussing something else.`;
          db.insertMessage(conn, {
            sessionId,
            idx: i,
            role: i % 2 === 0 ? 'user' : 'assistant',
            content,
            toolName: i % 5 === 0 ? 'Read' : null,
            toolInputJson: null,
            toolOutputJson: null,
            ts: now - (1000 - global) * 60_000,
          });
          global += 1;
        }
      }
    });
    insertMany();

    const results = db.searchMessages(conn, {
      query: 'auth',
      daysBack: 365,
      maxResults: 10,
    });

    assert.ok(results.length > 0, 'expected at least one result');
    assert.ok(results.length <= 10);
    for (const row of results) {
      assert.equal(typeof row.sessionId, 'string');
      assert.equal(typeof row.idx, 'number');
      assert.match(row.snippet, /<<.+>>/);
      assert.equal(typeof row.rank, 'number');
    }

    conn.close();
  } finally {
    cleanup(root);
  }
});

test('db: insertMessage is idempotent on (session_id, idx)', () => {
  const root = makeProjectRoot();
  try {
    const conn = db.open(root);
    db.upsertSession(conn, {
      id: 's1',
      projectPath: root,
      startedAt: Date.now(),
      parentSessionId: null,
    });
    const args = {
      sessionId: 's1',
      idx: 0,
      role: 'user',
      content: 'hello',
      toolName: null,
      toolInputJson: null,
      toolOutputJson: null,
      ts: Date.now(),
    };
    db.insertMessage(conn, args);
    db.insertMessage(conn, args);
    const row = conn.prepare('SELECT COUNT(*) AS c FROM messages').get();
    assert.equal(row.c, 1);
    conn.close();
  } finally {
    cleanup(root);
  }
});

test('db: markSessionEnded updates ended_at', () => {
  const root = makeProjectRoot();
  try {
    const conn = db.open(root);
    db.upsertSession(conn, {
      id: 's1',
      projectPath: root,
      startedAt: 1000,
      parentSessionId: null,
    });
    db.markSessionEnded(conn, 's1', 5000);
    const row = conn.prepare('SELECT ended_at FROM sessions WHERE id = ?').get('s1');
    assert.equal(row.ended_at, 5000);
    conn.close();
  } finally {
    cleanup(root);
  }
});
