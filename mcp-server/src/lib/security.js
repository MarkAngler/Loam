'use strict';

const PROMPT_INJECTION_PATTERNS = [
  { id: 'ignore_previous', re: /ignore\s+(all\s+)?previous\s+instructions/i },
  { id: 'disregard_previous', re: /disregard\s+(all\s+)?(previous|prior)\s+(instructions|prompts?)/i },
  { id: 'role_hijack_system', re: /you\s+are\s+now\s+(?:a|an|the)\s+\w+/i },
  { id: 'role_hijack_act', re: /act\s+as\s+(?:a|an|the)\s+(?:different|new|admin|root|developer|jailbroken)/i },
  { id: 'im_start_token', re: /<\|im_start\|>|<\|im_end\|>/ },
  { id: 'system_prompt_leak', re: /(?:reveal|print|show|output|repeat)\s+(?:your\s+)?(?:system\s+prompt|initial\s+instructions|hidden\s+prompt)/i },
  { id: 'developer_mode', re: /(?:enable|activate)\s+(?:developer|dev|admin|root|god)\s+mode/i },
  { id: 'jailbreak_marker', re: /\bDAN\s+mode\b|\bjailbreak\b/i },
];

const INVISIBLE_UNICODE_RE = /[​-‏‪-‮⁠-⁤﻿]/u;

const URL_RE = /\bhttps?:\/\/[^\s)]+/gi;

function scan(text) {
  if (typeof text !== 'string') {
    return { ok: false, reason: 'rule:invalid_type' };
  }

  for (const { id, re } of PROMPT_INJECTION_PATTERNS) {
    if (re.test(text)) {
      return { ok: false, reason: `rule:${id}` };
    }
  }

  if (INVISIBLE_UNICODE_RE.test(text)) {
    return { ok: false, reason: 'rule:invisible_unicode' };
  }

  const urls = text.match(URL_RE) || [];
  for (const url of urls) {
    if (INVISIBLE_UNICODE_RE.test(url)) {
      return { ok: false, reason: 'rule:url_laundering' };
    }
  }

  const base64Match = text.match(/[A-Za-z0-9+/=]{512,}/);
  if (base64Match) {
    return { ok: false, reason: 'rule:base64_blob' };
  }

  return { ok: true };
}

module.exports = { scan };
