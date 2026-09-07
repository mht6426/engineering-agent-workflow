---
name: git-review
description: Git 提交分析与 Pull Request 审查。Use when reviewing commits, pull requests, or analyzing git history.
disable-model-invocation: true
metadata:
  category: git
  priority: 12
  enabled: false
---

# Git Review

## 审查流程

1. **理解变更范围**
   ```bash
   git log --oneline base..HEAD
   git diff base...HEAD --stat
   git diff base...HEAD
   ```

2. **Commit 质量**
   - 提交粒度是否合理（一个逻辑变更一个 commit）
   - 提交信息是否清晰（what + why）
   - 是否包含无关变更

3. **PR 审查要点**
   - 功能正确性与边界条件
   - 与现有代码风格一致
   - 是否有 breaking change
   - 是否需要文档/配置同步更新

4. **风险检查**
   - 大 diff 中的隐藏问题
   - 删除代码是否仍有引用
   - 配置/密钥是否误提交

## 输出格式

使用简体中文：变更摘要、问题列表（按严重程度）、合并建议。
