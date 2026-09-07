---
name: code-reviewer
description: 通用代码审查，检查正确性、可读性、可维护性与变更范围。Use when reviewing code changes, pull requests, or when the user asks for a code review.
metadata:
  category: review
  priority: 11
  enabled: true
---

# Code Reviewer

C/C++ 内存/RAII/线程走 `cpp-code-review`；本 Skill 做通用审查。Cursor 也可用内置 Bugbot / Security Review，不必重复发明流程文件。

## 审查维度

### 正确性
- 逻辑与边界；错误路径；并发/竞态

### 可读性
- 命名、函数长度、必要注释

### 可维护性
- 现有风格与抽象；耦合；可测试性

### 变更范围
- diff 是否聚焦；向后兼容

## 反馈分级

- Critical：必须修复（bug、安全、数据丢失）
- Suggestion：可读性/设计
- Nice-to-have：可选

## Context

PR diff 或变更文件、测试结果、相关接口。

## Verification

每条意见有位置；Critical 清零才建议合并；无无关大重构混进功能 PR。

## 输出格式

简体中文：变更摘要、问题列表（位置 + 建议）、是否建议合并。
