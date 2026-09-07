# engineering-agent-workflow

面向 Linux C / C++ / Python 的**平台中立**工程 Agent 配置。

核心不绑定任何 AI coding 产品：行为契约是 `AGENTS.md`，能力是 `skills/**/SKILL.md`，
安全边界是 `core/policy` 里的**数据**。Cursor / Claude Code / Codex 只是可丢弃的适配层。

```
任务 → 按需加载 Skill → 用脚本取证 → Skill 内验证 → 输出（按问题缩放）
```

## 结构

```
AGENTS.md              跨平台行为契约（唯一正文，常驻上下文）
plugin.json            Agent Plugins 开放标准清单
skills/                Agent Skills：SKILL.md + reference/（长清单）+ scripts/（可执行）
core/
  policy/              安全策略（JSON 数据 + schema）
  guard/               平台无关判定引擎 + 单元测试
  hooks/               跨平台共享 hook（格式化）
  mcp/                 推荐 MCP 清单与显式禁用项
adapters/
  cursor/              .cursor-plugin 清单、短规则、Subagent、Hooks shim
  claude-code/         settings.json 权限、PreToolUse shim、CLAUDE.md 导入模板
  codex/               sandbox + approval 配置样例
evals/                 行为回归用例 + 可插拔 CLI runner
templates/             目标工程的 AGENTS.md 模板（含受管理块）
scripts/               install.js（跨平台安装）/ validate.js（结构校验 + 本机体检）
extras/                与工程无关的个人配置，不参与安装
```

## 安装

需要 Node.js >= 18，无第三方依赖。

```bash
git clone https://github.com/mht6426/engineering-agent-workflow.git
cd engineering-agent-workflow

# Cursor 用户级（Rules / Subagents / Hooks / Skills）
node scripts/install.js --platform cursor --target user --prune

# 某个 C/Python 仓库（项目级，避免污染其它项目）
node scripts/install.js --platform cursor --project /path/to/repo

# Claude Code
node scripts/install.js --platform claude --target user --prune
node scripts/install.js --platform claude --project /path/to/repo

# Codex（AGENTS.md + .agents/skills；sandbox 配置需手工合并）
node scripts/install.js --platform codex --project /path/to/repo

# 任何读 AGENTS.md 的工具
node scripts/install.js --platform generic --project /path/to/repo
```

安装后：

```bash
node scripts/validate.js --doctor     # 体检本机实际生效的配置
```

`--prune` 会清掉上一版留下的文件（靠 `.agent-workflow-manifest.json` 记录），
这是旧版 `restore.*` 只覆盖不清理导致配置漂移的根治办法。

## 设计原则

| 原则 | 具体做法 |
|------|---------|
| **单一事实来源** | 规则只在 `core/policy/agent-policy.json`；判定只在 `core/guard/evaluate.js`；各平台 shim 只转格式 |
| **能力边界，默认拒绝未知** | MCP 只放行登记过的只读工具；未知 server 一律人工确认；凭据文件不进上下文 |
| **Progressive disclosure** | `SKILL.md` 只留决策路径，长清单进 `reference/`，能自动化的进 `scripts/` |
| **可度量** | 质量信号是 `evals/` 的行为回归与 `core/guard` 单测，不是"文件是否存在" |
| **输出按问题缩放** | 简单问题直接答；八段模板只用于改代码 / 调试 / 正式审查 |
| **门禁不静默失效** | 引擎缺失时降级为"人工确认"并在 sessionStart 明确告警，而不是假装通过 |

## 验证

```bash
npm test                                  # 门禁行为 + 安装器边界（无第三方依赖）
node scripts/validate.js                  # 结构与一致性，并跑全部单测
node scripts/validate.js --doctor         # 本机实际配置体检
node evals/runner.js --list               # 行为回归用例
node evals/runner.js --cli "claude -p"    # 换平台只换这个参数
```

| 测试 | 覆盖 |
|------|------|
| `core/guard/evaluate.test.js` | 12 组：引号/通配绕过、`+refspec` 强推、系统目录、MCP 白名单、密钥误伤 |
| `scripts/install.test.js` | 11 组：内容保留、幂等、跨平台并存不互删、占位符残留、dry-run、参数校验 |

## 平台差异

| 平台 | 契约 | Skills 位置 | 边界机制 |
|------|------|-------------|---------|
| Cursor | 项目根 `AGENTS.md`（原生支持，含子目录） | `.agents/skills`、`~/.agents/skills` | Hooks（`beforeShellExecution` 等）|
| Claude Code | `CLAUDE.md` 首行 `@AGENTS.md` 导入（**不原生读 AGENTS.md**）| `.claude/skills`、`~/.claude/skills` | `settings.json` permissions + PreToolUse hook |
| Codex | 项目根 `AGENTS.md`（原生支持）| `.agents/skills`（官方位置）| sandbox + approval（无 Hook）|

细节见 `adapters/*/README.md`。

## 安全

- 仓库不含任何 token；MCP 配置不会被安装脚本自动改写
- 用户级门禁：拒绝不可逆操作、写操作需确认、凭据文件不读入上下文、对话中的密钥拦截
- `validate.js --doctor` 会用同一策略引擎检查**本机实际装了什么 MCP**，而不是只看仓库模板

## 文档

- [docs/architecture/current-state.md](docs/architecture/current-state.md)
- [docs/migration/v3-to-v4.md](docs/migration/v3-to-v4.md)
