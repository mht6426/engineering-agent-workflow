---
name: code-reviewer
description: 通用代码审查，检查正确性、可读性、可维护性与最佳实践。Use when reviewing code changes, pull requests, or when the user asks for a code review.
disable-model-invocation: true
metadata:
  category: review
  priority: 11
  enabled: false
---

# Code Reviewer

## 审查维度

### 正确性
- 逻辑是否正确，边界条件是否处理
- 错误路径是否覆盖
- 并发/竞态是否安全

### 可读性
- 命名是否清晰表达意图
- 函数长度与职责是否合理
- 复杂逻辑是否有必要注释

### 可维护性
- 是否遵循项目现有风格与抽象
- 是否引入不必要的耦合
- 是否便于测试

### 变更范围
- diff 是否聚焦，有无无关改动
- 是否破坏向后兼容

## 反馈分级

- 🔴 **Critical**：必须修复（bug、安全、数据丢失风险）
- 🟡 **Suggestion**：建议改进（可读性、设计）
- 🟢 **Nice-to-have**：可选优化

## 输出格式

使用简体中文：变更摘要、问题列表（含位置与建议）、总体评价与是否建议合并。
