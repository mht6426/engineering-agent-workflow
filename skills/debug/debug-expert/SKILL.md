---
name: debug-expert
description: 分析 Core Dump、GDB 调试、Crash 与 Segfault 问题。Use when debugging crashes, segfaults, core dumps, stack traces, or when the user mentions GDB, backtrace, or program crashes.
---

# Debug Expert

适用：SIGSEGV / SIGABRT / SIGBUS、core dump、死锁与 hang、偶现崩溃。
纯逻辑 bug（无崩溃）走 `bug-investigator`。

## Context（先要证据，没证据先取证）

信号类型、core 路径、`bt full`、崩溃线程、构建是否带 `-g`、复现步骤。
**缺少调试符号时的栈不可用**——先重新构建或装 debuginfo，不要基于 `??` 猜结论。

## 取证：先跑脚本，不要手敲一堆 gdb 命令

```bash
# core dump（自动带缺符号告警）
scripts/core-triage.sh ./app core.1234
# hang / 死锁：附加到活进程，抓全部线程栈
scripts/core-triage.sh --pid 1234
```

core 没生成时依次检查：`ulimit -c`、`/proc/sys/kernel/core_pattern`、容器内是否被宿主 pattern 接管、磁盘配额。

## 定位路径

1. **崩溃点** — 哪个函数哪一行，访问的是什么地址（`0x0` 空指针 / 小偏移空结构体成员 / 野值 UAF / 大偏移越界）
2. **谁写坏的** — 崩溃线程只是受害者时，用 `thread apply all bt` 找真正的写入方
3. **状态** — `info locals`、关键指针的所有者、锁持有情况（`p mutex->__data.__owner`）
4. **归类** — 空指针 / UAF / Double Free / 栈溢出 / 越界 / 竞态 / 未初始化
5. **证伪** — 用工具确认假设，而不是"改一下看还崩不崩"

按崩溃形态选工具：

| 形态 | 优先工具 |
|------|---------|
| 地址是野值、释放后访问 | ASan（`cpp-code-review/scripts/sanitizer-build.sh asan`）|
| 偶现、多线程 | TSan；`gdb -p` 抓全线程栈 |
| 死锁 / hang | 全线程栈找互相等待的锁；`lockdep`（内核）|
| 栈溢出 | 检查递归深度与大栈对象；`ulimit -s` |
| 只在优化档出现 | UBSan；对比 `-O0` 行为差异 |

GDB 常用命令与死锁分析速查：[reference/gdb-cheatsheet.md](reference/gdb-cheatsheet.md)

## Verification（说"已修复"之前）

- 用**相同编译选项**重新构建
- 原复现步骤从 FAIL 变 PASS
- ASan/TSan（对应崩溃类型）无报告
- 偶现问题说明验证次数与时长，例如"循环复现 200 次未再现"
- 修的是根因，不是把崩溃点包了个 `if (ptr)` 掩盖

## 输出格式

简体中文：崩溃点（函数/文件/行）→ 调用栈关键帧 → 根因与证据 → 最小修复 → 验证命令。
