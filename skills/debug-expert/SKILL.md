---
name: debug-expert
description: 分析 Core Dump、GDB 调试、Crash、Segfault、死锁与 hang。Use when debugging crashes, segfaults, aborts, core dumps, stack traces, hangs or deadlocks, or when the user mentions GDB or backtrace. Not for logic bugs without a crash (use bug-investigator).
---

# Debug Expert

适用：SIGSEGV / SIGABRT / SIGBUS、core dump、死锁与 hang、偶现崩溃。纯逻辑 bug（无崩溃）走 `bug-investigator`。

## Context（先要证据，没证据先取证）

信号类型、core 路径、`bt full`、崩溃线程、构建是否带 `-g`、复现步骤。
**缺少调试符号时的栈不可用**——先重新构建或装 debuginfo，不要基于 `??` 猜结论。

## 取证：先跑脚本，不要手敲一堆 gdb 命令

```bash
scripts/core-triage.sh ./app core.1234     # core dump（自动带缺符号告警）
scripts/core-triage.sh --pid 1234          # hang / 死锁：附加活进程，抓全部线程栈
```

core 没生成时依次检查：`ulimit -c`、`/proc/sys/kernel/core_pattern`（systemd 下用 `coredumpctl list` / `coredumpctl gdb`）、容器内是否被宿主 pattern 接管、磁盘配额。

## 定位路径

1. **崩溃点** — 哪个函数哪一行，访问的是什么地址（`0x0` 空指针 / 小偏移空结构体成员 / 野值 UAF / 大偏移越界）
2. **谁写坏的** — 崩溃线程常是受害者，用 `thread apply all bt` 找真正的写入方
3. **状态** — `info locals`、关键指针的所有者、锁持有情况（`p mutex->__data.__owner`）
4. **归类** — 空指针 / UAF / Double Free / 栈溢出 / 越界 / 竞态 / 未初始化
5. **证伪** — 用工具确认假设，而不是"改一下看还崩不崩"

| 形态 | 优先工具 |
|------|---------|
| 地址是野值、释放后访问 | ASan（`cpp-code-review/scripts/sanitizer-build.sh asan`）|
| 偶现、多线程 | TSan；`gdb -p` 抓全线程栈 |
| 死锁 / hang | 全线程栈找互相等待的锁；`lockdep`（内核）|
| 栈溢出 | 递归深度与大栈对象；`ulimit -s` |
| 只在优化档出现 | UBSan；对比 `-O0` 行为差异 |

GDB 常用命令与死锁分析速查：[reference/gdb-cheatsheet.md](reference/gdb-cheatsheet.md)

## Gotchas

- **优化构建的栈会骗人**：内联帧消失、`<optimized out>`、行号漂移。结论依赖局部变量时用 `-Og -g` 重建复现
- **core 必须配原二进制和原共享库**：换机器分析要 `set sysroot` / `set solib-search-path`，否则栈帧错位但不报错
- **ASan 默认不产 core**：需要 core 时设 `ASAN_OPTIONS=abort_on_error=1:disable_coredump=0`
- **`gdb -p` 被拒**：查 `/proc/sys/kernel/yama/ptrace_scope`，容器里还需要 `CAP_SYS_PTRACE`
- **信号处理函数里崩**：先查是否调用了非 async-signal-safe 函数（`malloc`、`printf`、加锁）
- **SIGABRT 不是根因**：往上找 `assert`、`abort()` 的调用方，或 glibc 的 `free(): invalid pointer` 提示——那通常是更早的堆破坏

## Verification（说"已修复"之前）

- 用**相同编译选项**重新构建，原复现步骤从 FAIL 变 PASS
- 对应 sanitizer（ASan / TSan）无报告
- 偶现问题说明验证次数与时长，例如"循环复现 200 次未再现"
- 修的是根因，不是把崩溃点包一个 `if (ptr)` 掩盖

## 交付要点

崩溃点（函数 / 文件:行）、调用栈关键帧、根因与证据、最小修复、验证命令。
