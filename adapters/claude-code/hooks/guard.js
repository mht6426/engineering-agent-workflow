#!/usr/bin/env node
'use strict';

/**
 * Claude Code Hooks → 平台无关判定引擎的适配 shim。
 *
 * 与 Cursor 版共用 core/guard/evaluate.js 与同一份 policy，只有输入/输出格式不同：
 *   输入:  { hook_event_name, tool_name, tool_input: {...} }
 *   输出:  { hookSpecificOutput: { hookEventName, permissionDecision, permissionDecisionReason } }
 *
 * 注意 Claude Code 的语义：hook 返回 allow 只是跳过交互提示，
 * 不能越过 settings.json 里的 deny / ask 规则——所以这里只用来"收紧"，从不放宽。
 */

const path = require('path');
const fs = require('fs');

function resolveEngine() {
  const candidates = [
    process.env.AGENT_GUARD_ROOT && path.join(process.env.AGENT_GUARD_ROOT, 'guard', 'evaluate.js'),
    path.join(__dirname, '..', 'core', 'guard', 'evaluate.js'), // 安装后：.claude/core + .claude/hooks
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
    process.stdin.on('end', () => resolve(data));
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

/** 把 Claude 的工具调用映射到引擎的判定入口 */
function evaluate(engine, toolName, toolInput) {
  const tool = String(toolName || '');

  if (/^Bash$/i.test(tool)) {
    return engine.evaluateShell(toolInput.command || '');
  }
  if (/^(Read|NotebookRead)$/i.test(tool)) {
    return engine.evaluateFileRead(toolInput.file_path || toolInput.path || '');
  }
  if (tool.startsWith('mcp__')) {
    // Claude 的 MCP 工具名形如 mcp__<server>__<tool>
    const [, server, mcpTool] = tool.split('__');
    return engine.evaluateMcp({ server, tool: mcpTool });
  }
  return { decision: 'allow', reason: '', ruleId: null };
}

readStdin().then((raw) => {
  let input = {};
  try { input = raw ? JSON.parse(raw) : {}; } catch { emit('allow', ''); return; }

  const engine = resolveEngine();
  if (!engine) {
    emit('ask', '安全门禁未就绪：未找到 core/guard/evaluate.js，请重新运行 scripts/install.js');
    return;
  }

  const result = evaluate(engine, input.tool_name || input.toolName, input.tool_input || input.toolInput || {});

  if (result.decision === 'deny') {
    // 用 exit 2 + stderr 阻断，优先级高于 settings 里的 allow 规则
    process.stderr.write(`安全策略拒绝（${result.ruleId}）：${result.reason}。请改用安全替代方案。\n`);
    emit('deny', `${result.reason}（规则 ${result.ruleId}）`);
    process.exit(2);
  }

  if (result.decision === 'ask') {
    emit('ask', `${result.reason}（规则 ${result.ruleId}）`);
    return;
  }

  emit('allow', result.reason || '');
}).catch((err) => {
  emit('ask', `门禁脚本异常，请人工确认：${err.message}`);
});
