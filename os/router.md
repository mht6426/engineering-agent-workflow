# Task Router（V3）

分类是为了**选对 Skill**，不是为了执行一套强制流水线。禁止「先声明再允许回答」。

## 任务类型 → Skill

以 `skill-map.json` 为准。摘要：

| 类型 | 信号 | Skills |
|------|------|--------|
| BUG_ANALYSIS | crash、segfault、复现、回归 | debug-expert, bug-investigator |
| ARCH_REVIEW | 架构、模块边界、选型 | software-architect |
| REFACTORING | 重构、解耦、技术债 | refactoring-expert, cpp-code-review |
| PERFORMANCE_OPT | perf、瓶颈、延迟 | linux-performance |
| FEATURE_DESIGN | 新功能、接口、方案 | software-architect, task-planner |
| CODE_REVIEW | review、PR | code-reviewer, cpp-code-review, safety-checker |
| UNKNOWN | 概念、meta、无代码 | 无 Skill；直接回答 |

语言包（有代码库时按需叠加，不是单独流水线阶段）：

- `*.c` / `*.h` / Kbuild → `os/domain-packs/linux-c-dev.md` 要点已吸收进 cpp-code-review / debug-expert
- `*.py` → python-expert

## 复杂度（指导，非门禁）

| 级别 | 建议 |
|------|------|
| SIMPLE | 直接读相关文件 |
| MEDIUM | 2–3 处调用链 |
| COMPLEX | 可用 `explore` 或语言 Subagent |
| SYSTEM | 可拆任务；用 task-planner |

Cursor Subagent 显示名：

- `C/C++ Linux 系统开发专家`
- `Python 工程实践专家`
- `explore`（内置）
