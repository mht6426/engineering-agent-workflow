---
name: code-reviewer
description: 通用代码审查、PR / commit / 分支审查与合并前资源安全快扫（Python / Shell / 跨语言）。Use when reviewing code changes, pull requests, commits, branches or git history, or doing a pre-merge check. For deep C/C++ memory or concurrency review also load cpp-code-review.
---

# Code Reviewer

C/C++ 内存 / RAII / 线程的深度审查配合 `cpp-code-review`；安全审计配合 `security-review`。

## 用独立上下文审查

审自己刚写的代码有确认偏差。平台支持 Subagent 时，把审查交给 `reviewer`（只给它 diff 范围与需求，不给你的推理过程），
自己只负责处理它的结论；平台自带审查能力（如 Cursor Bugbot）时也可直接用。

## Context

先拿到范围，再读代码：

```bash
git log --oneline base..HEAD
git diff base...HEAD --stat
git diff base...HEAD
```

然后读被改函数的调用方与相关测试——只看 diff 看不出"删掉的代码是否仍被引用"、"接口语义是否变了"。

## 审查顺序

1. **正确性** — 逻辑与边界；错误路径；并发 / 竞态
2. **资源安全** — 文件 / socket / fd / 锁 / 临时文件在异常路径是否释放；`subprocess` 是否防注入
3. **变更范围** — diff 是否聚焦、有无 breaking change、删掉的代码是否仍被引用、配置 / 密钥是否误提交
4. **测试** — 改动的行为是否有测试证明；新测试是否会在旧代码上失败
5. **可维护性** — 是否沿用现有风格与抽象；耦合；可测试性

分项清单（全语言资源安全、Python / Shell、通用线程安全）：[reference/checklist.md](reference/checklist.md)

## Gotchas

- **格式化噪声掩盖逻辑改动**：大 diff 先用 `git diff -w --stat` / `git diff --color-moved` 区分移动与修改
- **生成文件与锁文件**：跳过但确认它们与源改动一致（如 `.proto` 改了但生成代码没更新）
- **只审 diff 漏掉的问题**：调用方依赖了被改函数的旧行为（返回值语义、错误码、线程安全承诺）

## 反馈分级

Critical（bug、安全、数据丢失，必须修）/ Suggestion（可读性、设计）/ Nice-to-have（可选）。
每条意见有位置（文件:行）与触发条件；不提纯风格偏好，除非违反项目已有约定。

## Verification

Critical 清零才建议合并；无关大重构没有混进功能 PR；改动行为有测试覆盖或说明为何无法覆盖。

## 交付要点

变更摘要（一两句）、按级别排列的问题列表、是否建议合并。
