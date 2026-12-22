'use strict';

/**
 * 从仓库唯一来源渲染各平台产物。install.js 用它落盘，validate.js --doctor 用它比对本机实际配置，
 * 两边共用一份逻辑，避免"装的"和"查的"不一致。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { globToRegExp, evaluateFileWrite } = require('../../core/guard/evaluate.js');
const { scratchDir, isInside } = require('../../core/hooks/verify-gate.js');
const { detectCommands, commandBlock, stackBlock } = require('./detect');

const ROOT = path.resolve(__dirname, '..', '..');
const BLOCK_START = '<!-- managed:engineering-agent-workflow:start -->';
const BLOCK_END = '<!-- managed:engineering-agent-workflow:end -->';
const BLOCK_RE = new RegExp(`${BLOCK_START}[\\s\\S]*?${BLOCK_END}`);

function readPolicy() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'core', 'policy', 'agent-policy.json'), 'utf8'));
}

/** 契约正文：仓库 AGENTS.md 里的受管理块（含起止标记） */
function managedBlock() {
  const m = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8').match(BLOCK_RE);
  if (!m) throw new Error('仓库 AGENTS.md 缺少受管理块，无法分发契约');
  return m[0];
}

/** 目标仓库的新 AGENTS.md：项目事实骨架（命令按构建文件探测）+ 契约块 */
function projectAgentsMd(projectDir) {
  const cmds = projectDir ? detectCommands(projectDir) : { build: [], test: [], lint: [], stack: [] };
  return fs.readFileSync(path.join(ROOT, 'templates', 'AGENTS.md.tmpl'), 'utf8')
    .replace('{{STACK}}', stackBlock(cmds.stack))
    .replace('{{BUILD}}', commandBlock(cmds.build, '换成真实的构建命令'))
    .replace('{{TEST}}', commandBlock(cmds.test, '换成真实的测试命令（ctest --output-on-failure / pytest -x）'))
    .replace('{{LINT}}', commandBlock(cmds.lint, 'clang-format / ruff check / clang-tidy'))
    .replace(BLOCK_RE, managedBlock());
}

/** 用户级契约文件（Claude ~/.claude/CLAUDE.md、Codex / DSH 用户级 AGENTS.md）首次创建时的内容 */
function userContract() {
  return `# 全局工程契约

<!-- 用户级指令：对所有会话生效。受管理块由 engineering-agent-workflow 维护；块外可以写你自己的内容，重装不会覆盖。 -->

${managedBlock()}
`;
}

/** Cursor 用户规则：没有用户级 AGENTS.md，契约以 alwaysApply 规则落位 */
function cursorUserRule() {
  return fs.readFileSync(path.join(ROOT, 'adapters', 'cursor', 'rules', 'engineering.mdc'), 'utf8')
    .replace('{{CONTRACT}}', managedBlock());
}

/** subagents/ 下的源文件（按文件名排序，保证安装与校验顺序稳定） */
function listSubagents() {
  const dir = path.join(ROOT, 'subagents');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) => path.join(dir, f));
}

/**
 * Subagent 按平台渲染。源 frontmatter 是各平台字段的并集：
 * Claude Code 用 tools 限定工具，Cursor 用 readonly 限制写入；对方不认的字段留着只会让人误以为它生效，所以去掉。
 */
const SUBAGENT_DROP = { cursor: ['tools'], claude: ['readonly'] };
function renderSubagent(text, platform) {
  const drop = SUBAGENT_DROP[platform] || [];
  return text.replace(/^---\r?\n([\s\S]*?)\r?\n---/, (all, body) => {
    const kept = body.split(/\r?\n/).filter((l) => !drop.some((k) => l.startsWith(`${k}:`)));
    return `---\n${kept.join('\n')}\n---`;
  });
}

/**
 * 项目声明的 Scratch 目录是否需要平台沙箱额外放行。
 * 仓库内与系统临时目录默认可写，返回 {}；仓库外返回 { path }。
 * AGENTS.md 能被 agent 改，所以过宽或敏感的路径（盘根、家目录及其上级、仓库上级、策略禁写的位置）只返回 { rejected }。
 */
