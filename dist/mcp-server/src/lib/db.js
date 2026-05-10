"use strict";
var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};

// mcp-server/src/lib/paths.js
var require_paths = __commonJS({
  "mcp-server/src/lib/paths.js"(exports2, module2) {
    "use strict";
    var path2 = require("path");
    function projectRoot() {
      return process.env.CLAUDE_PROJECT_DIR || process.cwd();
    }
    function agentAuthoredDir(root) {
      return path2.join(root, ".claude", "skills", "agent-authored");
    }
    function memoryDir(root) {
      return path2.join(root, ".claude", "memory");
    }
    function dbPath2(root) {
      return path2.join(root, ".claude", "state.db");
    }
    function usagePath(root) {
      return path2.join(root, ".claude", "skills", ".usage.json");
    }
    module2.exports = {
      projectRoot,
      agentAuthoredDir,
      memoryDir,
      dbPath: dbPath2,
      usagePath
    };
  }
});

// mcp-server/src/lib/db.js
var fs = require("fs");
var path = require("path");
var Database = require("better-sqlite3");
var { dbPath } = require_paths();
var SCHEMA_VERSION = 1;
function open(projectRoot) {
  const file = dbPath(projectRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}
function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY
    );
  `);
  const row = db.prepare("SELECT MAX(version) AS v FROM schema_version").get();
  const current = row && row.v != null ? row.v : 0;
  if (current < 1) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        parent_session_id TEXT,
        FOREIGN KEY (parent_session_id) REFERENCES sessions(id)
      );

      CREATE TABLE IF NOT EXISTS messages (
        session_id TEXT NOT NULL,
        idx INTEGER NOT NULL,
        role TEXT NOT NULL,
        content TEXT,
        tool_name TEXT,
        tool_input_json TEXT,
        tool_output_json TEXT,
        ts INTEGER NOT NULL,
        PRIMARY KEY (session_id, idx),
        FOREIGN KEY (session_id) REFERENCES sessions(id)
      );

      CREATE INDEX IF NOT EXISTS idx_messages_ts ON messages(ts);
      CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at);

      CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
        content,
        tool_name,
        tool_input_json,
        content='messages',
        content_rowid='rowid',
        tokenize='porter unicode61'
      );

      CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
        INSERT INTO messages_fts(rowid, content, tool_name, tool_input_json)
        VALUES (new.rowid, new.content, new.tool_name, new.tool_input_json);
      END;

      CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
        INSERT INTO messages_fts(messages_fts, rowid, content, tool_name, tool_input_json)
        VALUES ('delete', old.rowid, old.content, old.tool_name, old.tool_input_json);
      END;

      CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
        INSERT INTO messages_fts(messages_fts, rowid, content, tool_name, tool_input_json)
        VALUES ('delete', old.rowid, old.content, old.tool_name, old.tool_input_json);
        INSERT INTO messages_fts(rowid, content, tool_name, tool_input_json)
        VALUES (new.rowid, new.content, new.tool_name, new.tool_input_json);
      END;
    `);
    db.prepare("INSERT INTO schema_version (version) VALUES (?)").run(1);
  }
}
function upsertSession(db, { id, projectPath, startedAt, parentSessionId }) {
  db.prepare(`
    INSERT INTO sessions (id, project_path, started_at, parent_session_id)
    VALUES (@id, @projectPath, @startedAt, @parentSessionId)
    ON CONFLICT(id) DO UPDATE SET
      project_path = excluded.project_path,
      started_at = excluded.started_at,
      parent_session_id = excluded.parent_session_id
  `).run({
    id,
    projectPath,
    startedAt,
    parentSessionId: parentSessionId || null
  });
}
function markSessionEnded(db, sessionId, endedAt) {
  db.prepare("UPDATE sessions SET ended_at = ? WHERE id = ?").run(endedAt, sessionId);
}
function insertMessage(db, { sessionId, idx, role, content, toolName, toolInputJson, toolOutputJson, ts }) {
  db.prepare(`
    INSERT OR IGNORE INTO messages
    (session_id, idx, role, content, tool_name, tool_input_json, tool_output_json, ts)
    VALUES (@sessionId, @idx, @role, @content, @toolName, @toolInputJson, @toolOutputJson, @ts)
  `).run({
    sessionId,
    idx,
    role,
    content: content || null,
    toolName: toolName || null,
    toolInputJson: toolInputJson || null,
    toolOutputJson: toolOutputJson || null,
    ts
  });
}
function searchMessages(db, { query, daysBack = 90, maxResults = 20 }) {
  const sinceTs = Date.now() - daysBack * 24 * 60 * 60 * 1e3;
  const rows = db.prepare(`
    SELECT
      m.session_id AS sessionId,
      m.idx AS idx,
      m.role AS role,
      snippet(messages_fts, 0, '<<', '>>', '...', 32) AS snippet,
      m.ts AS ts,
      bm25(messages_fts) AS rank
    FROM messages_fts
    JOIN messages m ON m.rowid = messages_fts.rowid
    WHERE messages_fts MATCH @query
      AND m.ts >= @sinceTs
    ORDER BY rank ASC
    LIMIT @maxResults
  `).all({ query, sinceTs, maxResults });
  return rows;
}
module.exports = {
  open,
  migrate,
  SCHEMA_VERSION,
  upsertSession,
  markSessionEnded,
  insertMessage,
  searchMessages
};
//# sourceMappingURL=db.js.map
