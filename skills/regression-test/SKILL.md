---
name: regression-test
description: 为 bug 修复或新行为编写回归测试：先写出失败的测试，再修复让它通过，并沿用项目现有测试框架。Use when fixing a bug that has no test, when the user asks to add or generate tests, or when reviewing whether test coverage proves a change.
---

# Regression Test

目标不是"覆盖率"，而是**证明**：这个测试在修复前失败、修复后通过，以后有人改回去它会再次失败。

## Context

被测函数的接口与调用方、触发 bug 的最小输入、项目现有测试的位置与风格。先探测框架与单测运行方式：

```bash
scripts/test-runner.sh            # 输出框架、测试目录、跑全部 / 跑单个用例的命令
```

## 流程

1. **找邻居** — 在同一测试文件 / 目录里找最相似的已有用例，照它的 fixture、命名、断言风格写；不要引入新框架
2. **先红** — 写测试并运行，确认它**因为这个 bug** 失败（看失败信息，不是因为编译错误或拼写错误失败）
3. **再绿** — 修复代码，同一条命令重跑通过
4. **全量** — 跑完整测试集，确认没有新增失败

## 写什么

- 触发 bug 的最小输入，以及紧邻的边界（空、0、1、最大值、溢出点）
- 错误路径：注入失败（分配失败、I/O 错误、超时）后资源是否释放、状态是否一致
- 并发 bug：能稳定复现的压力测试（固定线程数与迭代次数），配合 TSan 运行
- 测试名描述场景与期望：`TEST(Conn, SendAfterFlushFailure_DoesNotDoubleFree)` / `test_page_two_when_exact_multiple_returns_last_item`

## Gotchas

- **测试断言了实现细节**（私有成员、调用次数）而不是可观察行为，重构时会大面积误报
- **测试从未失败过**：没先看到红就不能证明它测到了 bug
- **时间与随机**：用注入的时钟 / 固定种子，不要 `sleep` 等待异步结果——改用同步原语或轮询带超时
- **C/C++ 内存类 bug 的测试要在 ASan 下跑**，否则 UAF 可能"碰巧通过"

## Verification

修复前失败（贴失败输出）→ 修复后通过 → 全量测试无新增失败。

## 交付要点

测试放在哪、断言了什么、修复前后的运行结果。
