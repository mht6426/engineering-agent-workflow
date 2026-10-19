#!/usr/bin/env node
'use strict';

/**
 * 跨平台安装器（取代 restore.ps1 / restore.sh / install-portable.*）。
 *
 * 设计要点：
 * - 一份来源，多平台落位：Skills 优先装到跨工具约定目录 `.agents/skills`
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

const ROOT = path.resolve(__dirname, '..');
const MANIFEST = '.agent-workflow-manifest.json';
const BLOCK_START = '<!-- managed:engineering-agent-workflow:start -->';
const BLOCK_END = '<!-- managed:engineering-agent-workflow:end -->';

const PLATFORMS = ['cursor', 'claude', 'codex', 'generic'];

function usage() {
  console.log(`用法: node scripts/install.js --platform <${PLATFORMS.join('|')}> [选项]

选项:
  --target user            安装到用户级目录（默认；codex/generic 需配合 --project）
  --project <dir>          安装到指定仓库（项目级）
  --prune                  删除上次安装留下、本次不再需要的文件（依据 manifest）
  --migrate                清理 V3 遗留产物（V3 不写 manifest，--prune 覆盖不到）
  --dry-run                只打印将要做什么
  --force                  覆盖已存在的非受管理文件

落位:
  cursor  user     ~/.cursor/{core,hooks,hooks.json,sandbox.json,rules,agents} + ~/.agents/skills
  cursor  project  <repo>/.cursor/{core,hooks,hooks.json,sandbox.json} + <repo>/.agents/skills + AGENTS.md
  claude  user     ~/.claude/{core,hooks,settings.json,skills}
  claude  project  <repo>/.claude/{core,hooks,settings.json,skills} + AGENTS.md + CLAUDE.md
  codex   project  <repo>/.codex/{hooks,hooks.json} + <repo>/.agents/{skills,core} + AGENTS.md
  generic project  <repo>/.agents/{skills,core} + AGENTS.md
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

  note(msg) { this.notes.push(msg); }
}

/** 只装运行时需要的部分：策略、判定引擎、共享 hook。测试与 schema 留在仓库 */
function installCore(inst, coreDest) {
  inst.copyFile(path.join(ROOT, 'core', 'policy', 'agent-policy.json'), path.join(coreDest, 'policy', 'agent-policy.json'));
  inst.copyFile(path.join(ROOT, 'core', 'guard', 'evaluate.js'), path.join(coreDest, 'guard', 'evaluate.js'));
  inst.copyFile(path.join(ROOT, 'core', 'hooks', 'format-edited.js'), path.join(coreDest, 'hooks', 'format-edited.js'));
}

/** Skills 落位：cursor/codex/generic 用跨工具约定 .agents/skills；claude 用自己的目录 */
function skillsDest(platform, base) {
  return platform === 'claude' ? path.join(base, '.claude', 'skills') : path.join(base, '.agents', 'skills');
}

function installSkills(inst, dest) {
  const skillsRoot = path.join(ROOT, 'skills');
  const dirs = [];
  (function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (ent.name === 'SKILL.md') dirs.push(path.dirname(p));
    }
  })(skillsRoot);

  for (const srcDir of dirs) {
    // Claude 目录不支持嵌套分类，用扁平的 skill 名；其余保留分类路径
    const rel = path.relative(skillsRoot, srcDir);
    const target = dest.endsWith(path.join('.claude', 'skills'))
      ? path.join(dest, path.basename(srcDir))
      : path.join(dest, rel);
    inst.copyTree(srcDir, target);
  }
  return dirs.length;
}

function renderPlaceholders(text, hooksDir, coreDir) {
  return text.replace(/\{\{HOOKS_DIR\}\}/g, hooksDir).replace(/\{\{CORE_DIR\}\}/g, coreDir);
}

/** AGENTS.md：只替换受管理块，用户写的构建/测试/坑保持原样 */
function mergeAgentsMd(inst, dest, force) {
  const tmpl = fs.readFileSync(path.join(ROOT, 'templates', 'AGENTS.md.tmpl'), 'utf8');
  const blockMatch = tmpl.match(new RegExp(`${BLOCK_START}[\\s\\S]*?${BLOCK_END}`));
  const block = blockMatch ? blockMatch[0] : '';

  if (!fs.existsSync(dest)) {
    inst.write(dest, tmpl);
    inst.note(`已创建 ${dest}——请把 TODO 换成该仓库真实的 build / test 命令`);
    return;
  }

  const current = fs.readFileSync(dest, 'utf8');
  if (current.includes(BLOCK_START)) {
    const updated = current.replace(new RegExp(`${BLOCK_START}[\\s\\S]*?${BLOCK_END}`), block);
    if (updated === current) { console.log('  跳过（受管理块已是最新）', dest); return; }
    inst.write(dest, updated);
    return;
  }

  if (!force) {
    inst.write(dest, `${current.trimEnd()}\n\n${block}\n`);
    inst.note(`已向已有的 ${dest} 追加受管理块，未改动你原有内容`);
    return;
  }
  inst.write(dest, tmpl);
}

