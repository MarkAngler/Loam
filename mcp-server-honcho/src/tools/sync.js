'use strict';

const client = require('../lib/honcho-client');

const descriptor = {
  name: 'sync',
  description:
    'MemoryProvider.sync — record a completed turn (user message + assistant ' +
    'response) into Honcho for future retrieval and representation derivation.',
  inputSchema: {
    type: 'object',
    properties: {
      session_id: { type: 'string' },
      user_text: { type: 'string' },
      assistant_text: { type: 'string' },
      timestamp: { type: 'string' },
    },
    additionalProperties: true,
  },
};

async function handle(_root, args) {
  return client.sync({
    sessionId: args && args.session_id,
    userText: args && args.user_text,
    assistantText: args && args.assistant_text,
    timestamp: args && args.timestamp,
  });
}

module.exports = { descriptor, handle };
