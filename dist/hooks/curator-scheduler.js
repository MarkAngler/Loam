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

// hooks/lib/settings.js
var require_settings = __commonJS({
  "hooks/lib/settings.js"(exports2, module2) {
    "use strict";
    var fs2 = require("node:fs");
    var path2 = require("node:path");
    var { homeClaudeDir } = require_paths();
    var cache = /* @__PURE__ */ new Map();
    function readJsonByMtime(file) {
      let stat;
      try {
        stat = fs2.statSync(file);
      } catch {
        return {};
      }
      const key = `${file}|${stat.mtimeMs}|${stat.size}`;
      const hit = cache.get(file);
      if (hit && hit.key === key) return hit.value;
      let value = {};
      try {
        const raw = fs2.readFileSync(file, "utf8");
        value = raw.trim().length === 0 ? {} : JSON.parse(raw);
        if (value === null || typeof value !== "object" || Array.isArray(value)) value = {};
      } catch {
        value = {};
      }
      cache.set(file, { key, value });
      return value;
    }
    function deepMerge(base, overlay) {
      if (overlay === null || typeof overlay !== "object" || Array.isArray(overlay)) return overlay ?? base;
      if (base === null || typeof base !== "object" || Array.isArray(base)) return { ...overlay };
      const out = { ...base };
      for (const k of Object.keys(overlay)) {
        const a = base[k];
        const b = overlay[k];
        if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
          out[k] = deepMerge(a, b);
        } else {
          out[k] = b;
        }
      }
      return out;
    }
    function readLayered2(projectRoot2) {
      const userFile = path2.join(homeClaudeDir(), "settings.json");
      const projectFile = path2.join(projectRoot2, ".claude", "settings.json");
      return deepMerge(readJsonByMtime(userFile), readJsonByMtime(projectFile));
    }
    function getModel2(merged, slot, fallback) {
      return merged && merged.auxiliary && merged.auxiliary[slot] && merged.auxiliary[slot].model ? merged.auxiliary[slot].model : fallback;
    }
    module2.exports = { readLayered: readLayered2, getModel: getModel2 };
  }
});

// hooks/lib/tool-names.js
var require_tool_names = __commonJS({
  "hooks/lib/tool-names.js"(exports2, module2) {
    "use strict";
    module2.exports = {
      SERVER_NAME: "loam",
      TOOL_SKILL_MANAGE: "mcp__loam__skill_manage",
      TOOL_MEMORY: "mcp__loam__memory",
      TOOL_SESSION_SEARCH: "mcp__loam__session_search",
      ALLOWED_REVIEWER: "mcp__loam__memory,mcp__loam__skill_manage,Read",
      ALLOWED_CURATOR: "mcp__loam__skill_manage,Read,Bash(ls:*),Bash(cat:*)"
    };
  }
});

// node_modules/isexe/windows.js
var require_windows = __commonJS({
  "node_modules/isexe/windows.js"(exports2, module2) {
    module2.exports = isexe;
    isexe.sync = sync;
    var fs2 = require("fs");
    function checkPathExt(path2, options) {
      var pathext = options.pathExt !== void 0 ? options.pathExt : process.env.PATHEXT;
      if (!pathext) {
        return true;
      }
      pathext = pathext.split(";");
      if (pathext.indexOf("") !== -1) {
        return true;
      }
      for (var i = 0; i < pathext.length; i++) {
        var p = pathext[i].toLowerCase();
        if (p && path2.substr(-p.length).toLowerCase() === p) {
          return true;
        }
      }
      return false;
    }
    function checkStat(stat, path2, options) {
      if (!stat.isSymbolicLink() && !stat.isFile()) {
        return false;
      }
      return checkPathExt(path2, options);
    }
    function isexe(path2, options, cb) {
      fs2.stat(path2, function(er, stat) {
        cb(er, er ? false : checkStat(stat, path2, options));
      });
    }
    function sync(path2, options) {
      return checkStat(fs2.statSync(path2), path2, options);
    }
  }
});

