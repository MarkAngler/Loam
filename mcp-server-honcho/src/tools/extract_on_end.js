'use strict';

const client = require('../lib/honcho-client');

const descriptor = {
  name: 'extract_on_end',
  description:
    'MemoryProvider.extract_on_end — invoked from the SessionEnd hook to schedule ' +
    'a Honcho dream task that consolidates observations into the peer representation.',
  inputSchema: {
    type: 'object',
    properties: {
      session_id: { type: 'string' },
      peer_id: { type: 'string' },
    },
    required: ['session_id'],
    additionalProperties: true,
  },
};

async function handle(_root, args) {
  return client.extractOnEnd({
    sessionId: args && args.session_id,
    peerId: args && args.peer_id,
  });
}

module.exports = { descriptor, handle };
