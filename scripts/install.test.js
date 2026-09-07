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
