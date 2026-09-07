---
name: cpp-code-review
description: C/C++ 代码审查，涵盖内存管理、线程安全、RAII 与资源管理。Use when reviewing C/C++ code, pull requests, or when the user asks about memory leaks, thread safety, or RAII.
paths:
  - "**/*.c"
  - "**/*.h"
  - "**/*.cc"
  - "**/*.cpp"
  - "**/*.cxx"
  - "**/*.hpp"
  - "**/*.hxx"
---

# C/C++ Code Review

## Context（先收集，缺失就声明为假设）

待审 diff 或文件、被改函数的头文件契约、调用方、并发模型（哪些线程会进入）、错误路径。

## 审查顺序（按发现严重问题的概率排序）

1. **所有权与生命周期** — 谁分配、谁释放、跨线程/跨模块传递时所有权是否明确
2. **错误路径** — 提前 return / goto err / 异常抛出时，已获取的资源是否释放
3. **并发** — 共享数据是否有锁保护、锁顺序是否一致、临界区是否调用了可能阻塞或再次加锁的函数
4. **边界** — 长度计算、`off-by-one`、有符号/无符号混用、`NULL` 与 0 长度输入
5. **性能** — 仅在热路径上讨论；冷路径的微优化不提

完整分项清单：[reference/checklist.md](reference/checklist.md)
内核 / 驱动 / 嵌入式额外约束：[reference/kernel-driver.md](reference/kernel-driver.md)

## 从"看代码"升级为"工具证明"

审查意见涉及内存或并发时，给出可执行的验证命令，而不是让对方自己想：

```bash
# 内存错误与泄漏
scripts/sanitizer-build.sh asan "make -B" -- "./tests/run_all"
# 数据竞争与锁顺序
scripts/sanitizer-build.sh tsan "make -B" -- "./tests/run_concurrent"
# 未定义行为
scripts/sanitizer-build.sh ubsan "make -B" -- "./tests/run_all"
```

静态检查可补充 `clang-tidy --checks='bugprone-*,cert-*,concurrency-*'`，但不能替代运行时验证。

## Verification

- 每条问题带**位置**（文件:行）与**触发条件**，不写"可能有风险"这类无法验证的结论
- 错误路径与异常路径已逐条看过，不只看 happy path
- Critical 未处理不建议合并
- 涉及内存/并发的结论，要么有 sanitizer 输出，要么明确标注"未实测，仅静态推断"

## 输出格式

简体中文：

1. 变更摘要（改了什么、影响面）
2. 风险清单表（类型 / 等级 / 位置 / 描述 / 建议）
3. 分级意见：Critical（必修）/ Suggestion / Nice-to-have
4. 验证命令
5. 代码示例——仅在有明确改法时给，不为凑格式而给
