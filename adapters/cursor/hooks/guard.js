#!/usr/bin/env node
'use strict';

/**
 * Cursor Hooks → 平台无关判定引擎的适配 shim。
 *
 * 本文件**不含任何规则**：规则在 core/policy/agent-policy.json，判定在 core/guard/evaluate.js。
 * 这里只做三件事：识别事件类型、把 Cursor 的输入字段喂给引擎、把结果转成 Cursor 的响应格式。
 *
 * 引擎缺失时不会静默放行：shell 拒绝（Cursor 不执行 shell hook 的 ask），MCP 降级为 ask。
 * 输入被平台破坏（中文 Windows 的编码问题）时按 parseHookInput 抢救的字段判定，歧义即拒绝。
 */

const path = require('path');
const fs = require('fs');

function resolveEngine() {
  const candidates = [
    process.env.AGENT_GUARD_ROOT && path.join(process.env.AGENT_GUARD_ROOT, 'guard', 'evaluate.js'),
    path.join(__dirname, '..', 'core', 'guard', 'evaluate.js'), // 安装后：<root>/core + <root>/hooks
    path.join(__dirname, '..', '..', '..', 'core', 'guard', 'evaluate.js'), // 仓库内：adapters/cursor/hooks
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        return require(p);
      } catch (err) {
        return { __error: `判定引擎加载失败: ${err.message}` };
      }
    }
  }
  return { __error: '未找到判定引擎 core/guard/evaluate.js（请重新运行 scripts/install.js）' };
}

// BOM 与编码损坏由引擎的 parseHookInput 处理（引擎缺失时退回 parseInput 里的 JSON.parse）
const readStdin = () =>
  new Promise((resolve) => {
    const chunks = [];
    process.stdin.on('data', (c) => { chunks.push(c); });
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });

const respond = (obj) => process.stdout.write(JSON.stringify(obj));

/** 没有 hook_event_name 时按输入字段推断事件类型 */
function detectEvent(input) {
  const name = input.hook_event_name || input.hookEventName;
  if (name) return name;
  if (input.mcp_server_name || input.tool_name) return 'beforeMCPExecution';
  if (input.file_path) return 'beforeReadFile';
  if (typeof input.command === 'string') return 'beforeShellExecution';
  if (input.prompt || input.text) return 'beforeSubmitPrompt';
  return 'unknown';
}

function toPermission(result) {
  const reason = String(result.reason || '').replace(/[。.]\s*$/, '');
  if (result.decision === 'allow') return { continue: true, permission: 'allow' };
  if (result.degradedFrom === 'ask') {
    return {
      continue: true,
      permission: 'deny',
      user_message: `门禁拦截（需人工确认，但 Cursor 不执行 hook 的 ask）：${reason}`,
      agent_message:
        `该操作需要人工确认（${result.ruleId}）：${reason}。当前平台无法弹出确认，已按策略拒绝。` +
        '请把完整命令和理由告诉用户，由用户确认后在自己的终端执行；不要换写法绕过。',
    };
  }
  return {
    continue: true,
    permission: result.decision,
    user_message: `门禁${result.decision === 'deny' ? '拦截' : '提醒'}：${reason}`,
    agent_message:
      result.decision === 'deny'
        ? `该操作被安全策略拒绝（${result.ruleId}）：${reason}。请改用安全替代方案，不要绕过。`
        : `该操作需人工审批（${result.ruleId}）：${reason}`,
  };
}

const WRITE_TOOLS = /^(Write|Delete|StrReplace|Edit|MultiEdit|EditNotebook)$/i;

function parseInput(raw, engine) {
  if (engine.parseHookInput) return engine.parseHookInput(raw);
  const text = raw.replace(/^\uFEFF/, '');
  return text ? JSON.parse(text) : {};
}

const AMBIGUOUS = {
  continue: true,
  permission: 'deny',
  user_message: '门禁拦截：hook 输入被平台破坏且关键字段有歧义，无法判定',
  agent_message: 'hook 输入被平台破坏（常见于中文 Windows 的编码问题），关键字段有歧义，已拦截。请把操作告诉用户，不要换写法绕过。',
};

const writeDenied = (result) =>
  result.decision === 'deny'
    ? { permission: 'deny', user_message: `门禁拦截：${result.reason}`, agent_message: `写入被安全策略拒绝（${result.ruleId}）：${result.reason}` }
    : { permission: 'allow' };

