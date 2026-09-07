#!/usr/bin/env node
'use strict';

/**
 * 平台无关的能力边界判定引擎。
 *
 * 纯函数，无 I/O、无平台假设：输入结构化描述，输出 { decision, reason, ruleId }。
 * 各平台（Cursor Hooks / Claude Code Hooks / Codex / CI）只负责把自己的事件格式
 * 转成这里的入参，再把结果转回自己的响应格式。规则本身只存在于 policy JSON。
 */

const path = require('path');
const fs = require('fs');

const DEFAULT_POLICY_PATH = path.join(__dirname, '..', 'policy', 'agent-policy.json');

let cachedPolicy = null;

function loadPolicy(policyPath = DEFAULT_POLICY_PATH) {
  if (cachedPolicy && cachedPolicy.__path === policyPath) return cachedPolicy;
  const raw = fs.readFileSync(policyPath, 'utf8');
  const parsed = JSON.parse(raw);
  Object.defineProperty(parsed, '__path', { value: policyPath, enumerable: false });
  cachedPolicy = parsed;
  return parsed;
}

const ALLOW = (reason = '') => ({ decision: 'allow', reason, ruleId: null });

/** 规则匹配：pattern 必中；and 全中；unless 命中则整条规则不适用 */
function ruleMatches(rule, text) {
  if (!new RegExp(rule.pattern, 'i').test(text)) return false;
  for (const extra of rule.and || []) {
    if (!new RegExp(extra, 'i').test(text)) return false;
  }
  for (const skip of rule.unless || []) {
    if (new RegExp(skip, 'i').test(text)) return false;
  }
  return true;
}

/**
 * Shell 命令判定。deny 优先于 ask，命中即返回。
 * @param {string} command 完整命令行
 */
function evaluateShell(command, policy = loadPolicy()) {
  if (!command || typeof command !== 'string') return ALLOW();
  const shell = policy.shell || {};
  for (const rule of shell.deny || []) {
    if (ruleMatches(rule, command)) {
      return { decision: 'deny', reason: rule.message, ruleId: rule.id };
    }
  }
  for (const rule of shell.ask || []) {
    if (ruleMatches(rule, command)) {
      return { decision: 'ask', reason: rule.message, ruleId: rule.id };
    }
  }
  return ALLOW();
}

/** 去掉平台加的前缀/命名空间，拿到裸工具名 */
function normalizeToolName(name) {
  return String(name || '')
    .replace(/^mcp[_:-]+/i, '')
    .replace(/^.*\//, '')
    .trim();
}

/** server 名可能带 user- / mcp_ 前缀或后缀，做包含式匹配 */
function serverMatches(candidate, needle) {
  return String(candidate || '').toLowerCase().includes(String(needle).toLowerCase());
}

/**
 * MCP 工具调用判定。默认拒绝未知：
 * 只有在 readOnlyAllow 中显式列出的只读工具才 allow，其余 ask，黑名单 server 直接 deny。
 * @param {{server?: string, tool?: string, command?: string}} call
 */
function evaluateMcp(call, policy = loadPolicy()) {
  const cfg = policy.mcp || {};
  const server = String(call.server || '');
  const tool = normalizeToolName(call.tool);
  const launch = String(call.command || '');

  for (const entry of cfg.denyServers || []) {
    if (serverMatches(server, entry.match) || serverMatches(launch, entry.match)) {
      return { decision: 'deny', reason: entry.message, ruleId: 'mcp-deny-server' };
    }
  }

  for (const entry of cfg.deprecatedServers || []) {
    if (serverMatches(server, entry.match) || serverMatches(launch, entry.match)) {
      return { decision: 'ask', reason: entry.message, ruleId: 'mcp-deprecated-server' };
    }
  }

  const allowMap = cfg.readOnlyAllow || {};
  const matchedKey = Object.keys(allowMap).find((key) => serverMatches(server, key));

  if (!matchedKey) {
    return {
      decision: cfg.unknownServer || 'ask',
      reason: `未在策略中登记的 MCP server「${server || '未知'}」，请确认后执行`,
      ruleId: 'mcp-unknown-server',
    };
  }

  if (allowMap[matchedKey].map(normalizeToolName).includes(tool)) {
    return ALLOW(`${matchedKey}.${tool} 属于只读白名单`);
  }

  return {
    decision: cfg.unknownTool || 'ask',
    reason: `「${matchedKey}.${tool}」不在只读白名单内（可能产生写操作），请人工确认`,
    ruleId: 'mcp-non-readonly-tool',
  };
}

/** 极简 glob：** 跨目录，* 单层，? 单字符 */
function globToRegExp(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        out += '.*';
        i++;
        if (glob[i + 1] === '/') i++;
      } else {
        out += '[^/]*';
      }
    } else if (ch === '?') out += '[^/]';
    else if ('.+^${}()|[]\\'.includes(ch)) out += '\\' + ch;
    else out += ch;
  }
  return new RegExp('^' + out + '$', 'i');
}

/**
 * 文件读取判定：阻止凭据类文件进入上下文。
 * @param {string} filePath 绝对或相对路径（Windows 反斜杠会被归一化）
 */
function evaluateFileRead(filePath, policy = loadPolicy()) {
  const cfg = policy.fileRead || {};
  const normalized = String(filePath || '').replace(/\\/g, '/');
  if (!normalized) return ALLOW();
  for (const glob of cfg.deny || []) {
    if (globToRegExp(glob).test(normalized)) {
      return { decision: 'deny', reason: cfg.message || '该文件被策略禁止读取', ruleId: `file-read:${glob}` };
    }
  }
  return ALLOW();
}

/**
 * 密钥扫描。block 级命中即拦截，warn 级只提示。
 * @param {string} text 任意文本（提示词、粘贴内容）
 */
function scanSecrets(text, policy = loadPolicy()) {
  if (!text) return ALLOW();
  const findings = [];
  for (const rule of policy.secrets || []) {
    if (new RegExp(rule.pattern).test(text)) findings.push(rule);
  }
  if (!findings.length) return ALLOW();
  const blocking = findings.find((f) => f.severity === 'block');
  const hit = blocking || findings[0];
  return {
    decision: blocking ? 'deny' : 'ask',
    reason: `检测到疑似 ${hit.label}，请勿把凭据放进对话；改用环境变量或密钥管理工具`,
    ruleId: `secret:${hit.label}`,
  };
}

module.exports = {
  loadPolicy,
  evaluateShell,
  evaluateMcp,
  evaluateFileRead,
  scanSecrets,
  normalizeToolName,
  globToRegExp,
  DEFAULT_POLICY_PATH,
};

// 直接执行时作为 CLI 使用，便于任何平台/CI 复用同一判定：
//   echo '{"type":"shell","command":"rm -rf /"}' | node core/guard/evaluate.js
if (require.main === module) {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (c) => { buf += c; });
  process.stdin.on('end', () => {
    let input = {};
    try { input = buf ? JSON.parse(buf) : {}; } catch { /* 空输入按 allow 处理 */ }
    let result;
    switch (input.type) {
      case 'mcp': result = evaluateMcp(input); break;
      case 'file-read': result = evaluateFileRead(input.path); break;
      case 'secrets': result = scanSecrets(input.text); break;
      default: result = evaluateShell(input.command);
    }
    process.stdout.write(JSON.stringify(result));
    process.exit(result.decision === 'deny' ? 2 : 0);
  });
}
