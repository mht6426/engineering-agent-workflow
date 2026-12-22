# engineering-agent-workflow

面向 Linux C / C++ / Python 的**平台中立**工程 Agent 配置。

核心不绑定任何 AI coding 产品：行为契约是 `AGENTS.md`，能力是 `skills/<name>/SKILL.md`（Agent Skills 标准布局），
安全边界是 `core/policy` 里的**数据**。Cursor / Claude Code / Codex / DSH 只是可丢弃的适配层。

```
任务 → 按 description 加载 Skill → 用工具取证 → 改代码 → 验证门（hook）→ 独立审查 / 验证（Subagent）→ 结论先行
                                                        ↑
                        evals：同一缺陷在 none / contract / full 配置下对照，证明每一层确实有用
```

## 结构

```
AGENTS.md              跨平台行为契约（唯一正文，常驻上下文）
plugin.json            Agent Plugins 开放标准清单
skills/<name>/         Agent Skills（扁平）：SKILL.md + reference/（长清单）+ scripts/（可执行）
subagents/             独立上下文的 reviewer / verifier（单一源，安装时按平台渲染到 .cursor/agents、.claude/agents）
core/
  policy/              安全策略（JSON 数据 + schema）
  guard/               平台无关判定引擎 + 单元测试
  hooks/               跨平台共享 hook（按配置格式化、验证门）
  mcp/                 推荐 MCP 清单与显式禁用项
adapters/
  platforms.json       各平台落位事实（Skills 目录、契约位置、作用域），安装器与 --doctor 共读
  cursor/              .cursor-plugin 清单、短规则、Hooks shim
  claude-code/         settings.json hooks（permissions 由策略渲染）、PreToolUse shim、CLAUDE.md 导入模板
  codex/               sandbox + approval 配置样例
  dsh/                 AGENTS.md 加载链说明（无 hook：边界交给 DSH 自己）
evals/                 行为回归用例（审查 / 修复 / 问答）+ 隐藏检查 + 可插拔 CLI runner
templates/             目标工程的 AGENTS.md 骨架（受管理块为空，安装时填入契约）
scripts/               install.js（跨平台安装）/ validate.js（结构校验 + 本机体检）/ lib/render.js（两者共用的渲染）
extras/                与工程无关的个人配置，不参与安装
```

## 安装

需要 Node.js >= 18，无第三方依赖。

