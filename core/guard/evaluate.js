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

/**
 * 规则匹配：pattern 必须在引号外命中（引号里是数据，如提交信息里写到 "git push --force"）；
 * and 全中；unless 命中则整条规则不适用。and / unless 看整段原文，因为目标常带引号（rm -rf "/"）。
 */
function ruleMatches(rule, text, mask) {
  const head = new RegExp(rule.pattern, 'gi');
  let hit = false;
  for (const m of text.matchAll(head)) {
    if (!mask || !mask[m.index]) { hit = true; break; }
  }
  if (!hit) return false;
  for (const extra of rule.and || []) {
    if (!new RegExp(extra, 'i').test(text)) return false;
  }
  for (const skip of rule.unless || []) {
    if (new RegExp(skip, 'i').test(text)) return false;
  }
  return true;
}

// 只有后接这些字符时反斜杠才是转义；否则按字面保留，Windows 路径（C:\Users\x）才不会被吃掉
const ESCAPABLE = new Set([' ', '\t', '"', "'", '\\', '$', '`', ';', '&', '|', '<', '>', '(', ')', '\n']);

/** 找与 open 处 "(" 配对的 ")"；不配对返回 -1 */
function matchParen(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

/**
 * 词法扫描：标出引号内的字符（mask），切出 ; && || | & 换行与括号分隔的段，
 * 并取出 $(...)、<(...)、`...` 里的子命令（它们在双引号里也会执行）。
 */
function scanShell(text) {
  const mask = new Array(text.length).fill(false);
  const cuts = [];
  const subs = [];
  let balanced = true;
  let q = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q === "'") {
      if (ch === "'") q = null; else mask[i] = true;
      continue;
    }
    if (ch === '\\' && ESCAPABLE.has(text[i + 1])) {
      mask[i] = mask[i + 1] = Boolean(q) || mask[i];
      i++;
      continue;
    }
    if ((ch === '$' || ((ch === '<' || ch === '>') && !q)) && text[i + 1] === '(') {
      const end = matchParen(text, i + 1);
      if (end < 0) { balanced = false; continue; }
      subs.push(text.slice(i + 2, end));
      for (let k = i; k <= end; k++) mask[k] = true;
      i = end;
      continue;
    }
    if (ch === '`') {
      const end = text.indexOf('`', i + 1);
      if (end < 0) { balanced = false; continue; }
      subs.push(text.slice(i + 1, end));
      for (let k = i; k <= end; k++) mask[k] = true;
      i = end;
      continue;
    }
    if (q === '"') {
      if (ch === '"') q = null; else mask[i] = true;
      continue;
    }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    const two = text.slice(i, i + 2);
    if (two === '&&' || two === '||') { cuts.push([i, i + 2]); i++; continue; }
    if (ch === '&' && (text[i - 1] === '>' || text[i - 1] === '<' || text[i + 1] === '>')) continue;
    // 子 shell / 分组的括号也是段边界：(rm -rf /) 的目标后面紧跟的是 ")"
    if (';|&\n\r()'.includes(ch)) cuts.push([i, i + 1]);
  }
  if (q) balanced = false;

  const segments = [];
  let start = 0;
  for (const [a, b] of [...cuts, [text.length, text.length]]) {
    if (a > start) segments.push({ text: text.slice(start, a), mask: mask.slice(start, a) });
    start = b;
  }
  return { mask, segments, subs, balanced };
}

/** 按 shell 规则切词（去引号、处理转义），重定向单独成 { redirect } 记号 */
function tokenize(text) {
  const out = [];
  let cur = '';
  let has = false;
  let q = null;
  const flush = () => { if (cur || has) out.push(cur); cur = ''; has = false; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === q) q = null;
      else if (ch === '\\' && q === '"' && ESCAPABLE.has(text[i + 1])) cur += text[++i];
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { q = ch; has = true; continue; }
    if (ch === '\\' && ESCAPABLE.has(text[i + 1])) { cur += text[++i]; has = true; continue; }
    if (/\s/.test(ch)) { flush(); continue; }
    if (ch === '>' || ch === '<') {
      if (/^(\d+|&)$/.test(cur)) { cur = ''; has = false; } else flush();
      let op = ch;
      while ('>&|'.includes(text[i + 1] || '\0') && text[i + 1]) op += text[++i];
      out.push({ redirect: op });
      continue;
    }
    cur += ch;
    has = true;
  }
  flush();
  return out;
}

