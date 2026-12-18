#!/usr/bin/env node
'use strict';

/** 验证门：改了代码没验证就退回一次；验证过、只改文档、第二次 Stop 都放行 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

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

test('缺会话 ID 或输入非法时放行', () => {
  for (const input of ['{"hook_event_name":"Stop"}', 'not json']) {
    const r = spawnSync(process.execPath, [GATE, '--platform', 'claude'], { input, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  }
});
