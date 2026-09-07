# Claude Code adapter

Claude Code 读取项目根 `AGENTS.md`（以及可选 `CLAUDE.md`），Skills 为同款 `SKILL.md`。

```bash
./scripts/install-portable.sh --platform claude --project /path/to/repo --skills
```

效果：

- 复制 `AGENTS.md`（已存在则跳过，除非 `--force`）
- 写入短 `CLAUDE.md` 指向 `AGENTS.md`
- `--skills`：把各 `skills/**/SKILL.md` **扁平化**到 `.claude/skills/<skill-name>/`

不安装 Cursor 的 `.mdc` Rules、Subagents、`.cursor/hooks`。

领域清单以 Skill 为准；与 Cursor 共用同一份 `skills/` 源。
