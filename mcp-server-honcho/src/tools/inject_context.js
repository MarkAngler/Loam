'use strict';

const client = require('../lib/honcho-client');

const descriptor = {
  name: 'inject_context',
  description:
    'MemoryProvider.inject_context — return the cross-session context block ' +
    '(session summary + user representation + peer card) to splice into the ' +
    'system prompt at session start.',
  inputSchema: {
    type: 'object',
    properties: {
      session_id: { type: 'string' },
      peer_id: { type: 'string' },
    },
    additionalProperties: true,
  },
};

async function handle(_root, args) {
  return client.injectContext({
    sessionId: args && args.session_id,
    peerId: args && args.peer_id,
  });
}

module.exports = { descriptor, handle };
