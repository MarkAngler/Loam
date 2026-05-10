'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');

const REVIEWER = path.resolve(__dirname, '..', 'hooks', 'reviewer.js');
const ITERATIONS = 100;
const P95_INTERNAL_TARGET_MS = 50;
const TIMING_RE = /__LOAM_TIMING__ reviewer ([0-9.]+)/;

function makeIsolatedHome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-home-'));
  fs.mkdirSync(path.join(dir, '.claude', 'locks'), { recursive: true });
  return dir;
}

function runOnce(env, payload) {
  return new Promise((resolve, reject) => {
    const start = process.hrtime.bigint();
    const child = spawn(process.execPath, [REVIEWER], {
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      const wall = Number(process.hrtime.bigint() - start) / 1e6;
      const m = stderr.match(TIMING_RE);
      const internal = m ? parseFloat(m[1]) : NaN;
      resolve({ wallMs: wall, internalMs: internal, code, stderr });
    });
    child.stdin.end(payload);
  });
}

function quantile(sorted, q) {
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor(sorted.length * q) - 1));
  return sorted[idx];
}

test('reviewer.js Stop hook internal p95 latency < 50ms', { timeout: 180_000 }, async () => {
  const fakeHome = makeIsolatedHome();
  const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'loam-proj-'));
  const env = {
    ...process.env,
    HOME: fakeHome,
    USERPROFILE: fakeHome,
    CLAUDE_PROJECT_DIR: projectRoot,
    CLAUDE_PLUGIN_ROOT: path.resolve(__dirname, '..'),
    LOAM_HOOK_TIMING: '1',
    LOAM_DISABLE_SPAWN: '1',
    PATH: process.env.PATH,
  };

  const wallSamples = [];
  const internalSamples = [];
  for (let i = 0; i < ITERATIONS; i++) {
    const sid = `lat-${i}-${Date.now()}`;
    const payload = JSON.stringify({ session_id: sid, transcript_path: '/tmp/none.jsonl' });
    const r = await runOnce(env, payload);
    assert.strictEqual(r.code, 0, `iter ${i} non-zero exit; stderr=${r.stderr}`);
    wallSamples.push(r.wallMs);
    if (Number.isFinite(r.internalMs)) internalSamples.push(r.internalMs);
  }
  wallSamples.sort((a, b) => a - b);
  internalSamples.sort((a, b) => a - b);

  const wallP95 = quantile(wallSamples, 0.95);
  const internalP95 = quantile(internalSamples, 0.95);
  const internalMedian = quantile(internalSamples, 0.5);
  const wallMedian = quantile(wallSamples, 0.5);
  console.log(`reviewer wall-clock: median=${wallMedian.toFixed(2)}ms p95=${wallP95.toFixed(2)}ms`);
  console.log(`reviewer internal:   median=${internalMedian.toFixed(2)}ms p95=${internalP95.toFixed(2)}ms (samples=${internalSamples.length})`);

  assert.ok(internalSamples.length >= ITERATIONS * 0.9, `expected at least 90% of runs to report internal timing, got ${internalSamples.length}/${ITERATIONS}`);
  assert.ok(internalP95 < P95_INTERNAL_TARGET_MS, `internal p95 ${internalP95.toFixed(2)}ms exceeded ${P95_INTERNAL_TARGET_MS}ms target (Node startup is excluded)`);
});
