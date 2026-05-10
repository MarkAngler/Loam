#!/usr/bin/env node
"use strict";
var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};

// hooks/lib/paths.js
var require_paths = __commonJS({
  "hooks/lib/paths.js"(exports2, module2) {
    "use strict";
    var os = require("node:os");
    var path2 = require("node:path");
    var fs2 = require("node:fs");
    function projectRoot2() {
      const raw = process.env.CLAUDE_PROJECT_DIR && process.env.CLAUDE_PROJECT_DIR.length > 0 ? process.env.CLAUDE_PROJECT_DIR : process.cwd();
      return path2.resolve(raw);
    }
    function homeClaudeDir() {
      return path2.join(os.homedir(), ".claude");
    }
    function ensureDir(p) {
      fs2.mkdirSync(p, { recursive: true });
      return p;
    }
    function lockDir() {
      return ensureDir(path2.join(os.homedir(), ".claude", "locks"));
    }
    function logDir2(component) {
      return ensureDir(path2.join(os.homedir(), ".claude", "logs", "loam", component));
    }
    module2.exports = { projectRoot: projectRoot2, homeClaudeDir, lockDir, logDir: logDir2 };
  }
});

// hooks/session-indexer.js
var fs = require("node:fs");
var path = require("node:path");
var readline = require("node:readline");
var { projectRoot, logDir } = require_paths();
function tryLoadDb() {
  const root = process.env.CLAUDE_PLUGIN_ROOT ? path.resolve(process.env.CLAUDE_PLUGIN_ROOT) : path.resolve(__dirname, "..");
  const candidate = path.join(root, "mcp-server", "src", "lib", "db.js");
  if (!fs.existsSync(candidate)) return null;
  try {
    return require(candidate);
  } catch (e) {
    logLine(`db-require-failed:${e && e.message}`);
    return null;
  }
}
function logLine(msg) {
  try {
    const dir = logDir("indexer");
    fs.appendFileSync(path.join(dir, "indexer.log"), `${(/* @__PURE__ */ new Date()).toISOString()} ${msg}
`);
  } catch {
  }
}
function readStdin() {
  try {
    return fs.readFileSync(0, "utf8");
  } catch {
    return "";
  }
}
function safeParseLine(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}
function deriveContent(msg) {
  if (typeof msg.content === "string") return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content.map((p) => typeof p === "string" ? p : p && typeof p.text === "string" ? p.text : "").filter(Boolean).join("\n");
  }
  if (msg.text && typeof msg.text === "string") return msg.text;
  return "";
}
function deriveTimestamp(msg) {
  const raw = msg.timestamp ?? msg.ts ?? msg.created_at;
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") {
    const t = Date.parse(raw);
    if (Number.isFinite(t)) return t;
  }
  return Date.now();
}
function deriveTool(msg) {
  if (msg.toolName || msg.tool_name) return { name: msg.toolName || msg.tool_name, input: msg.toolInput ?? msg.tool_input ?? null, output: msg.toolOutput ?? msg.tool_output ?? null };
  if (Array.isArray(msg.content)) {
    for (const part of msg.content) {
      if (part && part.type === "tool_use") {
        return { name: part.name, input: part.input ?? null, output: null };
      }
      if (part && part.type === "tool_result") {
        return { name: part.tool_use_id ? null : null, input: null, output: part.content ?? null };
      }
    }
  }
  return { name: null, input: null, output: null };
}
async function indexTranscript(db, database, sid, projectPath, transcriptPath) {
  const startedAtFromStat = (() => {
    try {
      return fs.statSync(transcriptPath).birthtimeMs || fs.statSync(transcriptPath).mtimeMs;
    } catch {
      return Date.now();
    }
  })();
  let startedAt = null;
  let endedAt = null;
  let parentSessionId = null;
  const messages = [];
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(transcriptPath, { encoding: "utf8" });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    let idx = 0;
    rl.on("line", (line) => {
      if (line.trim().length === 0) return;
      const obj = safeParseLine(line);
      if (!obj) return;
      if (obj.parent_session_id && !parentSessionId) parentSessionId = obj.parent_session_id;
      if (obj.session_id && !obj.role && !obj.message) return;
      const role = obj.role || obj.message && obj.message.role || obj.type || "user";
      const messageBody = obj.message || obj;
      const content = deriveContent(messageBody);
      const ts = deriveTimestamp(obj);
      if (startedAt === null || ts < startedAt) startedAt = ts;
      if (endedAt === null || ts > endedAt) endedAt = ts;
      const tool = deriveTool(messageBody);
      messages.push({
        sessionId: sid,
        idx: idx++,
        role,
        content,
        toolName: tool.name,
        toolInputJson: tool.input != null ? JSON.stringify(tool.input) : null,
        toolOutputJson: tool.output != null ? JSON.stringify(tool.output) : null,
        ts
      });
    });
    rl.on("close", resolve);
    rl.on("error", reject);
    stream.on("error", reject);
  });
  if (startedAt === null) startedAt = startedAtFromStat;
  if (endedAt === null) endedAt = Date.now();
  const writer = () => {
    db.upsertSession(database, { id: sid, projectPath, startedAt, parentSessionId });
    for (const m of messages) db.insertMessage(database, m);
    db.markSessionEnded(database, sid, endedAt);
  };
  if (typeof db.transaction === "function") {
    db.transaction(database, writer);
  } else if (database && typeof database.transaction === "function") {
    database.transaction(writer)();
  } else {
    writer();
  }
  return messages.length;
}
async function main() {
  const raw = readStdin();
  let payload = {};
  try {
    payload = raw.trim().length === 0 ? {} : JSON.parse(raw);
  } catch {
    logLine("malformed-stdin");
    process.exit(0);
  }
  const sid = typeof payload.session_id === "string" ? payload.session_id : null;
  const transcriptPath = typeof payload.transcript_path === "string" ? payload.transcript_path : null;
  if (!sid || !transcriptPath) {
    logLine("missing-fields");
    process.exit(0);
  }
  if (!fs.existsSync(transcriptPath)) {
    logLine(`transcript-missing:${transcriptPath}`);
    process.exit(0);
  }
  const db = tryLoadDb();
  if (!db) {
    logLine("db-module-not-yet-available");
    process.exit(0);
  }
  const root = projectRoot();
  let database;
  try {
    database = db.open(root);
  } catch (e) {
    logLine(`db-open-failed:${e && e.message}`);
    process.exit(0);
  }
  try {
    if (typeof db.getSession === "function") {
      const existing = db.getSession(database, sid);
      if (existing && existing.ended_at) {
        process.exit(0);
      }
    } else {
      const stmt = database.prepare("SELECT ended_at FROM sessions WHERE id = ?");
      const row = stmt.get(sid);
      if (row && row.ended_at != null) {
        process.exit(0);
      }
    }
  } catch {
  }
  try {
    const n = await indexTranscript(db, database, sid, root, transcriptPath);
    logLine(`indexed:${sid}:${n}`);
  } catch (e) {
    logLine(`index-failed:${e && e.message}`);
  } finally {
    try {
      if (database && typeof database.close === "function") database.close();
    } catch {
    }
  }
  process.exit(0);
}
main().catch((e) => {
  logLine(`fatal:${e && e.message}`);
  process.exit(0);
});
//# sourceMappingURL=session-indexer.js.map