/** 输入被破坏时按抢救出的字段判定：每个候选都参与，取最严；关键字段缺失或有歧义则拒绝 */
function judgeSalvaged(engine, fields, text) {
  const all = (...keys) => keys.flatMap((k) => fields[k] || []);
  const events = all('hook_event_name');
  if (events.length !== 1) return AMBIGUOUS;
  switch (events[0]) {
    case 'beforeShellExecution': {
      const commands = all('command');
      if (!commands.length) return AMBIGUOUS;
      return toPermission(
        engine.mostRestrictive(commands.map((c) => engine.resolveForPlatform(engine.evaluateShell(c), 'cursor', 'shell')))
      );
    }
    case 'preToolUse': {
      if (!all('tool_name').some((t) => WRITE_TOOLS.test(t))) return { permission: 'allow' };
      const targets = all('file_path', 'path', 'target_file', 'target_notebook');
      if (!targets.length) return AMBIGUOUS;
      return writeDenied(engine.mostRestrictive(targets.map((t) => engine.evaluateFileWrite(t))));
    }
    case 'beforeMCPExecution': {
      const servers = all('mcp_server_name');
      const tools = all('tool_name');
      if (!servers.length || !tools.length) return AMBIGUOUS;
      const results = servers.flatMap((server) => tools.map((tool) => engine.evaluateMcp({ server, tool, command: '' })));
      return toPermission(engine.mostRestrictive(results));
    }
    case 'beforeReadFile': {
      const targets = all('file_path');
      if (!targets.length) return AMBIGUOUS;
      const result = engine.mostRestrictive(targets.map((t) => engine.evaluateFileRead(t)));
      return result.decision === 'deny' ? { permission: 'deny', user_message: `门禁拦截：${result.reason}` } : { permission: 'allow' };
    }
    case 'beforeSubmitPrompt': {
      // 提示词字段已不可靠，直接扫整段原文；ASCII 形态的密钥不受这类编码损坏影响
      const result = engine.scanSecrets(text);
      if (result.decision === 'deny') return { continue: false, user_message: `门禁拦截：${result.reason}` };
      return result.decision === 'ask' ? { continue: true, user_message: `提醒：${result.reason}` } : { continue: true };
    }
    default:
      return { continue: true, permission: 'allow' };
  }
}

async function main() {
  const engine = resolveEngine();
  let input = {};
  try {
    const raw = await readStdin();
    input = parseInput(raw, engine);
  } catch (err) {
    // 读不懂输入就无从判定：拦截工具调用（permission），但不卡住提示词提交（continue）
    respond({ continue: true, permission: 'deny', user_message: `门禁无法解析 hook 输入，已拦截：${err.message}` });
    return;
  }

  if (input.__salvaged) {
    respond(judgeSalvaged(engine, input.__salvaged, input.__text));
    return;
  }

  const event = detectEvent(input);

  if (engine.__error) {
    // 门禁不可用时明确暴露，而不是假装一切正常
    const degraded = {
      beforeShellExecution: {
        continue: true,
        permission: 'deny',
        user_message: `安全门禁未就绪，shell 已全部拦截：${engine.__error}`,
        agent_message: `安全门禁未就绪（${engine.__error}）。请让用户重新运行 scripts/install.js，不要尝试绕过。`,
      },
      beforeMCPExecution: { continue: true, permission: 'ask', user_message: `安全门禁未就绪：${engine.__error}` },
      beforeReadFile: { permission: 'allow', user_message: `安全门禁未就绪：${engine.__error}` },
      beforeSubmitPrompt: { continue: true, user_message: `安全门禁未就绪：${engine.__error}` },
      preToolUse: { permission: 'allow', user_message: `安全门禁未就绪：${engine.__error}` },
    };
    respond(degraded[event] || { continue: true, permission: 'ask', user_message: engine.__error });
    return;
  }

  switch (event) {
    case 'beforeShellExecution': {
      const result = engine.evaluateShell(input.command || '');
      respond(toPermission(engine.resolveForPlatform ? engine.resolveForPlatform(result, 'cursor', 'shell') : result));
      return;
    }
    case 'preToolUse': {
      const tool = String(input.tool_name || '');
      const ti = input.tool_input || {};
      const target = ti.file_path || ti.path || ti.target_file || ti.target_notebook || '';
      if (!WRITE_TOOLS.test(tool) || !target || !engine.evaluateFileWrite) {
        respond({ permission: 'allow' });
        return;
      }
      const result = engine.evaluateFileWrite(target);
      respond(
        result.decision === 'deny'
          ? {
              permission: 'deny',
              user_message: `门禁拦截：${result.reason}`,
              agent_message: `写入被安全策略拒绝（${result.ruleId}）：${result.reason}`,
            }
          : { permission: 'allow' }
      );
      return;
    }
    case 'beforeMCPExecution': {
      const result = engine.evaluateMcp({
        server: input.mcp_server_name || input.mcpServerName || '',
        tool: input.tool_name || input.toolName || input.name || '',
        command: input.command || input.url || '',
      });
      respond(toPermission(result));
      return;
    }
    case 'beforeReadFile': {
      const result = engine.evaluateFileRead(input.file_path || input.filePath || '');
      respond(
        result.decision === 'deny'
          ? { permission: 'deny', user_message: `门禁拦截：${result.reason}` }
          : { permission: 'allow' }
      );
      return;
    }
    case 'beforeSubmitPrompt': {
      const text = [input.prompt, input.text, input.content, input.message].filter(Boolean).join('\n');
      const result = engine.scanSecrets(text);
      respond(
        result.decision === 'deny'
          ? { continue: false, user_message: `门禁拦截：${result.reason}` }
          : result.decision === 'ask'
            ? { continue: true, user_message: `提醒：${result.reason}` }
            : { continue: true }
      );
      return;
    }
    default:
      respond({ continue: true, permission: 'allow' });
  }
}

main().catch((err) => {
  // Cursor 不执行 shell / preToolUse 的 ask，异常时返回 ask 等于放行，所以这里拒绝
  respond({ continue: true, permission: 'deny', user_message: `门禁脚本异常，已拦截：${err.message}` });
});
