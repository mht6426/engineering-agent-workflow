# Linux C Development Pack

短参考。完整流程以 `skills/review/cpp-code-review` 与 `skills/debug/*` 为准。

适用：driver、embedded、network module、daemon、system service。

## 内存

malloc/free 对称 | 生命周期 | double free | UAF | buffer overflow | 错误路径泄漏

嵌入式：静态池、dma buffer、ioremap/unmap

## 并发

mutex/spinlock/rwlock | race | atomic vs mutex | interrupt/softirq 约束 | 锁顺序

驱动：与用户态 ioctl 同步边界

## 调试工具

| 场景 | 工具 |
|------|------|
| Crash | gdb, core, bt full |
| 行为 | strace, ltrace |
| 内存 | valgrind, ASan |
| 内核 | dmesg, ftrace, perf |
| 偶现 | git bisect |

## BUG 路径

代码 → 调用链 → 状态变化 → 触发条件 → 最小复现

## 构建

确认 Kbuild/Makefile → 最小 target 编译 → 记录命令
