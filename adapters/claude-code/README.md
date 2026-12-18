# Claude Code adapter

## 安装

```bash
node scripts/install.js --platform claude --target user --prune
node scripts/install.js --platform claude --project /path/to/repo
```

Windows 上想一次做完（自检 → 备份 → 安装 → 探针 → 体检，可回滚）：

```powershell
.\scripts\apply-claude-code.ps1              # 用户级
.\scripts\apply-claude-code.ps1 -Project D:\src\my-daemon
.\scripts\apply-claude-code.ps1 -DryRun      # 只看计划
.\scripts\apply-claude-code.ps1 -Restore     # 回到最近一次备份
```

脚本默认带 `--prune`（清掉上一版的遗留 Skills）；备份写在 `~/.claude/backups/eaw-<时间>/`，
同目录的 `restore-map.json` 记录每个文件原本的落点，`-Restore` 据此还原。

## 关键事实：有 CLAUDE.md 时不读 AGENTS.md

Claude Code v2.1.277 起，仓库里**没有** `CLAUDE.md` 时会直接读 `AGENTS.md`；
一旦存在 `CLAUDE.md`（大多数仓库都有），就只读 `CLAUDE.md`。Skills 仍只读 `.claude/skills`，不读 `.agents/skills`。

所以稳妥做法仍是在 `CLAUDE.md` 首行导入（兼容旧版本，且是 Windows 上唯一不需额外权限的方式）：

```markdown
@AGENTS.md

## Claude Code 特有
（只写 Claude 专属补充，通用契约不要复制第二份）
```

安装脚本会自动处理：已有 `CLAUDE.md` 时在顶部插入 `@AGENTS.md`，不覆盖你的内容。
另一种方式是 `ln -s AGENTS.md CLAUDE.md`，适合没有 Claude 专属内容的仓库。

## 落位

| 源 | 目标 | 作用 |
|----|------|------|
| `core/{policy,guard,hooks}` | `~/.claude/core/` 或 `<repo>/.claude/core/` | 策略与判定引擎 |
| `hooks/guard.js` | `.claude/hooks/guard.js` | PreToolUse shim |
| `settings.json` + 策略渲染的 `permissions.deny` | `.claude/settings.json`（**合并**，保留你原有键）| 权限 + hooks |
| `CLAUDE.md.tmpl` | `<repo>/CLAUDE.md` | `@AGENTS.md` 导入 |
| `skills/` | `.claude/skills/<name>/` | Claude 暂不读 `.agents/skills` |
| `subagents/*.md` | `.claude/agents/` | `reviewer` / `verifier`，原样复制（保留 `tools:` 只读白名单）|

`permissions.deny` 不在模板里手写，由安装器从 `core/policy/agent-policy.json` 渲染：
`fileRead.deny` → `Read(...)`，`fileWrite.deny` → `Edit(...)`（每条同时生成 `~/` 版本），
外加 shell 规则里显式写的 `native.claude`。不生成 `ask`——hook 原生支持 ask，按策略精确判定。

## 两层边界，别搞混

| 层 | 位置 | 特点 |
|----|------|------|
| 权限规则 | `settings.json` 的 `permissions.deny`（策略渲染）| **硬边界**，模型和提示词都无法绕过；hook 进程起不来时仍生效 |
| PreToolUse hook | `hooks/guard.js` | 表达 policy 里更精细的规则（正则、参数顺序、MCP 工具白名单）|

重要语义：hook 返回 `deny` 可以**收紧**（即使在 `bypassPermissions` 模式下也生效），
但返回 `allow` 只是跳过交互提示，**不能**越过 settings 里的 deny/ask 规则。
所以这个 shim 只用来加严，从不用来放宽。

`deny` 时 shim 同时走 exit code 2 + stderr，优先级高于 allow 规则。

## Skills 与 Subagent

Skills 与 Subagent 都与 Cursor 共用同一份源（`skills/`、`subagents/`）。Subagent 只做一件事：
在独立上下文里**审查**（`reviewer`）或**验证**（`verifier`），避免作者自审的确认偏差；
领域清单留在 Skill 里，不复制进 Subagent。

## 迁移检查

```bash
node scripts/validate.js --doctor
node evals/runner.js --cli "claude -p"    # 确认行为没有降级
```
