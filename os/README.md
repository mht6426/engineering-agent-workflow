# AI Engineering OS

Linux C / C++ / Python 工程执行操作系统。默认模式：**工程执行**，非聊天。

## 流水线（V2）

```
Input -> Router -> Context Builder -> Workflow -> Tool Scheduler -> Verification -> Output
```

| 阶段 | 文件 | 职责 |
|------|------|------|
| Router | router.md | 分类、复杂度、Workflow 路由、Skill 加载 |
| Context | context/*.md | 结构化上下文收集 |
| Workflow | workflows/*.md | 显式工程工作流 |
| Kernel | kernel.md | Evidence/Code/Context/Verification First |
| Tool Scheduler | tool-scheduler.md | Workflow 驱动工具优先级 |
| Verification | verification/*.md | 独立验证层 |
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
