'use strict';

const { stubResponse } = require('../lib/stub');

const descriptor = {
  name: 'mirror_write',
  description:
    'MemoryProvider.mirror_write — mirror a built-in MEMORY.md / USER.md edit ' +
    'into the external provider so both stores stay in sync. Stub: drops the entry.',
  inputSchema: {
    type: 'object',
    properties: {
      target: { type: 'string', enum: ['memory', 'user'] },
      action: { type: 'string', enum: ['add', 'replace', 'remove'] },
      entry: { type: 'object', additionalProperties: true },
    },
    required: ['target', 'action', 'entry'],
    additionalProperties: true,
  },
};

async function handle(_root, args) {
  return stubResponse('mirror_write', args);
}

module.exports = { descriptor, handle };
