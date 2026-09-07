# V2 → V3

日期：2026-08-24  
仓库：https://github.com/mht6426/engineering-agent-workflow.git

## 为什么

V2 用更多 Markdown 层模拟 OS，但 `restore` 并不把 `context/`、`workflows/*.md`、`verification/` 装进真实工程；Rule 还指向项目内不存在的 `.cursor/os/router.md`。指令重复、上下文被污染，且和 Cursor 原生 Skill / Plan / Debug / Bugbot 抢窗口。

## 策略

保留 Hooks、Skills、Subagents、中文人设；压缩 Rules；流程单一事实来源改为 Skill；用 `AGENTS.md` 做跨平台契约。

## 行为变化

| 项目 | V2 | V3 |
|------|----|----|
| 每轮流水线 | 强制 6 段 + `[OS]` 头 | 禁止仪式；按需 Skill |
| 八段模板 | 所有回复 | 仅改代码 / 调试 / 正式审查 |
| CODE_REVIEW | 复用 refactoring | `code-reviewer` + cpp/safety |
| Subagent | 花小花 / 花小草 | `C/C++ Linux 系统开发专家` 等 |
| sessionStart | 倾倒 OS/router | 用户级短提醒；项目级 AGENTS.md |
| MCP | filesystem + 旧 GitHub npm | context7 + 官方远程 GitHub MCP |
| 领域 Rule | alwaysApply | description + glob，避免污染非 C/Python 项目 |

## 删除 / 合并

- `context/*-context.md`、`verification/*-verification.md` → 各 Skill 的 Context / Verification
- workflow 正文 → 薄索引

## 升级步骤

1. `git pull` 本仓库
2. `node scripts/validate-config.js`
3. 重新执行 `restore.ps1` 或 `restore.sh`，**重启 Cursor**
4. 真实工程：`node scripts/install-portable.js --platform cursor --project <repo>`

未跑 restore 时，本机 `~/.cursor/rules` 仍可能是 V2 强制流水线。
