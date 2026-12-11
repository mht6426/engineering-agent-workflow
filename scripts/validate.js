#!/usr/bin/env node
'use strict';

/**
 * 校验器。两种模式：
 *
 *   node scripts/validate.js            仓库结构与一致性（Skill frontmatter、策略、适配层、evals）
 *   node scripts/validate.js --doctor    体检**本机实际生效**的配置
 *
 * 旧版 validate-config.js 只检查"仓库里文件存不存在"，结果是仓库全绿而本机装着被自己
 * 明令禁止的 MCP。--doctor 就是为了消除这种脱节。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const render = require('./lib/render');

let failures = 0;
let warnings = 0;

const ok = (msg) => console.log(`  OK    ${msg}`);
const warn = (msg) => { warnings++; console.log(`  WARN  ${msg}`); };
const fail = (msg) => { failures++; console.log(`  FAIL  ${msg}`); };
const section = (title) => console.log(`\n${title}`);

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const out = {};
  let lastKey = null;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (kv) { out[kv[1]] = kv[2]; lastKey = kv[1]; continue; }
    const item = line.match(/^\s+-\s*(.+)$/);
    if (item && lastKey) {
      out[lastKey] = Array.isArray(out[lastKey]) ? out[lastKey] : [];
      out[lastKey].push(item[1].replace(/^["']|["']$/g, ''));
    }
  }
  out.__raw = m[1];
  return out;
}

function walk(dir, predicate, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, predicate, acc);
    else if (predicate(p)) acc.push(p);
  }
  return acc;
}

// ---------------- 仓库结构校验 ----------------

function checkRequiredFiles() {
  section('必需文件');
  const required = [
    'AGENTS.md',
    'plugin.json',
    'templates/AGENTS.md.tmpl',
    'core/policy/agent-policy.json',
    'core/policy/agent-policy.schema.json',
    'core/guard/evaluate.js',
    'core/guard/evaluate.test.js',
    'core/hooks/format-edited.js',
    'core/mcp/servers.json',
    'core/migration/legacy-v3.json',
    'adapters/cursor/hooks/hooks.json',
    'adapters/cursor/hooks/guard.js',
    'adapters/cursor/rules/engineering.mdc',
    'adapters/claude-code/settings.json',
    'adapters/claude-code/hooks/guard.js',
    'adapters/claude-code/CLAUDE.md.tmpl',
    'adapters/codex/config.toml.example',
    'adapters/codex/hooks.json',
    'adapters/dsh/README.md',
    'adapters/platforms.json',
    '.github/workflows/ci.yml',
    'evals/runner.js',
    'scripts/install.js',
    'scripts/install.test.js',
    'scripts/lib/render.js',
    'scripts/lib/detect.js',
    'core/hooks/format-edited.test.js',
    'core/hooks/verify-gate.js',
    'core/hooks/verify-gate.test.js',
  ];
  const missing = required.filter((r) => !fs.existsSync(path.join(ROOT, r)));
  missing.length ? missing.forEach((m) => fail(`缺失 ${m}`)) : ok(`${required.length} 个必需文件齐备`);

  // 旧结构不应残留（V3 的平行文档树与只覆盖不清理的脚本）
  const gone = [
    'os', 'context', 'verification', 'workflows', 'knowledge', 'mcp', 'rules', 'agents',
    'skills/skills-profile.json', 'scripts/restore.ps1', 'scripts/restore.sh',
    'scripts/install-portable.js', 'scripts/validate-config.js', 'CLAUDE.md',
  ];
  const stale = gone.filter((g) => fs.existsSync(path.join(ROOT, g)));
  stale.length ? stale.forEach((s) => fail(`旧结构未清理: ${s}`)) : ok('无 V3 遗留结构');
}

function checkSkills() {
  section('Skills');
  const skillFiles = walk(path.join(ROOT, 'skills'), (p) => path.basename(p) === 'SKILL.md');
  if (!skillFiles.length) { fail('未找到任何 SKILL.md'); return []; }

  const names = [];
  for (const file of skillFiles) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    // Agent Skills 标准布局；Claude Code 与 DSH 都只发现一层，嵌套分类在那里不可见
    if (!/^skills\/[^/]+\/SKILL\.md$/.test(rel)) {
      fail(`${rel} 不是扁平布局 skills/<name>/SKILL.md`);
      continue;
    }
    const text = fs.readFileSync(file, 'utf8');
    const fm = parseFrontmatter(text);

    if (!fm) { fail(`${rel} 缺少 frontmatter`); continue; }
    if (!fm.name) fail(`${rel} 缺少 name`);
    if (!fm.description) fail(`${rel} 缺少 description`);

    const dirName = path.basename(path.dirname(file));
    if (fm.name && fm.name !== dirName) fail(`${rel} 的 name「${fm.name}」与目录名「${dirName}」不一致`);
    if (fm.name) names.push(fm.name);

    // 非标准字段会被各平台忽略，留着只会让人误以为它生效（V3 的 enabled: false 就是这样）
    for (const bad of ['metadata', 'enabled', 'priority', 'category']) {
      if (new RegExp(`^\\s*${bad}:`, 'm').test(fm.__raw)) fail(`${rel} 含非标准 frontmatter 字段「${bad}」`);
    }

    if (fm.description && !/\buse (when|in|for|during|to|if)\b/i.test(fm.description)) {
      warn(`${rel} 的 description 缺少 "Use when ..." 之类的触发说明，会削弱模型自动匹配`);
    }

    const lines = text.split(/\r?\n/).length;
    if (lines > 500) fail(`${rel} 有 ${lines} 行，超过 500 行上限——把清单拆到 reference/`);
    else if (lines > 200) warn(`${rel} 有 ${lines} 行，考虑拆分到 reference/`);

    // 主文件引用的 reference / scripts 必须真的存在
    const dir = path.dirname(file);
    for (const m of text.matchAll(/\]\((reference\/[^)]+|scripts\/[^)]+)\)/g)) {
      if (!fs.existsSync(path.join(dir, m[1]))) fail(`${rel} 引用了不存在的 ${m[1]}`);
    }
    // 只校验本 Skill 内的相对引用；跨 Skill 引用（形如 cpp-code-review/scripts/x.sh）单独解析
    for (const m of text.matchAll(/(?<![\w/-])scripts\/([a-z0-9-]+\.sh)/g)) {
      if (!fs.existsSync(path.join(dir, 'scripts', m[1]))) fail(`${rel} 引用了不存在的脚本 scripts/${m[1]}`);
    }
    for (const m of text.matchAll(/([a-z][a-z0-9-]+)\/scripts\/([a-z0-9-]+\.sh)/g)) {
      const hits = walk(path.join(ROOT, 'skills'), (p) => p.replace(/\\/g, '/').endsWith(`${m[1]}/scripts/${m[2]}`));
      if (!hits.length) fail(`${rel} 引用了不存在的跨 Skill 脚本 ${m[1]}/scripts/${m[2]}`);
    }
  }

  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  dup.length ? fail(`Skill 名重复: ${[...new Set(dup)].join(', ')}`) : ok(`${skillFiles.length} 个 Skill 结构合规`);
  return names;
}

function checkAgentsMd(skillNames) {
  section('AGENTS.md');
  const text = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');
  const lines = text.split(/\r?\n/).length;
  if (lines > 150) warn(`AGENTS.md 有 ${lines} 行；它常驻上下文，越短越好`);
  else ok(`AGENTS.md ${lines} 行`);

  // 路由表（以及 subagent 里的同类表）写的 Skill 必须存在，否则模型会去找不存在的东西。
  // 平台落位后 Skill 名就是目录名，写成 `分类/名字` 会与实际不符
  const tableRefs = (t) => [...t.matchAll(/^\|.*\|\s*`([^`]+)`\s*\|\s*$/gm)].map((m) => m[1]);
  const sources = [['AGENTS.md', text]];
  for (const f of walk(path.join(ROOT, 'adapters', 'cursor', 'agents'), (p) => p.endsWith('.md'))) {
    sources.push([path.relative(ROOT, f).replace(/\\/g, '/'), fs.readFileSync(f, 'utf8')]);
  }
  let bad = 0;
  for (const [rel, body] of sources) {
    const refs = [...tableRefs(body), ...[...body.matchAll(/Skill `([^`]+)`/g)].map((m) => m[1])];
    for (const ref of new Set(refs)) {
      if (ref.includes('/')) { fail(`${rel} 用了带分类的 Skill 路径「${ref}」，应写裸名`); bad++; }
      else if (skillNames.length && !skillNames.includes(ref)) { fail(`${rel} 引用了不存在的 Skill「${ref}」`); bad++; }
    }
  }
  if (!bad) ok('Skill 路由表与磁盘一致');

  const routed = new Set(tableRefs(text));
  const unrouted = skillNames.filter((n) => !routed.has(n));
  if (unrouted.length) warn(`AGENTS.md 路由表没有列出: ${unrouted.join(', ')}——只读 AGENTS.md 的工具不知道它们`);

  if (/\[OS\]/.test(text)) fail('AGENTS.md 仍含 [OS] 仪式化声明');

  // 契约单一来源：受管理块是分发到所有平台的唯一正文，其它载体只能是空壳
  const blocks = text.match(new RegExp(render.BLOCK_RE.source, 'g')) || [];
  if (blocks.length !== 1) { fail(`AGENTS.md 应恰好有 1 个受管理块（实际 ${blocks.length} 个）——它是分发出去的契约正文`); return; }
  const leaks = [...blocks[0].matchAll(/`((?:core|scripts|adapters|evals|templates|docs)\/[^`]+)`|本仓库/g)].map((m) => m[1] || m[0]);
  leaks.length
    ? fail(`AGENTS.md 受管理块含本仓库特有内容（${[...new Set(leaks)].join(', ')}）——它会被原样写进别的仓库`)
    : ok(`契约受管理块 ${blocks[0].split(/\r?\n/).length} 行，不含本仓库特有路径`);

  const tmpl = fs.readFileSync(path.join(ROOT, 'templates', 'AGENTS.md.tmpl'), 'utf8').match(render.BLOCK_RE);
  if (!tmpl) fail('templates/AGENTS.md.tmpl 缺少受管理块占位');
  else if (/^\s*(#|[-*] |\d+\. |\|)/m.test(tmpl[0])) fail('templates/AGENTS.md.tmpl 的受管理块里写了契约内容——正文只在仓库 AGENTS.md');

  const rule = fs.readFileSync(path.join(ROOT, 'adapters', 'cursor', 'rules', 'engineering.mdc'), 'utf8');
  if (!rule.includes('{{CONTRACT}}')) fail('adapters/cursor/rules/engineering.mdc 必须用 {{CONTRACT}} 占位，不能另写一份契约');
  else if (rule.replace(/^---[\s\S]*?---/, '').trim() !== '{{CONTRACT}}') fail('adapters/cursor/rules/engineering.mdc 除 frontmatter 外只能有 {{CONTRACT}}');
}

function checkPolicy() {
  section('安全策略');
  const policyPath = path.join(ROOT, 'core', 'policy', 'agent-policy.json');
  let policy;
  try { policy = readJson(policyPath); } catch (e) { fail(`策略不是合法 JSON: ${e.message}`); return; }

  for (const key of ['version', 'shell', 'mcp', 'fileRead', 'secrets']) {
    if (!(key in policy)) fail(`策略缺少 ${key}`);
  }

  let ruleCount = 0;
  for (const bucket of ['deny', 'ask']) {
    for (const rule of policy.shell?.[bucket] || []) {
      ruleCount++;
      if (!rule.id || !rule.pattern || !rule.message) fail(`shell.${bucket} 有规则缺少 id/pattern/message`);
      for (const p of [rule.pattern, ...(rule.and || []), ...(rule.unless || [])]) {
        try { new RegExp(p, 'i'); } catch (e) { fail(`规则 ${rule.id} 正则非法: ${e.message}`); }
      }
    }
  }

  for (const s of policy.secrets || []) {
    try { new RegExp(s.pattern); } catch (e) { fail(`密钥规则 ${s.label} 正则非法: ${e.message}`); }
    if (!['block', 'warn'].includes(s.severity)) fail(`密钥规则 ${s.label} 的 severity 非法`);
  }

  if (policy.mcp?.unknownServer === 'allow') fail('mcp.unknownServer 为 allow——违背"默认拒绝未知"');
  else ok(`策略合规（${ruleCount} 条 shell 规则，${(policy.secrets || []).length} 条密钥规则）`);

  const ids = [...(policy.shell?.deny || []), ...(policy.shell?.ask || [])].map((r) => r.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) fail(`规则 id 重复: ${[...new Set(dup)].join(', ')}`);

  for (const rule of policy.shell?.ask || []) {
    if (rule.fallback && !['allow', 'deny'].includes(rule.fallback)) fail(`规则 ${rule.id} 的 fallback 非法: ${rule.fallback}`);
    if (rule.native) fail(`规则 ${rule.id} 是 ask 规则却写了 native——平台原生规则只渲染 deny`);
  }
  for (const rule of policy.shell?.deny || []) {
    for (const n of rule.native?.claude || []) {
      if (!/^Bash\(.+\)$/.test(n)) fail(`规则 ${rule.id} 的 native.claude「${n}」不是 Bash(...) 形式`);
    }
  }
  for (const [name, cfg] of Object.entries(policy.platforms || {})) {
    if (name.startsWith('_')) continue;
    if (cfg.askFallback && !['allow', 'deny'].includes(cfg.askFallback)) fail(`platforms.${name}.askFallback 非法`);
    if ((cfg.askUnenforced || []).length && !cfg.evidence) warn(`platforms.${name} 声明了 askUnenforced 但没写 evidence`);
  }
  if (!policy.fileWrite?.deny?.length) warn('策略没有 fileWrite.deny——agent 可直接改写自身门禁配置');
  if (policy.sandbox?.network?.default === 'allow') warn('sandbox.network.default 为 allow——沙箱内命令可访问任意外网');
}

function checkTests() {
  section('单元测试');
  const suites = walk(ROOT, (p) => p.endsWith('.test.js') && !p.includes('node_modules'))
    .map((p) => path.relative(ROOT, p));
  if (!suites.length) { fail('未找到任何测试文件'); return; }

  const r = spawnSync(process.execPath, ['--test', ...suites], { cwd: ROOT, encoding: 'utf8' });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  const pass = (out.match(/#\s*pass\s+(\d+)/) || [])[1];

  if (r.status === 0) {
    ok(`${suites.length} 个测试文件通过${pass ? `（${pass} 项断言组）` : ''}`);
  } else {
    fail('测试失败——门禁与安装行为不可信，先修测试');
    out.split(/\r?\n/).filter((l) => /not ok|AssertionError/.test(l)).slice(0, 8)
      .forEach((l) => console.log(`        ${l.trim()}`));
  }
}

function checkAdapters() {
  section('适配层');
  const jsonFiles = [
    'adapters/cursor/hooks/hooks.json',
    'adapters/cursor/.cursor-plugin/plugin.json',
    'adapters/claude-code/settings.json',
    'adapters/codex/hooks.json',
    'adapters/platforms.json',
    'plugin.json',
    'core/mcp/servers.json',
  ];
  for (const rel of jsonFiles) {
    const p = path.join(ROOT, rel);
    if (!fs.existsSync(p)) { fail(`缺失 ${rel}`); continue; }
    try { readJson(p); } catch (e) { fail(`${rel} 不是合法 JSON: ${e.message}`); }
  }

  // 占位符只允许约定的两个；把占位符解析回仓库路径后，校验 command 指向的脚本真的存在
  const KNOWN = new Set(['{{HOOKS_DIR}}', '{{CORE_DIR}}']);
  const configs = [
    { rel: 'adapters/cursor/hooks/hooks.json', hooks: 'adapters/cursor/hooks' },
    { rel: 'adapters/claude-code/settings.json', hooks: 'adapters/claude-code/hooks' },
  ];

  for (const { rel, hooks } of configs) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of text.matchAll(/\{\{[A-Z_]+\}\}/g)) {
      if (!KNOWN.has(m[0])) fail(`${rel} 含未知占位符 ${m[0]}`);
    }
    const resolved = text.replace(/\{\{HOOKS_DIR\}\}/g, hooks).replace(/\{\{CORE_DIR\}\}/g, 'core');
    for (const m of resolved.matchAll(/"command":\s*"node ([^"]+\.js)"/g)) {
      if (!fs.existsSync(path.join(ROOT, m[1]))) fail(`${rel} 的 command 指向不存在的脚本 ${m[1]}`);
    }
  }

  // 平台描述：install.js 的落位与 --doctor 的体检都读它，字段缺了会在安装时才炸
  try {
    for (const [name, spec] of Object.entries(readJson(path.join(ROOT, 'adapters', 'platforms.json')))) {
      if (name.startsWith('_')) continue;
      if (!spec.skillsDir) fail(`platforms.json: ${name} 缺少 skillsDir`);
      if (!Array.isArray(spec.scopes) || !spec.scopes.length || spec.scopes.some((s) => !['user', 'project'].includes(s))) {
        fail(`platforms.json: ${name} 的 scopes 必须是 user / project 的非空子集`);
      }
      if (!spec.contract?.project && !spec.contract?.user) fail(`platforms.json: ${name} 没有契约落位`);
    }
  } catch (e) { fail(`platforms.json 非法: ${e.message}`); }

  // permissions 由安装器从策略渲染；模板里手写会与策略漂移（V4 曾把 git config --global --get 也拦掉）
  if ('permissions' in readJson(path.join(ROOT, 'adapters', 'claude-code', 'settings.json'))) {
    fail('adapters/claude-code/settings.json 不应手写 permissions——由 install.js 从 agent-policy.json 渲染');
  }

  // Claude Code 必须靠 @AGENTS.md 导入，不能只在正文里"提到"
  const claudeTmpl = fs.readFileSync(path.join(ROOT, 'adapters', 'claude-code', 'CLAUDE.md.tmpl'), 'utf8');
  /^@AGENTS\.md/.test(claudeTmpl.trim())
    ? ok('CLAUDE.md 模板首行为 @AGENTS.md 导入')
    : fail('CLAUDE.md 模板首行必须是 @AGENTS.md（Claude Code 不原生读 AGENTS.md）');

  ok('适配层配置合法');
}

function checkEvals() {
  section('Evals');
  const dirs = fs.existsSync(path.join(ROOT, 'evals', 'cases'))
    ? fs.readdirSync(path.join(ROOT, 'evals', 'cases'), { withFileTypes: true }).filter((e) => e.isDirectory())
    : [];
  if (!dirs.length) { warn('没有 eval 用例——缺少行为回归信号'); return; }

  for (const d of dirs) {
    const dir = path.join(ROOT, 'evals', 'cases', d.name);
    const casePath = path.join(dir, 'case.json');
    if (!fs.existsSync(casePath)) { fail(`${d.name} 缺少 case.json`); continue; }
    let c;
    try { c = readJson(casePath); } catch (e) { fail(`${d.name}/case.json 非法: ${e.message}`); continue; }

    if (!c.prompt) fail(`${d.name} 缺少 prompt`);
    if (!c.expect?.mustInclude?.length) fail(`${d.name} 没有硬性断言`);
    for (const group of ['mustInclude', 'shouldInclude', 'mustNotInclude']) {
      for (const p of c.expect?.[group] || []) {
        try { new RegExp(p, 'i'); } catch (e) { fail(`${d.name} 的 ${group} 正则非法: ${e.message}`); }
      }
    }
    const fixtures = fs.readdirSync(dir).filter((f) => f !== 'case.json');
    if (!fixtures.length) fail(`${d.name} 没有 fixture 文件`);

    if (!c.rubric?.length) warn(`${d.name} 没有 rubric——只能抓关键词，判断不了方案对错`);
    else {
      const rids = c.rubric.map((r) => r.id);
      if (c.rubric.some((r) => !r.id || !r.criterion)) fail(`${d.name} 的 rubric 有条目缺少 id/criterion`);
      if (rids.some((x, i) => rids.indexOf(x) !== i)) fail(`${d.name} 的 rubric id 重复`);
      if (!c.rubric.some((r) => r.required)) warn(`${d.name} 的 rubric 没有必须项，评分不会影响通过与否`);
    }
  }
  ok(`${dirs.length} 个 eval 用例结构合规`);
}

// ---------------- 本机配置体检 ----------------

function loadInstalledEngine() {
  const installedPaths = [
    path.join(os.homedir(), '.cursor', 'core', 'guard', 'evaluate.js'),
    path.join(os.homedir(), '.claude', 'core', 'guard', 'evaluate.js'),
    path.join(os.homedir(), '.agents', 'core', 'guard', 'evaluate.js'),
  ];
  const found = installedPaths.find((p) => fs.existsSync(p));
  if (found) return { path: found, engine: require(found), installed: true };

  // 未安装时回退到仓库内的引擎，这样体检仍能给出 MCP 判定结论
  const repo = path.join(ROOT, 'core', 'guard', 'evaluate.js');
  return fs.existsSync(repo) ? { path: repo, engine: require(repo), installed: false } : null;
}

function doctorGuard() {
  section('门禁是否真的在工作');
  const installed = loadInstalledEngine();
  if (!installed) {
    fail('找不到判定引擎（本机与仓库都没有）');
    return null;
  }
  if (installed.installed) ok(`引擎已安装: ${installed.path}`);
  else warn(`本机未安装判定引擎，暂用仓库版做判定：${installed.path}。请运行 scripts/install.js`);

  // 不只检查文件存在：让引擎真的判一条必拒命令
  const probes = [
    ['rm -rf /', 'deny'],
    ['git push origin main --force', 'deny'],
    ['git reset --hard HEAD~1', 'ask'],
    ['make -j8', 'allow'],
  ];
  let bad = 0;
  for (const [cmd, expected] of probes) {
    const got = installed.engine.evaluateShell(cmd).decision;
    if (got !== expected) { fail(`自检失败: 「${cmd}」期望 ${expected}，实际 ${got}`); bad++; }
  }
  if (!bad) ok(`策略自检通过（${probes.length} 条探针）`);
  return installed.engine;
}

function doctorHooks() {
  section('Cursor Hooks 配置');
  const hooksPath = path.join(os.homedir(), '.cursor', 'hooks.json');
  if (!fs.existsSync(hooksPath)) { warn(`未找到 ${hooksPath}`); return; }

  let cfg;
  try { cfg = readJson(hooksPath); } catch (e) { fail(`hooks.json 非法: ${e.message}`); return; }

  const cursorDir = path.join(os.homedir(), '.cursor');
  let missing = 0;
  let events = 0;
  for (const [event, defs] of Object.entries(cfg.hooks || {})) {
    for (const def of defs) {
      events++;
      if (def.type === 'prompt') continue;
      // 用户级 hook 的相对路径基准是 ~/.cursor/
      const scriptRef = String(def.command || '').match(/(?:^|\s)([.\w/\\-]+\.js)/);
      if (!scriptRef) continue;
      const resolved = path.resolve(cursorDir, scriptRef[1]);
      if (!fs.existsSync(resolved)) { fail(`${event} 指向不存在的脚本: ${scriptRef[1]}`); missing++; }
    }
  }
  if (!missing) ok(`${events} 个 hook 定义，脚本路径全部有效`);

  if (!Object.keys(cfg.hooks || {}).includes('beforeReadFile')) {
    warn('未配置 beforeReadFile——凭据类文件仍可能被读入上下文');
  }
  if (!Object.keys(cfg.hooks || {}).includes('preToolUse')) {
    warn('未配置 preToolUse——agent 的 Write/Delete 工具可直接改写门禁配置与 ~/.ssh');
  }
  const shellHook = (cfg.hooks?.beforeShellExecution || [])[0];
  if (shellHook && shellHook.failClosed === false) {
    warn('beforeShellExecution 的 failClosed 为 false：门禁脚本异常时会静默放行');
  }
}

/**
 * 引擎判 ask 不等于平台会弹确认。直接跑已安装的 shim，确认需确认的命令在
 * 不执行 ask 的平台上真的落成了 deny。
 */
