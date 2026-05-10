"use strict";

// mcp-server-honcho/src/lib/honcho-client.js
var fs = require("node:fs");
var os = require("node:os");
var path = require("node:path");
var TIMEOUTS = {
  inject: 500,
  prefetch: 300,
  sync: 2e3,
  extract: 2e3,
  mirror: 2e3
};
var REASON = {
  DISABLED: "disabled",
  NOT_CONFIGURED: "not_configured",
  TIMEOUT: "timeout",
  SDK_MISSING: "sdk_missing",
  CALL_FAILED: "call_failed"
};
var cachedClient = null;
var cachedConfigKey = null;
var sdkLoadAttempted = false;
var SdkCtor = null;
function readJsonSafe(file) {
  try {
    if (!fs.existsSync(file)) return {};
    const raw = fs.readFileSync(file, "utf8");
    if (raw.trim().length === 0) return {};
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed;
  } catch {
    return {};
  }
}
function loadConfig() {
  if (process.env.LOAM_DISABLE_HONCHO === "1") return null;
  const userSettings = readJsonSafe(path.join(os.homedir(), ".claude", "settings.json"));
  const provider = userSettings.memory && userSettings.memory.provider || "none";
  if (provider !== "honcho-bundled") return null;
  const honcho = userSettings.honcho && typeof userSettings.honcho === "object" ? userSettings.honcho : {};
  const baseURL = process.env.HONCHO_BASE_URL || honcho.base_url || "";
  if (!baseURL) return null;
  return {
    baseURL,
    apiKey: process.env.HONCHO_API_KEY || honcho.api_key || "",
    workspaceId: process.env.HONCHO_WORKSPACE_ID || honcho.workspace_id || "loam",
    peerIdUser: process.env.HONCHO_PEER_ID_USER || honcho.peer_id_user || "default-user",
    peerIdAi: process.env.HONCHO_PEER_ID_AI || honcho.peer_id_ai || "loam-agent"
  };
}
function loadSdk() {
  if (sdkLoadAttempted) return SdkCtor;
  sdkLoadAttempted = true;
  try {
    const mod = require("@honcho-ai/sdk");
    SdkCtor = mod.Honcho || mod.default && mod.default.Honcho || mod.default || mod;
  } catch {
    SdkCtor = null;
  }
  return SdkCtor;
}
function getClient() {
  const config = loadConfig();
  if (!config) return { ok: false, reason: REASON.NOT_CONFIGURED };
  const Honcho = loadSdk();
  if (!Honcho) return { ok: false, reason: REASON.SDK_MISSING };
  const key = `${config.baseURL}|${config.apiKey}|${config.workspaceId}`;
  if (cachedClient && cachedConfigKey === key) {
    return { ok: true, client: cachedClient, config };
  }
  try {
    cachedClient = new Honcho({
      baseURL: config.baseURL,
      apiKey: config.apiKey || void 0,
      workspaceId: config.workspaceId
    });
    cachedConfigKey = key;
    return { ok: true, client: cachedClient, config };
  } catch (e) {
    return { ok: false, reason: REASON.CALL_FAILED, message: e && e.message };
  }
}
function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ __loam_timeout: true }), ms);
  });
  return Promise.race([
    promise.then((v) => ({ value: v })).catch((e) => ({ error: e })),
    timeout
  ]).finally(() => clearTimeout(timer));
}
async function runWithTimeout(label, ms, fn) {
  const got = getClient();
  if (!got.ok) return got;
  try {
    const outcome = await withTimeout(Promise.resolve().then(() => fn(got.client, got.config)), ms);
    if (outcome && outcome.__loam_timeout) {
      return { ok: false, reason: REASON.TIMEOUT, label, ms };
    }
    if (outcome && outcome.error) {
      return { ok: false, reason: REASON.CALL_FAILED, label, message: outcome.error.message };
    }
    return { ok: true, label, value: outcome.value };
  } catch (e) {
    return { ok: false, reason: REASON.CALL_FAILED, label, message: e && e.message };
  }
}
function serializeContext(ctx) {
  if (!ctx || typeof ctx !== "object") return "";
  const parts = [];
  if (ctx.summary && ctx.summary.content) {
    parts.push(`Summary: ${ctx.summary.content}`);
  }
  if (typeof ctx.peerRepresentation === "string" && ctx.peerRepresentation.length > 0) {
    parts.push(`Representation: ${ctx.peerRepresentation}`);
  }
  if (Array.isArray(ctx.peerCard) && ctx.peerCard.length > 0) {
    parts.push(`Peer card:
- ${ctx.peerCard.join("\n- ")}`);
  }
  return parts.join("\n\n");
}
function serializeMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return "";
  return messages.map((m) => `[${m.peerId || "unknown"}] ${m.content || ""}`).join("\n");
}
async function injectContext({ sessionId, peerId } = {}) {
  return runWithTimeout("inject_context", TIMEOUTS.inject, async (client, config) => {
    const session = await client.session(sessionId || "default");
    const ctx = await session.context({
      summary: true,
      tokens: 3e3,
      peerTarget: peerId || config.peerIdUser
    });
    return {
      text: serializeContext(ctx),
      messageCount: Array.isArray(ctx && ctx.messages) ? ctx.messages.length : 0
    };
  });
}
async function prefetch({ sessionId, query } = {}) {
  return runWithTimeout("prefetch", TIMEOUTS.prefetch, async (client) => {
    if (!query || typeof query !== "string" || query.trim().length === 0) {
      return { text: "", matchCount: 0 };
    }
    const session = await client.session(sessionId || "default");
    const results = await session.search(query, { limit: 5 });
    return {
      text: serializeMessages(results),
      matchCount: Array.isArray(results) ? results.length : 0
    };
  });
}
async function sync({ sessionId, userText, assistantText, timestamp } = {}) {
  return runWithTimeout("sync", TIMEOUTS.sync, async (client, config) => {
    const session = await client.session(sessionId || "default");
    const messages = [];
    const meta = timestamp ? { timestamp } : void 0;
    if (userText) messages.push({ peerId: config.peerIdUser, content: userText, metadata: meta });
    if (assistantText) messages.push({ peerId: config.peerIdAi, content: assistantText, metadata: meta });
    if (messages.length === 0) return { skipped: "empty" };
    const created = await session.addMessages(messages);
    return { added: Array.isArray(created) ? created.length : messages.length };
  });
}
async function extractOnEnd({ sessionId, peerId } = {}) {
  return runWithTimeout("extract_on_end", TIMEOUTS.extract, async (client, config) => {
    const observer = peerId || config.peerIdUser;
    if (typeof client.scheduleDream === "function") {
      await client.scheduleDream({ observer, session: sessionId });
      return { scheduled: "dream", observer, sessionId };
    }
    return { skipped: "unsupported_sdk_shape" };
  });
}
async function mirrorWrite({ peerId, key, value } = {}) {
  return runWithTimeout("mirror_write", TIMEOUTS.mirror, async (client, config) => {
    if (!key) return { skipped: "missing_key" };
    const peer = await client.peer(peerId || config.peerIdUser);
    if (typeof peer.setMetadata === "function") {
      await peer.setMetadata({ [key]: value });
      return { mirrored: key };
    }
    return { skipped: "unsupported_sdk_shape" };
  });
}
function isConfigured() {
  return loadConfig() !== null;
}
function _resetCacheForTests() {
  cachedClient = null;
  cachedConfigKey = null;
  sdkLoadAttempted = false;
  SdkCtor = null;
}
function _setSdkForTests(ctor) {
  cachedClient = null;
  cachedConfigKey = null;
  sdkLoadAttempted = true;
  SdkCtor = ctor;
}
module.exports = {
  injectContext,
  prefetch,
  sync,
  extractOnEnd,
  mirrorWrite,
  isConfigured,
  loadConfig,
  TIMEOUTS,
  REASON,
  _resetCacheForTests,
  _setSdkForTests
};
//# sourceMappingURL=honcho-client.js.map
