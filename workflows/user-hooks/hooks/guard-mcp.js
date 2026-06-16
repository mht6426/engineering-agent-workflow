#!/usr/bin/env node
'use strict';

const readStdin = () =>
  new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { data += chunk; });
    process.stdin.on('end', () => resolve(data));
  });

const respond = (obj) => {
  process.stdout.write(JSON.stringify(obj));
};

const ASK_TOOLS = new Set([
  'merge_pull_request',
  'push_files',
  'create_or_update_file',
  'create_repository',
  'fork_repository',
]);

async function main() {
  let input;
  try {
    const raw = await readStdin();
    input = raw ? JSON.parse(raw) : {};
  } catch {
    respond({ permission: 'allow' });
    return;
  }

  const toolName = (
    input.tool_name ||
    input.toolName ||
    input.name ||
    input.tool ||
    ''
  ).toString();

  const normalized = toolName.replace(/^.*\//, '').replace(/^MCP:\s*/i, '');

  if (ASK_TOOLS.has(normalized)) {
    respond({
      permission: 'ask',
      user_message: 'MCP 写操作「' + normalized + '」需人工确认后执行',
      agent_message: 'Hook 要求人工审批 MCP 工具调用：' + normalized,
    });
    return;
  }

  respond({ permission: 'allow' });
}

main().catch(() => {
  respond({ permission: 'deny', user_message: 'MCP 门禁脚本异常，已阻断操作（failClosed）' });
  process.exit(2);
});