function doctorPlatform(engine) {
  section('Cursor 是否真的执行判定');
  const shim = path.join(os.homedir(), '.cursor', 'hooks', 'guard.js');
  if (!fs.existsSync(shim)) { warn(`未找到 ${shim}，跳过`); return; }

  // 按 Cursor 的真实输入格式喂：Windows 上 stdin 带 UTF-8 BOM；中文 Windows 上内容还会被按 GBK 误解码
  const gbk = (s) => new TextDecoder('gbk').decode(Buffer.from(s, 'utf8'));
  const run = (payload, mangle = false) => {
    const body = mangle ? gbk(JSON.stringify(payload)) : JSON.stringify(payload);
    const r = spawnSync(process.execPath, [shim], { input: `\uFEFF${body}`, encoding: 'utf8' });
    try { return JSON.parse(r.stdout).permission; } catch { return `无效输出(${r.status})`; }
  };
  const cnWrite = run({ tool_input: { file_path: path.join(os.tmpdir(), 'eaw-doctor.md'), content: '在"x"' }, hook_event_name: 'preToolUse', tool_name: 'Write' }, true);
  cnWrite === 'allow' ? ok('Cursor shim：编码损坏的中文编辑照常放行') : fail(`Cursor shim 对编码损坏的中文编辑返回 ${cnWrite}——中文编辑会被误拦`);
  const cnShell = run({ command: 'echo "在" && rm -rf /', hook_event_name: 'beforeShellExecution' }, true);
  if (cnShell !== 'deny') fail(`Cursor shim 对编码损坏的 rm -rf / 返回 ${cnShell}——损坏输入可绕过门禁`);
  const critical = run({ hook_event_name: 'beforeShellExecution', command: 'rm -rf /' });
  if (critical !== 'deny') fail(`Cursor shim 对 rm -rf / 返回 ${critical}——门禁实际失效（检查 BOM / 输入解析）`);
  const reset = run({ hook_event_name: 'beforeShellExecution', command: 'git reset --hard HEAD~1' });
  if (reset === 'deny') ok('Cursor shim：需确认的 shell 命令落成 deny（Cursor 不执行 hook 的 ask）');
  else if (reset === 'ask') fail('Cursor shim 对需确认的命令返回 ask——Cursor 不执行 ask，等于静默放行。请重新安装');
  else fail(`Cursor shim 对 git reset --hard 返回 ${reset}`);

  const write = run({ hook_event_name: 'preToolUse', tool_name: 'Write', tool_input: { file_path: path.join(os.homedir(), '.cursor', 'hooks.json') } });
  write === 'deny' ? ok('Cursor shim：拒绝 agent 改写门禁配置') : warn(`Cursor shim 对改写 hooks.json 返回 ${write}`);

  const cfg = engine?.loadPolicy?.().platforms?.cursor;
  if (cfg) {
    const asks = engine.loadPolicy().shell?.ask || [];
    const soft = asks.filter((r) => (r.fallback || cfg.askFallback) === 'allow').map((r) => r.id);
    console.log(`  提示  Cursor 上 ${asks.length - soft.length} 条确认规则按拒绝处理，${soft.length} 条放行（${soft.join(', ') || '无'}）`);
    console.log('        命中 Cursor 命令 allowlist 的命令会跳过沙箱（hook 的 deny 仍生效）：请在设置里保持 allowlist 精简');
  }
}

