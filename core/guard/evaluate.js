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
      return { decision: 'ask', reason: rule.message, ruleId: rule.id, ...(rule.fallback ? { fallback: rule.fallback } : {}) };
    }
  }
  return ALLOW();
}

/**
 * 把引擎判定落到具体平台。有的平台在某些事件上不执行 ask（返回 ask 等于放行），
 * 这时按规则的 fallback（缺省 platforms.<p>.askFallback）改判，避免"确认"静默变成"放行"。
 * @param {{decision: string}} result 引擎原始判定
 * @param {string} platform cursor | claude | codex
 * @param {string} event shell | mcp | ...
 */
function resolveForPlatform(result, platform, event, policy = loadPolicy()) {
  if (!result || result.decision !== 'ask') return result;
  const cfg = (policy.platforms || {})[platform];
  if (!cfg || !(cfg.askUnenforced || []).includes(event)) return result;
  const decision = result.fallback || cfg.askFallback || 'deny';
  return { ...result, decision, degradedFrom: 'ask' };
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
 * 文件写入判定：agent 不得改写自身门禁配置、凭据目录与 shell 启动脚本。
 * @param {string} filePath 绝对或相对路径
 */
function evaluateFileWrite(filePath, policy = loadPolicy()) {
  const cfg = policy.fileWrite || {};
  const normalized = String(filePath || '').replace(/\\/g, '/');
  if (!normalized) return ALLOW();
  for (const glob of cfg.deny || []) {
    if (globToRegExp(glob).test(normalized)) {
      return { decision: 'deny', reason: cfg.message || '该路径被策略禁止写入', ruleId: `file-write:${glob}` };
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

const SALVAGE_KEYS = [
  'hook_event_name',
  'tool_name',
  'command',
  'file_path',
  'path',
  'target_file',
  'target_notebook',
  'mcp_server_name',
  'url',
];

/**
 * 解析 hook stdin，容忍平台侧的输入损坏。
 * 实测 Cursor 在中文 Windows 上：stdin 带 UTF-8 BOM；非 ASCII 文本被按 GBK 误解码再转回 UTF-8，
 * 奇数字节的中文会吞掉紧随的一个字节（如 `\"` 的反斜杠），JSON 随之损坏。
 * 解析失败时只抢救策略需要的 ASCII 字段，且保留所有出现：文件内容里伪造的字段只会增加候选，
 * 不会顶替真实值。
 * @returns {object} 正常解析结果，或 { __salvaged: {key: string[]}, __text }；连事件名都找不到时抛错
 */
function parseHookInput(raw) {
  const text = (Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw || '')).replace(/^\uFEFF/, '');
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch (err) {
    const fields = {};
    for (const key of SALVAGE_KEYS) {
      const re = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, 'g');
      const values = [];
      for (const m of text.matchAll(re)) {
        let v = m[1];
        try { v = JSON.parse(`"${v}"`); } catch { /* 转义本身被破坏时保留原文 */ }
        values.push(v);
      }
      if (values.length) fields[key] = [...new Set(values)];
    }
    // 损坏可能让 command 字符串提前闭合、藏住后半段（如 `echo "在" && rm -rf /`）：
    // 从值起点到其后每个引号各截一段作候选，真实结尾必在其中
    const spans = [];
    for (const m of text.matchAll(/"command"\s*:\s*"/g)) {
      const start = m.index + m[0].length;
      for (let i = text.indexOf('"', start); i !== -1 && spans.length < 256; i = text.indexOf('"', i + 1)) {
        spans.push(text.slice(start, i).replace(/\\(["\\])/g, '$1'));
      }
    }
    if (spans.length) fields.command = [...new Set([...(fields.command || []), ...spans])];
    if (!fields.hook_event_name) throw new Error(`输入不是合法 JSON，且找不到事件名：${err.message}`);
    return { __salvaged: fields, __text: text };
  }
}

const SEVERITY = { allow: 0, ask: 1, deny: 2 };

/** 多个判定结果取最严（deny > ask > allow） */
function mostRestrictive(results) {
  return results.reduce((a, b) => ((SEVERITY[b.decision] || 0) > (SEVERITY[a.decision] || 0) ? b : a), ALLOW());
}

module.exports = {
  loadPolicy,
  parseHookInput,
  mostRestrictive,
  evaluateShell,
  evaluateMcp,
  evaluateFileRead,
  evaluateFileWrite,
  scanSecrets,
  resolveForPlatform,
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
      case 'file-write': result = evaluateFileWrite(input.path); break;
      case 'secrets': result = scanSecrets(input.text); break;
      default: result = evaluateShell(input.command);
    }
    process.stdout.write(JSON.stringify(result));
    process.exit(result.decision === 'deny' ? 2 : 0);
  });
}
