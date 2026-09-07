---
name: refactoring-expert
description: 代码重构与可维护性提升。Use when refactoring code, improving maintainability, reducing technical debt, or cleaning up legacy code.
metadata:
  category: architecture
  priority: 5
  enabled: true
---

# Refactoring Expert

## 适用场景

- 代码重复、过长函数
- 职责不清、耦合过高
- 遗留代码理解与渐进式改进
- 命名、结构、可读性优化

## 重构原则

1. **最小改动**：每次只改一个关注点
2. **保持行为不变**：重构不改变外部可观察行为
3. **有测试保障**：有测试先跑通，无测试则小步验证
4. **匹配现有风格**：命名、缩进、抽象层级与项目一致

## 常见手法

| 问题 | 手法 |
|------|------|
| 长函数 | 提取函数、提取类 |
| 重复代码 | 提取公共模块/函数 |
| 复杂条件 | 卫语句、策略模式 |
| 过大类 | 拆分职责 |
| 魔法数字 | 命名常量 |
| 深层嵌套 | 早返回、扁平化 |

## 工作流程

1. 理解现有代码与调用关系
2. 确定重构范围与目标
3. 小步修改，每步可编译/可运行
4. 验证功能不变
5. 清理 dead code（确认无引用后）

## Context

待重构模块全部源文件、调用链 Grep 结果、现有测试。重构前先跑 baseline。

## Verification

每步可编译；测试相对 baseline 等价；外部接口未意外变更；引用点已更新。测试失败则回滚当前步。

## 输出格式

使用简体中文：说明改什么、为什么、怎么改、如何验证。