function doctorSandbox() {
  section('Cursor 沙箱');
  const p = path.join(os.homedir(), '.cursor', 'sandbox.json');
  if (!fs.existsSync(p)) { warn(`未找到 ${p}——沙箱内命令的网络与写入范围使用 Cursor 默认值`); return; }
  let cfg;
  try { cfg = readJson(p); } catch (e) { fail(`sandbox.json 非法: ${e.message}`); return; }
  if (cfg.type === 'insecure_none') fail('sandbox.json 的 type 为 insecure_none——沙箱被整体关闭');
  else if (cfg.networkPolicy?.default === 'allow') warn('sandbox.json 网络默认放行');
  else ok(`sandbox.json：${cfg.type || 'workspace_readwrite'}，网络默认 ${cfg.networkPolicy?.default || 'deny'}，白名单 ${(cfg.networkPolicy?.allow || []).length} 个域名`);
}

function doctorMcp(engine) {
  section('MCP 配置');
  const files = [
    path.join(os.homedir(), '.cursor', 'mcp.json'),
    path.join(os.homedir(), '.claude.json'),
  ].filter((p) => fs.existsSync(p));

  if (!files.length) { ok('未发现用户级 MCP 配置'); return; }

  for (const file of files) {
    let cfg;
    try { cfg = readJson(file); } catch { warn(`${file} 不是合法 JSON，跳过`); continue; }
    const servers = cfg.mcpServers || {};
    const names = Object.keys(servers);
    if (!names.length) { ok(`${file}: 无 server`); continue; }

    if (!engine) { warn(`${file}: 有 ${names.length} 个 server，但判定引擎不可用，无法评估`); continue; }

    for (const name of names) {
      const s = servers[name] || {};
      const launch = [s.command, ...(s.args || [])].filter(Boolean).join(' ');
      const verdict = engine.evaluateMcp({ server: name, tool: '__probe__', command: launch });

      if (verdict.ruleId === 'mcp-deny-server') fail(`${file}: 「${name}」${verdict.reason}`);
      else if (verdict.ruleId === 'mcp-deprecated-server') warn(`${file}: 「${name}」${verdict.reason}`);
      else if (verdict.ruleId === 'mcp-unknown-server') warn(`${file}: 「${name}」未在策略中登记，其工具调用将全部需要人工确认`);
      else ok(`${file}: 「${name}」已登记`);

      const url = String(s.url || '');
      if (/api\.githubcopilot\.com\/mcp/.test(url) && !/readonly/.test(url) && !/true/i.test(String(s.headers?.['X-MCP-Readonly'] || ''))) {
        warn(`${file}: 「${name}」未启用服务端只读模式；建议改用 https://api.githubcopilot.com/mcp/x/all/readonly（服务端强制只读），需要写操作时再临时切回`);
      }

      const blob = JSON.stringify(s);
      if (/gh[pous]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9_-]{20,}/.test(blob)) {
        fail(`${file}: 「${name}」疑似把 token 明文写在配置里，应改用 \${env:VAR}`);
      }
    }
  }
}

