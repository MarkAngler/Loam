'use strict';

const { sessionSearchInput } = require('../lib/schemas');
const db = require('../lib/db');

const descriptor = {
  name: 'session_search',
  description:
    'Full-text search across past sessions stored in <projectRoot>/.claude/state.db (FTS5). ' +
    'Returns ranked snippets with <<...>> markers around matches. ' +
    'Args: query (required), days_back (default 90), max_results (default 20).',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string' },
      project_scope: { type: 'string' },
      days_back: { type: 'number' },
      max_results: { type: 'number' },
    },
    required: ['query'],
    additionalProperties: false,
  },
};

function handle(projectRoot, rawInput) {
  const parsed = sessionSearchInput.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, reason: 'invalid_input', issues: parsed.error.issues };
  }
  const input = parsed.data;

  let conn;
  try {
    conn = db.open(projectRoot);
    const rows = db.searchMessages(conn, {
      query: input.query,
      daysBack: input.days_back,
      maxResults: input.max_results,
    });
    return {
      ok: true,
      query: input.query,
      results: rows,
      summarization_pending: true,
    };
  } catch (err) {
    return { ok: false, reason: 'internal_error', message: err.message };
  } finally {
    if (conn) conn.close();
  }
}

module.exports = { descriptor, handle };
