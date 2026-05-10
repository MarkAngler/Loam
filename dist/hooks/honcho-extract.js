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
    function projectRoot() {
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
    module2.exports = { projectRoot, homeClaudeDir, lockDir, logDir: logDir2 };
  }
});

// hooks/honcho-extract.js
var fs = require("node:fs");
var path = require("node:path");
var { logDir } = require_paths();
function logLine(msg) {
  try {
    const dir = logDir("honcho-extract");
    fs.appendFileSync(path.join(dir, "honcho-extract.log"), `${(/* @__PURE__ */ new Date()).toISOString()} ${msg}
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
function tryLoadHonchoClient() {
  const root = process.env.CLAUDE_PLUGIN_ROOT ? path.resolve(process.env.CLAUDE_PLUGIN_ROOT) : path.resolve(__dirname, "..");
  const candidate = path.join(root, "mcp-server-honcho", "src", "lib", "honcho-client.js");
  if (!fs.existsSync(candidate)) return null;
  try {
    return require(candidate);
  } catch (e) {
    logLine(`require-failed:${e && e.message}`);
    return null;
  }
}
async function main() {
  if (process.env.LOAM_DISABLE_HONCHO === "1") process.exit(0);
  const raw = readStdin();
  if (raw.trim().length === 0) process.exit(0);
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    logLine("malformed-stdin");
    process.exit(0);
  }
  const sessionId = typeof payload.session_id === "string" ? payload.session_id : null;
  if (!sessionId) {
    logLine("missing-session-id");
    process.exit(0);
  }
  const client = tryLoadHonchoClient();
  if (!client || !client.isConfigured()) process.exit(0);
  const result = await client.extractOnEnd({ sessionId });
  if (!result || !result.ok) logLine(`extract-skipped:${result && result.reason}`);
  else logLine(`extract-ok:${JSON.stringify(result.value || {})}`);
  process.exit(0);
}
main().catch((e) => {
  logLine(`fatal:${e && e.message}`);
  process.exit(0);
});
//# sourceMappingURL=honcho-extract.js.map
