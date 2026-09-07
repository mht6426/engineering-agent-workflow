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

const DENY_RULES = [
  {
    pattern: /git\s+push\s+(?:[^\n]*\s+)?(?:-f|--force)\s+[^\n]*(?:\s+)?(?:main|master)\b/i,
    message: '禁止 force push 到 main/master 分支',
  },
  {
    pattern: /\bgit\s+config\b/i,
    message: '禁止修改 git config',
  },
  {
    pattern: /\brm\s+-[a-zA-Z]*f[a-zA-Z]*\s+(\/|\*|~|\/\s)/i,
    message: '禁止危险的 rm -rf 操作',
  },
  {
    pattern: /\brm\s+-[a-zA-Z]*f[a-zA-Z]*\s+--no-preserve-root/i,
    message: '禁止 rm --no-preserve-root',
  },
];

const ASK_RULES = [
  {
    pattern: /\bgit\s+push\s+(?:[^\n]*\s+)?(?:-f|--force)\b/i,
    message: 'git force push 具有破坏性，请确认目标分支',
  },
  {
    pattern: /\bgit\s+reset\s+--hard\b/i,
    message: 'git reset --hard 将丢失未提交更改',
  },
  {
    pattern: /\bgit\s+clean\s+-[a-zA-Z]*f/i,
    message: 'git clean -fd 将删除未跟踪文件',
  },
  {
    pattern: /\bgit\s+push\s+--force-with-lease\b/i,
    message: 'force-with-lease 推送需确认无人新提交',
  },
  {
    pattern: /\bcurl\b[^\n]*(-d|--data|--upload-file)\b/i,
    message: 'curl 上传/发送数据可能泄露敏感信息',
  },
  {
    pattern: /\bwget\b[^\n]*--post-(file|data)\b/i,
    message: 'wget 发送数据需确认内容安全',
  },
  {
    pattern: /\bchmod\s+-R\s+777\b/i,
    message: 'chmod 777 存在安全风险',
  },
  {
    pattern: /\bdd\s+if=\/dev\/(zero|random|urandom)\b/i,
    message: 'dd 覆写操作具有破坏性',
  },
  {
    pattern: /\bmkfs\./i,
    message: '格式化操作具有破坏性',
  },
];

async function main() {
  let input;
  try {
    const raw = await readStdin();
    input = raw ? JSON.parse(raw) : {};
  } catch {
    respond({ permission: 'allow' });
    return;
  }

  const command = input.command || '';
  if (!command) {
    respond({ permission: 'allow' });
    return;
  }

  for (const rule of DENY_RULES) {
    if (rule.pattern.test(command)) {
      respond({
        permission: 'deny',
        user_message: 'Hook 拦截：' + rule.message,
        agent_message: '命令被用户级安全 Hook 拒绝：' + rule.message + '。请使用安全替代方案。',
      });
      return;
    }
  }

  for (const rule of ASK_RULES) {
    if (rule.pattern.test(command)) {
      respond({
        permission: 'ask',
        user_message: 'Hook 提醒：' + rule.message + '，请确认后继续',
        agent_message: 'Hook 标记此命令需人工审批：' + rule.message,
      });
      return;
    }
  }

  respond({ permission: 'allow' });
}

main().catch(() => {
  respond({ permission: 'allow' });
});