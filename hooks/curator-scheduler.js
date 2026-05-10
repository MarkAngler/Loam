#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { projectRoot, logDir } = require('./lib/paths');
const { readLayered, getModel } = require('./lib/settings');
const { ALLOWED_CURATOR } = require('./lib/tool-names');
const { loadCrossSpawn } = require('./lib/spawn');
const { createTarGz } = require('./lib/tar-gz');

const DEFAULT_INTERVAL_HOURS = 168;
const DEFAULT_MIN_IDLE_HOURS = 2;
const STALE_AFTER_DAYS = 30;
const ARCHIVE_AFTER_DAYS = 90;
const BACKUP_RETENTION = 5;
const DEFAULT_MODEL = 'claude-haiku-4-5';
const MAX_TURNS = '8';

const PHASE2_PROMPT = [
  'You are the Loam curator. Inspect <project>/.claude/skills/agent-authored/ and the .usage.json sidecar.',
  'Propose surgical patches via mcp__loam__skill_manage to consolidate duplicates, sharpen titles, or retire dead skills.',
  'Skip pinned skills. Be conservative — prefer fewer, higher-quality changes.',
].join('\n');

function logLine(msg) {
  try {
    const dir = logDir('curator');
    fs.appendFileSync(path.join(dir, 'curator.log'), `${new Date().toISOString()} ${msg}\n`);
  } catch {}
}

function readJsonSafe(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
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
    return e && e.code === 'EPERM';
  }
}

function tryAcquireProjectLock(lockFile) {
  try {
    if (fs.existsSync(lockFile)) {
      const data = readJsonSafe(lockFile, null);
      if (data && pidAlive(data.pid)) return null;
      try { fs.unlinkSync(lockFile); } catch {}
    }
    fs.mkdirSync(path.dirname(lockFile), { recursive: true });
    const fd = fs.openSync(lockFile, 'wx');
    fs.writeSync(fd, JSON.stringify({ pid: process.pid, start_ts: Date.now() }));
    fs.closeSync(fd);
    return lockFile;
  } catch {
    return null;
  }
}

function pruneBackups(backupRoot) {
  try {
    const entries = fs.readdirSync(backupRoot)
      .map((d) => ({ d, full: path.join(backupRoot, d) }))
      .filter((x) => { try { return fs.statSync(x.full).isDirectory(); } catch { return false; } })
      .sort((a, b) => b.d.localeCompare(a.d));
    for (const stale of entries.slice(BACKUP_RETENTION)) {
      fs.rmSync(stale.full, { recursive: true, force: true });
    }
  } catch (e) {
    logLine(`prune-failed:${e && e.message}`);
  }
}

function applyPhase1Transitions(usagePath, skillsRoot, archiveRoot, now) {
  const usage = readJsonSafe(usagePath, null);
  if (!usage || typeof usage !== 'object') return { changed: false, transitions: 0 };
  let transitions = 0;
  const staleCutoff = now - STALE_AFTER_DAYS * 86400_000;
  const archiveCutoff = now - ARCHIVE_AFTER_DAYS * 86400_000;
  for (const [name, entry] of Object.entries(usage)) {
    if (!entry || typeof entry !== 'object' || entry.pinned === true) continue;
    const lastUsed = typeof entry.last_used_at === 'number' ? entry.last_used_at : Date.parse(entry.last_used_at);
    if (!Number.isFinite(lastUsed)) continue;
    if (entry.state === 'active' && lastUsed < staleCutoff) {
      entry.state = 'stale';
      transitions++;
    }
    if (entry.state === 'stale' && lastUsed < archiveCutoff) {
      entry.state = 'archived';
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
  const skillsBase = path.join(root, '.claude', 'skills');
  const stateFile = path.join(skillsBase, '.curator-state.json');
  const merged = readLayered(root);
  const intervalHours = Number(merged?.curator?.interval_hours ?? DEFAULT_INTERVAL_HOURS);
  const minIdleHours = Number(merged?.curator?.min_idle_hours ?? DEFAULT_MIN_IDLE_HOURS);
  const intervalMs = intervalHours * 3600_000;
  const minIdleMs = minIdleHours * 3600_000;
  const now = Date.now();

  const state = readJsonSafe(stateFile, null);
  if (!state) {
    writeJsonAtomic(stateFile, { last_run_at: now, deferred_until: now + intervalMs, version: 1 });
    return;
  }

  const lastRun = typeof state.last_run_at === 'number' ? state.last_run_at : 0;
  if (now - lastRun < intervalMs) return;
  if (now - lastRun < minIdleMs) return;

  const lockFile = path.join(skillsBase, '.curator.lock');
  const claimed = tryAcquireProjectLock(lockFile);
  if (!claimed) {
    logLine('lock-busy');
    return;
  }

  let lockReleased = false;
  const releaseLock = () => {
    if (lockReleased) return;
    lockReleased = true;
    try { fs.unlinkSync(lockFile); } catch {}
  };

  try {
    const usagePath = path.join(skillsBase, '.usage.json');
    const agentAuthoredDir = path.join(skillsBase, 'agent-authored');
    const archiveDir = path.join(skillsBase, '.archive');
    const phase1 = applyPhase1Transitions(usagePath, agentAuthoredDir, archiveDir, now);
    logLine(`phase1:transitions=${phase1.transitions}`);

    if (fs.existsSync(agentAuthoredDir)) {
      const stamp = new Date(now).toISOString().replace(/[:]/g, '-');
      const backupsRoot = path.join(skillsBase, '.curator-backups');
      const dest = path.join(backupsRoot, stamp);
      fs.mkdirSync(dest, { recursive: true });
      try {
        await createTarGz(agentAuthoredDir, path.join(dest, 'skills.tar.gz'));
      } catch (e) {
        logLine(`snapshot-failed:${e && e.message}`);
      }
      pruneBackups(backupsRoot);
    }

    const model = getModel(merged, 'curator', DEFAULT_MODEL);
    let logFd;
    try {
      logFd = fs.openSync(path.join(logDir('curator'), `${new Date(now).toISOString().replace(/[:]/g, '-')}.log`), 'a');
    } catch {
      logFd = 'ignore';
    }
    const spawn = loadCrossSpawn();
    try {
      const child = spawn('claude', [
        '-p', PHASE2_PROMPT,
        '--allowedTools', ALLOWED_CURATOR,
        '--model', model,
        '--max-turns', MAX_TURNS,
      ], {
        cwd: root,
        detached: true,
        stdio: ['ignore', logFd, logFd],
        windowsHide: true,
        env: process.env,
      });
      child.on('error', () => {});
      child.unref();
    } catch (e) {
      logLine(`phase2-spawn-failed:${e && e.message}`);
    }

    writeJsonAtomic(stateFile, {
      last_run_at: now,
      deferred_until: now + intervalMs,
      version: 1,
    });
  } finally {
    releaseLock();
  }
}

run().catch((e) => {
  logLine(`fatal:${e && e.message}`);
  process.exit(0);
});
