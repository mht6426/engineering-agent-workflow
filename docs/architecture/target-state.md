# V2 目标架构

> Engineering Agent Workflow Repository
> 从 Cursor 配置仓库演进为工程 Agent 工作流仓库

---

## 目标流水线

```
Task
  |
  v
Router (os/router.md)
  |
  v
Context Builder (context/*.md)
  |
  v
Workflow (workflows/*.md)
  |
  v
Tools / MCP (os/tool-scheduler.md)
  |
  v
Verification (verification/*.md)
  |
  v
Output
```

---

## 各层职责

### Rules (rules/)

全局约束与输出契约。ai-os-engineering.mdc 强制流水线；linux-cpp-python-engineer.mdc 定义领域输出格式。

### Router (os/router.md)

任务分类、复杂度评估、Workflow/Context/Verification 映射、[OS] 声明。

### Context Builder (context/)

将用户请求转化为结构化上下文收集步骤。判断 SUFFICIENT / PARTIAL / INSUFFICIENT。

### Workflow (workflows/)

显式工程工作流：Trigger、Context Requirements、Analysis、Tools、Verification、Output。Hooks 模板保留在同目录。

### Skills (skills/)

按需深度专业知识，由 Workflow 引用，skill-map.json 自动映射。全部保留。

### Tools / MCP

Tool Scheduler 按 Workflow 驱动工具顺序。MCP 提供外部文档。本地源码优先。

### Verification (verification/)

独立验证层。Build Success != Verification Success。

### Hooks

运行时安全与格式化守卫。全部保留。

### Kernel (os/kernel.md)

Evidence First | Code First | Context First | Verification Required

### Domain Packs (os/domain-packs/)

语言/场景专项流程。全部保留。

---

## Workflow 路由映射

| 任务类型 | Workflow | Context | Verification |
|----------|----------|---------|--------------|
| BUG_ANALYSIS | workflows/bug-analysis.md | context/bug-context.md | verification/bug-fix-verification.md |
| ARCH_REVIEW | workflows/architecture-review.md | context/architecture-context.md | verification/architecture-verification.md |
| FEATURE_DESIGN | workflows/feature-design.md | context/feature-context.md | verification/feature-verification.md |
| REFACTORING | workflows/refactoring.md | context/refactor-context.md | verification/refactor-verification.md |
| PERFORMANCE_OPT | workflows/performance-analysis.md | context/performance-context.md | verification/performance-verification.md |
