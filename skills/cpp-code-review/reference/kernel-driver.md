# 内核 / 驱动 / 嵌入式额外约束

适用：kernel module、driver、embedded firmware、daemon。用户态通用项见 [checklist.md](checklist.md)。

## 上下文约束

- [ ] 当前代码运行在什么上下文：进程上下文 / 中断（hardirq）/ softirq / tasklet / 工作队列
- [ ] 中断上下文中禁止睡眠：不得使用 `mutex`、`msleep`、`kmalloc(GFP_KERNEL)`、`copy_to_user`
- [ ] `spinlock` 临界区内禁止睡眠；持锁时间要短
- [ ] 需要与中断互斥时用 `spin_lock_irqsave`，而不是普通 `spin_lock`
- [ ] `GFP_ATOMIC` 与 `GFP_KERNEL` 选择是否与上下文匹配

## 内存与地址空间

- [ ] 用户态指针必须经 `copy_from_user` / `copy_to_user`，不得直接解引用
- [ ] `ioremap` 与 `iounmap` 配对；MMIO 访问用 `readl`/`writel` 而非直接解引用
- [ ] DMA buffer：一致性映射 vs 流式映射，`dma_sync_*` 是否在正确时机调用
- [ ] DMA 与 CPU 缓存一致性；设备可见的内存不得在栈上
- [ ] 嵌入式静态内存池的边界与耗尽处理

## 并发与生命周期

- [ ] 引用计数：`get`/`put` 配对，release 回调中不再访问已释放成员
- [ ] 与用户态的同步边界：`ioctl` / `sysfs` / `procfs` 并发进入同一状态机
- [ ] 模块卸载路径：定时器、工作队列、内核线程、中断是否全部注销并等待完成
- [ ] 热插拔 / probe 失败路径的逆序清理是否完整
- [ ] RCU 读侧临界区内禁止睡眠；`synchronize_rcu` 不能在持锁时调用

## 排查工具

| 场景 | 工具 |
|------|------|
| 崩溃 / Oops | `dmesg`、`decode_stacktrace.sh`、`crash` + vmcore |
| 函数级追踪 | `ftrace`、`trace-cmd`、`bpftrace` |
| 内核锁问题 | `lockdep`（CONFIG_PROVE_LOCKING）、`CONFIG_DEBUG_ATOMIC_SLEEP` |
| 内核内存 | `KASAN`、`kmemleak`、`slabinfo` |
| 性能 | `perf` (`-e` kernel events)、`/proc/interrupts` |
| 回归定位 | `git bisect` + 最小复现脚本 |

打开 `lockdep` 与 `KASAN` 重跑，往往比人工读代码更快定位并发与越界问题。

## 构建

- [ ] 确认 Kbuild / Makefile 目标与内核版本匹配
- [ ] 用最小 target 编译验证，记录完整命令
- [ ] 交叉编译时确认 toolchain 与目标 ABI