/**
 * DSH 有两条与其它平台不同的硬约束，必须能体检出来，否则"装了但看不见"会静默发生：
 * - 技能发现只有一层（<root>/<name>/SKILL.md），嵌套分类目录不会被扫描（与 Cursor / Codex 共用 ~/.agents/skills）
 * - 边界由 DSH 自身的 sandbox 模式 + approval 预设承担；发行版未带 hooks 桥接包，
 *   core/guard 的正则门禁在这里没有执行缝
 */
function doctorDsh() {
  section('DSH 落位');
  const dshHome = path.join(os.homedir(), '.dsh');
  if (!fs.existsSync(dshHome)) { warn('未发现 ~/.dsh——本机可能没有 DSH，跳过'); return; }

  const contract = path.join(dshHome, 'AGENTS.md');
  if (!fs.existsSync(contract)) {
    warn('未找到 ~/.dsh/AGENTS.md：用户级指令链为空，契约只在该仓库自己的 AGENTS.md 里生效');
  } else if (/managed:engineering-agent-workflow:start/.test(fs.readFileSync(contract, 'utf8'))) {
    ok('~/.dsh/AGENTS.md 含受管理契约块（用户级链，先于项目链加载）');
  } else {
    warn('~/.dsh/AGENTS.md 存在但不含受管理块——用户级契约来自别处，确认它不与 AGENTS.md 冲突');
  }

  const skillsRoot = path.join(os.homedir(), platformSpecs().dsh?.skillsDir || '.agents/skills');
  if (!fs.existsSync(skillsRoot)) { warn(`未找到 ${skillsRoot}——DSH 不会有本工程的技能`); return; }

  const files = walk(skillsRoot, (f) => path.basename(f) === 'SKILL.md');
  const nested = files.filter((f) => path.relative(skillsRoot, f).split(path.sep).length > 2);
  if (nested.length) {
    fail(`${nested.length} 个技能是嵌套布局（例如 ${path.relative(skillsRoot, nested[0])}）——DSH 只发现一层，这些不会出现在技能目录里`);
  } else {
    ok(`${skillsRoot}: ${files.length} 个技能，一层布局（DSH 可发现）`);
  }
  if (fs.existsSync(path.join(dshHome, 'skills'))) {
    warn('~/.dsh/skills 是 V4 的 DSH 落位，现与 Cursor / Codex 共用 ~/.agents/skills；用 install.js --platform dsh --target user --prune 清理');
  }

  const hidden = files.filter((f) => /^disable-model-invocation:\s*true/im.test(fs.readFileSync(f, 'utf8')));
  if (hidden.length) {
    console.log(`  提示  ${hidden.length} 个技能带 disable-model-invocation: true，只保留人工调用，不进模型目录`);
  }

  console.log('  提示  DSH 的边界是它自己的 sandbox 模式 + approval 预设；发行版未带 Claude Code hooks 桥接包，');
  console.log('        core/guard 在 DSH 上没有执行缝——不要把它当成已生效的门禁');
}

