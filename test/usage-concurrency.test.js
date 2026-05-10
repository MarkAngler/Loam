'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const usage = require('../mcp-server/src/lib/usage');

function makeProjectRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'loam-usage-'));
}

function cleanup(root) {
  try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
}

test('usage.update: 10 parallel patch_count bumps converge to 10', async () => {
  const root = makeProjectRoot();
  try {
    const promises = [];
    for (let i = 0; i < 10; i += 1) {
      promises.push(usage.update(root, 'parallel-skill', (e) => {
        e.patch_count += 1;
        return e;
      }));
    }
    await Promise.all(promises);

    const data = usage.read(root);
    assert.equal(data['parallel-skill'].patch_count, 10);
  } finally {
    cleanup(root);
  }
});

test('usage.setPin: persists pinned state', async () => {
  const root = makeProjectRoot();
  try {
    await usage.update(root, 'foo', (e) => e);
    await usage.setPin(root, 'foo', true);
    const data = usage.read(root);
    assert.equal(data.foo.pinned, true);
    await usage.setPin(root, 'foo', false);
    const data2 = usage.read(root);
    assert.equal(data2.foo.pinned, false);
  } finally {
    cleanup(root);
  }
});
