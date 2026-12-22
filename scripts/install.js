#!/usr/bin/env node
'use strict';

/**
 * 跨平台安装器（取代 restore.ps1 / restore.sh / install-portable.*）。
 *
 * 设计要点：
 * - 平台落位事实在 adapters/platforms.json（Skills 目录、契约位置、支持的作用域）；
 *   这里只有通用流程 + 每个平台一个 setup 函数处理它特有的 hook / 配置文件
 * - 一份来源，多平台落位：Skills 源目录是扁平的 skills/<name>/，各平台原样复制
 * - 记录 manifest，支持 --prune 清理上一版遗留文件（旧脚本只覆盖不清理，导致配置漂移）
 * - AGENTS.md 用受管理块合并，不覆盖用户自己写的项目事实
 * - 不自动改写 MCP 配置（含 token），只给出建议，由 validate.js --doctor 检查
 *
 *   node scripts/install.js --platform cursor --target user
 *   node scripts/install.js --platform cursor --project /path/to/repo
 *   node scripts/install.js --platform claude --target user --prune
 *   node scripts/install.js --platform codex  --project /path/to/repo
 *   node scripts/install.js --platform generic --project /path/to/repo --dry-run
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const render = require('./lib/render');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST = '.agent-workflow-manifest.json';

const PLATFORM_SPECS = Object.fromEntries(
  Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, 'adapters', 'platforms.json'), 'utf8')))
    .filter(([k]) => !k.startsWith('_'))
);
const PLATFORMS = Object.keys(PLATFORM_SPECS);

function usage() {
  const rows = PLATFORMS.map((p) => {
    const s = PLATFORM_SPECS[p];
    const guard = s.guard ? (s.guardScope ? `有（仅 ${s.guardScope}）` : '有') : '无';
    return `  ${p.padEnd(8)} ${s.scopes.join('/').padEnd(13)} Skills → ${s.skillsDir.padEnd(16)} 门禁 hook：${guard}`;
  }).join('\n');
  console.log(`用法: node scripts/install.js --platform <${PLATFORMS.join('|')}> [选项]

选项:
  --target user            安装到用户级目录（默认；只支持 project 作用域的平台需配合 --project）
  --project <dir>          安装到指定仓库（项目级）
  --prune                  删除上次安装留下、本次不再需要的文件（依据 manifest）
  --migrate                清理 V3 遗留产物（V3 不写 manifest，--prune 覆盖不到）
  --dry-run                只打印将要做什么
  --force                  覆盖已存在的非受管理文件

平台（落位事实见 adapters/platforms.json）:
${rows}
`);
}

function parseArgs(argv) {
  const out = { platform: '', target: '', project: '', prune: false, migrate: false, dryRun: false, force: false, help: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--platform') out.platform = String(argv[++i] || '').toLowerCase();
    else if (a === '--target') out.target = String(argv[++i] || '').toLowerCase();
    else if (a === '--project') out.project = argv[++i] || '';
    else if (a === '--prune') out.prune = true;
    else if (a === '--migrate') out.migrate = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--force') out.force = true;
    else if (a === '-h' || a === '--help') out.help = true;
    else { console.error('未知参数:', a); out.help = true; }
  }
  return out;
}

// ---------- 文件操作（统一走 plan，便于 --dry-run 与 manifest） ----------

class Installer {
  constructor(dryRun) {
    this.dryRun = dryRun;
    this.written = [];
    this.notes = [];
  }

  write(dest, content) {
    this.written.push(dest);
    if (this.dryRun) { console.log('  [dry-run] 写入', dest); return; }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
    console.log('  写入', dest);
  }

  copyFile(src, dest) {
    this.written.push(dest);
    if (this.dryRun) { console.log('  [dry-run] 复制', dest); return; }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    console.log('  复制', dest);
  }

  copyTree(srcDir, destDir, filter) {
    if (!fs.existsSync(srcDir)) return;
    for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
      const from = path.join(srcDir, ent.name);
      const to = path.join(destDir, ent.name);
      if (ent.isDirectory()) this.copyTree(from, to, filter);
      else if (!filter || filter(from)) this.copyFile(from, to);
    }
  }

  /**
   * 内容已是最新、本次没有落盘的文件。仍必须登记进本次安装清单：
   * --prune 按"上次有、这次没有"判残留，不登记就会把没改动的文件当遗留删掉。
   */
  keep(dest) {
    this.written.push(dest);
    console.log('  保留（内容已是最新）', dest);
  }

  note(msg) { this.notes.push(msg); }
}