// node_modules/isexe/mode.js
var require_mode = __commonJS({
  "node_modules/isexe/mode.js"(exports2, module2) {
    module2.exports = isexe;
    isexe.sync = sync;
    var fs2 = require("fs");
    function isexe(path2, options, cb) {
      fs2.stat(path2, function(er, stat) {
        cb(er, er ? false : checkStat(stat, options));
      });
    }
    function sync(path2, options) {
      return checkStat(fs2.statSync(path2), options);
    }
    function checkStat(stat, options) {
      return stat.isFile() && checkMode(stat, options);
    }
    function checkMode(stat, options) {
      var mod = stat.mode;
      var uid = stat.uid;
      var gid = stat.gid;
      var myUid = options.uid !== void 0 ? options.uid : process.getuid && process.getuid();
      var myGid = options.gid !== void 0 ? options.gid : process.getgid && process.getgid();
      var u = parseInt("100", 8);
      var g = parseInt("010", 8);
      var o = parseInt("001", 8);
      var ug = u | g;
      var ret = mod & o || mod & g && gid === myGid || mod & u && uid === myUid || mod & ug && myUid === 0;
      return ret;
    }
  }
});

// node_modules/isexe/index.js
var require_isexe = __commonJS({
  "node_modules/isexe/index.js"(exports2, module2) {
    var fs2 = require("fs");
    var core;
    if (process.platform === "win32" || global.TESTING_WINDOWS) {
      core = require_windows();
    } else {
      core = require_mode();
    }
    module2.exports = isexe;
    isexe.sync = sync;
    function isexe(path2, options, cb) {
      if (typeof options === "function") {
        cb = options;
        options = {};
      }
      if (!cb) {
        if (typeof Promise !== "function") {
          throw new TypeError("callback not provided");
        }
        return new Promise(function(resolve, reject) {
          isexe(path2, options || {}, function(er, is) {
            if (er) {
              reject(er);
            } else {
              resolve(is);
            }
          });
        });
      }
      core(path2, options || {}, function(er, is) {
        if (er) {
          if (er.code === "EACCES" || options && options.ignoreErrors) {
            er = null;
            is = false;
          }
        }
        cb(er, is);
      });
    }
    function sync(path2, options) {
      try {
        return core.sync(path2, options || {});
      } catch (er) {
        if (options && options.ignoreErrors || er.code === "EACCES") {
          return false;
        } else {
          throw er;
        }
      }
    }
  }
});

// node_modules/which/which.js
var require_which = __commonJS({
  "node_modules/which/which.js"(exports2, module2) {
    var isWindows = process.platform === "win32" || process.env.OSTYPE === "cygwin" || process.env.OSTYPE === "msys";
    var path2 = require("path");
    var COLON = isWindows ? ";" : ":";
    var isexe = require_isexe();
    var getNotFoundError = (cmd) => Object.assign(new Error(`not found: ${cmd}`), { code: "ENOENT" });
    var getPathInfo = (cmd, opt) => {
      const colon = opt.colon || COLON;
      const pathEnv = cmd.match(/\//) || isWindows && cmd.match(/\\/) ? [""] : [
        // windows always checks the cwd first
        ...isWindows ? [process.cwd()] : [],
        ...(opt.path || process.env.PATH || /* istanbul ignore next: very unusual */
        "").split(colon)
      ];
      const pathExtExe = isWindows ? opt.pathExt || process.env.PATHEXT || ".EXE;.CMD;.BAT;.COM" : "";
      const pathExt = isWindows ? pathExtExe.split(colon) : [""];
      if (isWindows) {
        if (cmd.indexOf(".") !== -1 && pathExt[0] !== "")
          pathExt.unshift("");
      }
      return {
        pathEnv,
        pathExt,
        pathExtExe
      };
    };
    var which = (cmd, opt, cb) => {
      if (typeof opt === "function") {
        cb = opt;
        opt = {};
      }
      if (!opt)
        opt = {};
      const { pathEnv, pathExt, pathExtExe } = getPathInfo(cmd, opt);
      const found = [];
      const step = (i) => new Promise((resolve, reject) => {
        if (i === pathEnv.length)
          return opt.all && found.length ? resolve(found) : reject(getNotFoundError(cmd));
        const ppRaw = pathEnv[i];
        const pathPart = /^".*"$/.test(ppRaw) ? ppRaw.slice(1, -1) : ppRaw;
        const pCmd = path2.join(pathPart, cmd);
        const p = !pathPart && /^\.[\\\/]/.test(cmd) ? cmd.slice(0, 2) + pCmd : pCmd;
        resolve(subStep(p, i, 0));
      });
      const subStep = (p, i, ii) => new Promise((resolve, reject) => {
        if (ii === pathExt.length)
          return resolve(step(i + 1));
        const ext = pathExt[ii];
        isexe(p + ext, { pathExt: pathExtExe }, (er, is) => {
          if (!er && is) {
            if (opt.all)
              found.push(p + ext);
            else
              return resolve(p + ext);
          }
          return resolve(subStep(p, i, ii + 1));
        });
      });
      return cb ? step(0).then((res) => cb(null, res), cb) : step(0);
    };
    var whichSync = (cmd, opt) => {
      opt = opt || {};
      const { pathEnv, pathExt, pathExtExe } = getPathInfo(cmd, opt);
      const found = [];
      for (let i = 0; i < pathEnv.length; i++) {
        const ppRaw = pathEnv[i];
        const pathPart = /^".*"$/.test(ppRaw) ? ppRaw.slice(1, -1) : ppRaw;
        const pCmd = path2.join(pathPart, cmd);
        const p = !pathPart && /^\.[\\\/]/.test(cmd) ? cmd.slice(0, 2) + pCmd : pCmd;
        for (let j = 0; j < pathExt.length; j++) {
          const cur = p + pathExt[j];
          try {
            const is = isexe.sync(cur, { pathExt: pathExtExe });
            if (is) {
              if (opt.all)
                found.push(cur);
              else
                return cur;
            }
          } catch (ex) {
          }
        }
      }
      if (opt.all && found.length)
        return found;
      if (opt.nothrow)
        return null;
      throw getNotFoundError(cmd);
    };
    module2.exports = which;
    which.sync = whichSync;
  }
});