function externalScratch(projectDir, policy = readPolicy()) {
  const dir = scratchDir(projectDir);
  if (!dir || isInside(dir, path.resolve(projectDir)) || isInside(dir, os.tmpdir())) return {};
  const tooWide = path.dirname(dir) === dir || isInside(os.homedir(), dir) || isInside(path.resolve(projectDir), dir);
  const denied = [dir, path.join(dir, 'x')].some((p) => evaluateFileWrite(p, policy).decision === 'deny');
  return tooWide || denied ? { rejected: dir } : { path: dir };
}

/** 把 policy.sandbox 渲染成 Cursor sandbox.json 的字段；extraWrite 是工作区外额外可写的目录 */
function cursorSandbox(policy = readPolicy(), extraWrite = []) {
  const s = policy.sandbox || {};
  const net = s.network || {};
  return {
    type: s.filesystem?.write === 'readonly' ? 'workspace_readonly' : 'workspace_readwrite',
    networkPolicy: { default: net.default || 'deny', allow: net.allow || [], deny: net.deny || [] },
    ...(extraWrite.length ? { additionalReadwritePaths: extraWrite } : {}),
  };
}

/**
 * 把策略渲染成 Claude Code 的 permissions.deny —— hook 之外的第二道硬边界（hook 进程起不来时仍生效）。
 * - fileRead.deny → Read(...)，fileWrite.deny → Edit(...)（Edit 规则覆盖所有内置写文件工具）
 * - Claude 的相对路径以 cwd 为根，凭据多在家目录，所以每条 glob 同时生成 ~/ 版本
 * - Claude 的 deny 优先于一切 allow，表达不了例外：被 fileRead.allow 例外遮蔽的 glob 不渲染，交给 hook 精确判定
 * - shell 规则是正则，译不成 Claude 的前缀匹配；只取规则里显式写的 native.claude
 * ask 不生成：Claude 的 hook 原生支持 ask，按策略精确判定，静态前缀只会让日常命令频繁弹确认。
 */
function claudePermissions(policy = readPolicy(), { honorExceptions = true } = {}) {
  const exceptions = honorExceptions ? (policy.fileRead?.allow || []).map((g) => g.replace(/^\*\*\//, '/x/')) : [];
  const shadowed = (g) => exceptions.some((sample) => globToRegExp(g).test(sample));
  const fromGlobs = (tool, globs) => (globs || []).flatMap((g) => {
    const rel = g.replace(/^\*\*\//, '');
    return [`${tool}(${g})`, `${tool}(~/**/${rel})`];
  });
  const shell = (policy.shell?.deny || []).flatMap((r) => r.native?.claude || []);
  const reads = (policy.fileRead?.deny || []).filter((g) => !shadowed(g));
  return {
    deny: [...new Set([...shell, ...fromGlobs('Read', reads), ...fromGlobs('Edit', policy.fileWrite?.deny)])],
  };
}

/** V4 手写在 settings.json 里的条目 */
const LEGACY_CLAUDE_PERMISSIONS = {
  ask: ['Bash(git push:*)', 'Bash(curl:*)', 'Bash(wget:*)', 'Bash(docker run:*)', 'Bash(pip install:*)'],
  deny: ['Bash(git config --global:*)', 'Bash(git config --system:*)', 'Bash(sudo rm:*)', 'Bash(rm -rf /*)'],
};

/**
 * 本工具可能写过的 permissions 条目（按字符串精确匹配认领）。数组合并只追加不删除，
 * 重装前先剔除这些条目再写当前渲染结果，策略收紧或放宽都能同步；用户自己加的条目不受影响。
 */
function ownedClaudePermissions(policy = readPolicy()) {
  return {
    ask: [...LEGACY_CLAUDE_PERMISSIONS.ask],
    deny: [...new Set([...LEGACY_CLAUDE_PERMISSIONS.deny, ...claudePermissions(policy, { honorExceptions: false }).deny])],
  };
}

module.exports = {
  BLOCK_START,
  BLOCK_END,
  BLOCK_RE,
  readPolicy,
  managedBlock,
  projectAgentsMd,
  userContract,
  cursorUserRule,
  listSubagents,
  renderSubagent,
  externalScratch,
  cursorSandbox,
  claudePermissions,
  ownedClaudePermissions,
  LEGACY_CLAUDE_PERMISSIONS,
};