/** 只装运行时需要的部分：策略、判定引擎、共享 hook。测试与 schema 留在仓库 */
function installCore(inst, coreDest) {
  inst.copyFile(path.join(ROOT, 'core', 'policy', 'agent-policy.json'), path.join(coreDest, 'policy', 'agent-policy.json'));
  inst.copyFile(path.join(ROOT, 'core', 'guard', 'evaluate.js'), path.join(coreDest, 'guard', 'evaluate.js'));
  for (const hook of ['format-edited.js', 'verify-gate.js']) {
    inst.copyFile(path.join(ROOT, 'core', 'hooks', hook), path.join(coreDest, 'hooks', hook));
  }
}

/** 源目录约定为扁平的 skills/<name>/SKILL.md（Agent Skills 标准布局），各平台原样复制 */
function listSkillDirs() {
  const skillsRoot = path.join(ROOT, 'skills');
  const dirs = [];
  for (const ent of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const dir = path.join(skillsRoot, ent.name);
    if (!fs.existsSync(path.join(dir, 'SKILL.md'))) {
      throw new Error(`skills/${ent.name}/ 下没有 SKILL.md——源目录必须是扁平的 skills/<name>/SKILL.md`);
    }
    dirs.push(dir);
  }
  return dirs;
}

function installSkills(inst, dest) {
  const dirs = listSkillDirs();
  for (const srcDir of dirs) inst.copyTree(srcDir, path.join(dest, path.basename(srcDir)));
  return dirs.length;
}

/** Subagent 源在 subagents/，按平台渲染 frontmatter 后落到 platforms.json 的 agentsDir */
function installSubagents(inst, dest, platform) {
  const files = render.listSubagents();
  for (const src of files) {
    inst.write(path.join(dest, path.basename(src)), render.renderSubagent(fs.readFileSync(src, 'utf8'), platform));
  }
  return files.length;
}

function renderPlaceholders(text, hooksDir, coreDir) {
  return text.replace(/\{\{HOOKS_DIR\}\}/g, hooksDir).replace(/\{\{CORE_DIR\}\}/g, coreDir);
}

/**
 * 契约文件合并：只替换受管理块，块外用户写的构建 / 测试 / 坑 / 个人偏好保持原样。
 * 用户级契约（userLevel）只放跨项目契约，不放任何仓库的 build/test。
 */
function mergeContract(inst, dest, force, userLevel) {
  const fresh = userLevel ? render.userContract() : render.projectAgentsMd(path.dirname(dest));
  const block = render.managedBlock();

  if (!fs.existsSync(dest)) {
    inst.write(dest, fresh);
    if (!userLevel) inst.note(`已创建 ${dest}——请把 TODO 换成该仓库真实的 build / test 命令`);
    return;
  }

  const current = fs.readFileSync(dest, 'utf8');
  if (current.includes(render.BLOCK_START)) {
    const updated = current.replace(render.BLOCK_RE, block);
    if (updated === current) { inst.keep(dest); return; }
    inst.write(dest, updated);
    return;
  }

  if (!force) {
    inst.write(dest, `${current.trimEnd()}\n\n${block}\n`);
    inst.note(`已向已有的 ${dest} 追加受管理块，未改动你原有内容`);
    return;
  }
  inst.write(dest, fresh);
}

function mergeClaudeMd(inst, dest) {
  const tmpl = fs.readFileSync(path.join(ROOT, 'adapters', 'claude-code', 'CLAUDE.md.tmpl'), 'utf8');
  if (!fs.existsSync(dest)) { inst.write(dest, tmpl); return; }

  const current = fs.readFileSync(dest, 'utf8');
  if (/^\s*@AGENTS\.md/m.test(current)) { inst.keep(dest); return; }
  inst.write(dest, `@AGENTS.md\n\n${current.trimStart()}`);
  inst.note(`已在 ${dest} 顶部插入 @AGENTS.md 导入（Claude Code 只在没有 CLAUDE.md 时才直接读 AGENTS.md）`);
}

/** settings.json 深合并：数组去重拼接，标量以本仓库为准，其它键保留 */
function mergeJson(target, incoming) {
  if (Array.isArray(target) && Array.isArray(incoming)) {
    const seen = new Set(target.map((x) => JSON.stringify(x)));
    return [...target, ...incoming.filter((x) => !seen.has(JSON.stringify(x)))];
  }
  if (target && incoming && typeof target === 'object' && typeof incoming === 'object') {
    const out = { ...target };
    for (const [k, v] of Object.entries(incoming)) out[k] = k in target ? mergeJson(target[k], v) : v;
    return out;
  }
  return incoming;
}

