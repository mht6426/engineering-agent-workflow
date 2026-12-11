---
name: linux-performance
description: Linux 性能分析与优化，含 perf/strace/火焰图运行时 profiling 及代码级性能审查。Use when profiling performance, optimizing CPU/memory, reviewing code for performance impact, or when the user mentions perf, strace, flamegraph, or bottlenecks.
---

# Linux Performance

## Context（没有 baseline 就不要改代码）

优化目标指标（延迟 P50/P99 / 吞吐 / CPU% / 内存 / I/O）、当前值、目标值、热路径源码、编译优化级别、SLA。

**先测量后优化**。拿不到数据时，先补测量手段，而不是凭直觉改。

## 采样

```bash
# CPU 热点 + 火焰图（无 FlameGraph 工具时退化为折叠栈，仍可用）
scripts/perf-flame.sh --pid 1234 30
scripts/perf-flame.sh --cmd "./app --bench" 
```

其它维度：

| 怀疑方向 | 命令 |
|---------|------|
| 系统调用开销 | `strace -c -p PID`（统计）、`strace -T -e trace=write`（单次耗时）|
| 上下文切换 / 调度 | `pidstat -w 1`、`perf sched record` |
| 锁竞争 | `perf lock record`、TSan、`/proc/PID/status` 的 `voluntary_ctxt_switches` |
| 内存增长 | `valgrind --tool=massif`、`pmap -x`、`/proc/PID/smaps_rollup` |
| 缓存 / 分支 | `perf stat -e cache-misses,branch-misses,instructions,cycles` |
| I/O | `iostat -x 1`、`biolatency`(bcc)、`perf trace` |
| 内核态占比 | `perf top`，看 `[k]` 符号比例 |

判读要点：用户态热点看火焰图宽度；`sys%` 高看系统调用频率；IPC（instructions/cycles）低于 1 通常是内存墙或分支预测失败。

## 代码级性能审查

只在**采样确认的热路径**上提，冷路径微优化属于噪音。分项清单：[reference/review-points.md](reference/review-points.md)

优先级排序：算法复杂度 > 系统调用/锁竞争频率 > 内存分配与拷贝 > 缓存局部性 > 指令级细节。

## Verification

- 优化前后用**同一命令、同一负载、同一编译选项**测量，给出数字对比
- 功能测试全通过（性能优化最常见的代价是正确性回退）
- 并发相关改动补 TSan
- 无明显提升或有功能回归 → 回滚，不要留着"理论上更快"的改动
- 报告中区分"实测"与"预估"

## 输出格式

简体中文：

1. 瓶颈定位 + 数据证据（采样输出片段）
2. 性能风险点（位置 + 影响评估）
3. 优化建议表（建议 / 预期收益 / 改动成本 / 风险）
4. 优先级排序：先做高收益低风险
5. 优化后实测对比
