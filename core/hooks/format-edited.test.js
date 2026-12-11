#!/usr/bin/env node
'use strict';

/** 编辑后格式化：只有仓库声明了格式化配置才执行，避免整文件重排破坏最小 diff */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findFormatter } = require('./format-edited');

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-fmt-'));
  fs.mkdirSync(path.join(dir, '.git'));
  fs.mkdirSync(path.join(dir, 'src', 'deep'), { recursive: true });
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('没有格式化配置时不动文件', () => {
  const r = repo();
  try {
    assert.equal(findFormatter(path.join(r.dir, 'src', 'a.c')), null, '无 .clang-format 时会退回 LLVM 风格整文件重排');
    assert.equal(findFormatter(path.join(r.dir, 'src', 'a.py')), null);
    fs.writeFileSync(path.join(r.dir, 'pyproject.toml'), '[project]\nname = "x"\n');
    assert.equal(findFormatter(path.join(r.dir, 'src', 'a.py')), null, 'pyproject 里没有 ruff / black 段不算配置');
    assert.equal(findFormatter(path.join(r.dir, 'README.md')), null);
  } finally { r.cleanup(); }
});

test('就近找到配置才格式化，按配置选格式化器', () => {
  const r = repo();
  try {
    fs.writeFileSync(path.join(r.dir, '.clang-format'), 'BasedOnStyle: Google\n');
    assert.deepEqual(findFormatter(path.join(r.dir, 'src', 'deep', 'a.cpp')), ['clang-format', ['-i', '--style=file']]);

    fs.writeFileSync(path.join(r.dir, 'pyproject.toml'), '[tool.black]\nline-length = 100\n');
    assert.equal(findFormatter(path.join(r.dir, 'src', 'a.py'))[0], 'black');
    fs.writeFileSync(path.join(r.dir, 'src', 'ruff.toml'), 'line-length = 100\n');
    assert.equal(findFormatter(path.join(r.dir, 'src', 'a.py'))[0], 'ruff', '更近的配置优先');
  } finally { r.cleanup(); }
});

test('不越过仓库根去找配置', () => {
  const outer = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-fmt-outer-'));
  try {
    fs.writeFileSync(path.join(outer, '.clang-format'), 'BasedOnStyle: LLVM\n');
    fs.mkdirSync(path.join(outer, 'repo', '.git'), { recursive: true });
    assert.equal(findFormatter(path.join(outer, 'repo', 'a.c')), null, '仓库外的配置不属于这个仓库');
  } finally { fs.rmSync(outer, { recursive: true, force: true }); }
});
