#!/usr/bin/env node
import { build } from 'esbuild';
import { mkdir, cp, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const DIST = path.join(ROOT, 'dist');

const ENTRYPOINTS = [
  { in: 'hooks/reviewer.js', out: 'dist/hooks/reviewer.js' },
  { in: 'hooks/memory-inject.js', out: 'dist/hooks/memory-inject.js' },
  { in: 'hooks/curator-scheduler.js', out: 'dist/hooks/curator-scheduler.js' },
  { in: 'hooks/session-indexer.js', out: 'dist/hooks/session-indexer.js' },
  { in: 'hooks/honcho-prefetch.js', out: 'dist/hooks/honcho-prefetch.js' },
  { in: 'hooks/honcho-sync.js', out: 'dist/hooks/honcho-sync.js' },
  { in: 'hooks/honcho-extract.js', out: 'dist/hooks/honcho-extract.js' },
  { in: 'mcp-server/index.js', out: 'dist/mcp-server/index.js' },
  { in: 'mcp-server/src/lib/db.js', out: 'dist/mcp-server/src/lib/db.js' },
  { in: 'mcp-server-honcho/index.js', out: 'dist/mcp-server-honcho/index.js' },
  { in: 'mcp-server-honcho/src/lib/honcho-client.js', out: 'dist/mcp-server-honcho/src/lib/honcho-client.js' },
];

const EXTERNALS = ['better-sqlite3', '@honcho-ai/sdk'];

const STATIC_COPIES = [
  { src: '.claude-plugin', dest: 'dist/.claude-plugin' },
  { src: '.mcp.json', dest: 'dist/.mcp.json' },
  { src: 'hooks/hooks.json', dest: 'dist/hooks/hooks.json' },
  { src: 'commands', dest: 'dist/commands' },
  { src: 'skills', dest: 'dist/skills' },
  { src: 'lib/setup-merge.js', dest: 'dist/lib/setup-merge.js' },
  { src: 'README.md', dest: 'dist/README.md' },
  { src: 'LICENSE', dest: 'dist/LICENSE' },
];

const MINIFY = process.env.LOAM_MINIFY === '1';

async function clean() {
  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
}

async function bundleEntrypoints() {
  const tasks = ENTRYPOINTS.map((e) =>
    build({
      entryPoints: [path.join(ROOT, e.in)],
      outfile: path.join(ROOT, e.out),
      platform: 'node',
      bundle: true,
      format: 'cjs',
      target: 'node18',
      external: EXTERNALS,
      sourcemap: true,
      minify: MINIFY,
      logLevel: 'warning',
    })
  );
  await Promise.all(tasks);
}

async function copyStatic() {
  for (const { src, dest } of STATIC_COPIES) {
    const srcAbs = path.join(ROOT, src);
    const destAbs = path.join(ROOT, dest);
    if (!existsSync(srcAbs)) {
      process.stderr.write(`build: skipping missing source ${src}\n`);
      continue;
    }
    await mkdir(path.dirname(destAbs), { recursive: true });
    await cp(srcAbs, destAbs, { recursive: true });
  }
}

async function vendorBetterSqlite3() {
  const src = path.join(ROOT, 'node_modules', 'better-sqlite3');
  if (!existsSync(src)) {
    process.stderr.write('build: better-sqlite3 not installed in root node_modules; skipping vendor copy\n');
    return { vendored: false };
  }
  const dest = path.join(DIST, 'node_modules', 'better-sqlite3');
  await mkdir(path.dirname(dest), { recursive: true });
  await cp(src, dest, { recursive: true, dereference: true });
  for (const dep of ['bindings', 'file-uri-to-path']) {
    const dsrc = path.join(ROOT, 'node_modules', dep);
    if (existsSync(dsrc)) {
      await cp(dsrc, path.join(DIST, 'node_modules', dep), { recursive: true, dereference: true });
    }
  }
  return { vendored: true };
}

async function vendorHonchoSdk() {
  const src = path.join(ROOT, 'node_modules', '@honcho-ai');
  if (!existsSync(src)) {
    process.stderr.write('build: @honcho-ai not installed in root node_modules; skipping vendor copy\n');
    return false;
  }
  const dest = path.join(DIST, 'node_modules', '@honcho-ai');
  await mkdir(path.dirname(dest), { recursive: true });
  await cp(src, dest, { recursive: true, dereference: true });
  return true;
}

async function vendorMcpServerSdk() {
  const candidates = [
    path.join(ROOT, 'node_modules', '@modelcontextprotocol'),
    path.join(ROOT, 'mcp-server', 'node_modules', '@modelcontextprotocol'),
  ];
  let copied = false;
  for (const c of candidates) {
    if (existsSync(c)) {
      const dest = path.join(DIST, 'node_modules', '@modelcontextprotocol');
      await mkdir(path.dirname(dest), { recursive: true });
      if (!existsSync(dest)) {
        await cp(c, dest, { recursive: true, dereference: true });
        copied = true;
      }
    }
  }
  return copied;
}

async function emitDistPackageJson() {
  const pkg = {
    name: 'loam-dist',
    version: '0.1.0',
    private: true,
    description: 'Pre-built Loam plugin bundle. Built from repo root; do not edit by hand.',
    type: 'commonjs',
  };
  await writeFile(path.join(DIST, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
}

async function summarize() {
  const lines = [];
  async function walk(dir, prefix = '') {
    const { readdir } = await import('node:fs/promises');
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (e.name === 'node_modules') {
        lines.push(`${prefix}${e.name}/  (vendored deps)`);
        continue;
      }
      const sub = path.join(dir, e.name);
      if (e.isDirectory()) {
        lines.push(`${prefix}${e.name}/`);
        await walk(sub, `${prefix}  `);
      } else {
        const s = await stat(sub);
        lines.push(`${prefix}${e.name}  (${s.size} bytes)`);
      }
    }
  }
  await walk(DIST);
  return lines.join('\n');
}

async function main() {
  const t0 = Date.now();
  process.stdout.write(`build: cleaning ${path.relative(ROOT, DIST)}/\n`);
  await clean();

  process.stdout.write(`build: bundling ${ENTRYPOINTS.length} entrypoints (minify=${MINIFY})\n`);
  await bundleEntrypoints();

  process.stdout.write('build: copying static plugin assets\n');
  await copyStatic();

  process.stdout.write('build: vendoring runtime dependencies\n');
  const { vendored } = await vendorBetterSqlite3();
  await vendorMcpServerSdk();
  await vendorHonchoSdk();

  await emitDistPackageJson();

  const ms = Date.now() - t0;
  process.stdout.write(`build: done in ${ms}ms (better-sqlite3 vendored=${vendored})\n`);

  if (process.argv.includes('--summary')) {
    const tree = await summarize();
    process.stdout.write('\n--- dist/ tree ---\n');
    process.stdout.write(tree + '\n');
  }
}

main().catch((err) => {
  process.stderr.write(`build failed: ${err.stack || err.message}\n`);
  process.exit(1);
});
