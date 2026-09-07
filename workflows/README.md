# Workflows

V3：完整流程写在 **Skills** 里。本目录只保留：

1. 任务索引（薄文件，指向 Skill）
2. Cursor Hooks 模板

| 索引 | 任务 | Skill |
|------|------|--------|
| bug-analysis.md | BUG_ANALYSIS | debug-expert, bug-investigator |
| architecture-review.md | ARCH_REVIEW | software-architect |
| feature-design.md | FEATURE_DESIGN | software-architect, task-planner |
| refactoring.md | REFACTORING | refactoring-expert |
| performance-analysis.md | PERFORMANCE_OPT | linux-performance |
| code-review.md | CODE_REVIEW | code-reviewer, cpp-code-review |

## User hooks (`~/.cursor/`)

`restore.ps1` / `restore.sh` 部署。

| Hook | Event | 作用 |
|------|--------|------|
| inject-os-context.js | sessionStart | **短提醒**（不再倾倒 OS/router） |
| guard-shell.js | beforeShellExecution | 危险命令 |
| scan-secrets.js | beforeSubmitPrompt | 密钥 |
| guard-mcp.js | beforeMCPExecution | GitHub 写操作确认 |

## Project hooks（目标仓库 `.cursor/`）

`install-project-hooks.sh` 或 `install-portable.sh --platform cursor`。

| Hook | Event | 作用 |
|------|--------|------|
| inject-context.sh | sessionStart | 项目 `AGENTS.md` + project-context |
| format-edited.sh | afterFileEdit | clang-format / ruff |
| stop | stop | 验证提醒（不检查 `[OS]` 头） |
