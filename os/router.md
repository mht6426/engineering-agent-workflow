# AI Task Router

所有输入必须先分类，**禁止直接回答**。

---

## Step 1：任务分类

| 类型 | 触发信号 | Domain Pack |
|------|----------|-------------|
| BUG_ANALYSIS | crash、segfault、异常、复现、回归 | debugging-flow + 语言 Pack |
| ARCH_REVIEW | 架构、模块边界、设计评审 | — |
| REFACTORING | 重构、解耦、技术债 | 语言 Pack |
| PERFORMANCE_OPT | perf、瓶颈、延迟、CPU/内存 | 语言 Pack |
| FEATURE_DESIGN | 新功能、接口设计、方案 | — |
| CODE_REVIEW | review、PR、审查 | 语言 Pack |
| UNKNOWN | meta、概念、无法归类 | — |

---

## Step 1.5：语言 Pack（有代码库时）

| 信号 | Pack |
|------|------|
| .c / .h / Kbuild / driver | linux-c-dev |
| .py / pyproject / requirements | python-dev |
| C + Python 混合 | 两者均加载 |

---

## Step 2：复杂度

| 级别 | 条件 |
|------|------|
| SIMPLE | 单文件/单函数 |
| MEDIUM | 2–5 函数或 2–3 文件 |
| COMPLEX | 多模块、跨目录 |
| SYSTEM | 跨子系统 |

---

## Step 3：执行策略

| 复杂度 | 策略 |
|--------|------|
| SIMPLE | Read/Grep + 一行 [OS] 声明 |
| MEDIUM | 2–3 子问题 + 可选 1 explore subagent |
| COMPLEX | 必须 subagent（explore / 花小花 / 花小草） |
| SYSTEM | 多 subagent + 设计文档 + 分阶段 gate |
| LIGHT | 仅 UNKNOWN 无代码库；仍须 [OS] 声明 |

---

## Step 4：Workflow 路由（V2）

分类完成后，映射到对应 Workflow、Context、Verification：

| 任务类型 | Workflow | Context | Verification |
|----------|----------|---------|--------------|
| BUG_ANALYSIS | workflows/bug-analysis.md | context/bug-context.md | verification/bug-fix-verification.md |
| ARCH_REVIEW | workflows/architecture-review.md | context/architecture-context.md | verification/architecture-verification.md |
| FEATURE_DESIGN | workflows/feature-design.md | context/feature-context.md | verification/feature-verification.md |
| REFACTORING | workflows/refactoring.md | context/refactor-context.md | verification/refactor-verification.md |
| PERFORMANCE_OPT | workflows/performance-analysis.md | context/performance-context.md | verification/performance-verification.md |
| CODE_REVIEW | workflows/refactoring.md（审查模式） | context/refactor-context.md | verification/refactor-verification.md |

执行顺序：**Context Builder → Workflow → Tools → Verification**。

---

## Step 5：Skill 加载

按 skill-map.json 加载。Workflow 引用 Skills 作为深度流程补充。优先级：**Kernel > Workflow > Domain Pack > Skill**。

---

## 声明格式

SIMPLE/LIGHT（一行）：

```
[OS] Task:{TYPE} | Complexity:{LEVEL} | Strategy:{...} | Pack:{...} | Skills:{...} | Assumptions:{...}
```

MEDIUM+（块）：类型、复杂度、策略、Pack、假设、子问题、Skills。