// node_modules/path-key/index.js
var require_path_key = __commonJS({
  "node_modules/path-key/index.js"(exports2, module2) {
    "use strict";
    var pathKey = (options = {}) => {
      const environment = options.env || process.env;
      const platform = options.platform || process.platform;
      if (platform !== "win32") {
        return "PATH";
      }
      return Object.keys(environment).reverse().find((key) => key.toUpperCase() === "PATH") || "Path";
    };
    module2.exports = pathKey;
    module2.exports.default = pathKey;
  }
});

// node_modules/cross-spawn/lib/util/resolveCommand.js
var require_resolveCommand = __commonJS({
  "node_modules/cross-spawn/lib/util/resolveCommand.js"(exports2, module2) {
    "use strict";
    var path2 = require("path");
    var which = require_which();
    var getPathKey = require_path_key();
    function resolveCommandAttempt(parsed, withoutPathExt) {
      const env = parsed.options.env || process.env;
      const cwd = process.cwd();
      const hasCustomCwd = parsed.options.cwd != null;
      const shouldSwitchCwd = hasCustomCwd && process.chdir !== void 0 && !process.chdir.disabled;
      if (shouldSwitchCwd) {
        try {
          process.chdir(parsed.options.cwd);
        } catch (err) {
        }
      }
      let resolved;
      try {
        resolved = which.sync(parsed.command, {
          path: env[getPathKey({ env })],
          pathExt: withoutPathExt ? path2.delimiter : void 0
        });
      } catch (e) {
      } finally {
        if (shouldSwitchCwd) {
          process.chdir(cwd);
        }
      }
      if (resolved) {
        resolved = path2.resolve(hasCustomCwd ? parsed.options.cwd : "", resolved);
      }
      return resolved;
    }
    function resolveCommand(parsed) {
      return resolveCommandAttempt(parsed) || resolveCommandAttempt(parsed, true);
    }
    module2.exports = resolveCommand;
  }
});

