'use strict';

const fs = require('fs');
const path = require('path');
const { skillManageInput, containedPath } = require('../lib/schemas');
const { agentAuthoredDir } = require('../lib/paths');
const usage = require('../lib/usage');
const security = require('../lib/security');

const EDIT_WARN_CHARS = 16000;

const descriptor = {
  name: 'skill_manage',
  description:
    'Manage agent-authored skills. Actions: create, patch, edit, delete, write_file, remove_file. ' +
    'Prefer patch over edit for token efficiency. All writes are confined to ' +
    '<projectRoot>/.claude/skills/agent-authored/<name>/.',
  inputSchema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['create', 'patch', 'edit', 'delete', 'write_file', 'remove_file'],
      },
      name: { type: 'string' },
      content: { type: 'string' },
      old_string: { type: 'string' },
      new_string: { type: 'string' },
      file_path: { type: 'string' },
      file_content: { type: 'string' },
      category: { type: 'string' },
    },
    required: ['action', 'name'],
    additionalProperties: false,
  },
};

function skillFile(projectRoot, name) {
  return path.join(containedPath(projectRoot, name), 'SKILL.md');
}

function ensureSkillDir(projectRoot, name) {
  const dir = containedPath(projectRoot, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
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

async function handleCreate(projectRoot, input) {
  const securityCheck = security.scan(input.content);
  if (!securityCheck.ok) {
    return { ok: false, reason: `security:${securityCheck.reason}` };
  }
  const file = skillFile(projectRoot, input.name);
  if (fs.existsSync(file)) {
    return { ok: false, reason: 'already_exists' };
  }
  ensureSkillDir(projectRoot, input.name);
  fs.writeFileSync(file, input.content, 'utf8');
  await usage.update(projectRoot, input.name, (e) => {
    e.use_count += 1;
    e.last_used_at = new Date().toISOString();
    return e;
  });
  return { ok: true, action: 'create', name: input.name, path: file };
}

async function handlePatch(projectRoot, input) {
  const file = skillFile(projectRoot, input.name);
  if (!fs.existsSync(file)) {
    return { ok: false, reason: 'not_found' };
  }
  const before = fs.readFileSync(file, 'utf8');
  const matches = countSubstring(before, input.old_string);
  if (matches === 0) {
    return { ok: false, reason: 'old_string_not_found' };
  }
  if (matches > 1) {
    return { ok: false, reason: 'old_string_not_unique', match_count: matches };
  }
  const after = before.replace(input.old_string, input.new_string);
  const securityCheck = security.scan(after);
  if (!securityCheck.ok) {
    return { ok: false, reason: `security:${securityCheck.reason}` };
  }
  fs.writeFileSync(file, after, 'utf8');
  await usage.update(projectRoot, input.name, (e) => {
    e.patch_count += 1;
    e.last_used_at = new Date().toISOString();
    return e;
  });
  return { ok: true, action: 'patch', name: input.name };
}

async function handleEdit(projectRoot, input) {
  const securityCheck = security.scan(input.content);
  if (!securityCheck.ok) {
    return { ok: false, reason: `security:${securityCheck.reason}` };
  }
  const file = skillFile(projectRoot, input.name);
  ensureSkillDir(projectRoot, input.name);
  fs.writeFileSync(file, input.content, 'utf8');
  await usage.update(projectRoot, input.name, (e) => {
    e.patch_count += 1;
    e.last_used_at = new Date().toISOString();
    return e;
  });
  const result = { ok: true, action: 'edit', name: input.name };
  if (input.content.length > EDIT_WARN_CHARS) {
    result.warning = 'skill_md_large_prefer_patch';
    result.size_chars = input.content.length;
  }
  return result;
}

async function handleDelete(projectRoot, input) {
  const file = skillFile(projectRoot, input.name);
  if (!fs.existsSync(file)) {
    return { ok: false, reason: 'not_found' };
  }
  const allUsage = usage.read(projectRoot);
  if (allUsage[input.name] && allUsage[input.name].pinned) {
    return { ok: false, reason: 'pinned' };
  }
  const dir = containedPath(projectRoot, input.name);
  fs.rmSync(dir, { recursive: true, force: true });
  await usage.update(projectRoot, input.name, (e) => {
    e.state = 'archived';
    e.last_used_at = new Date().toISOString();
    return e;
  });
  return { ok: true, action: 'delete', name: input.name };
}

async function handleWriteFile(projectRoot, input) {
  const securityCheck = security.scan(input.file_content);
  if (!securityCheck.ok) {
    return { ok: false, reason: `security:${securityCheck.reason}` };
  }
  const target = containedPath(projectRoot, input.name, input.file_path);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, input.file_content, 'utf8');
  await usage.update(projectRoot, input.name, (e) => {
    e.use_count += 1;
    e.last_used_at = new Date().toISOString();
    return e;
  });
  return { ok: true, action: 'write_file', name: input.name, path: target };
}

async function handleRemoveFile(projectRoot, input) {
  const target = containedPath(projectRoot, input.name, input.file_path);
  if (!fs.existsSync(target)) {
    return { ok: false, reason: 'not_found' };
  }
  fs.rmSync(target, { force: true });
  await usage.update(projectRoot, input.name, (e) => {
    e.last_used_at = new Date().toISOString();
    return e;
  });
  return { ok: true, action: 'remove_file', name: input.name, path: target };
}

async function handle(projectRoot, rawInput) {
  const parsed = skillManageInput.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, reason: 'invalid_input', issues: parsed.error.issues };
  }
  const input = parsed.data;

  fs.mkdirSync(agentAuthoredDir(projectRoot), { recursive: true });

  try {
    switch (input.action) {
      case 'create': return await handleCreate(projectRoot, input);
      case 'patch': return await handlePatch(projectRoot, input);
      case 'edit': return await handleEdit(projectRoot, input);
      case 'delete': return await handleDelete(projectRoot, input);
      case 'write_file': return await handleWriteFile(projectRoot, input);
      case 'remove_file': return await handleRemoveFile(projectRoot, input);
    }
  } catch (err) {
    if (err.message === 'path_escape') {
      return { ok: false, reason: 'path_escape' };
    }
    return { ok: false, reason: 'internal_error', message: err.message };
  }
}

module.exports = { descriptor, handle };
