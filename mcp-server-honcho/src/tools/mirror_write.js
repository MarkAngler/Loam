'use strict';

const client = require('../lib/honcho-client');

const descriptor = {
  name: 'mirror_write',
  description:
    'MemoryProvider.mirror_write — mirror a built-in MEMORY.md / USER.md edit ' +
    'into the Honcho peer\'s metadata so both stores stay in sync.',
  inputSchema: {
    type: 'object',
    properties: {
      peer_id: { type: 'string' },
      key: { type: 'string' },
      value: {},
    },
    required: ['key'],
    additionalProperties: true,
  },
};

async function handle(_root, args) {
  return client.mirrorWrite({
    peerId: args && args.peer_id,
    key: args && args.key,
    value: args && args.value,
  });
}

module.exports = { descriptor, handle };
