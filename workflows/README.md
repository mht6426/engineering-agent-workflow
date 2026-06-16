# Workflows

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

## OS integration

- Rules enforce router -> kernel -> tool-scheduler at agent level
- Hooks enforce security, formatting, and post-task validation
- Domain packs and skills loaded per skill-map.json
