---
name: linux-performance
description: Linux 性能分析与优化，含 perf / strace / 火焰图 profiling 及代码级性能审查。Use when profiling or optimizing CPU, memory, latency or I/O, reviewing code for performance impact, or when the user mentions perf, strace, flamegraph or bottlenecks.
---

# Linux Performance

## Context（没有 baseline 就不要改代码）

优化目标指标（延迟 P50/P99 / 吞吐 / CPU% / 内存 / I/O）、当前值、目标值、热路径源码、编译优化级别、SLA。

**先测量后优化**。拿不到数据时，先补测量手段，而不是凭直觉改。

## 采样

```bash
scripts/perf-flame.sh --pid 1234 30          # CPU 热点 + 火焰图（无 FlameGraph 工具时退化为折叠栈）
scripts/perf-flame.sh --cmd "./app --bench"
```

| 怀疑方向 | 命令 |
|---------|------|
| 系统调用开销 | `strace -c -p PID`（统计）、`strace -T -e trace=write`（单次耗时）|
| 上下文切换 / 调度 | `pidstat -w 1`、`perf sched record` |
| 锁竞争 | `perf lock record`、TSan、`/proc/PID/status` 的 `voluntary_ctxt_switches` |
| 内存增长 | `valgrind --tool=massif`、`pmap -x`、`/proc/PID/smaps_rollup` |
| 缓存 / 分支 | `perf stat -e cache-misses,branch-misses,instructions,cycles` |
| I/O | `iostat -x 1`、`biolatency`（bcc）、`perf trace` |
| Python | `py-spy record -o "${TMPDIR:-/tmp}/pyspy.svg" --pid PID`、`python -m cProfile -s cumtime` |

判读要点：用户态热点看火焰图宽度；`sys%` 高看系统调用频率；IPC（instructions/cycles）低于 1 通常是内存墙或分支预测失败。

## 代码级性能审查

只在**采样确认的热路径**上提，冷路径微优化属于噪音。分项清单：[reference/review-points.md](reference/review-points.md)

优先级：算法复杂度 > 系统调用 / 锁竞争频率 > 内存分配与拷贝 > 缓存局部性 > 指令级细节。

## Gotchas

- **栈不完整**：`-O2` 默认省略帧指针，`perf record -g` 的调用链会断；用 `-fno-omit-frame-pointer` 重编，或 `--call-graph dwarf`
- **`perf` 拿不到数据**：查 `/proc/sys/kernel/perf_event_paranoid`；容器内常需 `CAP_PERFMON`
- **`-O0` / Debug 构建的 profile 没有意义**：热点分布与发布版完全不同
- **测量噪声**：CPU 频率调节、首次运行的冷缓存。固定频率或预热，至少重复 5 次看中位数与离散度
- **`strace` 本身会让目标慢一个数量级**：用它看调用频率与分布，不要拿它的耗时当真实耗时

## Verification

- 优化前后用**同一命令、同一负载、同一编译选项**测量，给出数字对比
- 功能测试全通过（性能优化最常见的代价是正确性回退）；并发相关改动补 TSan
- 无明显提升或有功能回归 → 回滚，不要留着"理论上更快"的改动
- 报告中区分"实测"与"预估"

## 交付要点

瓶颈与采样证据（输出片段）、改动及其预期收益、**优化前后实测数字**。
