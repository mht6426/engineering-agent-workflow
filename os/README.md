# AI Engineering OS

Linux C / C++ / Python 工程执行操作系统。默认模式：**工程执行**，非聊天。

## 流水线

```
Input -> Router -> Kernel -> Tool Scheduler -> Domain Pack -> Skills -> Output
```

| 阶段 | 文件 | 职责 |
|------|------|------|
| Router | router.md | 分类、复杂度、策略、Skill 加载 |
| Kernel | kernel.md | Code First、三段分析、输出契约 |
| Tool Scheduler | tool-scheduler.md | 工具优先级、验证 Gate |
| Domain Pack | domain-packs/*.md | C / Python / Debug 专项 |
| Skills | skill-map.json + skills/ | 按需深度流程 |

## 双层 Rule

| Rule | 职责 |
|------|------|
| ai-os-engineering.mdc | **怎么执行**（alwaysApply） |
| linux-cpp-python-engineer.mdc | **说什么**（语言、审查、输出格式） |

## Domain Pack 选择

| Pack | 场景 |
|------|------|
| linux-c-dev | .c/.h、driver、embedded、daemon |
| python-dev | .py、asyncio、脚本、服务 |
| debugging-flow | BUG_ANALYSIS 强制叠加 |

## LIGHT 例外

仅 `UNKNOWN` 且无代码库上下文：meta 讨论、概念问答、Cursor 使用。涉及仓库禁止 LIGHT。
