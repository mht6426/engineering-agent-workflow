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

const SECRET_PATTERNS = [
  { pattern: /\bghp_[a-zA-Z0-9]{20,}\b/, label: 'GitHub Personal Access Token' },
  { pattern: /\bgithub_pat_[a-zA-Z0-9_]{20,}\b/, label: 'GitHub Fine-grained Token' },
  { pattern: /\bAKIA[0-9A-Z]{16}\b/, label: 'AWS Access Key ID' },
  { pattern: /\bsk-[a-zA-Z0-9]{20,}\b/, label: 'OpenAI API Key' },
  { pattern: /\bBearer\s+[a-zA-Z0-9._-]{20,}\b/i, label: 'Bearer Token' },
  { pattern: /-----BEGIN\s+(RSA\s+)?PRIVATE\s+KEY-----/, label: 'Private Key' },
  { pattern: /\bgho_[a-zA-Z0-9]{20,}\b/, label: 'GitHub OAuth Token' },
  { pattern: /\bxox[baprs]-[a-zA-Z0-9-]{10,}\b/, label: 'Slack Token' },
];

async function main() {
  let input;
  try {
    const raw = await readStdin();
    input = raw ? JSON.parse(raw) : {};
  } catch {
    respond({ continue: true });
    return;
  }

  const text = [
    input.prompt,
    input.content,
    input.text,
    input.message,
  ].filter(Boolean).join('\n');

  if (!text) {
    respond({ continue: true });
    return;
  }

  for (const { pattern, label } of SECRET_PATTERNS) {
    if (pattern.test(text)) {
      respond({
        continue: false,
        user_message: '检测到疑似 ' + label + '，请勿将密钥粘贴到对话中。请使用环境变量或密钥管理工具。',
      });
      return;
    }
  }

  respond({ continue: true });
}

main().catch(() => {
  respond({ continue: true });
});