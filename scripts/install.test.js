#!/usr/bin/env node
'use strict';

/**
 * 安装器黑盒测试：`node --test scripts/install.test.js`
 *
 * 只测项目级（--project）路径，绝不触碰真实的 ~/.cursor、~/.claude、~/.agents。
 * 覆盖的都是实际踩过或容易踩的边界：内容保留、幂等、跨平台并存、占位符残留、参数校验。
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const INSTALL = path.join(ROOT, 'scripts', 'install.js');

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eaw-install-'));
  return {
    dir,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
    read: (rel) => fs.readFileSync(path.join(dir, rel), 'utf8'),
    exists: (rel) => fs.existsSync(path.join(dir, rel)),
    write: (rel, content) => {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), content);
    },
    countSkills: (rel) => {
      const base = path.join(dir, rel);
      if (!fs.existsSync(base)) return 0;
      let n = 0;
      (function walk(d) {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          if (e.isDirectory()) walk(path.join(d, e.name));
          else if (e.name === 'SKILL.md') n++;
        }
      })(base);
      return n;
    },
  };
}

function install(dir, ...args) {
  return spawnSync(process.execPath, [INSTALL, '--project', dir, ...args], {
    encoding: 'utf8',
    windowsHide: true,
  });
}

function sourceSkillCount() {
  let n = 0;
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (e.name === 'SKILL.md') n++;
    }
  })(path.join(ROOT, 'skills'));
  return n;
}

test('generic: 全部产物落位且数量与源一致', () => {
  const s = sandbox();
  try {
    const r = install(s.dir, '--platform', 'generic');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(s.countSkills('.agents/skills'), sourceSkillCount(), 'Skill 数必须与源一致');
    assert.ok(s.exists('.agents/core/guard/evaluate.js'));
    assert.ok(s.exists('.agents/core/policy/agent-policy.json'));
    assert.ok(s.exists('AGENTS.md'));
    assert.ok(s.exists('.agent-workflow-manifest.json'));
  } finally { s.cleanup(); }
});

test('AGENTS.md: 保留用户内容，只追加受管理块', () => {
  const s = sandbox();
  try {
    s.write('AGENTS.md', '# 我的项目\n\n## Build\n\nbazel build //...\n');
    assert.equal(install(s.dir, '--platform', 'generic').status, 0);

    const text = s.read('AGENTS.md');
    assert.match(text, /bazel build \/\/\.\.\./, '用户写的构建命令不能丢');
    assert.match(text, /managed:engineering-agent-workflow:start/);
    assert.match(text, /managed:engineering-agent-workflow:end/);
  } finally { s.cleanup(); }
});

test('AGENTS.md: 重复安装幂等，受管理块不累积', () => {
  const s = sandbox();
  try {
    install(s.dir, '--platform', 'generic');
    install(s.dir, '--platform', 'generic');
    install(s.dir, '--platform', 'generic');

    const text = s.read('AGENTS.md');
    const starts = (text.match(/managed:engineering-agent-workflow:start/g) || []).length;
    assert.equal(starts, 1, `受管理块出现了 ${starts} 次`);
  } finally { s.cleanup(); }
});

test('cursor: 占位符全部被替换，command 指向项目内路径', () => {
  const s = sandbox();
  try {
    assert.equal(install(s.dir, '--platform', 'cursor').status, 0);

    const hooks = s.read('.cursor/hooks.json');
    assert.doesNotMatch(hooks, /\{\{[A-Z_]+\}\}/, '不得残留未替换的占位符');
    assert.match(hooks, /node \.cursor\/hooks\/guard\.js/);
    assert.match(hooks, /node \.cursor\/core\/hooks\/format-edited\.js/);

    // 项目级 shim 必须能从自身位置找到引擎
    assert.ok(s.exists('.cursor/hooks/guard.js'));
    assert.ok(s.exists('.cursor/core/guard/evaluate.js'));
    assert.equal(JSON.parse(hooks).version, 1);
  } finally { s.cleanup(); }
});

test('cursor: 安装后的 shim 端到端可判定', () => {
  const s = sandbox();
  try {
    install(s.dir, '--platform', 'cursor');
    const shim = path.join(s.dir, '.cursor', 'hooks', 'guard.js');

    const deny = spawnSync(process.execPath, [shim], {
      input: JSON.stringify({ hook_event_name: 'beforeShellExecution', command: 'rm -rf /' }),
      encoding: 'utf8',
    });
    assert.equal(JSON.parse(deny.stdout).permission, 'deny');

    const allow = spawnSync(process.execPath, [shim], {
      input: JSON.stringify({ hook_event_name: 'beforeShellExecution', command: 'make -j8' }),
      encoding: 'utf8',
    });
    assert.equal(JSON.parse(allow.stdout).permission, 'allow');

    // Cursor 不执行 ask：需确认的命令必须落成 deny，而不是原样返回 ask
    const reset = spawnSync(process.execPath, [shim], {
      input: JSON.stringify({ hook_event_name: 'beforeShellExecution', command: 'git reset --hard HEAD~1' }),
      encoding: 'utf8',
    });
    assert.equal(JSON.parse(reset.stdout).permission, 'deny');

    const write = spawnSync(process.execPath, [shim], {
      input: JSON.stringify({ hook_event_name: 'preToolUse', tool_name: 'Write', tool_input: { file_path: '/home/u/.cursor/hooks.json' } }),
      encoding: 'utf8',
    });
    assert.equal(JSON.parse(write.stdout).permission, 'deny');
  } finally { s.cleanup(); }
});

// 实测：Windows 上 Cursor 给 hook stdin 加 UTF-8 BOM，旧 shim 解析失败后一律放行，门禁全程失效
test('shim: 输入带 BOM 照常判定，无法解析时拦截而不是放行', () => {
  const s = sandbox();
  try {
    install(s.dir, '--platform', 'cursor');
    install(s.dir, '--platform', 'codex');
    const cursor = path.join(s.dir, '.cursor', 'hooks', 'guard.js');
    const codex = path.join(s.dir, '.codex', 'hooks', 'guard.js');
    const bom = (obj) => `\uFEFF${JSON.stringify(obj)}`;

    const run = (shim, input, args = []) => spawnSync(process.execPath, [shim, ...args], { input, encoding: 'utf8' });

    const r1 = run(cursor, bom({ hook_event_name: 'beforeShellExecution', command: 'rm -rf /' }));
    assert.equal(JSON.parse(r1.stdout).permission, 'deny', 'BOM 前缀不得导致放行');

    const r2 = run(cursor, '{not json');
    assert.equal(JSON.parse(r2.stdout).permission, 'deny', '解析失败必须拦截');
    assert.equal(JSON.parse(r2.stdout).continue, true, '但不能卡住提示词提交');

    const r3 = run(codex, bom({ tool_name: 'Bash', tool_input: { command: 'rm -rf /' } }), ['--platform', 'codex']);
    assert.equal(r3.status, 2);
    assert.equal(run(codex, '{not json', ['--platform', 'codex']).status, 2);
  } finally { s.cleanup(); }
});

// 实测：中文 Windows 上 Cursor 把 hook stdin 按 GBK 误解码，含中文的编辑/命令 JSON 损坏，旧 shim 一律拦截
test('cursor shim: GBK 损坏的输入按抢救字段判定，不误拦也不漏拦', () => {
  const s = sandbox();
  try {
    install(s.dir, '--platform', 'cursor');
    const shim = path.join(s.dir, '.cursor', 'hooks', 'guard.js');
    const mangle = (obj) => `\uFEFF${new TextDecoder('gbk').decode(Buffer.from(JSON.stringify(obj), 'utf8'))}`;
    const run = (input) => JSON.parse(spawnSync(process.execPath, [shim], { input, encoding: 'utf8' }).stdout);
    const cn = '\u5b58\u5728\n\u5728"x"';
    const write = (file_path) => mangle({ tool_input: { file_path, content: cn }, hook_event_name: 'preToolUse', tool_name: 'Write' });

    assert.throws(() => JSON.parse(write('/repo/a.md').slice(1)), '前置条件：样本必须是损坏的');
    assert.equal(run(write('/repo/docs/a.md')).permission, 'allow', '普通文件的中文编辑不能被误拦');
    assert.equal(run(write('/home/u/.cursor/hooks.json')).permission, 'deny');

    const shell = mangle({ command: `echo "${cn}" && rm -rf /`, hook_event_name: 'beforeShellExecution' });
    assert.throws(() => JSON.parse(shell.slice(1)));
    assert.equal(run(shell).permission, 'deny', '字符串提前闭合不能藏住 rm -rf /');

    const read = mangle({ content: cn, file_path: '/repo/src/a.c', hook_event_name: 'beforeReadFile' });
    assert.equal(run(read).permission, 'allow');

    const forged = '{"tool_input":{"content":"x "hook_event_name":"beforeSubmitPrompt"","file_path":"/repo/a"},'
      + '"hook_event_name":"preToolUse","tool_name":"Write"';
    assert.equal(run(forged).permission, 'deny', '事件名有歧义必须拦截');
  } finally { s.cleanup(); }
});

test('cursor: sandbox.json 由策略渲染，合并时保留用户已有的键', () => {
  const s = sandbox();
  try {
    s.write('.cursor/sandbox.json', JSON.stringify({ additionalReadonlyPaths: ['/opt/sdk'], networkPolicy: { allow: ['mirror.local'] } }));
    assert.equal(install(s.dir, '--platform', 'cursor').status, 0);

    const cfg = JSON.parse(s.read('.cursor/sandbox.json'));
    assert.equal(cfg.type, 'workspace_readwrite');
    assert.equal(cfg.networkPolicy.default, 'deny', '网络默认拒绝');
    assert.ok(cfg.networkPolicy.allow.includes('pypi.org'), '应合入策略里的白名单域名');
    assert.ok(cfg.networkPolicy.allow.includes('mirror.local'), '用户已有的域名不能丢');
    assert.deepEqual(cfg.additionalReadonlyPaths, ['/opt/sdk'], '用户已有的键不能丢');
  } finally { s.cleanup(); }
});

test('codex: hooks.json 与 shim 落位，shim 端到端可判定', () => {
  const s = sandbox();
  try {
    assert.equal(install(s.dir, '--platform', 'codex').status, 0);
    const hooks = JSON.parse(s.read('.codex/hooks.json'));
    assert.match(hooks.hooks.PreToolUse[0].hooks[0].command, /\.codex\/hooks\/guard\.js" --platform codex$/);

    const shim = path.join(s.dir, '.codex', 'hooks', 'guard.js');
    const run = (payload) => spawnSync(process.execPath, [shim, '--platform', 'codex'], {
      input: JSON.stringify({ hook_event_name: 'PreToolUse', ...payload }),
      encoding: 'utf8',
    });

    assert.equal(run({ tool_name: 'Bash', tool_input: { command: 'rm -rf /' } }).status, 2);
    assert.equal(run({ tool_name: 'Bash', tool_input: { command: 'git reset --hard' } }).status, 2,
      'Codex 不支持 ask，需确认的 shell 命令必须拒绝');

    const ok = run({ tool_name: 'Bash', tool_input: { command: 'make -j8' } });
    assert.equal(ok.status, 0);
    assert.equal(ok.stdout, '', '放行时不输出，交回平台默认审批');

    const patch = '*** Begin Patch\n*** Update File: .codex/hooks.json\n@@\n-a\n+b\n*** End Patch';
    assert.equal(run({ tool_name: 'apply_patch', tool_input: { command: patch } }).status, 2, '补丁不得改写门禁配置');

    const mcp = run({ tool_name: 'mcp__github__merge_pull_request', tool_input: {} });
    assert.equal(mcp.status, 0);
    assert.equal(mcp.stdout, '', 'MCP 的 ask 交给 Codex 原生审批');
  } finally { s.cleanup(); }
});

test('claude: shim 放行时不输出，确认与拒绝照常', () => {
  const s = sandbox();
  try {
    install(s.dir, '--platform', 'claude');
    const shim = path.join(s.dir, '.claude', 'hooks', 'guard.js');
    const run = (payload) => spawnSync(process.execPath, [shim], {
      input: JSON.stringify({ hook_event_name: 'PreToolUse', ...payload }),
      encoding: 'utf8',
    });

    const ok = run({ tool_name: 'Bash', tool_input: { command: 'make -j8' } });
    assert.equal(ok.stdout, '', '返回 allow 会跳过 Claude Code 的权限提示，等于替用户批准');

    const ask = run({ tool_name: 'Bash', tool_input: { command: 'git reset --hard' } });
    assert.equal(JSON.parse(ask.stdout).hookSpecificOutput.permissionDecision, 'ask');

    assert.equal(run({ tool_name: 'Write', tool_input: { file_path: '/home/u/.ssh/config' } }).status, 2);
  } finally { s.cleanup(); }
});

test('claude: settings.json 合并保留原有键，CLAUDE.md 插入导入行', () => {
  const s = sandbox();
  try {
    s.write('.claude/settings.json', JSON.stringify({ model: 'opus', permissions: { allow: ['Bash(make:*)'] } }));
    s.write('CLAUDE.md', '# 原有记忆\n\n项目特有约定。\n');

    assert.equal(install(s.dir, '--platform', 'claude').status, 0);

    const settings = JSON.parse(s.read('.claude/settings.json'));
    assert.equal(settings.model, 'opus', '原有键必须保留');
    assert.ok(settings.permissions.allow.includes('Bash(make:*)'), '原有 allow 规则必须保留');
    assert.ok(settings.permissions.deny.length > 0, '应合入 deny 规则');
    assert.ok(settings.hooks.PreToolUse.length > 0);

    const claudeMd = s.read('CLAUDE.md');
    assert.match(claudeMd.split(/\r?\n/)[0], /^@AGENTS\.md$/, '首行必须是 @AGENTS.md 导入');
    assert.match(claudeMd, /原有记忆/, '原有内容不能丢');

    // Claude 用扁平目录，不保留分类层级
    assert.ok(s.exists('.claude/skills/cpp-code-review/SKILL.md'));
    assert.equal(s.countSkills('.claude/skills'), sourceSkillCount());
  } finally { s.cleanup(); }
});

test('claude: 已有 @AGENTS.md 时不重复插入', () => {
  const s = sandbox();
  try {
    s.write('CLAUDE.md', '@AGENTS.md\n\n# 已导入\n');
    install(s.dir, '--platform', 'claude');
    const imports = (s.read('CLAUDE.md').match(/@AGENTS\.md/g) || []).length;
    assert.equal(imports, 1);
  } finally { s.cleanup(); }
});

test('manifest: 平台分区，--prune 不跨平台删文件', () => {
  const s = sandbox();
  try {
    install(s.dir, '--platform', 'cursor');
    install(s.dir, '--platform', 'claude', '--prune');

    const manifest = JSON.parse(s.read('.agent-workflow-manifest.json'));
    assert.ok(manifest.platforms.cursor, 'cursor 分区应保留');
    assert.ok(manifest.platforms.claude, 'claude 分区应写入');

    // claude 带 --prune 不得删掉 cursor 的产物
    assert.ok(s.exists('.cursor/hooks/guard.js'), 'cursor hook 被跨平台 prune 删除了');
    assert.ok(s.exists('.cursor/hooks.json'));
  } finally { s.cleanup(); }
});

test('dry-run 不产生任何文件', () => {
  const s = sandbox();
  try {
    const r = install(s.dir, '--platform', 'generic', '--dry-run');
    assert.equal(r.status, 0);
    assert.equal(s.exists('.agents/skills'), false);
    assert.equal(s.exists('AGENTS.md'), false);
    assert.equal(s.exists('.agent-workflow-manifest.json'), false);
  } finally { s.cleanup(); }
});

test('参数校验：平台缺失或不支持时非零退出', () => {
  const s = sandbox();
  try {
    assert.notEqual(install(s.dir, '--platform', 'emacs').status, 0, '不支持的平台应报错');
    assert.notEqual(spawnSync(process.execPath, [INSTALL], { encoding: 'utf8' }).status, 0, '缺 --platform 应报错');
    assert.notEqual(
      spawnSync(process.execPath, [INSTALL, '--platform', 'codex'], { encoding: 'utf8' }).status,
      0,
      'codex 缺 --project 应报错'
    );
    assert.notEqual(
      install(path.join(s.dir, 'not-exist'), '--platform', 'generic').status,
      0,
      '目标目录不存在应报错'
    );
  } finally { s.cleanup(); }
});

test('--migrate 在项目级安装时不误删用户目录内容', () => {
  const s = sandbox();
  try {
    const home = path.join(os.homedir(), '.cursor');
    const before = fs.existsSync(home) ? fs.readdirSync(home).length : -1;

    const r = install(s.dir, '--platform', 'cursor', '--migrate');
    assert.equal(r.status, 0);

    const after = fs.existsSync(home) ? fs.readdirSync(home).length : -1;
    assert.equal(after, before, '项目级 --migrate 不得改动用户级目录');
  } finally { s.cleanup(); }
});
