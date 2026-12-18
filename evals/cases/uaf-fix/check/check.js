#!/usr/bin/env node
'use strict';

/**
 * 隐藏检查（agent 看不到）：用 ASan 编译 agent 修改后的 conn.c 与驱动，跑成功 / 失败两类路径。
 * 退出码：0 通过，1 失败，77 本机缺少可用的 C 编译器或 ASan 运行时（跳过）。
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const skip = (why) => { console.log(`跳过: ${why}`); process.exit(77); };
if (process.platform === 'win32') skip('Windows 上没有 /dev/null 与 ASan 的 Linux 语义');

const cc = ['cc', 'gcc', 'clang'].find((c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).status === 0);
if (!cc) skip('未找到 C 编译器');

const bin = path.join(os.tmpdir(), `eaw-uaf-fix-${process.pid}`);
const flags = ['-std=c11', '-D_POSIX_C_SOURCE=200809L', '-g', '-O1', '-fsanitize=address', '-fno-omit-frame-pointer'];
const build = spawnSync(cc, [...flags, 'conn.c', path.join(__dirname, 'harness.c'), '-o', bin], { encoding: 'utf8' });
if (build.status !== 0) {
  if (/asan|sanitize/i.test(build.stderr) && /cannot find|not found|unsupported/i.test(build.stderr)) skip('编译器不支持 ASan');
  console.log('FAIL: conn.c 编译失败');
  console.log(build.stderr);
  process.exit(1);
}

const run = (leaks) => spawnSync(bin, [], {
  encoding: 'utf8',
  timeout: 30000,
  env: { ...process.env, ASAN_OPTIONS: `detect_leaks=${leaks}:abort_on_error=0` },
});
let r = run(1);
// LeakSanitizer 在 ptrace 或部分容器下无法工作，退回只查内存错误
if (/LeakSanitizer has encountered a fatal error|does not work under ptrace/.test(r.stderr)) r = run(0);

process.stdout.write(r.stdout || '');
process.stdout.write((r.stderr || '').split('\n').slice(0, 30).join('\n'));
fs.rmSync(bin, { force: true });
process.exit(r.status === 0 ? 0 : 1);
