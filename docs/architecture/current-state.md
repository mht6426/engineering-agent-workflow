# V1 架构现状分析

> 分析日期：2026-06-25
> 仓库：cursor-config — AI Engineering OS 个人 Cursor 配置仓库

---

## 1. 现有执行流程

当前流水线（V1）：

```
User Input
  -> Rules (ai-os-engineering + linux-cpp-python-engineer)
  -> OS Layer
       Router -> Kernel -> Tool Scheduler -> Domain Pack -> Skills
  -> Hooks (security + format + validation)
  -> Output
```

### 各阶段职责

| 阶段 | 文件 | 职责 |
|------|------|------|
| Rules | rules/*.mdc | 强制执行 OS 流水线；定义领域输出格式 |
| Router | os/router.md | 任务分类、复杂度评估、执行策略、Skill 加载声明 |
| Kernel | os/kernel.md | Code First、三段分析、工程化输出契约 |
| Tool Scheduler | os/tool-scheduler.md | 工具优先级（P0-P4）、验证 Gate |
| Domain Pack | os/domain-packs/*.md | C / Python / Debug 专项流程 |
| Skills | skills/**/SKILL.md | 按需深度流程（14 个 Skill） |
| Hooks | workflows/user-hooks/, workflows/project-hooks-template/ | 安全、格式化、会话注入、验证提醒 |

### 缺失环节

- 无独立 Context Builder 层
- 无显式 Workflow 定义
- 无独立 Verification 层
- 无 docs/ 架构文档

---

## 2. 现有路由逻辑

任务分类：BUG_ANALYSIS, ARCH_REVIEW, REFACTORING, PERFORMANCE_OPT, FEATURE_DESIGN, CODE_REVIEW, UNKNOWN

通过 os/router.md + os/skill-map.json 映射到 Domain Pack、Skills、Subagent。

---

## 3. 现有 Skill 使用

14 个 Skill，按 skill-map.json 任务类型加载。context-manager 无固定任务绑定。

---

## 4. 现有验证机制

- tool-scheduler.md 验证 Gate
- project-hooks stop prompt
- Domain Rule 输出「验证建议」章节
- Build Success != Verification Success 未显式区分

---

## 5. 缺失的 Workflow 定义

workflows/ 仅含 Hooks 模板，无 bug-analysis.md 等工作流定义文件。

---

## 6. 缺失的 Context Building 逻辑

上下文收集散落在 Tool Scheduler P0、Kernel Code First、Hooks 中。无 context/ 目录。

---

## 7. 保留组件清单

Rules, Skills, Hooks, MCP, Router, Kernel, Tool Scheduler, Domain Packs, Skill Map — 全部保留，仅扩展。
