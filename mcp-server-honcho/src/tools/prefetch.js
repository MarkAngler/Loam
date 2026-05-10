'use strict';

const client = require('../lib/honcho-client');

const descriptor = {
  name: 'prefetch',
  description:
    'MemoryProvider.prefetch — given the upcoming user turn, retrieve relevant ' +
    'memories ahead of generation via semantic search.',
  inputSchema: {
    type: 'object',
    properties: {
      session_id: { type: 'string' },
      query: { type: 'string' },
    },
    required: ['query'],
    additionalProperties: true,
  },
};

async function handle(_root, args) {
  return client.prefetch({
    sessionId: args && args.session_id,
    query: args && args.query,
  });
}

module.exports = { descriptor, handle };
