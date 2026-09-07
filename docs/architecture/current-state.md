# V3 现状（2026-08）

仓库：https://github.com/mht6426/engineering-agent-workflow.git

## 执行模型

```
User
  -> 短 Rules（alwaysApply 原则 + glob/description 领域规范）
  -> 按需 Skills（Context + 流程 + Verification 同文件）
  -> Cursor 适配：Hooks / Subagents / MCP
  -> 输出按问题缩放
```

可移植核心：`AGENTS.md` + `skills/`。平台差异见 `adapters/`。

## 部署实际拷贝什么

| 脚本 | 拷贝 | 不拷贝 |
|------|------|--------|
| `restore.ps1` / `restore.sh` | rules, os, skills, agents, user hooks, AGENTS.md 参考副本 | context 旧清单、verification 旧清单、workflow 正文 |
| `install-portable.js --platform cursor` | 目标仓 AGENTS.md、`.cursor/hooks`、可选 `.cursor/skills` | 用户级 Rules（仍用 restore） |

## 仍保留的 V1/V2 组件

Hooks、Skills、Subagents、短 Domain Pack 参考、MCP 模板。删除的是平行流水线文档与仪式化 `[OS]` 门禁。
