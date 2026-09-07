# Cursor adapter

## 用户级（所有窗口）

`scripts/restore.ps1` / `restore.sh` 复制到 `~/.cursor/`：

| 源 | 目标 | 作用 |
|----|------|------|
| `rules/*.mdc` | `~/.cursor/rules/` | 短约束；领域 Rule 按 description/glob 触发 |
| `skills/` | `~/.cursor/skills/` | 按 description 自动发现 |
| `agents/` | `~/.cursor/agents/` | Subagent：`C/C++ Linux 系统开发专家` 等 |
| `workflows/user-hooks/` | `~/.cursor/hooks.json` + `hooks/` | 安全门禁；sessionStart **只注入短提醒** |
| `AGENTS.md` | `~/.cursor/AGENTS.md` | 给文档/脚本用；不靠 Cursor 自动读取该路径 |

不复制 `context/`、`workflows/*.md`、`verification/`。流程在 Skill 里。

## 项目级（推荐，避免污染前端仓库）

```bash
./scripts/install-portable.sh --platform cursor --project /path/to/linux-repo --skills
# 或只装 Hooks：
./scripts/install-project-hooks.sh /path/to/linux-repo
```

会写入目标仓库的 `AGENTS.md`、`.cursor/hooks.json`、可选 `.cursor/skills/`。

请在该仓库填写构建/测试命令（`AGENTS.md` 或 `.cursor/project-context.md`）。

## Subagent 名称（必须与 `agents/*.md` 的 `name:` 一致）

- `C/C++ Linux 系统开发专家`
- `Python 工程实践专家`
- `Linux C 简历面试`
- 通用探索用 Cursor 内置 `explore`

不要使用已删除的别名「花小花 / 花小草」。

## MCP

见 [mcp/README.md](../mcp/README.md)。不要安装 filesystem MCP（与 Cursor 内置工具重复）。