// node_modules/cross-spawn/lib/util/escape.js
var require_escape = __commonJS({
  "node_modules/cross-spawn/lib/util/escape.js"(exports2, module2) {
    "use strict";
    var metaCharsRegExp = /([()\][%!^"`<>&|;, *?])/g;
    function escapeCommand(arg) {
      arg = arg.replace(metaCharsRegExp, "^$1");
      return arg;
    }
    function escapeArgument(arg, doubleEscapeMetaChars) {
      arg = `${arg}`;
      arg = arg.replace(/(?=(\\+?)?)\1"/g, '$1$1\\"');
      arg = arg.replace(/(?=(\\+?)?)\1$/, "$1$1");
      arg = `"${arg}"`;
      arg = arg.replace(metaCharsRegExp, "^$1");
      if (doubleEscapeMetaChars) {
        arg = arg.replace(metaCharsRegExp, "^$1");
      }
      return arg;
    }
    module2.exports.command = escapeCommand;
    module2.exports.argument = escapeArgument;
  }
});

// node_modules/shebang-regex/index.js
var require_shebang_regex = __commonJS({
  "node_modules/shebang-regex/index.js"(exports2, module2) {
    "use strict";
    module2.exports = /^#!(.*)/;
  }
});

// node_modules/shebang-command/index.js
var require_shebang_command = __commonJS({
  "node_modules/shebang-command/index.js"(exports2, module2) {
    "use strict";
    var shebangRegex = require_shebang_regex();
    module2.exports = (string = "") => {
      const match = string.match(shebangRegex);
      if (!match) {
        return null;
      }
      const [path2, argument] = match[0].replace(/#! ?/, "").split(" ");
      const binary = path2.split("/").pop();
      if (binary === "env") {
        return argument;
      }
      return argument ? `${binary} ${argument}` : binary;
    };
  }
});

// node_modules/cross-spawn/lib/util/readShebang.js
var require_readShebang = __commonJS({
  "node_modules/cross-spawn/lib/util/readShebang.js"(exports2, module2) {
    "use strict";
    var fs2 = require("fs");
    var shebangCommand = require_shebang_command();
    function readShebang(command) {
      const size = 150;
      const buffer = Buffer.alloc(size);
      let fd;
      try {
        fd = fs2.openSync(command, "r");
        fs2.readSync(fd, buffer, 0, size, 0);
        fs2.closeSync(fd);
      } catch (e) {
      }
      return shebangCommand(buffer.toString());
    }
    module2.exports = readShebang;
  }
});

// node_modules/cross-spawn/lib/parse.js
var require_parse = __commonJS({
  "node_modules/cross-spawn/lib/parse.js"(exports2, module2) {
    "use strict";
    var path2 = require("path");
    var resolveCommand = require_resolveCommand();
    var escape = require_escape();
    var readShebang = require_readShebang();
    var isWin = process.platform === "win32";
    var isExecutableRegExp = /\.(?:com|exe)$/i;
    var isCmdShimRegExp = /node_modules[\\/].bin[\\/][^\\/]+\.cmd$/i;
    function detectShebang(parsed) {
      parsed.file = resolveCommand(parsed);
      const shebang = parsed.file && readShebang(parsed.file);
      if (shebang) {
        parsed.args.unshift(parsed.file);
        parsed.command = shebang;
        return resolveCommand(parsed);
      }
      return parsed.file;
    }
    function parseNonShell(parsed) {
      if (!isWin) {
        return parsed;
      }
      const commandFile = detectShebang(parsed);
      const needsShell = !isExecutableRegExp.test(commandFile);
      if (parsed.options.forceShell || needsShell) {
        const needsDoubleEscapeMetaChars = isCmdShimRegExp.test(commandFile);
        parsed.command = path2.normalize(parsed.command);
        parsed.command = escape.command(parsed.command);
        parsed.args = parsed.args.map((arg) => escape.argument(arg, needsDoubleEscapeMetaChars));
        const shellCommand = [parsed.command].concat(parsed.args).join(" ");
        parsed.args = ["/d", "/s", "/c", `"${shellCommand}"`];
        parsed.command = process.env.comspec || "cmd.exe";
        parsed.options.windowsVerbatimArguments = true;
      }
      return parsed;
    }
    function parse(command, args, options) {
      if (args && !Array.isArray(args)) {
        options = args;
        args = null;
      }
      args = args ? args.slice(0) : [];
      options = Object.assign({}, options);
      const parsed = {
        command,
        args,
        options,
        file: void 0,
        original: {
          command,
          args
        }
      };
      return options.shell ? parsed : parseNonShell(parsed);
    }
    module2.exports = parse;
  }
});

// node_modules/cross-spawn/lib/enoent.js
var require_enoent = __commonJS({
  "node_modules/cross-spawn/lib/enoent.js"(exports2, module2) {
    "use strict";
    var isWin = process.platform === "win32";
    function notFoundError(original, syscall) {
      return Object.assign(new Error(`${syscall} ${original.command} ENOENT`), {
        code: "ENOENT",
        errno: "ENOENT",
        syscall: `${syscall} ${original.command}`,
        path: original.command,
        spawnargs: original.args
      });
    }
    function hookChildProcess(cp, parsed) {
      if (!isWin) {
        return;
      }
      const originalEmit = cp.emit;
      cp.emit = function(name, arg1) {
        if (name === "exit") {
          const err = verifyENOENT(arg1, parsed);
          if (err) {
            return originalEmit.call(cp, "error", err);
          }
        }
        return originalEmit.apply(cp, arguments);
      };
    }
    function verifyENOENT(status, parsed) {
      if (isWin && status === 1 && !parsed.file) {
        return notFoundError(parsed.original, "spawn");
      }
      return null;
    }
    function verifyENOENTSync(status, parsed) {
      if (isWin && status === 1 && !parsed.file) {
        return notFoundError(parsed.original, "spawnSync");
      }
      return null;
    }
    module2.exports = {
      hookChildProcess,
      verifyENOENT,
      verifyENOENTSync,
      notFoundError
    };
  }
});

// node_modules/cross-spawn/index.js
var require_cross_spawn = __commonJS({
  "node_modules/cross-spawn/index.js"(exports2, module2) {
    "use strict";
    var cp = require("child_process");
    var parse = require_parse();
    var enoent = require_enoent();
    function spawn(command, args, options) {
      const parsed = parse(command, args, options);
      const spawned = cp.spawn(parsed.command, parsed.args, parsed.options);
      enoent.hookChildProcess(spawned, parsed);
      return spawned;
    }
    function spawnSync(command, args, options) {
      const parsed = parse(command, args, options);
      const result = cp.spawnSync(parsed.command, parsed.args, parsed.options);
      result.error = result.error || enoent.verifyENOENTSync(result.status, parsed);
      return result;
    }
    module2.exports = spawn;
    module2.exports.spawn = spawn;
    module2.exports.sync = spawnSync;
    module2.exports._parse = parse;
    module2.exports._enoent = enoent;
  }
});

// hooks/lib/spawn.js
var require_spawn = __commonJS({
  "hooks/lib/spawn.js"(exports2, module2) {
    "use strict";
    var path2 = require("node:path");
    var Module = require("node:module");
    function loadCrossSpawn2() {
      const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT ? path2.resolve(process.env.CLAUDE_PLUGIN_ROOT) : path2.resolve(__dirname, "..", "..");
      const candidates = [
        path2.join(pluginRoot, "node_modules", "cross-spawn"),
        path2.join(pluginRoot, "mcp-server", "node_modules", "cross-spawn")
      ];
      for (const c of candidates) {
        try {
          const req = Module.createRequire(path2.join(c, "package.json"));
          return req(c);
        } catch {
        }
      }
      return require_cross_spawn();
    }
    module2.exports = { loadCrossSpawn: loadCrossSpawn2 };
  }
});

// hooks/lib/tar-gz.js
var require_tar_gz = __commonJS({
  "hooks/lib/tar-gz.js"(exports2, module2) {
    "use strict";
    var fs2 = require("node:fs");
    var path2 = require("node:path");
    var zlib = require("node:zlib");
    var BLOCK = 512;
    function pad(num, len) {
      return num.toString(8).padStart(len - 1, "0") + "\0";
    }
    function writeHeader(name, size, mode, mtime, type) {
      const header = Buffer.alloc(BLOCK);
      let nameBuf = Buffer.from(name, "utf8");
      if (nameBuf.length > 100) {
        nameBuf = nameBuf.subarray(0, 100);
      }
      nameBuf.copy(header, 0);
      header.write(pad(mode & 4095, 8), 100, 8, "ascii");
      header.write(pad(0, 8), 108, 8, "ascii");
      header.write(pad(0, 8), 116, 8, "ascii");
      header.write(pad(size, 12), 124, 12, "ascii");
      header.write(pad(mtime, 12), 136, 12, "ascii");
      header.write("        ", 148, 8, "ascii");
      header.write(type, 156, 1, "ascii");
      header.write("ustar\0", 257, 6, "ascii");
      header.write("00", 263, 2, "ascii");
      let sum = 0;
      for (let i = 0; i < BLOCK; i++) sum += header[i];
      header.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");
      return header;
    }
    function walk(rootDir, baseName, out) {
      const stat = fs2.statSync(rootDir);
      if (stat.isDirectory()) {
        out.push({ abs: rootDir, rel: baseName + "/", type: "5", size: 0, mtime: Math.floor(stat.mtimeMs / 1e3), mode: stat.mode });
        for (const entry of fs2.readdirSync(rootDir)) {
          walk(path2.join(rootDir, entry), path2.posix.join(baseName, entry), out);
        }
      } else if (stat.isFile()) {
        out.push({ abs: rootDir, rel: baseName, type: "0", size: stat.size, mtime: Math.floor(stat.mtimeMs / 1e3), mode: stat.mode });
      }
    }
    function createTarGz2(srcDir, destFile) {
      const entries = [];
      if (fs2.existsSync(srcDir)) walk(srcDir, path2.basename(srcDir), entries);
      const out = fs2.createWriteStream(destFile);
      const gz = zlib.createGzip();
      gz.pipe(out);
      for (const e of entries) {
        gz.write(writeHeader(e.rel, e.size, e.mode, e.mtime, e.type));
        if (e.type === "0" && e.size > 0) {
          const data = fs2.readFileSync(e.abs);
          gz.write(data);
          const pad2 = (BLOCK - e.size % BLOCK) % BLOCK;
          if (pad2 > 0) gz.write(Buffer.alloc(pad2));
        }
      }
      gz.end(Buffer.alloc(BLOCK * 2));
      return new Promise((resolve, reject) => {
        out.on("close", resolve);
        out.on("error", reject);
        gz.on("error", reject);
      });
    }
    module2.exports = { createTarGz: createTarGz2 };
  }
});

// hooks/curator-scheduler.js
var fs = require("node:fs");
var path = require("node:path");
var { projectRoot, logDir } = require_paths();
var { readLayered, getModel } = require_settings();
var { ALLOWED_CURATOR } = require_tool_names();
var { loadCrossSpawn } = require_spawn();
var { createTarGz } = require_tar_gz();
var DEFAULT_INTERVAL_HOURS = 168;
var DEFAULT_MIN_IDLE_HOURS = 2;
var STALE_AFTER_DAYS = 30;
var ARCHIVE_AFTER_DAYS = 90;
var BACKUP_RETENTION = 5;
var DEFAULT_MODEL = "claude-haiku-4-5";
var MAX_TURNS = "8";
var PHASE2_PROMPT = [
  "You are the Loam curator. Inspect <project>/.claude/skills/agent-authored/ and the .usage.json sidecar.",
  "Propose surgical patches via mcp__loam__skill_manage to consolidate duplicates, sharpen titles, or retire dead skills.",
  "Skip pinned skills. Be conservative \u2014 prefer fewer, higher-quality changes."
].join("\n");
function logLine(msg) {
  try {
    const dir = logDir("curator");
    fs.appendFileSync(path.join(dir, "curator.log"), `${(/* @__PURE__ */ new Date()).toISOString()} ${msg}
`);
  } catch {
  }
}
function readJsonSafe(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}
function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}
function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === "EPERM";
  }
}
function tryAcquireProjectLock(lockFile) {
  try {
    if (fs.existsSync(lockFile)) {
      const data = readJsonSafe(lockFile, null);
      if (data && pidAlive(data.pid)) return null;
      try {
        fs.unlinkSync(lockFile);
      } catch {
      }
    }
    fs.mkdirSync(path.dirname(lockFile), { recursive: true });
    const fd = fs.openSync(lockFile, "wx");
    fs.writeSync(fd, JSON.stringify({ pid: process.pid, start_ts: Date.now() }));
    fs.closeSync(fd);
    return lockFile;
  } catch {
    return null;
  }
}
function pruneBackups(backupRoot) {
  try {
    const entries = fs.readdirSync(backupRoot).map((d) => ({ d, full: path.join(backupRoot, d) })).filter((x) => {
      try {
        return fs.statSync(x.full).isDirectory();
      } catch {
        return false;
      }
    }).sort((a, b) => b.d.localeCompare(a.d));
    for (const stale of entries.slice(BACKUP_RETENTION)) {
      fs.rmSync(stale.full, { recursive: true, force: true });
    }
  } catch (e) {
    logLine(`prune-failed:${e && e.message}`);
  }
}
function applyPhase1Transitions(usagePath, skillsRoot, archiveRoot, now) {
  const usage = readJsonSafe(usagePath, null);
  if (!usage || typeof usage !== "object") return { changed: false, transitions: 0 };
  let transitions = 0;
  const staleCutoff = now - STALE_AFTER_DAYS * 864e5;
  const archiveCutoff = now - ARCHIVE_AFTER_DAYS * 864e5;
  for (const [name, entry] of Object.entries(usage)) {
    if (!entry || typeof entry !== "object" || entry.pinned === true) continue;
    const lastUsed = typeof entry.last_used_at === "number" ? entry.last_used_at : Date.parse(entry.last_used_at);
    if (!Number.isFinite(lastUsed)) continue;
    if (entry.state === "active" && lastUsed < staleCutoff) {
      entry.state = "stale";
      transitions++;
    }
    if (entry.state === "stale" && lastUsed < archiveCutoff) {
      entry.state = "archived";
      transitions++;
      try {
        const src = path.join(skillsRoot, name);
        if (fs.existsSync(src)) {
          fs.mkdirSync(archiveRoot, { recursive: true });
          fs.renameSync(src, path.join(archiveRoot, name));
        }
      } catch (e) {
        logLine(`archive-move-failed:${name}:${e && e.message}`);
      }
    }
  }
  if (transitions > 0) writeJsonAtomic(usagePath, usage);
  return { changed: transitions > 0, transitions };
}
async function run() {
  const root = projectRoot();
  const skillsBase = path.join(root, ".claude", "skills");
  const stateFile = path.join(skillsBase, ".curator-state.json");
  const merged = readLayered(root);
  const intervalHours = Number(merged?.curator?.interval_hours ?? DEFAULT_INTERVAL_HOURS);
  const minIdleHours = Number(merged?.curator?.min_idle_hours ?? DEFAULT_MIN_IDLE_HOURS);
  const intervalMs = intervalHours * 36e5;
  const minIdleMs = minIdleHours * 36e5;
  const now = Date.now();
  const state = readJsonSafe(stateFile, null);
  if (!state) {
    writeJsonAtomic(stateFile, { last_run_at: now, deferred_until: now + intervalMs, version: 1 });
    return;
  }
  const lastRun = typeof state.last_run_at === "number" ? state.last_run_at : 0;
  if (now - lastRun < intervalMs) return;
  if (now - lastRun < minIdleMs) return;
  const lockFile = path.join(skillsBase, ".curator.lock");
  const claimed = tryAcquireProjectLock(lockFile);
  if (!claimed) {
    logLine("lock-busy");
    return;
  }
  let lockReleased = false;
  const releaseLock = () => {
    if (lockReleased) return;
    lockReleased = true;
    try {
      fs.unlinkSync(lockFile);
    } catch {
    }
  };
  try {
    const usagePath = path.join(skillsBase, ".usage.json");
    const agentAuthoredDir = path.join(skillsBase, "agent-authored");
    const archiveDir = path.join(skillsBase, ".archive");
    const phase1 = applyPhase1Transitions(usagePath, agentAuthoredDir, archiveDir, now);
    logLine(`phase1:transitions=${phase1.transitions}`);
    if (fs.existsSync(agentAuthoredDir)) {
      const stamp = new Date(now).toISOString().replace(/[:]/g, "-");
      const backupsRoot = path.join(skillsBase, ".curator-backups");
      const dest = path.join(backupsRoot, stamp);
      fs.mkdirSync(dest, { recursive: true });
      try {
        await createTarGz(agentAuthoredDir, path.join(dest, "skills.tar.gz"));
      } catch (e) {
        logLine(`snapshot-failed:${e && e.message}`);
      }
      pruneBackups(backupsRoot);
    }
    const model = getModel(merged, "curator", DEFAULT_MODEL);
    let logFd;
    try {
      logFd = fs.openSync(path.join(logDir("curator"), `${new Date(now).toISOString().replace(/[:]/g, "-")}.log`), "a");
    } catch {
      logFd = "ignore";
    }
    const spawn = loadCrossSpawn();
    try {
      const child = spawn("claude", [
        "-p",
        PHASE2_PROMPT,
        "--allowedTools",
        ALLOWED_CURATOR,
        "--model",
        model,
        "--max-turns",
        MAX_TURNS
      ], {
        cwd: root,
        detached: true,
        stdio: ["ignore", logFd, logFd],
        windowsHide: true,
        env: process.env
      });
      child.on("error", () => {
      });
      child.unref();
    } catch (e) {
      logLine(`phase2-spawn-failed:${e && e.message}`);
    }
    writeJsonAtomic(stateFile, {
      last_run_at: now,
      deferred_until: now + intervalMs,
      version: 1
    });
  } finally {
    releaseLock();
  }
}
run().catch((e) => {
  logLine(`fatal:${e && e.message}`);
  process.exit(0);
});
//# sourceMappingURL=curator-scheduler.js.map
