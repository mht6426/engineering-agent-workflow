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

/** 合成用例目录：只依赖 Node，不需要编译器或 Python */
function syntheticCases() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-cases-'));
  const write = (rel, body) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), typeof body === 'string' ? body : JSON.stringify(body));
  };
  // fix：隐藏检查要求 value.txt 内容为 fixed；check 目录对 agent 不可见
  write('fix-value/value.txt', 'broken');
  write('fix-value/case.json', {
    name: 'fix-value', kind: 'fix', description: 'd', prompt: '修好 value.txt',
    check: { command: 'node .eval-check/check.js' }, expect: { mustInclude: ['done'] },
  });
  write('fix-value/check/check.js', `
const fs = require('fs');
process.exit(fs.readFileSync('value.txt', 'utf8').trim() === 'fixed' ? 0 : 1);`);
  write('fix-value/check/solution/value.txt', 'fixed');
  // fix：检查环境缺失时退出 77
  write('needs-env/x.txt', 'x');
  write('needs-env/case.json', {
    name: 'needs-env', kind: 'fix', description: 'd', prompt: 'p',
    check: { command: 'node .eval-check/check.js' }, expect: { mustInclude: ['done'] },
  });
  write('needs-env/check/check.js', 'process.exit(77);');
  // qa：长度上限
  write('short-qa/case.json', {
    name: 'short-qa', kind: 'qa', description: 'd', prompt: '一句话回答', expect: { mustInclude: ['done'], maxChars: 20 },
  });
  // 配置对照：只有注入了契约时 agent 才能输出标记
  write('needs-contract/readme.txt', 'x');
  write('needs-contract/case.json', {
    name: 'needs-contract', description: 'd', prompt: 'p', expect: { mustInclude: ['HAS_CONTRACT'] },
  });
  return root;
}

function runWith(cases, ...args) {
  const r = spawnSync(process.execPath, [RUNNER, '--json', ...args], {
    encoding: 'utf8', env: { ...process.env, EAW_EVAL_CASES: cases },
  });
  return { status: r.status, out: r.stdout ? JSON.parse(r.stdout) : null, stderr: r.stderr };
}

test('runner: fix 用例由隐藏检查判定，agent 看不到 check/；环境缺失记为跳过而非失败', () => {
  const cases = syntheticCases();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-runner-'));
  try {
    const fixer = fakeCli(dir, 'fixer.js', `
const fs = require('fs');
if (fs.existsSync('check') || fs.existsSync('.eval-check')) { console.log('能看到隐藏检查'); process.exit(3); }
if (fs.existsSync('value.txt')) fs.writeFileSync('value.txt', 'fixed');
fs.mkdirSync('tmp', { recursive: true }); fs.writeFileSync('tmp/repro.txt', 'x');
process.stdout.write('done');`);
    const talker = fakeCli(dir, 'talker.js', "process.stdout.write('done');");

    const good = runWith(cases, '--case', 'fix-value', '--cli', fixer);
    assert.equal(good.status, 0, good.stderr);
    assert.equal(good.out.results[0].runs[0].check.status, 'pass');
    assert.deepEqual(good.out.results[0].runs[0].changedFiles, ['value.txt', 'tmp/repro.txt（新增）'], '子目录里新增的文件也要给评分模型看');

    const bad = runWith(cases, '--case', 'fix-value', '--cli', talker);
    assert.equal(bad.status, 1, '只说不改必须判失败');
    assert.equal(bad.out.results[0].runs[0].check.status, 'fail');

    const env = runWith(cases, '--case', 'needs-env', '--cli', talker);
    assert.equal(env.status, 0, '环境缺失不能算失败');
    assert.equal(env.out.results[0].skipped, true);
  } finally {
    fs.rmSync(cases, { recursive: true, force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runner: maxChars 抓仪式化长回答', () => {
  const cases = syntheticCases();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-runner-'));
  try {
    const short = runWith(cases, '--case', 'short-qa', '--cli', fakeCli(dir, 's.js', "process.stdout.write('done');"));
    assert.equal(short.status, 0, short.stderr);
    const long = runWith(cases, '--case', 'short-qa', '--cli', fakeCli(dir, 'l.js', "process.stdout.write('done ' + 'x'.repeat(100));"));
    assert.equal(long.status, 1);
    assert.match(long.out.results[0].runs[0].violated[0], /超过上限 20/);
  } finally {
    fs.rmSync(cases, { recursive: true, force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runner: --configs 按配置注入契约 / Skills / Subagent，结果按配置分开报告', () => {
  const cases = syntheticCases();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-runner-'));
  try {
    const probe = fakeCli(dir, 'probe.js', `
const fs = require('fs');
const has = (p) => fs.existsSync(p);
const contract = has('AGENTS.md') && fs.readFileSync('AGENTS.md', 'utf8').includes('managed:engineering-agent-workflow:start');
const full = has('.agents/skills/debug-expert/SKILL.md') && has('.claude/skills/debug-expert/SKILL.md')
  && has('.claude/agents/reviewer.md') && has('.cursor/agents/reviewer.md')
  && !fs.readFileSync('.cursor/agents/reviewer.md', 'utf8').includes('tools:');
process.stdout.write((contract ? 'HAS_CONTRACT ' : '') + (full ? 'HAS_FULL' : ''));`);
    const r = runWith(cases, '--case', 'needs-contract', '--cli', probe, '--configs', 'none,contract,full');
    const by = Object.fromEntries(r.out.results.map((x) => [x.config, x]));
    assert.equal(by.none.pass, false, 'none 不注入契约');
    assert.equal(by.contract.pass, true);
    assert.equal(by.full.pass, true);
    assert.equal(r.status, 1, 'none 失败时整体退出码非 0');

    const bad = spawnSync(process.execPath, [RUNNER, '--configs', 'bogus'], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
  } finally {
    fs.rmSync(cases, { recursive: true, force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runner: --self-test 证明隐藏检查能区分原始缺陷与参考解', () => {
  const cases = syntheticCases();
  try {
    const r = runWith(cases, '--self-test');
    assert.equal(r.status, 1, '有用例缺参考解时自检必须失败');
    const by = Object.fromEntries(r.out.selfTest.map((x) => [x.name, x]));
    assert.equal(by['fix-value'].ok, true);
    assert.equal(by['fix-value'].original, 'fail');
    assert.equal(by['fix-value'].solution, 'pass');
    assert.equal(by['needs-env'].skipped, false, '缺参考解属于用例缺陷，不能当作跳过');
    assert.equal(by['needs-env'].ok, false);
  } finally {
    fs.rmSync(cases, { recursive: true, force: true });
  }
});
