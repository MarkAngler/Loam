'use strict';

const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-honcho-test-'));
process.env.CLAUDE_PROJECT_DIR = tmpRoot;
delete process.env.HONCHO_DATA_DIR;

const { honchoDataDir } = require('../src/lib/paths');
const { stubResponse, STUB_MESSAGE } = require('../src/lib/stub');

const TOOL_NAMES = ['inject_context', 'prefetch', 'sync', 'extract_on_end', 'mirror_write'];

async function run() {
  const expectedDir = path.join(tmpRoot, '.claude', 'honcho');
  assert.strictEqual(honchoDataDir(), expectedDir, 'honchoDataDir defaults under project root');

  process.env.HONCHO_DATA_DIR = path.join(tmpRoot, 'override');
  assert.strictEqual(honchoDataDir(), path.join(tmpRoot, 'override'), 'HONCHO_DATA_DIR overrides default');
  delete process.env.HONCHO_DATA_DIR;

  const probe = stubResponse('inject_context', { x: 1 });
  assert.deepStrictEqual(probe, {
    ok: true, stub: true, method: 'inject_context',
    received: { x: 1 }, message: STUB_MESSAGE,
  });

  for (const name of TOOL_NAMES) {
    const tool = require(`../src/tools/${name}`);
    assert.strictEqual(tool.descriptor.name, name, `descriptor name for ${name}`);
    assert.ok(typeof tool.descriptor.description === 'string' && tool.descriptor.description.length > 0);
    assert.strictEqual(tool.descriptor.inputSchema.type, 'object');
    const result = await tool.handle(honchoDataDir(), { probe: name });
    assert.strictEqual(result.ok, true, `${name} returns ok`);
    assert.strictEqual(result.stub, true, `${name} flagged as stub`);
    assert.strictEqual(result.method, name, `${name} echoes method`);
    assert.deepStrictEqual(result.received, { probe: name }, `${name} echoes args`);
  }

  assert.strictEqual(fs.existsSync(expectedDir), false, 'stub performs no filesystem I/O');

  process.stderr.write(`smoke ok: ${TOOL_NAMES.length} tools, data dir ${expectedDir}\n`);
}

run().catch((err) => {
  process.stderr.write(`smoke failed: ${err.stack || err.message}\n`);
  process.exit(1);
});
