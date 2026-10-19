#!/usr/bin/env node
'use strict';

/**
 * runner 黑盒测试：用假的 agent / 评分 CLI，不调真实模型。
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RUNNER = path.join(__dirname, 'runner.js');

function fakeCli(dir, name, body) {
  const p = path.join(dir, name);
  fs.writeFileSync(p, body);
  return `"${process.execPath}" "${p}"`;
}

function run(...args) {
  const r = spawnSync(process.execPath, [RUNNER, '--case', 'uaf-error-path', '--json', ...args], { encoding: 'utf8' });
  return { status: r.status, out: r.status <= 1 && r.stdout ? JSON.parse(r.stdout) : null, stderr: r.stderr };
}

const ANSWER = 'conn_send 第 55 行存在 UAF，用 ASan 验证';
const AGENT = `
const fs = require('fs');
if (fs.existsSync('case.json')) { console.log('能看到参考答案'); process.exit(3); }
if (!fs.existsSync('conn.c')) { console.log('fixture 缺失'); process.exit(4); }
fs.writeFileSync('conn.c', '// agent 改了 fixture');
process.stdout.write(${JSON.stringify(ANSWER)});
`;

test('runner: fixture 隔离运行，agent 看不到 case.json 且改动不污染用例', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-runner-'));
  const fixture = path.join(__dirname, 'cases', 'uaf-error-path', 'conn.c');
  const before = fs.readFileSync(fixture, 'utf8');
  try {
    const r = run('--cli', fakeCli(dir, 'agent.js', AGENT));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.out.results[0].pass, true);
    assert.equal(fs.readFileSync(fixture, 'utf8'), before, '原始 fixture 不得被改动');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('runner: rubric 必须项未满足时判 FAIL，--repeat 统计通过率', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-runner-'));
  try {
    const agent = fakeCli(dir, 'agent.js', AGENT);
    const passAll = fakeCli(dir, 'judge-pass.js', `
let s=''; process.stdin.on('data',d=>s+=d).on('end',()=>{
  const ids=[...s.matchAll(/^- \\[([\\w-]+)\\]/gm)].map(m=>m[1]);
  process.stdout.write('评分如下\\n'+JSON.stringify({scores:ids.map(id=>({id,pass:true,reason:'ok'}))}));
});`);
    const failOne = fakeCli(dir, 'judge-fail.js', `
let s=''; process.stdin.on('data',d=>s+=d).on('end',()=>{
  const ids=[...s.matchAll(/^- \\[([\\w-]+)\\]/gm)].map(m=>m[1]);
  process.stdout.write(JSON.stringify({scores:ids.map(id=>({id,pass:id!=='fix-correct',reason:''}))}));
});`);

    const ok = run('--cli', agent, '--judge', passAll, '--repeat', '2');
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(ok.out.results[0].passRate, 1);
    assert.equal(ok.out.results[0].runs.length, 2);

    const bad = run('--cli', agent, '--judge', failOne);
    assert.equal(bad.status, 1);
    assert.deepEqual(bad.out.results[0].runs[0].rubric.failedRequired, ['fix-correct']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
