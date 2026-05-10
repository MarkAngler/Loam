'use strict';

const path = require('path');
const { z } = require('zod');
const { agentAuthoredDir } = require('./paths');

const SKILL_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const MEMORY_LIMIT = 2200;
const USER_LIMIT = 1375;

const skillName = z
  .string()
  .regex(SKILL_NAME_RE, 'skill name must match /^[a-z0-9][a-z0-9_-]{0,63}$/');

const skillManageInput = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'),
    name: skillName,
    content: z.string().min(1),
    category: z.string().regex(/^[a-z0-9_-]{1,64}$/).optional(),
  }),
  z.object({
    action: z.literal('patch'),
    name: skillName,
    old_string: z.string().min(1),
    new_string: z.string(),
  }),
  z.object({
    action: z.literal('edit'),
    name: skillName,
    content: z.string().min(1),
  }),
  z.object({
    action: z.literal('delete'),
    name: skillName,
  }),
  z.object({
    action: z.literal('write_file'),
    name: skillName,
    file_path: z.string().min(1),
    file_content: z.string(),
  }),
  z.object({
    action: z.literal('remove_file'),
    name: skillName,
    file_path: z.string().min(1),
  }),
]);

const memoryInput = z.object({
  action: z.enum(['add', 'replace', 'remove']),
  target: z.enum(['memory', 'user']),
  text: z.string().max(MEMORY_LIMIT).optional(),
  old_text: z.string().min(1).optional(),
  new_text: z.string().optional(),
}).superRefine((val, ctx) => {
  if (val.action === 'add') {
    if (typeof val.text !== 'string' || val.text.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'add requires non-empty text' });
    }
  } else if (val.action === 'replace') {
    if (typeof val.old_text !== 'string' || val.old_text.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'replace requires old_text' });
    }
    if (typeof val.new_text !== 'string') {
      ctx.addIssue({ code: 'custom', message: 'replace requires new_text' });
    }
  } else if (val.action === 'remove') {
    if (typeof val.old_text !== 'string' || val.old_text.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'remove requires old_text' });
    }
  }
});

const sessionSearchInput = z.object({
  query: z.string().min(1),
  project_scope: z.string().optional(),
  days_back: z.number().int().positive().max(3650).default(90),
  max_results: z.number().int().positive().max(100).default(20),
});

function containedPath(projectRoot, skillSubName, relativeFile) {
  const root = path.resolve(agentAuthoredDir(projectRoot));
  const skillDir = path.resolve(root, skillSubName);
  if (!skillDir.startsWith(root + path.sep) && skillDir !== root) {
    throw new Error('path_escape');
  }
  if (relativeFile === undefined) {
    return skillDir;
  }
  const target = path.resolve(skillDir, relativeFile);
  if (!target.startsWith(skillDir + path.sep) && target !== skillDir) {
    throw new Error('path_escape');
  }
  return target;
}

module.exports = {
  skillManageInput,
  memoryInput,
  sessionSearchInput,
  containedPath,
  SKILL_NAME_RE,
  MEMORY_LIMIT,
  USER_LIMIT,
};
