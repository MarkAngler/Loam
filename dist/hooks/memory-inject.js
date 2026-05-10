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

// hooks/memory-inject.js
var fs = require("node:fs");
var path = require("node:path");
var { projectRoot, logDir } = require_paths();
var MEMORY_LIMIT = 2200;
var USER_LIMIT = 1375;
function logLine(msg) {
  try {
    const dir = logDir("memory-inject");
    fs.appendFileSync(path.join(dir, "memory-inject.log"), `${(/* @__PURE__ */ new Date()).toISOString()} ${msg}
`);
  } catch {
  }
}
function readOrStub(file, limit) {
  try {
    const buf = fs.readFileSync(file, "utf8");
    return buf.length > limit ? buf.slice(0, limit) : buf;
  } catch (e) {
    if (e && e.code === "ENOENT") {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, "");
      } catch (writeErr) {
        logLine(`stub-write-failed:${file}:${writeErr && writeErr.message}`);
      }
      return "";
    }
    logLine(`read-failed:${file}:${e && e.message}`);
    return "";
  }
}
function readStdin() {
  try {
    return fs.readFileSync(0, "utf8");
  } catch {
    return "";
  }
}
function tryLoadHonchoClient() {
  const root = process.env.CLAUDE_PLUGIN_ROOT ? path.resolve(process.env.CLAUDE_PLUGIN_ROOT) : path.resolve(__dirname, "..");
  const candidate = path.join(root, "mcp-server-honcho", "src", "lib", "honcho-client.js");
  if (!fs.existsSync(candidate)) return null;
  try {
    return require(candidate);
  } catch (e) {
    logLine(`honcho-require-failed:${e && e.message}`);
    return null;
  }
}
async function fetchHonchoBlock(sessionId) {
  const client = tryLoadHonchoClient();
  if (!client || !client.isConfigured()) return "";
  try {
    const result = await client.injectContext({ sessionId });
    if (!result || !result.ok) {
      logLine(`honcho-inject-skipped:${result && result.reason}`);
      return "";
    }
    const text = result.value && result.value.text;
    return typeof text === "string" ? text : "";
  } catch (e) {
    logLine(`honcho-inject-failed:${e && e.message}`);
    return "";
  }
}
async function main() {
  const root = projectRoot();
  const memDir = path.join(root, ".claude", "memory");
  const memoryText = readOrStub(path.join(memDir, "MEMORY.md"), MEMORY_LIMIT);
  const userText = readOrStub(path.join(memDir, "USER.md"), USER_LIMIT);
  let sessionId = null;
  const raw = readStdin();
  if (raw.trim().length > 0) {
    try {
      const payload = JSON.parse(raw);
      if (typeof payload.session_id === "string") sessionId = payload.session_id;
    } catch {
    }
  }
  const honchoText = await fetchHonchoBlock(sessionId);
  const blocks = [
    `<loam-memory>
${memoryText}
</loam-memory>`,
    `<loam-user>
${userText}
</loam-user>`
  ];
  if (honchoText.length > 0) {
    blocks.push(`<loam-honcho>
${honchoText}
</loam-honcho>`);
  }
  const out = {
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: blocks.join("\n")
    }
  };
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}
main().catch((e) => {
  logLine(`fatal:${e && e.message}`);
  process.exit(0);
});
//# sourceMappingURL=memory-inject.js.map