/** JSON 配置合并写入：已有文件保留用户的键，非法 JSON 时不覆盖。prepare 可在合并前剔除本工具认领的旧值 */
function writeMergedJson(inst, dest, incoming, prepare = (x) => x) {
  let merged = incoming;
  if (fs.existsSync(dest)) {
    try {
      merged = mergeJson(prepare(JSON.parse(fs.readFileSync(dest, 'utf8').replace(/^\uFEFF/, ''))), incoming);
      inst.note(`已合并进已有的 ${dest}（保留你原有的键）`);
    } catch {
      inst.note(`${dest} 不是合法 JSON，已跳过合并，请手工处理`);
      // 读不懂的文件不动它，但也要登记：否则 --prune 会把它当成本次不再需要的遗留删掉
      inst.keep(dest);
      return;
    }
  }
  inst.write(dest, `${JSON.stringify(merged, null, 2)}\n`);
}

// ---------- manifest / prune ----------

function readManifest(base) {
  const p = path.join(base, MANIFEST);
  if (!fs.existsSync(p)) return { version: 4, platforms: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    // 兼容早期单平台格式
    if (Array.isArray(parsed.files)) {
      return { version: 4, platforms: { [parsed.platform || 'unknown']: { files: parsed.files } } };
    }
    return { version: 4, platforms: parsed.platforms || {} };
  } catch {
    return { version: 4, platforms: {} };
  }
}

/**
 * 清理 V3 遗留产物。
 *
 * V3 用 restore.ps1 安装且不写 manifest，所以 --prune 看不到那些文件。
 * 尤其是旧的 ~/.cursor/skills：不删会与新的 ~/.agents/skills 并存，同名 Skill 重复出现。
 * 清单与 --doctor 共用 core/migration/legacy-v3.json，避免两处漂移。
 */
function migrateLegacy(inst, platform, isProject) {
  if (platform !== 'cursor' || isProject) {
    inst.note('--migrate 目前只处理 Cursor 用户级的 V3 遗留产物，已跳过');
    return;
  }

  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'core', 'migration', 'legacy-v3.json'), 'utf8'));
  const cursorDir = path.join(os.homedir(), '.cursor');
  let removed = 0;

  for (const entry of spec.cursor || []) {
    const target = path.join(cursorDir, entry.path);
    if (!fs.existsSync(target)) continue;
    if (inst.dryRun) {
      console.log(`  [dry-run] 清理 ${entry.type === 'dir' ? '目录' : '文件'} ${target}（${entry.why}）`);
      removed++;
      continue;
    }
    fs.rmSync(target, { recursive: entry.type === 'dir', force: true });
    console.log(`  清理 ${target}（${entry.why}）`);
    removed++;
  }

  removed ? inst.note(`已清理 ${removed} 项 V3 遗留产物`) : console.log('  无 V3 遗留产物');
  for (const k of spec.keep || []) {
    if (fs.existsSync(path.join(cursorDir, k.path))) inst.note(`保留 ~/.cursor/${k.path}：${k.why}`);
  }
}

/** 删完文件后，逐级删掉因此变空的目录（如 V4 的 skills/<分类>/），止于 base；非空目录不动 */
function removeEmptyParents(file, base) {
  const stop = path.resolve(base);
  for (let dir = path.dirname(file); dir.startsWith(stop) && dir !== stop; dir = path.dirname(dir)) {
    try {
      if (fs.readdirSync(dir).length) return;
      fs.rmdirSync(dir);
    } catch { return; }
  }
}

/** 只清理**同一平台**上次装的文件：同一仓库可能同时装了 cursor 与 claude，不能互删 */
function pruneStale(inst, base, previousFiles, current) {
  const now = new Set(current.map((f) => path.resolve(f)));
  const stale = (previousFiles || []).map((f) => path.resolve(base, f)).filter((f) => !now.has(f) && fs.existsSync(f));
  if (!stale.length) { console.log('  无遗留文件需要清理'); return; }
  for (const f of stale) {
    if (inst.dryRun) { console.log('  [dry-run] 删除遗留', f); continue; }
    fs.rmSync(f, { force: true });
    removeEmptyParents(f, base);
    console.log('  删除遗留', f);
  }
}

