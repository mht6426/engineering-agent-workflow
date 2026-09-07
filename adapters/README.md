# Platform adapters

可移植核心只有两样：

1. **[AGENTS.md](../AGENTS.md)** — 行为契约（各平台都认）
2. **[skills/](../skills/)** — `SKILL.md`（Cursor 与 Claude Code 同源）

其余目录是适配层，按平台安装，不要在目标仓库复制整棵「OS」。

| 平台 | 契约 | Skills 安装位置 | 额外适配 |
|------|------|-----------------|----------|
| Cursor | 项目根 `AGENTS.md` | `~/.cursor/skills/` 或 `.cursor/skills/` | `rules/`、`agents/`、Hooks |
| Claude Code | `AGENTS.md` + 本仓库 `CLAUDE.md` | `~/.claude/skills/` 或 `.claude/skills/` | 可选 Hooks（Claude 自己的） |
| Codex / Copilot agent / Amp 等 | 项目根 `AGENTS.md` | 若支持 Agent Skills 则拷 `skills/` | 无 Cursor Rule |

## 推荐安装

```bash
# 只把契约装进某个工程（通用）
./scripts/install-portable.sh --platform generic --project /path/to/repo

# Cursor：用户级 restore（Rules + Skills + Agents + Hooks）
./scripts/restore.sh          # Linux/macOS
.\scripts\restore.ps1         # Windows

# Cursor：给某个 C/Python 仓库装项目 Hooks + AGENTS.md
./scripts/install-portable.sh --platform cursor --project /path/to/repo --skills

# Claude Code：项目级 Skills（扁平目录名）
./scripts/install-portable.sh --platform claude --project /path/to/repo --skills
```

细节：[cursor.md](./cursor.md) · [claude-code.md](./claude-code.md) · [agents-md.md](./agents-md.md)