function mergeClaudeMd(inst, dest) {
  const tmpl = fs.readFileSync(path.join(ROOT, 'adapters', 'claude-code', 'CLAUDE.md.tmpl'), 'utf8');
  if (!fs.existsSync(dest)) { inst.write(dest, tmpl); return; }

  const current = fs.readFileSync(dest, 'utf8');
  if (/^\s*@AGENTS\.md/m.test(current)) { console.log('  跳过（已导入 AGENTS.md）', dest); return; }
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

/** 把 policy.sandbox 渲染成 Cursor sandbox.json 的字段 */
function renderCursorSandbox() {
  const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'core', 'policy', 'agent-policy.json'), 'utf8'));
  const s = policy.sandbox || {};
  const net = s.network || {};
  return {
    type: s.filesystem?.write === 'readonly' ? 'workspace_readonly' : 'workspace_readwrite',
    networkPolicy: { default: net.default || 'deny', allow: net.allow || [], deny: net.deny || [] },
  };
}

/** JSON 配置合并写入：已有文件保留用户的键，非法 JSON 时不覆盖 */
function writeMergedJson(inst, dest, incoming) {
  let merged = incoming;
  if (fs.existsSync(dest)) {
    try {
      merged = mergeJson(JSON.parse(fs.readFileSync(dest, 'utf8')), incoming);
      inst.note(`已合并进已有的 ${dest}（保留你原有的键）`);
    } catch {
      inst.note(`${dest} 不是合法 JSON，已跳过合并，请手工处理`);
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

/** 只清理**同一平台**上次装的文件：同一仓库可能同时装了 cursor 与 claude，不能互删 */
function pruneStale(inst, base, previousFiles, current) {
  const now = new Set(current.map((f) => path.resolve(f)));
  const stale = (previousFiles || []).map((f) => path.resolve(base, f)).filter((f) => !now.has(f) && fs.existsSync(f));
  if (!stale.length) { console.log('  无遗留文件需要清理'); return; }
  for (const f of stale) {
    if (inst.dryRun) { console.log('  [dry-run] 删除遗留', f); continue; }
    fs.rmSync(f, { force: true });
    console.log('  删除遗留', f);
  }
}

// ---------- 各平台安装 ----------

function installCursor(inst, args) {
  const isProject = Boolean(args.project);
  const base = isProject ? path.resolve(args.project) : path.join(os.homedir());
  const cursorDir = isProject ? path.join(base, '.cursor') : path.join(base, '.cursor');
  const hooksDir = path.join(cursorDir, 'hooks');
  const coreDir = path.join(cursorDir, 'core');

  installCore(inst, coreDir);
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
  writeMergedJson(inst, path.join(cursorDir, 'sandbox.json'), renderCursorSandbox());
  inst.note('sandbox.json 只约束沙箱内执行的命令；命中 Cursor 命令 allowlist 的命令会跳过沙箱，请保持 allowlist 精简');

  if (!isProject) {
    inst.copyTree(path.join(ROOT, 'adapters', 'cursor', 'rules'), path.join(cursorDir, 'rules'));
    inst.copyTree(path.join(ROOT, 'adapters', 'cursor', 'agents'), path.join(cursorDir, 'agents'));
    inst.note('用户级 Rules / Agents 已安装。请手工清理 Cursor 设置里的 User Rules——那份长人设会与 AGENTS.md 冲突');
  } else {
    mergeAgentsMd(inst, path.join(base, 'AGENTS.md'), args.force);
  }

  const n = installSkills(inst, skillsDest('cursor', base));
  inst.note(`已安装 ${n} 个 Skill 到 .agents/skills（Cursor 与 Codex 共用同一份）`);
  return base;
}

function installClaude(inst, args) {
  const isProject = Boolean(args.project);
  const base = isProject ? path.resolve(args.project) : os.homedir();
  const claudeDir = path.join(base, '.claude');
  const hooksDir = path.join(claudeDir, 'hooks');
  const coreDir = path.join(claudeDir, 'core');

  installCore(inst, coreDir);
  inst.copyFile(path.join(ROOT, 'adapters', 'claude-code', 'hooks', 'guard.js'), path.join(hooksDir, 'guard.js'));

  const prefix = isProject ? '.claude' : path.join(os.homedir(), '.claude').replace(/\\/g, '/');
  const raw = renderPlaceholders(
    fs.readFileSync(path.join(ROOT, 'adapters', 'claude-code', 'settings.json'), 'utf8'),
    `${prefix}/hooks`,
    `${prefix}/core`
  );
  const incoming = JSON.parse(raw);
  delete incoming._comment;

  writeMergedJson(inst, path.join(claudeDir, 'settings.json'), incoming);

  if (isProject) {
    mergeAgentsMd(inst, path.join(base, 'AGENTS.md'), args.force);
    mergeClaudeMd(inst, path.join(base, 'CLAUDE.md'));
  } else {
    inst.note('用户级不写 ~/.claude/CLAUDE.md（那是你的个人记忆）；项目级安装会写入 @AGENTS.md 导入');
  }

  const n = installSkills(inst, skillsDest('claude', base));
  inst.note(`已安装 ${n} 个 Skill 到 .claude/skills（Claude Code 暂不读 .agents/skills）`);
  return base;
}

function installCodex(inst, args) {
  if (!args.project) throw new Error('codex 需要 --project <dir>（AGENTS.md 与 .agents/skills 都是仓库级）');
  const base = path.resolve(args.project);

  installCore(inst, path.join(base, '.agents', 'core'));
  inst.copyFile(path.join(ROOT, 'adapters', 'claude-code', 'hooks', 'guard.js'), path.join(base, '.codex', 'hooks', 'guard.js'));
  const incoming = JSON.parse(fs.readFileSync(path.join(ROOT, 'adapters', 'codex', 'hooks.json'), 'utf8'));
  writeMergedJson(inst, path.join(base, '.codex', 'hooks.json'), incoming);
  mergeAgentsMd(inst, path.join(base, 'AGENTS.md'), args.force);
  const n = installSkills(inst, skillsDest('codex', base));

  inst.note(`已安装 ${n} 个 Skill 到 .agents/skills（Codex 官方位置）`);
  inst.note('已写入 .codex/hooks.json：首次启动 Codex 后运行 /hooks 信任该 hook，否则不会执行');
  inst.note('sandbox + approval 仍是第一道边界：参考 adapters/codex/config.toml.example 手工合并到 ~/.codex/config.toml');
  return base;
}

function installGeneric(inst, args) {
  if (!args.project) throw new Error('generic 需要 --project <dir>');
  const base = path.resolve(args.project);
  installCore(inst, path.join(base, '.agents', 'core'));
  mergeAgentsMd(inst, path.join(base, 'AGENTS.md'), args.force);
  const n = installSkills(inst, skillsDest('generic', base));
  inst.note(`已安装 ${n} 个 Skill 到 .agents/skills`);
  inst.note('该平台无 Hook 适配：请用平台自身的权限/沙箱机制，或在 CI 里调用 .agents/core/guard/evaluate.js');
  return base;
}

/**
 * 完成性校验。安装可能被中断（进程被杀、磁盘满、权限不足），
 * 而"装了一半"比"没装"更危险：Skills 缺失不会报错，只会让 agent 静默变笨。
 */
function verifyInstall(inst, base) {
  const sourceSkills = walkCount(path.join(ROOT, 'skills'));
  const writtenSkills = inst.written.filter((f) => path.basename(f) === 'SKILL.md').length;
  const problems = [];

  if (writtenSkills !== sourceSkills) {
    problems.push(`Skill 数不符：源 ${sourceSkills} 个，实际写入 ${writtenSkills} 个`);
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

function walkCount(dir) {
  let n = 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) n += walkCount(path.join(dir, ent.name));
    else if (ent.name === 'SKILL.md') n++;
  }
  return n;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.platform) { usage(); process.exit(args.platform ? 0 : 1); }
  if (!PLATFORMS.includes(args.platform)) { console.error('不支持的平台:', args.platform); process.exit(1); }
  if (args.project && !fs.existsSync(args.project)) { console.error('目标仓库不存在:', args.project); process.exit(1); }
  if (!args.project && ['codex', 'generic'].includes(args.platform)) {
    console.error(`${args.platform} 需要 --project <dir>`); process.exit(1);
  }

  const inst = new Installer(args.dryRun);
  console.log(`安装 ${args.platform}（${args.project ? '项目级: ' + path.resolve(args.project) : '用户级'}）`);

  // 先清理再安装：否则旧 Skills 目录会与新位置并存
  if (args.migrate) migrateLegacy(inst, args.platform, Boolean(args.project));

  let base;
  switch (args.platform) {
    case 'cursor': base = installCursor(inst, args); break;
    case 'claude': base = installClaude(inst, args); break;
    case 'codex': base = installCodex(inst, args); break;
    default: base = installGeneric(inst, args);
  }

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

  if (!args.dryRun && !verifyInstall(inst, base)) process.exit(1);

  if (inst.notes.length) {
    console.log('\n注意:');
    for (const n of inst.notes) console.log('  -', n);
  }

  console.log('\n下一步:');
  console.log('  node scripts/validate.js --doctor    # 体检实际生效的配置');
  if (args.platform === 'cursor') console.log('  重启 Cursor 以加载 Hooks 与 Rules');
  if (!args.prune && previousFiles.length) {
    console.log('  上次安装留有记录，可加 --prune 清理该平台已不需要的文件');
  }
}

try { main(); } catch (err) { console.error('安装失败:', err.message); process.exit(1); }
