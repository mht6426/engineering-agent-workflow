#!/usr/bin/env node
'use strict';

/**
 * 验证门：本轮改了代码却没跑过构建 / 测试，就不让 agent 宣布完成。
 *
 * 编辑后记"未验证"，执行构建 / 测试命令后清除；Stop 时仍未验证则退回一次。
 * 第二次 Stop 放行（Claude / Codex 的 stop_hook_active、Cursor 的 loop_count）：
 * 有些仓库确实跑不了测试，agent 说明原因即可，不能卡死会话。
 *
 * 平台输入带退出码时（或事件本身就是失败事件），失败的验证不算数，退回时明确指出哪条命令失败；
 * 拿不到退出码时只认命令被执行过，结果由 agent 在答复里如实报告。
 *
 * 工作区卫生：用户提交提示词时记下仓库里已有的未跟踪文件；Stop 时若多出新的未跟踪文件
 * 或被 .gitignore 忽略的日志 / 转储文件，一并退回一次，让 agent 删掉中间文件或说明为何保留。只提醒、从不删除。
 * 整个被忽略的目录（build/、node_modules/ 等）与项目声明的 Scratch 目录不查。
 * 不是 git 仓库、git 不可用或超时则跳过这项检查。
 *
 * 状态按会话存在临时目录；缺会话 ID 或任何异常都放行：这是质量护栏，不是安全门禁。
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const CODE_FILE = /\.(c|h|cc|cpp|cxx|hpp|hxx|py|pyi|js|cjs|mjs|jsx|ts|cts|mts|tsx|go|rs|java|kt|cs)$|(^|[\\/])(CMakeLists\.txt|Makefile|meson\.build|pyproject\.toml|setup\.py)$|\.cmake$/i;
const VERIFY_COMMAND = new RegExp([
  String.raw`\b(make|gmake|ninja|ctest|pytest|py\.test|tox|nox)\b`,
  String.raw`\bcmake\s+--build\b`,
  String.raw`\bmeson\s+(compile|test)\b`,
  String.raw`\bpython[\d.]*\s+-m\s+(pytest|unittest|compileall|py_compile)\b`,
  String.raw`\b(gcc|g\+\+|clang|clang\+\+|cc)\s.*-(c|o)\b`,
  String.raw`\b(mypy|ruff\s+check|pyright|clang-tidy)\b`,
  String.raw`\b(npm|pnpm|yarn|bun)\s+(run\s+)?(test|build|check|lint|typecheck)\b`,
  String.raw`\bnode\s+--test\b`,
  String.raw`\b(npx|pnpm|yarn|bunx)\s+(jest|vitest|mocha|tsc|eslint)\b`,
  String.raw`\bgo\s+(test|build|vet)\b`,
  String.raw`\bcargo\s+(test|build|check|clippy|nextest)\b`,
  String.raw`\b(mvnw?|gradlew?)\b.*\b(test|build|check|verify|compile|package)\b`,
  String.raw`\bdotnet\s+(test|build)\b`,
].join('|'));

const platformArg = process.argv.indexOf('--platform');
const platform = platformArg > 0 ? process.argv[platformArg + 1] : 'claude';

function stateFile(input) {
  const id = input.session_id || input.conversation_id || input.sessionId;
  if (!id) return null;
  const dir = process.env.EAW_STATE_DIR || path.join(os.tmpdir(), 'eaw-verify');
  return path.join(dir, `${crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 16)}.json`);
}

const load = (file) => {
  try { return { edited: [], ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { return { edited: [] }; }
};
function save(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state));
}

/** 从目标仓库 AGENTS.md 的 Build / Test 段取出声明的命令，用于识别与提示 */
function declaredCommands(cwd) {
  for (let dir = path.resolve(cwd || '.'); ; dir = path.dirname(dir)) {
    const file = path.join(dir, 'AGENTS.md');
    if (fs.existsSync(file)) {
      const text = fs.readFileSync(file, 'utf8');
      const out = [];
      // 标题里出现 build / test 即可（如 `## 本仓库的 build / test`）；命令行尾的 # 注释不算命令
      for (const m of text.matchAll(/^##[ \t]+[^\n]*\b(?:Build|Test)\b[^\n]*\n+```\w*\r?\n([\s\S]*?)```/gim)) {
        out.push(...m[1].split(/\r?\n/).map((l) => l.replace(/(^|\s)#.*$/, '').trim()).filter(Boolean));
      }
      return out;
    }
    if (fs.existsSync(path.join(dir, '.git')) || path.dirname(dir) === dir) return [];
  }
}

const isVerify = (cmd, declared) =>
  VERIFY_COMMAND.test(cmd) || declared.some((d) => cmd.includes(d.split(/\s+/).slice(0, 2).join(' ')));

/** 命令退出码；平台没给时返回 null。字段名随平台与版本不同，逐个尝试 */
function exitCode(input) {
  if (/failure/i.test(String(input.hook_event_name || ''))) return 1;
  const tr = input.tool_response && typeof input.tool_response === 'object' ? input.tool_response : {};
  for (const v of [input.exit_code, input.exitCode, tr.exit_code, tr.exitCode, tr.returncode]) {
    if (v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v))) return Number(v);
  }
  return null;
}

/** 从 start 向上找含 name 的目录，止于仓库根；找不到返回 null */
function findUp(start, name) {
  for (let dir = path.resolve(start || '.'); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, name))) return dir;
    if (fs.existsSync(path.join(dir, '.git')) || path.dirname(dir) === dir) return null;
  }
}

