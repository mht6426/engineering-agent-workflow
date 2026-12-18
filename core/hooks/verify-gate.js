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
 * 状态按会话存在临时目录；缺会话 ID 或任何异常都放行：这是质量护栏，不是安全门禁。
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CODE_FILE = /\.(c|h|cc|cpp|cxx|hpp|hxx|py|pyi)$|(^|[\\/])(CMakeLists\.txt|Makefile|meson\.build|pyproject\.toml|setup\.py)$|\.cmake$/i;
const VERIFY_COMMAND = new RegExp([
  String.raw`\b(make|gmake|ninja|ctest|pytest|py\.test|tox|nox)\b`,
  String.raw`\bcmake\s+--build\b`,
  String.raw`\bmeson\s+(compile|test)\b`,
  String.raw`\bpython[\d.]*\s+-m\s+(pytest|unittest|compileall|py_compile)\b`,
  String.raw`\b(gcc|g\+\+|clang|clang\+\+|cc)\s.*-(c|o)\b`,
  String.raw`\b(mypy|ruff\s+check|pyright|clang-tidy)\b`,
].join('|'));

const platformArg = process.argv.indexOf('--platform');
const platform = platformArg > 0 ? process.argv[platformArg + 1] : 'claude';

function stateFile(input) {
  const id = input.session_id || input.conversation_id || input.sessionId;
  if (!id) return null;
  const dir = process.env.EAW_STATE_DIR || path.join(os.tmpdir(), 'eaw-verify');
  return path.join(dir, `${crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 16)}.json`);
}

const load = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { edited: [] }; } };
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
      for (const m of text.matchAll(/^##\s+(Build|Test)\b[^\n]*\n+```\w*\n([\s\S]*?)```/gim)) {
        out.push(...m[2].split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));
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

  if (/^stop$/i.test(event)) {
    const retried = input.stop_hook_active === true || Number(input.loop_count) > 0;
    if (!state.edited.length || retried) { fs.rmSync(file, { force: true }); return null; }
    const declared = declaredCommands(cwd);
    const hint = declared.length ? `仓库 AGENTS.md 声明的命令：${declared.join('；')}。` : '仓库 AGENTS.md 未声明 build/test 命令。';
    const files = `${state.edited.slice(0, 3).join(', ')}${state.edited.length > 3 ? ' 等' : ''}`;
    const reason = state.failed
      ? `本轮改了 ${files}，最近一次验证 \`${state.failed.command}\` 失败（退出码 ${state.failed.code}）。`
        + '请修复后重新运行；修不了就如实报告失败输出与原因，不要声称已完成。'
      : `本轮改了 ${files}，之后没有运行构建或测试。`
        + `${hint}请运行并如实报告结果；确实无法运行就说明原因与风险，不要声称已完成。`;
    return platform === 'cursor' ? { followup_message: reason } : { decision: 'block', reason };
  }

  const command = input.command || input.tool_input?.command;
  if (command && !/^apply_patch$/i.test(input.tool_name || '')) {
    if (state.edited.length && isVerify(String(command), declaredCommands(cwd))) {
      const code = exitCode(input);
      save(file, code ? { edited: state.edited, failed: { command: String(command).slice(0, 120), code } } : { edited: [] });
    }
    return null;
  }

  const code = editedPaths(input).filter((p) => CODE_FILE.test(p)).map((p) => path.basename(p));
  if (code.length) save(file, { edited: [...new Set([...state.edited, ...code])], failed: state.failed });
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

module.exports = { handle, isVerify, declaredCommands, exitCode, CODE_FILE };
