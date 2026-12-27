#!/usr/bin/env node
// Ghi danh sách tệp và mã phiên bản vào sw.js.
// Chạy:  node tools/stamp.mjs          → cập nhật sw.js
//        node tools/stamp.mjs --check  → chỉ kiểm tra, thoát mã 1 nếu sw.js đã cũ

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const INCLUDE_DIRS = ['css', 'src', 'vendor', 'assets'];
const INCLUDE_FILES = ['index.html', 'manifest.webmanifest'];
const SKIP = /(^|\/)(\.DS_Store|LICENSE[^/]*|OFL\.txt)$|\.map$/;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

export function shellFiles() {
  const files = [...INCLUDE_FILES, ...INCLUDE_DIRS.flatMap((d) => walk(join(root, d)).map((f) => relative(root, f).split(sep).join('/')))];
  return files.filter((f) => !SKIP.test(f)).sort();
}

export function computeStamp() {
  const files = shellFiles();
  const hash = createHash('sha256');
  for (const f of files) {
    hash.update(f);
    hash.update('\0');
    hash.update(readFileSync(join(root, f)));
    hash.update('\0');
  }
  return { version: hash.digest('hex').slice(0, 12), files };
}

export function stampedSource(source, { version, files }) {
  const block = `/* stamp:start */\nconst VERSION = '${version}';\nconst SHELL = ${JSON.stringify(['./', ...files], null, 2)};\n/* stamp:end */`;
  if (!/\/\* stamp:start \*\/[\s\S]*?\/\* stamp:end \*\//.test(source)) throw new Error('Không tìm thấy khối stamp trong sw.js');
  return source.replace(/\/\* stamp:start \*\/[\s\S]*?\/\* stamp:end \*\//, block);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const swPath = join(root, 'sw.js');
  const current = readFileSync(swPath, 'utf8');
  const stamp = computeStamp();
  const next = stampedSource(current, stamp);
  if (process.argv.includes('--check')) {
    if (next !== current) {
      console.error('sw.js đã cũ. Chạy: node tools/stamp.mjs');
      process.exit(1);
    }
    console.log(`sw.js khớp với phiên bản ${stamp.version}`);
  } else {
    writeFileSync(swPath, next);
    console.log(`Đã ghi phiên bản ${stamp.version} với ${stamp.files.length} tệp vào sw.js`);
  }
}
