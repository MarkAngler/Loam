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
function main() {
  const root = projectRoot();
  const memDir = path.join(root, ".claude", "memory");
  const memoryText = readOrStub(path.join(memDir, "MEMORY.md"), MEMORY_LIMIT);
  const userText = readOrStub(path.join(memDir, "USER.md"), USER_LIMIT);
  const additionalContext = `<loam-memory>
${memoryText}
</loam-memory>
<loam-user>
${userText}
</loam-user>`;
  const out = {
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext
    }
  };
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}
try {
  main();
} catch (e) {
  logLine(`fatal:${e && e.message}`);
  process.exit(0);
}
//# sourceMappingURL=memory-inject.js.map
