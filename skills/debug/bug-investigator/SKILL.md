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

## 输出格式

使用简体中文：现象描述 → 调查过程 → 根因 → 修复方案 → 验证步骤。