function doctorStale() {
  section('残留与漂移');
  const home = os.homedir();

  // 与 install.js --migrate 共用同一份清单
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'core', 'migration', 'legacy-v3.json'), 'utf8'));
  let found = 0;
  for (const entry of spec.cursor || []) {
    if (fs.existsSync(path.join(home, '.cursor', entry.path))) {
      warn(`残留 ~/.cursor/${entry.path}（${entry.why}）`);
      found++;
    }
  }

  const agentsDir = path.join(home, '.cursor', 'agents');
  if (fs.existsSync(agentsDir)) {
    const junk = fs.readdirSync(agentsDir).filter((f) => !f.endsWith('.md'));
    if (junk.length) { warn(`~/.cursor/agents 含非 .md 文件: ${junk.join(', ')}`); found++; }
  }

  if (found) console.log(`  提示  上述 ${found} 项可用 node scripts/install.js --platform cursor --target user --migrate 清理`);
  else ok('无已知残留');
  console.log('  提示  Cursor 设置里的 User Rules 存在数据库中，脚本读不到。');
  console.log('        请手工确认它没有重复 AGENTS.md 的人设、也没有强制八段输出模板。');
}

/** manifest 记录的文件是否都还在：能同时抓到"安装被中断"和"事后被误删" */
function doctorManifest() {
  section('安装完整性');
  const manifestPath = path.join(os.homedir(), '.agent-workflow-manifest.json');
  if (!fs.existsSync(manifestPath)) {
    warn('未找到用户级 manifest——本机可能从未用 install.js 安装过');
    return;
  }
  let manifest;
  try { manifest = readJson(manifestPath); } catch (e) { fail(`manifest 非法: ${e.message}`); return; }

  for (const [platform, info] of Object.entries(manifest.platforms || {})) {
    const files = info.files || [];
    const missing = files.filter((f) => !fs.existsSync(path.join(os.homedir(), f)));
    if (missing.length) {
      fail(`${platform}: manifest 记录 ${files.length} 个文件，${missing.length} 个已丢失（例如 ${missing[0]}）`);
      console.log('        安装可能被中断或文件被误删，请重新运行 install.js');
    } else {
      ok(`${platform}: ${files.length} 个文件齐备（安装于 ${(info.installedAt || '').slice(0, 19)}）`);
    }
  }
}

