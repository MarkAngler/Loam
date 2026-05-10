'use strict';

const { stubResponse } = require('../lib/stub');

const descriptor = {
  name: 'prefetch',
  description:
    'MemoryProvider.prefetch — given the upcoming user turn, retrieve relevant ' +
    'memories ahead of generation. Stub: returns no memories.',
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
  return stubResponse('prefetch', args);
}

module.exports = { descriptor, handle };
