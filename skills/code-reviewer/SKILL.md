---
name: code-reviewer
description: 通用代码审查、PR / commit 审查与变更前资源安全快扫（Python / Shell / 跨语言）。Use when reviewing code changes, pull requests, commits or git history, or doing a quick resource-safety scan before merge.
---

# Code Reviewer

C/C++ 内存 / RAII / 线程的深度审查走 `cpp-code-review`；安全审计（注入、鉴权、密钥）走 `security-review`。
平台有内置审查能力（如 Cursor Bugbot / Security Review）时可直接用，不必重复发明流程。

## Context

PR diff 或变更文件、相关接口与调用方、测试结果。审 PR / 分支时先拿到范围：

```bash
git log --oneline base..HEAD
git diff base...HEAD --stat
git diff base...HEAD
```

## 审查顺序

1. **正确性** — 逻辑与边界；错误路径；并发 / 竞态
2. **资源安全** — 文件 / socket / fd / 锁 / 临时文件在异常路径是否释放；`subprocess` 是否防注入
3. **变更范围** — diff 是否聚焦、有无 breaking change、删掉的代码是否仍被引用、配置 / 密钥是否误提交
4. **可维护性** — 是否沿用现有风格与抽象；耦合；可测试性
5. **Commit 质量**（审 PR 时）— 一个逻辑变更一个 commit；message 写清 what + why

分项清单（全语言资源安全、Python / Shell、通用线程安全）：[reference/checklist.md](reference/checklist.md)

## 反馈分级

- Critical：必须修复（bug、安全、数据丢失）
- Suggestion：可读性 / 设计
- Nice-to-have：可选

## Verification

每条意见有位置（文件:行）与触发条件；Critical 清零才建议合并；无无关大重构混进功能 PR。

## 输出格式

简体中文：变更摘要、问题列表（等级 / 位置 / 描述 / 建议）、是否建议合并。
