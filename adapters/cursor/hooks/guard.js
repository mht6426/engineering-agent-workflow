#!/usr/bin/env node
'use strict';

/**
 * Cursor Hooks → 平台无关判定引擎的适配 shim。
 *
 * 本文件**不含任何规则**：规则在 core/policy/agent-policy.json，判定在 core/guard/evaluate.js。
 * 这里只做三件事：识别事件类型、把 Cursor 的输入字段喂给引擎、把结果转成 Cursor 的响应格式。
 *
 * 引擎缺失时不会静默放行：shell / MCP 一律降级为 ask 并说明门禁未就绪。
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

const readStdin = () =>
  new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { data += c; });
    process.stdin.on('end', () => resolve(data));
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
  return {
    continue: true,
    permission: result.decision,
    ...(result.decision === 'allow'
      ? {}
      : {
          user_message: `门禁${result.decision === 'deny' ? '拦截' : '提醒'}：${reason}`,
          agent_message:
            result.decision === 'deny'
              ? `该操作被安全策略拒绝（${result.ruleId}）：${reason}。请改用安全替代方案，不要绕过。`
              : `该操作需人工审批（${result.ruleId}）：${reason}`,
        }),
  };
}

async function main() {
  let input = {};
  try {
    const raw = await readStdin();
    input = raw ? JSON.parse(raw) : {};
  } catch {
    respond({ continue: true, permission: 'allow' });
    return;
  }

  const event = detectEvent(input);
  const engine = resolveEngine();

  if (engine.__error) {
    // 门禁不可用时明确暴露，而不是假装一切正常
    const degraded = {
      beforeShellExecution: { continue: true, permission: 'ask', user_message: `安全门禁未就绪：${engine.__error}` },
      beforeMCPExecution: { continue: true, permission: 'ask', user_message: `安全门禁未就绪：${engine.__error}` },
      beforeReadFile: { permission: 'allow', user_message: `安全门禁未就绪：${engine.__error}` },
      beforeSubmitPrompt: { continue: true, user_message: `安全门禁未就绪：${engine.__error}` },
    };
    respond(degraded[event] || { continue: true, permission: 'ask', user_message: engine.__error });
    return;
  }

  switch (event) {
    case 'beforeShellExecution': {
      respond(toPermission(engine.evaluateShell(input.command || '')));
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
  // 输出合法响应并正常退出：让"需人工确认"生效，而不是触发 failClosed 把整轮卡死
  respond({ continue: true, permission: 'ask', user_message: `门禁脚本异常，请人工确认：${err.message}` });
});