// ---------- 各平台特有的 hook / 配置 ----------
// 契约与 Skills 的落位由 installPlatform 按 platforms.json 统一处理，这里只放平台独有的部分。

function setupCursor({ inst, base, isProject, policy, spec }) {
  const cursorDir = path.join(base, '.cursor');
  const hooksDir = path.join(cursorDir, 'hooks');

  installCore(inst, path.join(cursorDir, 'core'));
  inst.copyFile(path.join(ROOT, 'adapters', 'cursor', 'hooks', 'guard.js'), path.join(hooksDir, 'guard.js'));
  inst.copyFile(path.join(ROOT, 'adapters', 'cursor', 'hooks', 'session-start.js'), path.join(hooksDir, 'session-start.js'));

  // 用户级 hooks 的相对路径基准是 ~/.cursor/；项目级是仓库根
  const prefix = isProject ? '.cursor' : '.';
  const rendered = renderPlaceholders(
    fs.readFileSync(path.join(ROOT, 'adapters', 'cursor', 'hooks', 'hooks.json'), 'utf8'),
    `${prefix}/hooks`,
    `${prefix}/core`
  );
  inst.write(path.join(cursorDir, 'hooks.json'), rendered);
  const scratch = isProject ? render.externalScratch(base, policy) : {};
  writeMergedJson(inst, path.join(cursorDir, 'sandbox.json'), render.cursorSandbox(policy, scratch.path ? [scratch.path] : []));
  if (scratch.path) inst.note(`Scratch 目录 ${scratch.path} 已加入沙箱可写白名单；以后换目录时请手工删掉 sandbox.json 里的旧路径`);
  if (scratch.rejected) inst.note(`Scratch 目录 ${scratch.rejected} 范围过大或属于受保护位置，未加入沙箱白名单，请换成专用子目录`);
  inst.note('sandbox.json 只约束沙箱内执行的命令；命中 Cursor 命令 allowlist 的命令会跳过沙箱，请保持 allowlist 精简');

  if (!isProject) {
    // Cursor 没有用户级 AGENTS.md：契约以 alwaysApply 规则落位，正文同样取自仓库 AGENTS.md 的受管理块
    inst.write(path.join(base, spec.contract.userRule), render.cursorUserRule());
    inst.note('用户级契约规则已安装。请手工清理 Cursor 设置里的 User Rules——那份长人设会与契约冲突');
  }
}

/** Claude / Codex 的沙箱开关归用户管，安装器不替用户放行，只提示该把目录加到哪里 */
function noteScratch(inst, base, policy, where) {
  const { path: dir, rejected } = render.externalScratch(base, policy);
  if (dir) inst.note(`Scratch 目录 ${dir} 在仓库外：启用沙箱时请手工加入 ${where}`);
  if (rejected) inst.note(`Scratch 目录 ${rejected} 范围过大或属于受保护位置，请换成专用子目录`);
}

function setupClaude({ inst, base, isProject, policy }) {
  const claudeDir = path.join(base, '.claude');

  installCore(inst, path.join(claudeDir, 'core'));
  inst.copyFile(path.join(ROOT, 'adapters', 'claude-code', 'hooks', 'guard.js'), path.join(claudeDir, 'hooks', 'guard.js'));

  const prefix = isProject ? '.claude' : path.join(os.homedir(), '.claude').replace(/\\/g, '/');
  const raw = renderPlaceholders(
    fs.readFileSync(path.join(ROOT, 'adapters', 'claude-code', 'settings.json'), 'utf8'),
    `${prefix}/hooks`,
    `${prefix}/core`
  );
  const incoming = JSON.parse(raw);
  delete incoming._comment;
  incoming.permissions = render.claudePermissions(policy);

  const owned = render.ownedClaudePermissions(policy);
  const ownedScripts = [`${prefix}/hooks/guard.js`, `${prefix}/core/hooks/`];
  const ownsHook = (entry) => (entry?.hooks || []).some((h) => ownedScripts.some((s) => String(h.command || '').includes(s)));
  writeMergedJson(inst, path.join(claudeDir, 'settings.json'), incoming, (current) => {
    for (const [event, entries] of Object.entries(current.hooks || {})) {
      if (Array.isArray(entries)) current.hooks[event] = entries.filter((e) => !ownsHook(e));
    }
    const perms = current.permissions;
    if (!perms || typeof perms !== 'object') return current;
    for (const key of ['ask', 'deny']) {
      if (Array.isArray(perms[key])) perms[key] = perms[key].filter((x) => !owned[key].includes(x));
    }
    return current;
  });

  if (isProject) {
    mergeClaudeMd(inst, path.join(base, 'CLAUDE.md'));
    noteScratch(inst, base, policy, '.claude/settings.local.json 的 sandbox.filesystem.allowWrite');
  } else {
    inst.note('契约以受管理块合并进 ~/.claude/CLAUDE.md，块外你的个人记忆不受影响');
  }
  inst.note('Claude Code 暂不读 .agents/skills，Skills 单独落到 .claude/skills');
}

