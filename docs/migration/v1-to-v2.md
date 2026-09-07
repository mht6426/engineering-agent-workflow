# V1 to V2（历史）

> 已被 [v2-to-v3.md](./v2-to-v3.md) 取代。下文仅作历史记录。

> 分支：feat/v2-workflow-architecture
> 日期：2026-06-25

---

## 迁移计划摘要

### 目标

将 engineering-agent-workflow 从 Cursor 配置仓库演进为 Engineering Agent Workflow 仓库，引入 Context Builder、Workflow、Verification 三层，同时保留全部 V1 组件。

### 策略

增量扩展，不删除现有 Rules、Skills、Hooks、MCP、Router、Kernel、Tool Scheduler。

---

## 新增文件

### docs/architecture/

| 文件 | 用途 |
|------|------|
| current-state.md | V1 架构现状分析 |
| target-state.md | V2 目标架构说明 |

### docs/migration/

| 文件 | 用途 |
|------|------|
| v1-to-v2.md | 本迁移文档 |

### workflows/（工作流定义，与 Hooks 共存）

| 文件 | 任务类型 |
|------|----------|
| bug-analysis.md | BUG_ANALYSIS |
| architecture-review.md | ARCH_REVIEW |
| feature-design.md | FEATURE_DESIGN |
| refactoring.md | REFACTORING |
| performance-analysis.md | PERFORMANCE_OPT |

### context/

| 文件 | 用途 |
|------|------|
| bug-context.md | Bug 上下文收集 |
| architecture-context.md | 架构评审上下文 |
| feature-context.md | 功能设计上下文 |
| performance-context.md | 性能分析上下文 |
| refactor-context.md | 重构上下文 |

### verification/

| 文件 | 用途 |
|------|------|
| bug-fix-verification.md | Bug 修复验证 |
| architecture-verification.md | 架构评审验证 |
| refactor-verification.md | 重构验证 |
| performance-verification.md | 性能优化验证 |
| feature-verification.md | 功能设计验证 |

---

## 修改文件

| 文件 | 变更 |
|------|------|
| os/router.md | 新增 Step 4 Workflow 路由映射表 |
| os/kernel.md | 新增四大执行原则、V2 Gate 流水线 |
| os/tool-scheduler.md | Workflow 驱动工具选择、Build != Verification |
| os/README.md | 更新流水线描述 |
| rules/ai-os-engineering.mdc | 更新 V2 流水线引用 |
| workflows/README.md | 新增工作流定义说明 |
| README.md | 更新架构图与目录布局 |
| scripts/validate-config.js | 新增 V2 文件校验 |
| os/skill-map.json | 新增 workflow/context/verification 引用 |

---

## 架构变更

### V1 流水线

```
Task -> Rules -> Router -> Kernel -> Skills -> Tools -> Output
```

### V2 流水线

```
Task -> Router -> Context Builder -> Workflow -> Tools/MCP -> Verification -> Output
```

### 新增层次

1. **Context Builder** — 结构化上下文收集，判断充分性
2. **Workflow** — 显式工程工作流（触发、分析、工具、验证、输出）
3. **Verification** — 独立验证层，区分 Build Success 与 Verification Success

---

## 向后兼容性

| 组件 | 兼容性 | 说明 |
|------|--------|------|
| rules/ | 完全兼容 | 仅更新流水线引用，规则内容不变 |
| skills/ | 完全兼容 | 由 Workflow 引用，skill-map.json 保留 |
| hooks/ | 完全兼容 | user-hooks 和 project-hooks-template 未修改 |
| mcp/ | 完全兼容 | 无变更 |
| os/router.md | 向后兼容 | 新增 Step 4/5，原有 Step 1-3 不变 |
| os/kernel.md | 向后兼容 | 新增原则与 Gate，原有分析流程保留 |
| os/tool-scheduler.md | 向后兼容 | 新增 Workflow 驱动，P0-P4 保留 |
| os/domain-packs/ | 完全兼容 | 无变更 |
| [OS] 声明格式 | 完全兼容 | 格式不变 |
| restore.ps1/sh | 完全兼容 | 部署脚本无需修改 |

### 升级步骤

1. `git checkout feat/v2-workflow-architecture`
2. 运行 `node scripts/validate-config.js` 验证完整性
3. 运行 `restore.ps1` 或 `restore.sh` 部署到 ~/.cursor/
4. Agent 将自动按 V2 流水线执行

### 注意事项

- workflows/ 目录现在同时包含 Hooks 模板和工作流定义文件，互不冲突
- CODE_REVIEW 任务复用 refactoring workflow 的审查模式
- SYSTEM 复杂度任务仍使用 task-planner + software-architect Skills