const PREFIX_COMMANDS = new Set(['sudo', 'doas', 'env', 'command', 'exec', 'nohup', 'nice', 'time', 'builtin', 'stdbuf', 'timeout']);
const READ_COMMANDS = new Set([
  'cat', 'tac', 'nl', 'less', 'more', 'head', 'tail', 'bat', 'grep', 'egrep', 'fgrep', 'rg', 'ag', 'awk', 'sed',
  'cut', 'sort', 'uniq', 'diff', 'cmp', 'strings', 'xxd', 'hexdump', 'od', 'base64', 'jq', 'yq', 'source', '.',
  'cp', 'scp', 'rsync', 'tar', 'zip', 'gzip', 'openssl', 'gpg', 'curl', 'wget', 'nc', 'python', 'python3', 'node',
  'perl', 'ruby', 'type', 'get-content', 'gc', 'select-string',
]);
const WRITE_COMMANDS = new Set([
  'tee', 'cp', 'mv', 'rm', 'ln', 'install', 'truncate', 'chmod', 'chown', 'touch', 'rsync', 'unlink', 'shred', 'dd',
  'set-content', 'add-content', 'out-file', 'new-item', 'remove-item', 'copy-item', 'move-item',
]);
const INPLACE_EDITORS = new Set(['sed', 'perl', 'ruby']);

const baseName = (t) => String(t).replace(/\\/g, '/').split('/').pop().toLowerCase().replace(/\.exe$/, '');

/** 参数里像路径的部分：去掉选项、--opt= / KEY= 前缀与 curl 的 @ 前缀，跳过 URL */
function pathArgs(args) {
  const out = [];
  for (const t of args) {
    if (typeof t !== 'string' || !t || t.includes('://')) continue;
    let v = t;
    if (v.startsWith('-')) {
      const eq = v.indexOf('=');
      if (eq < 0) continue;
      v = v.slice(eq + 1);
    } else if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(v)) {
      v = v.slice(v.indexOf('=') + 1);
    }
    if (v.startsWith('@')) v = v.slice(1);
    if (v) out.push(v);
  }
  return out;
}

/**
 * Tool 级的读写策略在 shell 里同样适用：`cat .env` 与用 Read 工具读 .env 是同一件事，
 * `echo x > .cursor/hooks.json` 与用 Write 工具改它也是同一件事。
 * 只看显式出现在命令里的路径；`grep -r KEY .` 这类间接读取要靠沙箱。
 */
function judgeShellPaths(text, policy) {
  const toks = tokenize(text);
  let k = 0;
  while (k < toks.length) {
    const t = toks[k];
    if (typeof t !== 'string') break;
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t)) { k++; continue; }
    const b = baseName(t);
    if (!PREFIX_COMMANDS.has(b)) break;
    k++;
    while (typeof toks[k] === 'string' && (toks[k].startsWith('-') || (b === 'env' && /^[A-Za-z_]\w*=/.test(toks[k])))) k++;
    if (b === 'timeout' && /^\d/.test(toks[k] || '')) k++;
  }
  const head = typeof toks[k] === 'string' ? baseName(toks[k]) : '';
  const args = toks.slice(k + 1);

  const reads = [];
  const writes = [];
  for (let i = 0; i < toks.length; i++) {
    const r = toks[i];
    if (typeof r !== 'object') continue;
    const target = typeof toks[i + 1] === 'string' ? toks[i + 1] : '';
    if (!target) continue;
    (r.redirect.startsWith('<') ? reads : writes).push(target);
  }
  const plain = args.filter((t) => typeof t === 'string');
  const files = pathArgs(plain);
  if (READ_COMMANDS.has(head)) reads.push(...files);
  reads.push(...plain.filter((t) => t.startsWith('@')).map((t) => t.slice(1)));
  const inplace = INPLACE_EDITORS.has(head) && plain.some((t) => /^-[a-zA-Z]*i/.test(t) || t === '--in-place');
  if (WRITE_COMMANDS.has(head) || inplace) writes.push(...files);

  for (const p of writes) {
    const r = evaluateFileWrite(p, policy);
    if (r.decision === 'deny') return { ...r, reason: `shell 命令会写入 ${p}。${r.reason}`, ruleId: `shell-${r.ruleId}` };
  }
  for (const p of reads) {
    const r = evaluateFileRead(p, policy);
    if (r.decision === 'deny') return { ...r, reason: `shell 命令会读取 ${p}。${r.reason}`, ruleId: `shell-${r.ruleId}` };
  }
  return null;
}