```bash
git clone https://github.com/mht6426/engineering-agent-workflow.git
cd engineering-agent-workflow

# Cursor 用户级（Rules / Subagents / Hooks / Skills）；V5 升级务必带 --prune，见迁移文档
node scripts/install.js --platform cursor --target user --prune

# 某个 C/Python 仓库（项目级，避免污染其它项目）
node scripts/install.js --platform cursor --project /path/to/repo

# Claude Code
node scripts/install.js --platform claude --target user --prune
node scripts/install.js --platform claude --project /path/to/repo

# Windows 一键（自检 → 备份 → 安装 → 探针 → 体检，失败可回滚）
.\scripts\apply-claude-code.ps1
.\scripts\apply-claude-code.ps1 -Project D:\src\my-repo
.\scripts\apply-claude-code.ps1 -Restore

# Codex：用户级 = ~/.codex/AGENTS.md + ~/.agents/skills；PreToolUse 门禁只能项目级装；sandbox 配置需手工合并
node scripts/install.js --platform codex --target user --prune
node scripts/install.js --platform codex --project /path/to/repo

# DSH（DeepSeek Harness）：契约进指令链，Skills 与 Cursor / Codex 共用 .agents/skills
node scripts/install.js --platform dsh --target user --prune
node scripts/install.js --platform dsh --project /path/to/repo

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
| **契约只有一份** | 正文是本仓库 `AGENTS.md` 的受管理块；安装器原样分发到目标仓库 `AGENTS.md`、Cursor 用户规则、`~/.claude/CLAUDE.md`、`~/.codex/AGENTS.md`、`~/.dsh/AGENTS.md`；`validate.js` 拒绝第二份正文 |
| **单一事实来源** | 规则只在 `core/policy/agent-policy.json`；判定只在 `core/guard/evaluate.js`；平台原生权限（Claude `permissions`、Cursor `sandbox.json`）由安装器从策略渲染；平台落位只在 `adapters/platforms.json` |
| **能力边界，默认拒绝未知** | MCP 只放行登记过的只读工具；未知 server 一律人工确认；凭据文件不进上下文 |
| **契约只写模型不知道的事** | 常驻上下文 ~40 行：沟通、工作方式、交付要素、边界。不放人设、不放 Skill 路由表（description 自己会匹配）、不放输出模板；`validate.js` 拒绝这几类回潮 |
| **Progressive disclosure** | `SKILL.md` 只留决策路径与踩坑点（Gotchas），长清单进 `reference/`，能自动化的进 `scripts/`；模型本来就会的通用工作流不做成 Skill |
| **独立上下文做审查与验证** | `reviewer` / `verifier` Subagent 看不到主 agent 的推理，避免自审确认偏差；领域知识仍只在 Skill 里 |
| **可度量** | 质量信号是 `evals/` 的行为回归：修复类用例由 agent 看不到的隐藏检查（ASan / 测试 / 性能阈值）判定，`--configs` 做消融对照；不是"文件是否存在" |
| **输出按问题缩放** | 交付只要求结论、改动、验证、残余风险四要素，没有内容的部分不写；`simple-question` 用例用长度上限抓仪式化长回答 |
| **验证靠机制，不靠自觉** | 新建目标仓库 `AGENTS.md` 时探测技术栈与 build / test / lint 命令（CMake 顺带导出 `compile_commands.json`）；验证门 hook（Cursor / Claude / Codex）在 agent 改了代码却没跑过验证、**或跑了但失败**时退回一次，第二次放行，让无法运行测试的情况说明原因即可 |
| **门禁不静默失效** | 引擎缺失时拦截并在 sessionStart 明确告警；平台不执行 `ask` 时按策略改判，`--doctor` 直接跑已安装的 shim 验证 |
| **沙箱为主、正则为辅** | `core/policy` 的 `sandbox` 段渲染成平台沙箱配置（网络默认拒绝）；正则门禁按命令段判定（拆 `;` `&&` `|`、递归 `$()` 与 `bash -c`），只负责明显危险命令的快速拒绝——`python -c`、自写脚本里的操作它看不见，要靠沙箱 |

## 验证

```bash
npm test                                  # 门禁行为 + 安装器边界（无第三方依赖）
node scripts/validate.js                  # 结构与一致性，并跑全部单测
node scripts/validate.js --doctor         # 本机实际配置体检
node evals/runner.js --list               # 行为回归用例
node evals/runner.js --self-test          # 不调模型：隐藏检查能区分原始缺陷与参考解（CI 里跑）
node evals/runner.js --cli "claude -p"    # 换平台只换这个参数
node evals/runner.js --cli "claude -p" --configs none,contract,full --repeat 3   # 消融：契约 / Skills 到底有没有用
```

| 测试 | 覆盖 |
|------|------|
| `core/guard/evaluate.test.js` | 27 组：引号/通配绕过、命令串联与嵌套执行、引号内数据不误报、`+refspec` 强推、系统目录、shell 读凭据 / 写门禁配置、MCP 白名单、平台 ask 降级（含回环地址放行、`find -delete` 不误拒）、密钥误伤 |
| `core/hooks/format-edited.test.js` | 3 组：无格式化配置不动文件、就近配置选格式化器、不越过仓库根 |
| `core/hooks/verify-gate.test.js` | 15 组：三个平台的退回协议、多语言的代码文件与验证命令、验证后放行、**验证失败仍退回**、再次编辑重新要求、文档改动不触发、AGENTS.md 声明的命令、**本轮新增未跟踪文件与被忽略的日志只提醒一次、不删除**、`Scratch:` 声明解析与豁免、非 git 仓库跳过、异常放行 |
| `scripts/install.test.js` | 37 组：技术栈与构建命令探测、`Scratch:` 目录的沙箱放行与拒绝、内容保留、幂等、`--prune` 不误删、V4 残留清理、跨平台并存、扁平落位、**契约块与仓库一致（项目 / Cursor / Claude / Codex 用户级）**、Subagent 按平台渲染、Claude 旧 permissions 自动清理、`guard` 字段与落盘一致、三个平台 shim 端到端、dry-run、参数校验 |
| `scripts/skills.test.js` | 2 组：`survey.sh` 的候选位置、未构建源文件、截断提示、特殊路径（Windows 需用 `EAW_BASH` 指定 Git Bash，否则跳过）|
| `evals/runner.test.js` | 6 组：fixture 隔离、rubric 与通过率、修复类隐藏检查（通过 / 失败 / 环境缺失跳过）、改动文件含子目录新增、`maxChars`、`--configs` 注入与分组报告、`--self-test` |

## 中间文件放哪里

日志、复现脚本、调试输出默认写平台 scratch 目录或系统临时目录，不进工程。要指定目录，在目标仓库的 `AGENTS.md`
（受管理块之外）单独写一行，再重跑一次项目级安装：

```
Scratch: D:\scratch\my-proj
```

| 环节 | 行为 |
|------|------|
| 契约 | 规定取用顺序：用户指定 > `Scratch:` > 平台 scratch 目录 > 系统临时目录 |
| 沙箱 | 仓库外的目录写入项目 `.cursor/sandbox.json` 的 `additionalReadwritePaths`；Claude / Codex 由安装器提示手工加到哪里；盘根、家目录、`~/.ssh` 等拒绝放行 |
| 验证门 | 结束时列出本轮新增的未跟踪文件与被忽略的日志，提醒一次、不删除；`Scratch:` 目录与整个被忽略的目录（`build/` 等）不查 |

管不住的：绕过沙箱的命令写到其他工程；非 git 目录；DSH 没有 hook，只有契约与它自带的沙箱。

## 平台差异

| 平台 | 契约 | Skills 位置 | 边界机制 |
|------|------|-------------|---------|
| Cursor | 项目根 `AGENTS.md`（原生支持，含子目录）；用户级为 alwaysApply 规则 | `.agents/skills`、`~/.agents/skills` | `sandbox.json` + Hooks（shell 的 `ask` 不生效，按策略改判）|
| Claude Code | 无 `CLAUDE.md` 时直接读 `AGENTS.md`（v2.1.277+）；有则首行 `@AGENTS.md` 导入；用户级写入 `~/.claude/CLAUDE.md` 受管理块 | `.claude/skills`、`~/.claude/skills`（不读 `.agents/skills`）| `settings.json` permissions + PreToolUse hook |
| Codex | 项目根 `AGENTS.md`；用户级 `~/.codex/AGENTS.md` | `.agents/skills`、`~/.agents/skills` | sandbox + approval；PreToolUse hook 仅项目级（v0.117+，需 `/hooks` 信任）|
| DSH | 原生读 `AGENTS.md`：用户级 `$DSH_HOME/AGENTS.md` → `<agentsHome>/AGENTS.md`，项目级从 `.git` 根到 cwd | `.agents/skills`、`~/.agents/skills`（**只认一层** `<name>/SKILL.md`，源目录已是扁平布局）| sandbox 模式 + approval 预设；发行版未带 hooks 桥接包，正则门禁在此不生效 |

细节见 `adapters/*/README.md`。

## 安全

- 仓库不含任何 token；MCP 配置不会被安装脚本自动改写
- 用户级门禁：拒绝不可逆操作、写操作需确认、凭据文件不读入上下文、对话中的密钥拦截
- `validate.js --doctor` 会用同一策略引擎检查**本机实际装了什么 MCP**，而不是只看仓库模板

## 文档

- [docs/architecture/current-state.md](docs/architecture/current-state.md)
- [docs/migration/v5-to-v6.md](docs/migration/v5-to-v6.md)
- [docs/migration/v4-to-v5.md](docs/migration/v4-to-v5.md)
- [docs/migration/v3-to-v4.md](docs/migration/v3-to-v4.md)