/**
 * 项目 AGENTS.md 里单独一行的 `Scratch: <路径>`，返回绝对路径；没声明返回 null。
 * 注释与契约受管理块里的示例不算声明。安装器也用它渲染沙箱白名单，保证两边解析一致。
 */
function scratchDir(cwd) {
  const dir = findUp(cwd, 'AGENTS.md');
  if (!dir) return null;
  const text = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8')
    .replace(/<!-- managed:([\w-]+):start -->[\s\S]*?<!-- managed:\1:end -->/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const m = text.match(/^[ \t]*(?:[-*][ \t]+)?Scratch:[ \t]*(\S.*?)[ \t]*$/im);
  const value = m && m[1].replace(/^(["'`])(.*)\1$/, '$2');
  return value ? path.resolve(dir, value.replace(/^~(?=$|[\\/])/, () => os.homedir())) : null;
}

const isInside = (file, dir) => {
  const rel = path.relative(dir, file);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};

const IGNORED_LEFTOVER = /\.(log|tmp|dump|dmp|trace)$/i;

/**
 * 可能是中间产物的文件（仓库相对路径）：未被跟踪的，加上被忽略的日志 / 转储。
 * --ignored=matching 把整个被忽略的目录折叠成一项，不会展开 build/、node_modules/。
 * 不是 git 仓库或 git 不可用时返回 null。
 */
function untrackedFiles(cwd) {
  if (!cwd) return null;
  const r = spawnSync('git', ['-C', cwd, 'status', '--porcelain', '-z', '--untracked-files=all', '--ignored=matching'], {
    encoding: 'utf8', timeout: 2500, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
  });
  if (r.error || r.status !== 0) return null;
  const files = r.stdout.split('\0')
    .filter((e) => e.startsWith('?? ') || (e.startsWith('!! ') && IGNORED_LEFTOVER.test(e)))
    .map((e) => e.slice(3));
  const scratch = scratchDir(cwd);
  const root = scratch && findUp(cwd, '.git');
  return root ? files.filter((f) => !isInside(path.join(root, f), scratch)) : files;
}

function editedPaths(input) {
  const ti = input.tool_input || {};
  if (input.file_path) return [input.file_path];
  if (/^apply_patch$/i.test(input.tool_name || '')) {
    return [...String(ti.command || ti.patch || '').matchAll(/^\*\*\* (?:Add|Update) File: (.+)$/gm)].map((m) => m[1].trim());
  }
  return [ti.file_path || ti.notebook_path].filter(Boolean);
}

/** 返回要输出给平台的 JSON（null 表示不输出） */
function handle(input) {
  const file = stateFile(input);
  if (!file) return null;
  const event = String(input.hook_event_name || '');
  const cwd = input.cwd || (input.workspace_roots || [])[0];
  const state = load(file);

  // 提交提示词：agent 动手之前记下已有的未跟踪文件，Stop 时只追问本轮新增的
  if (/^(beforeSubmitPrompt|UserPromptSubmit)$/i.test(event)) {
    const baseline = untrackedFiles(cwd);
    save(file, { ...state, baseline: baseline || undefined });
    return platform === 'cursor' ? { continue: true } : null;
  }

  if (/^stop$/i.test(event)) {
    const retried = input.stop_hook_active === true || Number(input.loop_count) > 0;
    if (retried) { fs.rmSync(file, { force: true }); return null; }
    const reasons = [];
    if (state.edited.length) {
      const declared = declaredCommands(cwd);
      const hint = declared.length ? `仓库 AGENTS.md 声明的命令：${declared.join('；')}。` : '仓库 AGENTS.md 未声明 build/test 命令。';
      const files = `${state.edited.slice(0, 3).join(', ')}${state.edited.length > 3 ? ' 等' : ''}`;
      reasons.push(state.failed
        ? `本轮改了 ${files}，最近一次验证 \`${state.failed.command}\` 失败（退出码 ${state.failed.code}）。`
          + '请修复后重新运行；修不了就如实报告失败输出与原因，不要声称已完成。'
        : `本轮改了 ${files}，之后没有运行构建或测试。`
          + `${hint}请运行并如实报告结果；确实无法运行就说明原因与风险，不要声称已完成。`);
    }
    const now = state.baseline ? untrackedFiles(cwd) : null;
    const added = now ? now.filter((f) => !state.baseline.includes(f)) : [];
    if (added.length) {
      reasons.push(`本轮新增了 ${added.length} 个未被 git 跟踪的文件：${added.slice(0, 5).join(', ')}${added.length > 5 ? ' 等' : ''}。`
        + '只删除你自己创建的中间文件（复现脚本、日志、调试输出、临时数据），'
        + `以后写到 ${scratchDir(cwd) || '平台 scratch 目录或系统临时目录'}；`
        + '用户要求的交付物、不是你创建的文件一律保留，并在答复里列出路径与原因。');
    }
    if (!reasons.length) { fs.rmSync(file, { force: true }); return null; }
    const reason = reasons.join('\n');
    return platform === 'cursor' ? { followup_message: reason } : { decision: 'block', reason };
  }

  const command = input.command || input.tool_input?.command;
  if (command && !/^apply_patch$/i.test(input.tool_name || '')) {
    if (state.edited.length && isVerify(String(command), declaredCommands(cwd))) {
      const code = exitCode(input);
      save(file, code
        ? { ...state, failed: { command: String(command).slice(0, 120), code } }
        : { ...state, edited: [], failed: undefined });
    }
    return null;
  }

  const code = editedPaths(input).filter((p) => CODE_FILE.test(p)).map((p) => path.basename(p));
  if (code.length) save(file, { ...state, edited: [...new Set([...state.edited, ...code])] });
  return null;
}

if (require.main === module) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (c) => { raw += c; });
  process.stdin.on('end', () => {
    let out = null;
    try { out = handle(JSON.parse(raw.replace(/^\uFEFF/, '') || '{}')); } catch { /* 质量护栏：异常放行 */ }
    if (out) process.stdout.write(JSON.stringify(out));
    else if (platform === 'cursor') process.stdout.write('{}');
  });
}

module.exports = { handle, isVerify, declaredCommands, exitCode, untrackedFiles, scratchDir, isInside, CODE_FILE };
