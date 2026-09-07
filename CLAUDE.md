# Claude Code

遵循仓库根目录 [AGENTS.md](./AGENTS.md)。不要并行维护第二套人设或流水线。

Skills 位于 `skills/**/SKILL.md`（Anthropic Agent Skills 格式）。安装到本机或目标仓库：

```bash
./scripts/install-portable.sh --platform claude --project /path/to/repo --skills
```

Cursor 专用文件（`rules/*.mdc`、`agents/`、`.cursor/hooks`）可忽略。