function setupCodex({ inst, base, isProject, policy }) {
  if (!isProject) {
    // hooks.json 用 git rev-parse 定位仓库内的 shim，只能装在项目级
    inst.note('Codex 用户级只落契约（~/.codex/AGENTS.md）与 Skills（~/.agents/skills）；PreToolUse 门禁需在各仓库做项目级安装');
    inst.note('sandbox + approval 是用户级的边界：参考 adapters/codex/config.toml.example 手工合并到 ~/.codex/config.toml');
    return;
  }
  installCore(inst, path.join(base, '.agents', 'core'));
  inst.copyFile(path.join(ROOT, 'adapters', 'claude-code', 'hooks', 'guard.js'), path.join(base, '.codex', 'hooks', 'guard.js'));
  const incoming = JSON.parse(fs.readFileSync(path.join(ROOT, 'adapters', 'codex', 'hooks.json'), 'utf8'));
  writeMergedJson(inst, path.join(base, '.codex', 'hooks.json'), incoming);

  noteScratch(inst, base, policy, '~/.codex/config.toml 的 [sandbox_workspace_write] writable_roots');
  inst.note('已写入 .codex/hooks.json：首次启动 Codex 后运行 /hooks 信任该 hook，否则不会执行');
  inst.note('sandbox + approval 仍是第一道边界：参考 adapters/codex/config.toml.example 手工合并到 ~/.codex/config.toml');
}

/**
 * DSH（DeepSeek Harness）。
 *
 * 落位依据（随发行版的 @deepseek-ai/dsh-skill-filesystem 与 dsh-agent-instructions）：
 * - 技能根含 <repo>/.agents/skills(200) 与 ~/.agents/skills(500)，只发现一层 <root>/<name>/SKILL.md；
 *   源目录已是扁平布局，因此与 Cursor / Codex 共用 .agents/skills
 * - 指令链：用户级 $DSH_HOME/AGENTS.md → <agentsHome>/AGENTS.md；项目级从 .git 根到 cwd
 *
 * 本平台不落 hook：发行版没有携带 @deepseek-ai/dsh-hooks-claude-code 这类桥接包，
 * 正则门禁在 DSH 上没有执行缝。边界由 DSH 自己的 sandbox 模式与 approval 预设承担，
 * 不要在文档或提示里假装我们的 guard 在这里生效。
 */
function setupDsh({ inst }) {
  inst.note('DSH 对指令与技能都是热加载：换工作目录会在下一次请求前重载项目指令链，技能增删无需重启');
  inst.note('本平台不写 hook：边界是 DSH 的 sandbox 模式（read-only/workspace-write/full）+ approval 预设，不是 core/guard 的正则门禁');
}

function setupGeneric({ inst, base }) {
  installCore(inst, path.join(base, '.agents', 'core'));
  inst.note('该平台无 Hook 适配：请用平台自身的权限/沙箱机制，或在 CI 里调用 .agents/core/guard/evaluate.js');
}

const SETUP = { cursor: setupCursor, claude: setupClaude, codex: setupCodex, dsh: setupDsh, generic: setupGeneric };

function installPlatform(inst, platform, args) {
  const spec = PLATFORM_SPECS[platform];
  const setup = SETUP[platform];
  if (!setup) throw new Error(`adapters/platforms.json 登记了 ${platform}，但 install.js 没有对应的 setup 函数`);

  const isProject = Boolean(args.project);
  const base = isProject ? path.resolve(args.project) : os.homedir();
  setup({ inst, args, spec, base, isProject, policy: render.readPolicy() });

  if (isProject && spec.contract?.project) {
    mergeContract(inst, path.join(base, spec.contract.project), args.force, false);
  } else if (!isProject && spec.contract?.user) {
    mergeContract(inst, path.join(base, spec.contract.user), args.force, true);
  }

  const n = installSkills(inst, path.join(base, spec.skillsDir));
  inst.note(`已安装 ${n} 个 Skill 到 ${spec.skillsDir}`);
  if (spec.agentsDir) {
    const m = installSubagents(inst, path.join(base, spec.agentsDir), platform);
    inst.note(`已安装 ${m} 个 Subagent 到 ${spec.agentsDir}`);
  }
  return base;
}

