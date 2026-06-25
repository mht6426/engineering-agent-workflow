# Workflows

本目录包含两类内容：

1. **工程工作流定义**（V2）— 按任务类型的显式执行流程
2. **Hooks 模板**（V1 保留）— 用户级与项目级 Cursor Hooks

---

## 工程工作流定义（V2）

| 文件 | 任务类型 | Context | Verification |
|------|----------|---------|--------------|
| bug-analysis.md | BUG_ANALYSIS | context/bug-context.md | verification/bug-fix-verification.md |
| architecture-review.md | ARCH_REVIEW | context/architecture-context.md | verification/architecture-verification.md |
| feature-design.md | FEATURE_DESIGN | context/feature-context.md | verification/feature-verification.md |
| refactoring.md | REFACTORING | context/refactor-context.md | verification/refactor-verification.md |
| performance-analysis.md | PERFORMANCE_OPT | context/performance-context.md | verification/performance-verification.md |

每个 Workflow 包含：Trigger Conditions、Context Requirements、Analysis Procedure、Tool Usage Strategy、Verification Procedure、Output Requirements。

---

## User hooks (~/.cursor/)

Deployed by `scripts/restore.ps1` (Windows) or `scripts/restore.sh` (Linux).

| Hook | Event | Purpose |
|------|-------|---------|
| inject-os-context.js | sessionStart | OS README + router summary |
| guard-shell.js | beforeShellExecution | Dangerous shell guard |
| scan-secrets.js | beforeSubmitPrompt | Secret scan |
| guard-mcp.js | beforeMCPExecution | MCP write guard |

## Project hooks (.cursor/ in repo)

Deployed by `scripts/install-project-hooks.sh`.

| Hook | Event | Purpose |
|------|-------|---------|
| inject-context.sh | sessionStart | AGENTS.md + project-context + OS |
| format-edited.sh | afterFileEdit | clang-format / ruff |
| stop | stop | OS validation gate check |

## OS integration (V2)

- Rules enforce Router -> Context -> Workflow -> Tools -> Verification pipeline
- Hooks enforce security, formatting, and post-task validation
- Domain packs and skills loaded per skill-map.json, referenced by Workflows
- **Build Success != Verification Success**
