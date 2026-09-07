---
name: task-planner
description: 任务拆解与实施计划制定。Use when planning complex tasks, breaking down requirements, creating implementation roadmaps, or when the user asks for a task plan.
metadata:
  category: workflow
  priority: 10
  enabled: true
---

# Task Planner

## 适用场景

- 复杂需求拆解
- 多步骤功能开发规划
- 重构/迁移方案制定
- 不确定范围时的探索计划

## 规划流程

1. **理解目标**：用户期望的最终结果与约束（时间、兼容性、性能）
2. **现状调研**：阅读相关代码、依赖、现有接口
3. **任务拆分**：按模块/阶段拆分为可独立验证的小任务
4. **依赖排序**：识别前置条件，确定执行顺序
5. **风险评估**：标注高风险项与回滚策略
6. **输出计划**：清晰的步骤清单与验收标准

## 输出格式

使用简体中文，包含：

```markdown
## 目标
## 现状分析
## 任务清单
- [ ] 任务 1（预计影响范围）
- [ ] 任务 2
## 依赖关系
## 风险与缓解
## 验收标准
```

## Context

用户目标、约束、现有模块与接口。信息不足时列出假设，不要编造需求。

## Verification

步骤可独立验收；依赖顺序明确；高风险项有回滚；未把实现细节冒充已完成。

## 原则

- 每步可独立验证
- 优先最小改动路径
- 先方案后编码，重大决策需用户确认
