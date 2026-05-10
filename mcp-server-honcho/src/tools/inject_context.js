'use strict';

const { stubResponse } = require('../lib/stub');

const descriptor = {
  name: 'inject_context',
  description:
    'MemoryProvider.inject_context — return the cross-session context block ' +
    '(session summary + user representation + peer card) to splice into the ' +
    'system prompt at session start. Stub: returns empty context.',
  inputSchema: {
    type: 'object',
    properties: {
      session_id: { type: 'string' },
      user_id: { type: 'string' },
      workspace_id: { type: 'string' },
    },
    additionalProperties: true,
  },
};

async function handle(_root, args) {
  return stubResponse('inject_context', args);
}

module.exports = { descriptor, handle };
