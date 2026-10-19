#!/usr/bin/env node
'use strict';

/**
 * Claude Code / Codex PreToolUse → 平台无关判定引擎的适配 shim。
 *
 * 两个平台的 hook 协议同形，共用本文件，用 --platform 区分（缺省 claude）：
 *   输入:  { hook_event_name, tool_name, tool_input: {...} }
 *   输出:  { hookSpecificOutput: { hookEventName, permissionDecision, permissionDecisionReason } }
 *
 * 只用来"收紧"，从不放宽：
 * - 判定为 allow 时不输出任何内容，交回平台默认权限流程。显式返回 allow 会跳过
 *   Claude Code 本该出现的权限提示，等于替用户自动批准
 * - Codex 不支持 ask（返回 ask 会被记为 hook 失败并继续执行），shell 的 ask 按策略降级；
 *   MCP 的 ask 不输出，交给 Codex 原生审批
 */

const path = require('path');
const fs = require('fs');

const platformArg = process.argv.indexOf('--platform');
const PLATFORM = platformArg > 0 ? String(process.argv[platformArg + 1] || 'claude') : 'claude';

function resolveEngine() {
  const candidates = [
    process.env.AGENT_GUARD_ROOT && path.join(process.env.AGENT_GUARD_ROOT, 'guard', 'evaluate.js'),
    path.join(__dirname, '..', 'core', 'guard', 'evaluate.js'), // 安装后：.claude/core + .claude/hooks
    path.join(__dirname, '..', '..', '.agents', 'core', 'guard', 'evaluate.js'), // codex：.codex/hooks + .agents/core
    path.join(__dirname, '..', '..', '..', 'core', 'guard', 'evaluate.js'), // 仓库内
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) return null;
  try { return require(found); } catch { return null; }
}

const readStdin = () =>
  new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { data += c; });
    process.stdin.on('end', () => resolve(data.replace(/^\uFEFF/, '')));
  });

function emit(decision, reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: decision,
      permissionDecisionReason: reason,
    },
  }));
}

function deny(reason) {
  // exit 2 + stderr 阻断，优先级高于 settings 里的 allow 规则；两个平台都认
  process.stderr.write(`${reason}\n`);
  emit('deny', reason);
  process.exit(2);
}

/** Codex apply_patch 的 command 是补丁正文，从文件头里取出所有目标路径 */
function patchTargets(patch) {
  return [...String(patch || '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map((m) => m[1].trim());
}

const WRITE_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit)$/i;

/** 把工具调用映射到引擎的判定入口，返回 { result, event } */
function evaluate(engine, toolName, toolInput) {
  const tool = String(toolName || '');
  const allow = { decision: 'allow', reason: '', ruleId: null };

  if (/^Bash$/i.test(tool)) {
    return { result: engine.evaluateShell(toolInput.command || ''), event: 'shell' };
  }
  if (/^(Read|NotebookRead)$/i.test(tool)) {
    return { result: engine.evaluateFileRead(toolInput.file_path || toolInput.path || ''), event: 'read' };
  }
  if (WRITE_TOOLS.test(tool) && engine.evaluateFileWrite) {
    return { result: engine.evaluateFileWrite(toolInput.file_path || toolInput.notebook_path || ''), event: 'write' };
  }
  if (/^apply_patch$/i.test(tool) && engine.evaluateFileWrite) {
    for (const target of patchTargets(toolInput.command)) {
      const r = engine.evaluateFileWrite(target);
      if (r.decision === 'deny') return { result: r, event: 'write' };
    }
    return { result: allow, event: 'write' };
  }
  if (tool.startsWith('mcp__')) {
    // MCP 工具名形如 mcp__<server>__<tool>
    const [, server, mcpTool] = tool.split('__');
    return { result: engine.evaluateMcp({ server, tool: mcpTool }), event: 'mcp' };
  }
  return { result: allow, event: 'other' };
}

readStdin().then((raw) => {
  let input = {};
  try { input = raw ? JSON.parse(raw) : {}; } catch (err) {
    const msg = `门禁无法解析 hook 输入：${err.message}`;
    if (PLATFORM === 'claude') emit('ask', msg);
    else deny(`${msg}，已拦截`);
    return;
  }

  const toolName = input.tool_name || input.toolName;
  const engine = resolveEngine();
  if (!engine) {
    const msg = '安全门禁未就绪：未找到 core/guard/evaluate.js，请重新运行 scripts/install.js';
    if (PLATFORM === 'claude') emit('ask', msg);
    else if (/^Bash$/i.test(String(toolName || ''))) deny(msg);
    return;
  }

  const { result: raw0, event } = evaluate(engine, toolName, input.tool_input || input.toolInput || {});
  const result = engine.resolveForPlatform ? engine.resolveForPlatform(raw0, PLATFORM, event) : raw0;

  if (result.decision === 'deny') {
    const reason = result.degradedFrom === 'ask'
      ? `该操作需要人工确认（${result.ruleId}）：${result.reason}。当前平台无法弹出确认，已按策略拒绝。请把完整命令和理由告诉用户，由用户在自己的终端执行；不要换写法绕过。`
      : `安全策略拒绝（${result.ruleId}）：${result.reason}。请改用安全替代方案。`;
    deny(reason);
  }

  if (result.decision === 'ask' && PLATFORM === 'claude') {
    emit('ask', `${result.reason}（规则 ${result.ruleId}）`);
  }
  // allow，以及 Codex 上剩余的 ask：不输出，交回平台默认权限流程
}).catch((err) => {
  if (PLATFORM === 'claude') emit('ask', `门禁脚本异常，请人工确认：${err.message}`);
  else deny(`门禁脚本异常，已拦截：${err.message}`);
});
