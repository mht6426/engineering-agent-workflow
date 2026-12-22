#!/usr/bin/env node
'use strict';

/** 验证门：改了代码没验证就退回一次；验证过、只改文档、第二次 Stop 都放行 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { scratchDir, isVerify, declaredCommands, CODE_FILE } = require('./verify-gate.js');

const GATE = path.join(__dirname, 'verify-gate.js');

function session(platform) {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-gate-'));
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-gate-repo-'));
  fs.mkdirSync(path.join(repo, '.git'));
  const id = platform === 'cursor' ? { conversation_id: 'c1', workspace_roots: [repo] } : { session_id: 's1', cwd: repo };
  const send = (payload) => {
    const r = spawnSync(process.execPath, [GATE, '--platform', platform], {
      input: JSON.stringify({ ...id, ...payload }),
      encoding: 'utf8',
      env: { ...process.env, EAW_STATE_DIR: stateDir },
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout) : null;
  };
  const cleanup = () => [stateDir, repo].forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
  return { repo, send, cleanup };
}

test('claude: 改了代码未验证时 Stop 被退回，第二次 Stop 放行', () => {
  const s = session('claude');
  try {
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: 'src/conn.c' } });
    const first = s.send({ hook_event_name: 'Stop', stop_hook_active: false });
    assert.equal(first.decision, 'block');
    assert.match(first.reason, /conn\.c/);
    assert.equal(s.send({ hook_event_name: 'Stop', stop_hook_active: true }), null, '无法运行测试时说明原因即可，不能卡死');
  } finally { s.cleanup(); }
});

test('claude: 编辑后运行过测试则放行；之后再改又要验证', () => {
  const s = session('claude');
  try {
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: 'a.py' } });
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'python -m pytest -x tests/' } });
    assert.equal(s.send({ hook_event_name: 'Stop' }), null);

    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: 'a.py' } });
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'git diff' } });
    assert.equal(s.send({ hook_event_name: 'Stop' }).decision, 'block', 'git diff 不算验证');
  } finally { s.cleanup(); }
});

test('只改文档不触发；AGENTS.md 声明的命令算验证且出现在提示里', () => {
  const s = session('claude');
  try {
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: 'README.md' } });
    assert.equal(s.send({ hook_event_name: 'Stop' }), null);

    fs.writeFileSync(path.join(s.repo, 'AGENTS.md'), '# x\n\n## Test\n\n```bash\n# 依据\n./run_tests.sh --fast\n```\n');
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: 'src/x.cpp' } });
    assert.match(s.send({ hook_event_name: 'Stop' }).reason, /run_tests\.sh --fast/);
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: 'src/x.cpp' } });
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: './run_tests.sh --fast' } });
    assert.equal(s.send({ hook_event_name: 'Stop' }), null);
  } finally { s.cleanup(); }
});

test('其它语言的改动同样要求验证，并认得各自的构建 / 测试命令', () => {
  for (const f of ['a.ts', 'a.mjs', 'a.go', 'a.rs', 'A.java']) assert.ok(CODE_FILE.test(f), f);
  for (const f of ['a.json', 'a.md', 'a.html']) assert.ok(!CODE_FILE.test(f), f);
  for (const c of ['npm test', 'pnpm run build', 'node --test x.test.js', 'npx tsc --noEmit', 'go test ./...', 'cargo clippy', './gradlew test', 'mvn -q verify', 'dotnet test']) {
    assert.ok(isVerify(c, []), c);
  }
  for (const c of ['npm install', 'node app.js', 'go mod tidy', 'cargo add x', 'git diff']) assert.ok(!isVerify(c, []), c);
});

test('声明的命令：标题含 build / test 即可识别，去掉行尾注释', () => {
  const s = session('claude');
  try {
    fs.writeFileSync(path.join(s.repo, 'AGENTS.md'), '## 本仓库的 build / test\n\n```bash\nnpm test # 单测\n# 整行注释\nnode scripts/validate.js   # 结构\n```\n');
    assert.deepEqual(declaredCommands(s.repo), ['npm test', 'node scripts/validate.js']);
  } finally { s.cleanup(); }
});

test('cursor: 用 followup_message 退回，loop_count > 0 放行，其它事件输出 {}', () => {
  const s = session('cursor');
  try {
    assert.deepEqual(s.send({ hook_event_name: 'afterFileEdit', file_path: 'src/a.c' }), {});
    assert.match(s.send({ hook_event_name: 'stop', status: 'completed', loop_count: 0 }).followup_message, /a\.c/);
    assert.deepEqual(s.send({ hook_event_name: 'stop', status: 'completed', loop_count: 1 }), {});

    s.send({ hook_event_name: 'afterFileEdit', file_path: 'src/a.c' });
    s.send({ hook_event_name: 'afterShellExecution', command: 'cmake --build build -j' });
    assert.deepEqual(s.send({ hook_event_name: 'stop', status: 'completed', loop_count: 0 }), {});
  } finally { s.cleanup(); }
});

test('codex: apply_patch 的目标文件计入，Stop 按 decision 协议退回', () => {
  const s = session('codex');
  try {
    const patch = '*** Begin Patch\n*** Update File: src/io.h\n@@\n-a\n+b\n*** End Patch';
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'apply_patch', tool_input: { command: patch } });
    assert.equal(s.send({ hook_event_name: 'Stop', stop_hook_active: false }).decision, 'block');
  } finally { s.cleanup(); }
});

test('带退出码时失败的验证不算数，退回原因指出失败的命令；之后通过则放行', () => {
  const s = session('claude');
  try {
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: 'src/conn.c' } });
    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'make test' }, tool_response: { exit_code: 2 } });
    const first = s.send({ hook_event_name: 'Stop', stop_hook_active: false });
    assert.equal(first.decision, 'block');
    assert.match(first.reason, /make test.*失败（退出码 2）/);

    s.send({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'make test' }, tool_response: { exit_code: 0 } });
    assert.equal(s.send({ hook_event_name: 'Stop' }), null);
  } finally { s.cleanup(); }
});

const hasGit = spawnSync('git', ['--version'], { stdio: 'ignore' }).status === 0;

function gitSession(platform) {
  const s = session(platform);
  fs.rmSync(path.join(s.repo, '.git'), { recursive: true, force: true });
  assert.equal(spawnSync('git', ['init', '-q', s.repo]).status, 0);
  const write = (rel, text = 'x\n') => {
    fs.mkdirSync(path.dirname(path.join(s.repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(s.repo, rel), text);
  };
  return { ...s, write };
}

test('工作区卫生: 只追问本轮新增、未被忽略的未跟踪文件；只提醒一次，不删除', { skip: !hasGit && '未找到 git' }, () => {
  const s = gitSession('claude');
  try {
    s.write('.gitignore', 'build/\n');
    s.write('notes.txt');
    assert.equal(s.send({ hook_event_name: 'UserPromptSubmit', prompt: 'fix it' }), null);

    s.write('repro_tmp.py');
    s.write('build/out.log');
    const first = s.send({ hook_event_name: 'Stop', stop_hook_active: false });
    assert.equal(first.decision, 'block');
    assert.match(first.reason, /新增了 1 个未被 git 跟踪的文件：repro_tmp\.py/);
    assert.doesNotMatch(first.reason, /notes\.txt|out\.log/, '提交前已有的、被忽略的文件不该追问');
    assert.equal(s.send({ hook_event_name: 'Stop', stop_hook_active: true }), null, '说明保留原因后必须放行');
    assert.ok(fs.existsSync(path.join(s.repo, 'repro_tmp.py')), '只提醒，不能自动删除');
  } finally { s.cleanup(); }
});

test('工作区卫生: 中间文件已清理则放行；与未验证提醒合并为一次退回', { skip: !hasGit && '未找到 git' }, () => {
  const s = gitSession('cursor');
  try {
    assert.deepEqual(s.send({ hook_event_name: 'beforeSubmitPrompt', prompt: 'fix it' }), { continue: true });
    s.write('scratch.txt');
    fs.rmSync(path.join(s.repo, 'scratch.txt'));
    assert.deepEqual(s.send({ hook_event_name: 'stop', status: 'completed', loop_count: 0 }), {});

    s.send({ hook_event_name: 'beforeSubmitPrompt', prompt: 'again' });
    s.send({ hook_event_name: 'afterFileEdit', file_path: 'src/a.c' });
    s.write('debug.log');
    const msg = s.send({ hook_event_name: 'stop', status: 'completed', loop_count: 0 }).followup_message;
    assert.match(msg, /a\.c[\s\S]*没有运行构建或测试/);
    assert.match(msg, /debug\.log/);
  } finally { s.cleanup(); }
});

test('工作区卫生: 被忽略的日志也追问，整个被忽略的目录不查', { skip: !hasGit && '未找到 git' }, () => {
  const s = gitSession('claude');
  try {
    s.write('.gitignore', '*.log\n*.o\nbuild/\n');
    s.write('old.log');
    s.send({ hook_event_name: 'UserPromptSubmit', prompt: 'x' });
    s.write('src/run.log');
    s.write('src/a.o');
    s.write('build/test.log');
    const { reason } = s.send({ hook_event_name: 'Stop' });
    assert.match(reason, /新增了 1 个未被 git 跟踪的文件：src\/run\.log/);
    assert.doesNotMatch(reason, /old\.log|a\.o|build/, '已有日志、普通构建产物、被忽略的目录不该追问');
  } finally { s.cleanup(); }
});

test('工作区卫生: AGENTS.md 声明的 Scratch 目录不追问，提示里给出该目录', { skip: !hasGit && '未找到 git' }, () => {
  const s = gitSession('claude');
  try {
    s.write('AGENTS.md', '# x\n\nScratch: `.scratch`\n');
    s.send({ hook_event_name: 'UserPromptSubmit', prompt: 'x' });
    s.write('.scratch/repro.py');
    s.write('.scratch/run.log');
    assert.equal(s.send({ hook_event_name: 'Stop' }), null);

    s.send({ hook_event_name: 'UserPromptSubmit', prompt: 'y' });
    s.write('.scratch-other/repro.py');
    const { reason } = s.send({ hook_event_name: 'Stop' });
    assert.match(reason, /\.scratch-other\/repro\.py/, '只是前缀相同的目录不算');
    assert.ok(reason.includes(path.join(s.repo, '.scratch')));
  } finally { s.cleanup(); }
});

test('scratchDir: 注释与契约块里的示例不算声明；支持 ~/、相对与绝对路径', () => {
  const s = session('claude');
  const parse = (text) => {
    fs.writeFileSync(path.join(s.repo, 'AGENTS.md'), text);
    return scratchDir(s.repo);
  };
  try {
    assert.equal(scratchDir(s.repo), null, '没有 AGENTS.md');
    assert.equal(parse('<!-- 示例\n     Scratch: /a\n-->\n<!-- managed:x:start -->\nScratch: /b\n<!-- managed:x:end -->\n'), null);
    assert.equal(parse('Scratch:\n\n## 下一段\n'), null, '空值不能吃到下一行');
    assert.equal(parse('- Scratch: ~/tmp/p\r\n'), path.join(os.homedir(), 'tmp', 'p'));
    assert.equal(parse('Scratch: my dir\n'), path.join(s.repo, 'my dir'));
    const abs = path.join(os.tmpdir(), 'abs');
    assert.equal(parse(`Scratch: ${abs}\n`), abs);
  } finally { s.cleanup(); }
});

test('工作区卫生: 不是 git 仓库时跳过检查', () => {
  const s = session('claude');
  try {
    s.send({ hook_event_name: 'UserPromptSubmit', prompt: 'x' });
    fs.writeFileSync(path.join(s.repo, 'tmp.txt'), 'x');
    assert.equal(s.send({ hook_event_name: 'Stop' }), null);
  } finally { s.cleanup(); }
});

test('缺会话 ID 或输入非法时放行', () => {
  for (const input of ['{"hook_event_name":"Stop"}', 'not json']) {
    const r = spawnSync(process.execPath, [GATE, '--platform', 'claude'], { input, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  }
});
