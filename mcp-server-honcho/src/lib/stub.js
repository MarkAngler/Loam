'use strict';

const STUB_MESSAGE =
  'Honcho upstream integration pending — see VENDORED.md';

function stubResponse(method, args) {
  return {
    ok: true,
    stub: true,
    method,
    received: args || {},
    message: STUB_MESSAGE,
  };
}

module.exports = { stubResponse, STUB_MESSAGE };
