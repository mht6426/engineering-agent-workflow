---
name: bug-investigator
description: 系统性 Bug 调查与根因分析。Use when investigating bugs, unexpected behavior, regressions, or intermittent failures.
metadata:
  category: debug
  priority: 13
  enabled: true
---

# Bug Investigator

## 调查流程

1. **复现与定位**
   - 收集复现步骤、环境、日志
   - 缩小问题范围（最小复现用例）
   - 确定首次出问题的版本/commit

2. **假设驱动**
   - 列出可能根因（按概率排序）
   - 设计验证实验（日志、断点、单元测试）
   - 逐一排除或确认

3. **根因分析**
   - 区分症状 vs 根因
   - 追溯数据流与调用链
   - 检查近期相关变更（git bisect）

4. **修复与验证**
   - 最小改动修复根因（非仅掩盖症状）
   - 添加回归测试防止复现
   - 确认无副作用

## 常用工具

```bash
git bisect start
git bisect bad
git bisect good <commit>
git log --oneline -p -- <file>
grep -rn "pattern" --include="*.c"
```

## Context（假设前先收集）

- stack trace / 日志 / 复现步骤（缺则声明 Assumptions）
- 崩溃点源文件与调用链
- 近期 `git log -p -- <file>`
- 构建选项（是否 -g / sanitizer）

充分：trace + 源码 + 复现。部分充分时先收集，禁止无证据直接 patch。

## Verification（声称「已修复」之前）

Build ≠ 完成。适用项：完整构建、原测试、复现 FAIL→PASS、错误路径资源释放、无新增 UAF/泄漏。偶现问题说明验证次数。

## 输出格式

使用简体中文：现象 → 调查过程 → 根因（含引用）→ 修复 → 验证命令。
