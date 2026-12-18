---
name: bug-investigator
description: Bug 根因调查：错误行为、回归、偶现失败。Use when investigating wrong behavior, regressions ("以前是好的"), flaky or intermittent failures, or when the root cause of a failing test is unknown. Not for crashes or core dumps (use debug-expert).
---

# Bug Investigator

## Context（假设前先收集）

现象与期望、复现步骤与环境、日志 / 失败的测试输出、相关源码与调用链、近期变更（`git log -p -- <file>`）。
充分 = 复现 + 源码 + 日志；不充分时先补，禁止无证据直接 patch。

## 调查路径

1. **先复现，再缩小** — 把复现固化成一条命令（最好是一个失败的测试），再缩小输入与范围
2. **回归就二分，不要读 diff 猜** — 有"好版本"时直接用脚本自动二分：

   ```bash
   scripts/bisect-run.sh <good-commit> "<复现命令，失败时退出码非 0>"
   # 例: scripts/bisect-run.sh v1.4.0 "make -j8 && ./tests/run --filter=pagination"
   ```

3. **假设驱动** — 列出可能根因并按概率排序，每个假设配一个能证伪它的实验（日志、断点、单测）
4. **区分症状与根因** — 沿数据流往上追到"第一个出错的值"在哪里产生
5. **修复 + 回归测试** — 最小改动修根因；把第 1 步的复现变成永久测试（见 `regression-test`）

## Gotchas

- **偶现问题先量化**：循环跑 N 次统计失败率（`for i in $(seq 200); do ./t || echo FAIL; done | grep -c FAIL`），修复后用同样次数证明
- **"只在 CI 失败"**：先比对环境差异——时区 / locale、并行度、文件系统顺序（`readdir` 无序）、随机种子、未固定的依赖版本
- **测试互相污染**：单独跑通过、一起跑失败 → 共享全局状态或执行顺序依赖；用 `pytest -p no:randomly` / `--gtest_shuffle` 对照
- **二分时构建失败**：让复现命令在构建失败时 `exit 125`，`git bisect` 会跳过该提交而不是误判
- **加日志改变了时序**：偶现并发 bug 加 `printf` 后消失不代表修好了

## Verification

完整构建；复现命令从 FAIL 变 PASS；新增的回归测试在修复前失败、修复后通过；原有测试无新增失败。偶现问题给出验证次数。

## 交付要点

现象 → 根因（带 `文件:行` 与证据，回归附引入它的 commit）→ 修复 → 回归测试 → 验证命令与结果。