/**
 * 完成性校验。安装可能被中断（进程被杀、磁盘满、权限不足），
 * 而"装了一半"比"没装"更危险：Skills 缺失不会报错，只会让 agent 静默变笨。
 */
function verifyInstall(inst, base, spec) {
  const sourceSkills = listSkillDirs().length;
  const writtenSkills = inst.written.filter((f) => path.basename(f) === 'SKILL.md').length;
  const problems = [];

  if (writtenSkills !== sourceSkills) {
    problems.push(`Skill 数不符：源 ${sourceSkills} 个，实际写入 ${writtenSkills} 个`);
  }
  if (spec.agentsDir) {
    const agentsDir = path.resolve(base, spec.agentsDir);
    const writtenAgents = inst.written.filter((f) => path.dirname(path.resolve(f)) === agentsDir).length;
    const sourceAgents = render.listSubagents().length;
    if (writtenAgents !== sourceAgents) problems.push(`Subagent 数不符：源 ${sourceAgents} 个，实际写入 ${writtenAgents} 个`);
  }
  const absent = inst.written.filter((f) => !fs.existsSync(f));
  if (absent.length) {
    problems.push(`${absent.length} 个文件未落盘，例如 ${path.relative(base, absent[0])}`);
  }

  if (problems.length) {
    console.error('\n安装未完成:');
    for (const p of problems) console.error('  -', p);
    console.error('请重新运行安装命令；若用了管道，注意 PowerShell 的 Select-Object -First 会终止上游进程。');
    return false;
  }
  console.log(`\n校验通过: ${inst.written.length} 个文件已落盘，含 ${writtenSkills} 个 Skill`);
  return true;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.platform) { usage(); process.exit(args.platform ? 0 : 1); }
  if (!PLATFORMS.includes(args.platform)) { console.error('不支持的平台:', args.platform); process.exit(1); }
  if (args.project && !fs.existsSync(args.project)) { console.error('目标仓库不存在:', args.project); process.exit(1); }
  if (args.target && args.target !== 'user') {
    console.error(`--target 只接受 user；项目级请用 --project <dir>（收到: ${args.target}）`); process.exit(1);
  }
  if (args.target && args.project) { console.error('--target user 与 --project 不能同时使用'); process.exit(1); }
  const spec = PLATFORM_SPECS[args.platform];
  if (!args.project && !spec.scopes.includes('user')) {
    console.error(`${args.platform} 需要 --project <dir>（只支持项目级安装）`); process.exit(1);
  }

  const inst = new Installer(args.dryRun);
  console.log(`安装 ${spec.label}（${args.project ? '项目级: ' + path.resolve(args.project) : '用户级'}）`);

  // 先清理再安装：否则旧 Skills 目录会与新位置并存
  if (args.migrate) migrateLegacy(inst, args.platform, Boolean(args.project));

  const base = installPlatform(inst, args.platform, args);

  const manifestPath = path.join(base, MANIFEST);
  const previous = readManifest(base);
  const previousFiles = previous.platforms[args.platform]?.files || [];

  if (args.prune) pruneStale(inst, base, previousFiles, inst.written);

  if (!args.dryRun) {
    previous.platforms[args.platform] = {
      installedAt: new Date().toISOString(),
      files: inst.written.map((f) => path.relative(base, f).replace(/\\/g, '/')),
    };
    fs.writeFileSync(manifestPath, `${JSON.stringify(previous, null, 2)}\n`);
    console.log('  写入', manifestPath);
  }

  if (!args.dryRun && !verifyInstall(inst, base, spec)) process.exit(1);

  if (inst.notes.length) {
    console.log('\n注意:');
    for (const n of inst.notes) console.log('  -', n);
  }

  console.log('\n下一步:');
  console.log('  node scripts/validate.js --doctor    # 体检实际生效的配置');
  if (spec.nextStep) console.log(`  ${spec.nextStep}`);
  if (!args.prune && previousFiles.length) {
    console.log('  上次安装留有记录，可加 --prune 清理该平台已不需要的文件');
  }
}

try { main(); } catch (err) { console.error('安装失败:', err.message); process.exit(1); }
