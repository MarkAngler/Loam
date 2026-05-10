'use strict';

const { stubResponse } = require('../lib/stub');

const descriptor = {
  name: 'sync',
  description:
    'MemoryProvider.sync — record a completed turn (user message + assistant ' +
    'response) into provider storage. Stub: drops the turn.',
  inputSchema: {
    type: 'object',
    properties: {
      session_id: { type: 'string' },
      turn: { type: 'object', additionalProperties: true },
    },
    required: ['turn'],
    additionalProperties: true,
  },
};

async function handle(_root, args) {
  return stubResponse('sync', args);
}

module.exports = { descriptor, handle };
