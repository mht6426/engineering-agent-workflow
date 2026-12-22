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

/** 用户级安装：把 homedir 指到沙箱，绝不动真实的 ~/.cursor、~/.claude、~/.dsh */
function installUser(home, ...args) {
  return spawnSync(process.execPath, [INSTALL, ...args], {
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, USERPROFILE: home, HOME: home },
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

test('--prune: 已是最新而跳过写盘的 AGENTS.md 不算遗留', () => {
  const s = sandbox();
  try {
    assert.equal(install(s.dir, '--platform', 'generic').status, 0);
    assert.equal(install(s.dir, '--platform', 'generic', '--prune').status, 0);
    assert.ok(s.exists('AGENTS.md'), '第二次安装跳过写盘后，--prune 把没改动的契约当遗留删了');
    assert.ok(s.exists('.agents/core/guard/evaluate.js'));
  } finally { s.cleanup(); }
});

test('--prune: 已导入 @AGENTS.md 的 CLAUDE.md 不算遗留', () => {
  const s = sandbox();
  try {
    s.write('CLAUDE.md', '@AGENTS.md\n\n# 已导入\n');
    assert.equal(install(s.dir, '--platform', 'claude').status, 0);
    assert.equal(install(s.dir, '--platform', 'claude', '--prune').status, 0);
    assert.ok(s.exists('CLAUDE.md'), 'CLAUDE.md 被 prune 删了');
    assert.ok(s.exists('.claude/hooks/guard.js'));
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

test('Scratch: 仓库外目录加入 Cursor 沙箱白名单；仓库内不加；过宽或敏感的路径拒绝', () => {
  const s = sandbox();
  const outside = path.join(path.parse(os.homedir()).root, 'eaw-scratch-test', 'proj');
  const run = (value) => {
    fs.rmSync(path.join(s.dir, '.cursor'), { recursive: true, force: true });
    s.write('AGENTS.md', `# p\n\nScratch: ${value}\n`);
    const r = install(s.dir, '--platform', 'cursor');
    assert.equal(r.status, 0, r.stderr);
    return { out: r.stdout, paths: JSON.parse(s.read('.cursor/sandbox.json')).additionalReadwritePaths };
  };
  try {
    assert.deepEqual(run(outside).paths, [outside]);
    assert.ok(!fs.existsSync(outside), '安装器不替用户建目录');
    assert.equal(run('.scratch').paths, undefined);
    for (const bad of [path.parse(os.homedir()).root, '~', '~/.ssh']) {
      const r = run(bad);
      assert.match(r.out, /范围过大或属于受保护位置/, bad);
      assert.equal(r.paths, undefined, bad);
    }

    s.write('AGENTS.md', `Scratch: ${outside}\n`);
    assert.match(install(s.dir, '--platform', 'codex').stdout, /writable_roots/);
    assert.match(install(s.dir, '--platform', 'claude').stdout, /allowWrite/);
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

/** 每个 SKILL.md 都必须恰好在 <root>/<name>/SKILL.md：DSH 与 Claude Code 只发现一层 */
function nestedSkills(root) {
  const out = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'SKILL.md' && path.relative(root, p).split(path.sep).length !== 2) out.push(path.relative(root, p));
    }
  })(root);
  return out;
}

test('所有平台：Skills 一律扁平落位，reference/ 与 scripts/ 随行', () => {
  const s = sandbox();
  try {
    for (const p of ['cursor', 'claude', 'codex', 'dsh', 'generic']) {
      const r = install(s.dir, '--platform', p);
      assert.equal(r.status, 0, `${p}: ${r.stderr}`);
    }
    for (const root of ['.agents/skills', '.claude/skills']) {
      assert.deepEqual(nestedSkills(path.join(s.dir, root)), [], `${root} 出现嵌套布局`);
      assert.equal(s.countSkills(root), sourceSkillCount(), `${root} 的 Skill 数必须与源一致`);
      assert.ok(s.exists(`${root}/cpp-code-review/reference/checklist.md`), 'reference/ 必须随行');
      assert.ok(s.exists(`${root}/debug-expert/scripts/core-triage.sh`), 'scripts/ 必须随行');
    }
  } finally { s.cleanup(); }
});

test('--prune: 清掉 V4 嵌套布局的遗留文件，并删除因此变空的分类目录', () => {
  const s = sandbox();
  try {
    s.write('.agents/skills/review/cpp-code-review/SKILL.md', 'old');
    s.write('.agents/skills/review/keep-me.txt', 'user file');
    s.write('.agents/skills/debug/debug-expert/SKILL.md', 'old');
    s.write('.agent-workflow-manifest.json', JSON.stringify({
      version: 4,
      platforms: { generic: { files: ['.agents/skills/review/cpp-code-review/SKILL.md', '.agents/skills/debug/debug-expert/SKILL.md'] } },
    }));

    assert.equal(install(s.dir, '--platform', 'generic', '--prune').status, 0);
    assert.equal(s.exists('.agents/skills/review/cpp-code-review'), false, '遗留文件与其空目录应被清理');
    assert.equal(s.exists('.agents/skills/debug'), false, '整个变空的分类目录应被清理');
    assert.ok(s.exists('.agents/skills/review/keep-me.txt'), '非 manifest 记录的文件不得删除，所在目录也不得删除');
    assert.ok(s.exists('.agents/skills/cpp-code-review/SKILL.md'));
  } finally { s.cleanup(); }
});

test('dsh: 项目级与 Cursor / Codex 共用 .agents/skills，技能一层可被发现', () => {
  const s = sandbox();
  try {
    const r = install(s.dir, '--platform', 'dsh');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(s.countSkills('.agents/skills'), sourceSkillCount(), 'Skill 数必须与源一致');

    // DSH 只发现 <root>/<name>/SKILL.md；出现更深的层级等于装了也看不见
    assert.deepEqual(nestedSkills(path.join(s.dir, '.agents', 'skills')), [], '技能必须是 <root>/<name>/SKILL.md 一层布局');
    assert.equal(s.exists('.dsh/skills'), false, '不再单独落一份 .dsh/skills');
    assert.match(s.read('AGENTS.md'), /managed:engineering-agent-workflow:start/, '项目级契约是仓库根的 AGENTS.md');
    assert.ok(JSON.parse(s.read('.agent-workflow-manifest.json')).platforms.dsh, 'manifest 应有 dsh 分区');
  } finally { s.cleanup(); }
});

test('dsh: 用户级契约不含任何仓库的 build/test 占位', () => {
  const s = sandbox();
  const home = path.join(s.dir, 'home');
  fs.mkdirSync(home, { recursive: true });
  try {
    const r = installUser(home, '--platform', 'dsh', '--target', 'user');
    assert.equal(r.status, 0, r.stderr);

    assert.ok(fs.existsSync(path.join(home, '.agents', 'skills', 'cpp-code-review', 'SKILL.md')));
    const contract = fs.readFileSync(path.join(home, '.dsh', 'AGENTS.md'), 'utf8');
    assert.match(contract, /managed:engineering-agent-workflow:start/);
    assert.doesNotMatch(contract, /TODO: 换成真实命令/, '用户级链对所有会话生效，不能混入某个仓库的构建命令');
    assert.ok(fs.existsSync(path.join(home, '.agent-workflow-manifest.json')), '用户级 manifest 在 homedir');

    // 回归：第二次 --prune 会按 manifest 判残留，没改动的契约不能被当成遗留删掉
    assert.equal(installUser(home, '--platform', 'dsh', '--target', 'user', '--prune').status, 0);
    assert.ok(fs.existsSync(path.join(home, '.dsh', 'AGENTS.md')), '未改动的用户级契约被 --prune 删除了');
  } finally { s.cleanup(); }
});

test('dsh: 重复安装幂等，技能不重复也不丢', () => {
  const s = sandbox();
  try {
    for (let i = 0; i < 3; i++) assert.equal(install(s.dir, '--platform', 'dsh').status, 0);
    assert.equal(s.countSkills('.agents/skills'), sourceSkillCount());
    const text = s.read('AGENTS.md');
    assert.equal((text.match(/managed:engineering-agent-workflow:start/g) || []).length, 1);
  } finally { s.cleanup(); }
});

test('dsh: 与 cursor 并存时 --prune 不跨平台删文件', () => {
  const s = sandbox();
  try {
    assert.equal(install(s.dir, '--platform', 'cursor').status, 0);
    assert.equal(install(s.dir, '--platform', 'dsh', '--prune').status, 0);

    assert.ok(s.exists('.cursor/hooks/guard.js'), 'cursor 产物被跨平台 prune 删除了');
    assert.ok(s.exists('.agents/skills/cpp-code-review/SKILL.md'), '共用的 Skills 不能被另一个平台 prune 掉');
    const manifest = JSON.parse(s.read('.agent-workflow-manifest.json'));
    assert.ok(manifest.platforms.cursor && manifest.platforms.dsh, '两个分区都要在');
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

test('claude: 带 BOM 的 settings.json 仍能合并', () => {
  const s = sandbox();
  try {
    s.write('.claude/settings.json', `\uFEFF${JSON.stringify({ model: 'opus' })}`);
    assert.equal(install(s.dir, '--platform', 'claude').status, 0);
    const settings = JSON.parse(s.read('.claude/settings.json'));
    assert.equal(settings.model, 'opus');
    assert.ok(settings.hooks.Stop, '验证门应写入');
  } finally { s.cleanup(); }
});

test('claude: permissions 由策略渲染，不误伤只读命令，不加宽泛的 ask', () => {
  const s = sandbox();
  try {
    assert.equal(install(s.dir, '--platform', 'claude').status, 0);
    const { deny, ask } = JSON.parse(s.read('.claude/settings.json')).permissions;
    const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'core', 'policy', 'agent-policy.json'), 'utf8'));

    assert.ok(deny.includes('Read(**/.env)'), '.env 本身要渲染');
    assert.ok(!deny.includes('Read(**/.env.*)'), 'Claude deny 优先于 allow，.env.* 会连带拦住 .env.example，交给 hook 判定');
    for (const g of policy.fileWrite.deny) assert.ok(deny.includes(`Edit(${g})`), `fileWrite ${g} 未渲染`);
    assert.ok(deny.includes('Read(~/**/.ssh/**)'), '家目录下的凭据也要覆盖');
    assert.ok(deny.includes('Bash(mkfs:*)'), 'native.claude 应渲染进 deny');
    assert.ok(!deny.some((d) => /git config/.test(d)), '前缀规则会把 git config --global --get 也拦掉');
    assert.equal(ask, undefined, 'ask 交给 hook 按策略精确判定');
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
      spawnSync(process.execPath, [INSTALL, '--platform', 'generic'], { encoding: 'utf8' }).status,
      0,
      'generic 缺 --project 应报错'
    );
    assert.notEqual(install(s.dir, '--platform', 'generic', '--target', 'user').status, 0, '--target 与 --project 互斥');
    assert.notEqual(installUser(s.dir, '--platform', 'cursor', '--target', 'project').status, 0, '--target 只接受 user');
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

const repoBlock = () => require('./lib/render').managedBlock();

test('新建 AGENTS.md：按构建文件填入命令，探测不到时保留 TODO', () => {
  const cases = [
    [{ 'CMakeLists.txt': 'project(x)\n' }, /## 技术栈\s+- C\/C\+\+（CMake）[\s\S]*CMAKE_EXPORT_COMPILE_COMMANDS=ON[\s\S]*ctest --test-dir build --output-on-failure/],
    [{ Makefile: 'all:\n\ncheck:\n\t./t\n' }, /make check/],
    [{ 'pyproject.toml': '[tool.ruff]\n' }, /python -m pytest -x[\s\S]*ruff check \./],
    [{}, /# TODO: 换成真实的测试命令/],
  ];
  for (const [files, expected] of cases) {
    const s = sandbox();
    try {
      for (const [name, content] of Object.entries(files)) s.write(name, content);
      assert.equal(install(s.dir, '--platform', 'generic').status, 0);
      const text = s.read('AGENTS.md');
      assert.match(text, expected);
      assert.doesNotMatch(text, /\{\{\w+\}\}/, '占位符残留');
    } finally { s.cleanup(); }
  }
});

test('subagent: cursor / claude 项目级落位，cursor 版本去掉它不认识的 tools 字段', () => {
  const src = fs.readdirSync(path.join(ROOT, 'subagents')).filter((f) => f.endsWith('.md'));
  assert.ok(src.length >= 2);
  for (const [platform, dir, keepsTools] of [['cursor', '.cursor/agents', false], ['claude', '.claude/agents', true]]) {
    const s = sandbox();
    try {
      const r = install(s.dir, '--platform', platform);
      assert.equal(r.status, 0, r.stderr);
      for (const f of src) {
        const text = s.read(`${dir}/${f}`);
        assert.match(text, /^---\n(?:[\s\S]*?\n)?name: [\w-]+\n[\s\S]*?description: /);
        assert.equal(/\ntools:/.test(text), keepsTools, `${platform}/${f} 的 tools 字段`);
        // reviewer 只读；verifier 要构建，不能只读。readonly 只有 Cursor 认
        assert.equal(/\nreadonly: true\n/.test(text), platform === 'cursor' && f === 'reviewer.md', `${platform}/${f} 的 readonly 字段`);
      }
    } finally { s.cleanup(); }
  }
  const s = sandbox();
  try {
    assert.equal(install(s.dir, '--platform', 'generic').status, 0);
    assert.equal(s.exists('.cursor/agents') || s.exists('.claude/agents'), false, '没有 Subagent 机制的平台不落位');
  } finally { s.cleanup(); }
});

test('已有 AGENTS.md 不被探测结果改写', () => {
  const s = sandbox();
  try {
    s.write('CMakeLists.txt', 'project(x)\n');
    s.write('AGENTS.md', '# 我的仓库\n\n## Test\n\n```bash\n./my-test\n```\n');
    assert.equal(install(s.dir, '--platform', 'generic').status, 0);
    assert.doesNotMatch(s.read('AGENTS.md'), /ctest/);
  } finally { s.cleanup(); }
});

test('claude: 升级时替换本工具的旧 hook 条目，不重复执行，保留用户自己的 hook', () => {
  const s = sandbox();
  try {
    s.write('.claude/settings.json', JSON.stringify({
      hooks: {
        PostToolUse: [
          { matcher: 'Edit|Write|MultiEdit', hooks: [{ type: 'command', command: 'node .claude/core/hooks/format-edited.js' }] },
          { matcher: 'Bash', hooks: [{ type: 'command', command: 'node .claude/my-own.js' }] },
        ],
      },
    }));
    assert.equal(install(s.dir, '--platform', 'claude').status, 0);
    const post = JSON.parse(s.read('.claude/settings.json')).hooks.PostToolUse;
    const commands = post.flatMap((e) => e.hooks.map((h) => h.command));
    assert.equal(commands.filter((c) => c.includes('format-edited.js')).length, 1, '格式化 hook 重复');
    assert.ok(commands.includes('node .claude/my-own.js'), '用户自己的 hook 被删了');
    assert.ok(commands.some((c) => c.includes('verify-gate.js')));
  } finally { s.cleanup(); }
});

test('契约单一来源：项目级 AGENTS.md 的受管理块与仓库 AGENTS.md 一致', () => {
  const s = sandbox();
  try {
    assert.equal(install(s.dir, '--platform', 'generic').status, 0);
    assert.ok(s.read('AGENTS.md').includes(repoBlock()), '分发的不是仓库 AGENTS.md 的正文');
  } finally { s.cleanup(); }
});

test('cursor 用户级：契约以规则落位，正文来自仓库且无占位符残留', () => {
  const s = sandbox();
  try {
    assert.equal(installUser(s.dir, '--platform', 'cursor', '--target', 'user').status, 0);
    const rule = s.read('.cursor/rules/engineering.mdc');
    assert.match(rule, /^---[\s\S]*alwaysApply: true/);
    assert.ok(rule.includes(repoBlock()));
    assert.doesNotMatch(rule, /\{\{\w+\}\}/);
  } finally { s.cleanup(); }
});

test('claude 用户级：契约合并进 ~/.claude/CLAUDE.md，保留个人记忆，--prune 不删', () => {
  const s = sandbox();
  try {
    s.write('.claude/CLAUDE.md', '# 个人记忆\n\n偏好 tabs。\n');
    assert.equal(installUser(s.dir, '--platform', 'claude', '--target', 'user').status, 0);
    assert.equal(installUser(s.dir, '--platform', 'claude', '--target', 'user', '--prune').status, 0);
    const text = s.read('.claude/CLAUDE.md');
    assert.match(text, /偏好 tabs/);
    assert.ok(text.includes(repoBlock()));
    assert.equal((text.match(/managed:engineering-agent-workflow:start/g) || []).length, 1);
  } finally { s.cleanup(); }
});

test('claude: 重装清理旧版本写入的 permissions，保留用户自己的条目', () => {
  const s = sandbox();
  try {
    s.write('.claude/settings.json', JSON.stringify({
      permissions: { ask: ['Bash(curl:*)', 'Bash(my-tool:*)'], deny: ['Read(**/.env.*)', 'Read(secret/**)'] },
    }));
    assert.equal(install(s.dir, '--platform', 'claude').status, 0);
    const { ask, deny } = JSON.parse(s.read('.claude/settings.json')).permissions;
    assert.deepEqual(ask, ['Bash(my-tool:*)']);
    assert.ok(deny.includes('Read(secret/**)'), '用户自己的 deny 被删了');
    assert.ok(!deny.includes('Read(**/.env.*)'), '已不再渲染的旧条目应清理');
  } finally { s.cleanup(); }
});

test('codex 用户级：契约写 ~/.codex/AGENTS.md，Skills 落 ~/.agents/skills，不装门禁', () => {
  const s = sandbox();
  try {
    assert.equal(installUser(s.dir, '--platform', 'codex', '--target', 'user').status, 0);
    assert.ok(s.read('.codex/AGENTS.md').includes(repoBlock()));
    assert.equal(s.countSkills('.agents/skills'), sourceSkillCount());
    assert.ok(!s.exists('.codex/hooks.json') && !s.exists('.agents/core'), 'hooks.json 依赖 git rev-parse，不能装在用户级');
  } finally { s.cleanup(); }
});

test('platforms.json 的 guard 字段与项目级实际落盘一致', () => {
  const specs = JSON.parse(fs.readFileSync(path.join(ROOT, 'adapters', 'platforms.json'), 'utf8'));
  for (const [name, spec] of Object.entries(specs)) {
    if (name.startsWith('_')) continue;
    const s = sandbox();
    try {
      assert.equal(install(s.dir, '--platform', name).status, 0);
      const shims = ['.cursor/hooks/guard.js', '.claude/hooks/guard.js', '.agents/hooks/guard.js', '.codex/hooks/guard.js']
        .filter((p) => s.exists(p));
      assert.equal(shims.length > 0, Boolean(spec.guard), `${name}: guard=${spec.guard} 但落盘了 ${shims.join(', ') || '无'}`);
    } finally { s.cleanup(); }
  }
});
