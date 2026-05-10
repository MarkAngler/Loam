'use strict';

const { stubResponse } = require('../lib/stub');

const descriptor = {
  name: 'extract_on_end',
  description:
    'MemoryProvider.extract_on_end — invoked from the SessionEnd hook to ' +
    'extract durable user-model facts from the full transcript. Stub: no-op.',
  inputSchema: {
    type: 'object',
    properties: {
      session_id: { type: 'string' },
      transcript_path: { type: 'string' },
    },
    required: ['session_id'],
    additionalProperties: true,
  },
};

async function handle(_root, args) {
  return stubResponse('extract_on_end', args);
}

module.exports = { descriptor, handle };