const askResult = (rule) => ({
  decision: 'ask', reason: rule.message, ruleId: rule.id, ...(rule.fallback ? { fallback: rule.fallback } : {}),
});

/** 单段判定：deny 规则 → 路径读写 → ask 规则 */
function judgeSegment(text, mask, policy, scope) {
  const shell = policy.shell || {};
  const inScope = (r) => (r.scope || 'segment') === scope;
  for (const rule of (shell.deny || []).filter(inScope)) {
    if (ruleMatches(rule, text, mask)) return { decision: 'deny', reason: rule.message, ruleId: rule.id };
  }
  if (scope === 'segment') {
    const byPath = judgeShellPaths(text, policy);
    if (byPath) return byPath;
  }
  for (const rule of (shell.ask || []).filter(inScope)) {
    if (ruleMatches(rule, text, mask)) return askResult(rule);
  }
  return ALLOW();
}

// 段里出现这些包装命令时，它的引号参数本身就是要执行的命令（bash -c "..."、ssh host "..."、eval "..."）
const SHELL_WRAPPER = /(?:^|[\s(])(?:(?:ba|z|da|k|fi)?sh|eval|su|ssh|xargs|watch|pwsh|powershell|cmd)(?:\.exe)?(?=\s|$)/i;
const QUOTED = /'([^']*)'|"((?:[^"\\]|\\.)*)"/g;
const MAX_DEPTH = 4;

/** 多段结果合并：deny 优先；ask 中优先取不会被 fallback 放行的那条，避免低风险规则掩盖高风险规则 */
function combineShell(results) {
  const deny = results.find((r) => r.decision === 'deny');
  if (deny) return deny;
  const asks = results.filter((r) => r.decision === 'ask');
  if (asks.length) return asks.find((r) => r.fallback !== 'allow') || asks[0];
  return ALLOW();
}

/**
 * Shell 命令判定。按 ; && || | & 换行切段逐段判定，取最严：
 * 规则的 `$` 锚点只对段尾生效，`rm -rf / ; echo ok` 这类拼接不能再绕过。
 * 规则可声明 scope: "command" 在整条命令上匹配（管道类规则，如 curl | sh）。
 * 引号未闭合等无法可靠切分的输入按整条原文、不区分引号再判一次（宁严勿松）。
 * @param {string} command 完整命令行
 */
function evaluateShell(command, policy = loadPolicy()) {
  if (!command || typeof command !== 'string') return ALLOW();
  const results = [];

  const visit = (text, depth) => {
    if (depth > MAX_DEPTH || !text.trim()) return;
    const scan = scanShell(text);
    results.push(judgeSegment(text, scan.balanced ? scan.mask : null, policy, 'command'));
    if (!scan.balanced) {
      for (const part of [text, ...text.split(/&&|\|\||[;|&\n]/)]) results.push(judgeSegment(part, null, policy, 'segment'));
    }
    for (const seg of scan.segments) {
      results.push(judgeSegment(seg.text, seg.mask, policy, 'segment'));
      if (SHELL_WRAPPER.test(seg.text)) {
        for (const m of seg.text.matchAll(QUOTED)) {
          const inner = m[1] !== undefined ? m[1] : m[2].replace(/\\(["\\$`])/g, '$1');
          visit(inner, depth + 1);
        }
      }
    }
    for (const sub of scan.subs) visit(sub, depth + 1);
  };

  visit(command, 0);
  return combineShell(results);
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
  if ((cfg.allow || []).some((glob) => globToRegExp(glob).test(normalized))) return ALLOW('提交进仓库的示例 / 模板文件');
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
