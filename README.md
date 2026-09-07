# engineering-agent-workflow

个人 Cursor 配置与**可移植**工程 Agent 契约，面向 Linux C/C++/Python。

仓库：https://github.com/mht6426/engineering-agent-workflow.git

V3 起不再模拟「AI OS 六段流水线」。跨平台正文是 `AGENTS.md` + `skills/**/SKILL.md`；Cursor 只用短 Rules、Hooks、Subagents 做适配。

```
任务 → 按需 Skill → 工具 → Skill 内验证 → 输出（按问题缩放）
```

## 目录

```
AGENTS.md                 # 跨平台契约（Cursor / Claude Code / Codex / Copilot…）
CLAUDE.md                 # Claude Code 入口（指向 AGENTS.md）
adapters/                 # 各平台安装说明
os/                       # 原则与 Skill 路由索引（非每轮必读）
rules/                    # Cursor Rules（短；领域 Rule 非 alwaysApply）
skills/                   # 可移植 Agent Skills（含 Context / Verification）
agents/                   # Cursor Subagents
workflows/                # 薄索引 + Hooks 模板
context/  verification/   # 重定向到 Skills（无平行清单）
mcp/                      # context7 + 官方 GitHub MCP
scripts/                  # restore / install-portable / validate
```

## 安装

### Cursor 用户级

```powershell
git clone https://github.com/mht6426/engineering-agent-workflow.git
cd engineering-agent-workflow
.\scripts\restore.ps1
node scripts/validate-config.js
```

Linux / macOS：`./scripts/restore.sh`

然后重启 Cursor。这会安装 Rules、Skills、Agents、用户 Hooks，**不会**把 workflow 文档树装进每个项目。

### 某个 C/Python 仓库（推荐，避免污染其它项目）

```bash
node scripts/install-portable.js --platform cursor --project /path/to/repo --skills
```

编辑该仓库的 `AGENTS.md` 或 `.cursor/project-context.md`，填入真实 build/test。

### 其它平台

见 [adapters/README.md](adapters/README.md)。

```bash
node scripts/install-portable.js --platform claude --project /path/to/repo --skills
node scripts/install-portable.js --platform generic --project /path/to/repo
```

## 设计要点（V3）

| 做 | 不做 |
|----|------|
| 短 alwaysApply + 按需 Skill | 强制 `[OS]` 头、每轮读 6 层 Markdown |
| 简单问题直接答 | 所有回复套八段模板 |
| Hooks 硬拦截危险命令 | 用更长提示词「禁止」 |
| CODE_REVIEW 独立 Skill | 复用 refactoring workflow |
| 官方 GitHub MCP + context7 | filesystem MCP、已停维护的 `server-github` npm 包 |
| Subagent 用 `agents/*.md` 的 `name` | 「花小花 / 花小草」 |

## 安全

- 仓库不含 token；`mcp/mcp.local.json` 已 gitignore
- 用户级 Hook：拒绝 force-push main、扫描对话中的密钥、GitHub MCP 写操作需确认

## 文档

- [docs/architecture/current-state.md](docs/architecture/current-state.md)
- [docs/migration/v2-to-v3.md](docs/migration/v2-to-v3.md)
