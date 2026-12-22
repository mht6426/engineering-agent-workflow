#!/usr/bin/env node
'use strict';

/**
 * Skill 自带脚本的行为测试。需要 GNU bash 环境：Windows 上用 EAW_BASH 指定 Git Bash，否则跳过
 * （PATH 里的 bash 可能是 WSL，路径不通用）。
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BASH = process.env.EAW_BASH || (process.platform === 'linux' ? 'bash' : '');
const SURVEY = path.join(ROOT, 'skills', 'codebase-survey', 'scripts', 'survey.sh').replace(/\\/g, '/');
const skip = !BASH && '需要 Linux 或 EAW_BASH';

function survey(cwd, env = {}) {
  // 登录 shell：Git Bash 只有这样才会把自带的 grep / awk / sort 放在 Windows 同名命令之前
  const r = spawnSync(BASH, ['-lc', 'cd "$EAW_CWD" && bash "$EAW_SCRIPT"'], {
    encoding: 'utf8', env: { ...process.env, EAW_CWD: cwd.replace(/\\/g, '/'), EAW_SCRIPT: SURVEY, ...env },
  });
  assert.equal(r.status, 0, r.stderr);
  const parts = r.stdout.split(/^== (.+) ==$/m);
  return (title) => parts[parts.findIndex((p) => p.startsWith(title)) + 1] || '';
}

test('survey.sh: 列全候选位置，识别未进构建的源文件，且不在工程里留文件', { skip }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-survey-'));
  try {
    fs.cpSync(path.join(ROOT, 'evals', 'cases', 'codebase-map', 'src'), path.join(dir, 'src'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'evals', 'cases', 'codebase-map', 'Makefile'), path.join(dir, 'Makefile'));
    const before = fs.readdirSync(dir, { recursive: true }).sort();
    const get = survey(dir);
    assert.deepEqual(get('构建文件里没提到').trim().split(/\r?\n/), ['src/pool.c', 'src/sink_net.c']);
    assert.match(get('程序入口'), /src\/main\.c:3:/);
    // worker.c 是列表里最后一个文件：漏掉末项的 bug 曾经发生过
    assert.match(get('线程 / 进程 / 事件循环：创建'), /src\/worker\.c:\d+:.*pthread_create/);
    assert.match(get('线程 / 进程：回收'), /src\/worker\.c:\d+:.*pthread_join/);
    assert.match(get('间接调用'), /dispatch_register\(&file_ops\)/);
    assert.match(survey(dir, { LIMIT: '1' })('构建文件里没提到'), /共 2 条，只显示前 1 条/, '截断必须报总数');
    assert.deepEqual(fs.readdirSync(dir, { recursive: true }).sort(), before);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('survey.sh: 空格与中文路径、没有构建文件时不出错', { skip }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-survey-'));
  try {
    fs.mkdirSync(path.join(dir, '模块 a'));
    fs.writeFileSync(path.join(dir, '模块 a', 'run it.py'), 'import threading\nthreading.Thread(target=print).start()\n');
    const get = survey(dir);
    assert.match(get('构建文件里没提到'), /不适用/);
    assert.match(get('线程 / 进程 / 事件循环：创建'), /模块 a\/run it\.py:2:/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