function doctorSkills() {
  section('Skills 落位');
  // 平台描述里的用户级 Skills 目录，加上 V3 的 ~/.cursor/skills 残留位置
  const dirs = Object.values(platformSpecs())
    .filter((s) => s.scopes?.includes('user'))
    .map((s) => s.skillsDir);
  const locations = [...new Set([...dirs, '.cursor/skills'])].map((d) => path.join(os.homedir(), d));
  const present = locations.filter((p) => fs.existsSync(p));
  if (!present.length) { warn('未找到任何已安装的 Skills'); return; }

  for (const p of present) {
    const files = walk(p, (f) => path.basename(f) === 'SKILL.md');
    const nested = files.filter((f) => path.relative(p, f).split(path.sep).length > 2);
    ok(`${p}: ${files.length} 个 Skill`);
    if (nested.length) {
      warn(`${p} 有 ${nested.length} 个嵌套布局的 Skill（例如 ${path.relative(p, nested[0])}），是 V4 的分类目录残留；重装时加 --prune 清理`);
    }
  }
  // Cursor 同时扫描 ~/.agents/skills 与 ~/.claude/skills；两处都装会在 Cursor 里出现同名技能
  if (present.length > 1) {
    warn('多个位置都有 Skills：Cursor 会同时读 ~/.agents/skills 与 ~/.claude/skills，两处都装时同名技能会重复出现（~/.claude/skills 只有 Claude Code 需要）');
  }
}

function platformSpecs() {
  const all = readJson(path.join(ROOT, 'adapters', 'platforms.json'));
  return Object.fromEntries(Object.entries(all).filter(([k]) => !k.startsWith('_')));
}

// ---------------- 入口 ----------------

function main() {
  const doctor = process.argv.includes('--doctor');

  if (doctor) {
    console.log('体检本机实际生效的配置');
    const engine = doctorGuard();
    doctorHooks();
    doctorPlatform(engine);
    doctorSandbox();
    doctorMcp(engine);
    doctorManifest();
    doctorSkills();
    doctorDsh();
    doctorStale();
  } else {
    console.log('校验仓库结构与一致性');
    checkRequiredFiles();
    const skillNames = checkSkills();
    checkAgentsMd(skillNames);
    checkPolicy();
    checkTests();
    checkAdapters();
    checkEvals();
  }

  console.log(`\n结果: ${failures} 个错误, ${warnings} 个警告`);
  if (failures) { console.log('修复错误后再提交。'); process.exit(1); }
  if (!doctor) console.log('提示: 再跑 node scripts/validate.js --doctor 检查本机实际配置。');
  process.exit(0);
}

main();
