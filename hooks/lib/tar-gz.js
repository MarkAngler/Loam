'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const BLOCK = 512;

function pad(num, len) {
  return num.toString(8).padStart(len - 1, '0') + '\0';
}

function writeHeader(name, size, mode, mtime, type) {
  const header = Buffer.alloc(BLOCK);
  let nameBuf = Buffer.from(name, 'utf8');
  if (nameBuf.length > 100) {
    nameBuf = nameBuf.subarray(0, 100);
  }
  nameBuf.copy(header, 0);
  header.write(pad(mode & 0o7777, 8), 100, 8, 'ascii');
  header.write(pad(0, 8), 108, 8, 'ascii');
  header.write(pad(0, 8), 116, 8, 'ascii');
  header.write(pad(size, 12), 124, 12, 'ascii');
  header.write(pad(mtime, 12), 136, 12, 'ascii');
  header.write('        ', 148, 8, 'ascii');
  header.write(type, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (let i = 0; i < BLOCK; i++) sum += header[i];
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  return header;
}

function walk(rootDir, baseName, out) {
  const stat = fs.statSync(rootDir);
  if (stat.isDirectory()) {
    out.push({ abs: rootDir, rel: baseName + '/', type: '5', size: 0, mtime: Math.floor(stat.mtimeMs / 1000), mode: stat.mode });
    for (const entry of fs.readdirSync(rootDir)) {
      walk(path.join(rootDir, entry), path.posix.join(baseName, entry), out);
    }
  } else if (stat.isFile()) {
    out.push({ abs: rootDir, rel: baseName, type: '0', size: stat.size, mtime: Math.floor(stat.mtimeMs / 1000), mode: stat.mode });
  }
}

function createTarGz(srcDir, destFile) {
  const entries = [];
  if (fs.existsSync(srcDir)) walk(srcDir, path.basename(srcDir), entries);
  const out = fs.createWriteStream(destFile);
  const gz = zlib.createGzip();
  gz.pipe(out);
  for (const e of entries) {
    gz.write(writeHeader(e.rel, e.size, e.mode, e.mtime, e.type));
    if (e.type === '0' && e.size > 0) {
      const data = fs.readFileSync(e.abs);
      gz.write(data);
      const pad = (BLOCK - (e.size % BLOCK)) % BLOCK;
      if (pad > 0) gz.write(Buffer.alloc(pad));
    }
  }
  gz.end(Buffer.alloc(BLOCK * 2));
  return new Promise((resolve, reject) => {
    out.on('close', resolve);
    out.on('error', reject);
    gz.on('error', reject);
  });
}

module.exports = { createTarGz };
