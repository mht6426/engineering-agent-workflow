# AGENTS.md 通用适配（Codex / Copilot / Amp / 其他）

把本仓库的 [AGENTS.md](../AGENTS.md) 放到目标项目根目录即可。

```bash
./scripts/install-portable.sh --platform generic --project /path/to/repo
```

若产品支持 Agent Skills 目录，再加 `--skills`（会放到 `.agents/skills/<name>/`，避免占用 `.cursor` / `.claude`）。

这些产品通常**没有** Cursor Hooks。危险 git 命令、密钥扫描需依赖产品自身权限或 CI。
