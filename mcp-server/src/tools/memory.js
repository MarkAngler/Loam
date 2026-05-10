'use strict';

const fs = require('fs');
const path = require('path');
const { memoryInput, MEMORY_LIMIT, USER_LIMIT } = require('../lib/schemas');
const { memoryDir } = require('../lib/paths');
const security = require('../lib/security');

const descriptor = {
  name: 'memory',
  description:
    'Manage agent-authored memory. action ∈ {add, replace, remove}, target ∈ {memory, user}. ' +
    'MEMORY.md (2200 chars) holds agent notes; USER.md (1375 chars) holds user-profile facts. ' +
    'add appends; replace/remove require unique substring match on old_text.',
  inputSchema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['add', 'replace', 'remove'] },
      target: { type: 'string', enum: ['memory', 'user'] },
      text: { type: 'string' },
      old_text: { type: 'string' },
      new_text: { type: 'string' },
    },
    required: ['action', 'target'],
    additionalProperties: false,
  },
};

function targetFile(projectRoot, target) {
  const dir = memoryDir(projectRoot);
  return target === 'memory'
    ? path.join(dir, 'MEMORY.md')
    : path.join(dir, 'USER.md');
}

function targetLimit(target) {
  return target === 'memory' ? MEMORY_LIMIT : USER_LIMIT;
}

function readFileOrEmpty(file) {
  if (!fs.existsSync(file)) return '';
  return fs.readFileSync(file, 'utf8');
}

function writeAtomic(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, contents, 'utf8');
  fs.renameSync(tmp, file);
}

function splitEntries(body) {
  return body.split(/\n\n+/).map((s) => s.trim()).filter(Boolean);
}

function countSubstring(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let pos = 0;
  while (true) {
    const i = haystack.indexOf(needle, pos);
    if (i === -1) break;
    count += 1;
    pos = i + needle.length;
  }
  return count;
}

function handleAdd(projectRoot, input) {
  const file = targetFile(projectRoot, input.target);
  const limit = targetLimit(input.target);
  const current = readFileOrEmpty(file);
  const sep = current.length > 0 ? '\n\n' : '';
  const next = current + sep + input.text;

  if (next.length > limit) {
    return {
      ok: false,
      reason: 'capacity',
      current_entries: splitEntries(current),
      current_chars: current.length,
      limit,
    };
  }

  writeAtomic(file, next);
  return { ok: true, action: 'add', target: input.target, chars: next.length, limit };
}

function handleReplace(projectRoot, input) {
  const file = targetFile(projectRoot, input.target);
  const limit = targetLimit(input.target);
  const current = readFileOrEmpty(file);
  const matches = countSubstring(current, input.old_text);
  if (matches === 0) return { ok: false, reason: 'old_text_not_found' };
  if (matches > 1) {
    return { ok: false, reason: 'old_text_not_unique', match_count: matches };
  }
  const next = current.replace(input.old_text, input.new_text);
  if (next.length > limit) {
    return {
      ok: false,
      reason: 'capacity',
      current_entries: splitEntries(current),
      current_chars: current.length,
      limit,
    };
  }
  writeAtomic(file, next);
  return { ok: true, action: 'replace', target: input.target, chars: next.length, limit };
}

function handleRemove(projectRoot, input) {
  const file = targetFile(projectRoot, input.target);
  const limit = targetLimit(input.target);
  const current = readFileOrEmpty(file);
  const matches = countSubstring(current, input.old_text);
  if (matches === 0) return { ok: false, reason: 'old_text_not_found' };
  if (matches > 1) {
    return { ok: false, reason: 'old_text_not_unique', match_count: matches };
  }
  const next = current.replace(input.old_text, '').replace(/\n{3,}/g, '\n\n').trim();
  writeAtomic(file, next);
  return { ok: true, action: 'remove', target: input.target, chars: next.length, limit };
}

function handle(projectRoot, rawInput) {
  const parsed = memoryInput.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, reason: 'invalid_input', issues: parsed.error.issues };
  }
  const input = parsed.data;

  const probeText = input.action === 'add' ? input.text : input.new_text;
  if (typeof probeText === 'string') {
    const securityCheck = security.scan(probeText);
    if (!securityCheck.ok) {
      return { ok: false, reason: `security:${securityCheck.reason}` };
    }
  }

  try {
    switch (input.action) {
      case 'add': return handleAdd(projectRoot, input);
      case 'replace': return handleReplace(projectRoot, input);
      case 'remove': return handleRemove(projectRoot, input);
    }
  } catch (err) {
    return { ok: false, reason: 'internal_error', message: err.message };
  }
}

module.exports = { descriptor, handle };
