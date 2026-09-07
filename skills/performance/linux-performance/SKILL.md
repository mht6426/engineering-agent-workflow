---
name: linux-performance
description: Linux 性能分析与优化，含 perf/strace/火焰图运行时 profiling 及代码级性能审查。Use when profiling performance, optimizing CPU/memory, reviewing code for performance impact, or when the user mentions perf, strace, flamegraph, or bottlenecks.
metadata:
  category: performance
  priority: 4
  enabled: true
---

# Linux Performance

## 工具选择

| 场景 | 工具 |
|------|------|
| CPU 热点 | perf record / perf top |
| 系统调用 | strace -c / strace -T |
| 内存 | valgrind --tool=massif, pmap, /proc/PID/smaps |
| I/O | iostat, iotop, perf trace |
| 火焰图 | perf script + FlameGraph |

## 运行时分析流程

1. **定义指标**：延迟、吞吐、CPU%、内存、I/O
2. **基准测量**：修改前先记录 baseline
3. **定位瓶颈**
   ```bash
   perf record -g -p <pid> -- sleep 30
   perf report
   strace -c -p <pid>
   ```
4. **提出优化**：针对热点路径，最小改动
5. **验证**：对比优化前后指标

## 代码级性能审查

### 算法与数据结构
- 时间/空间复杂度是否合理
- 容器选择是否匹配访问模式
- 是否存在 O(n²) 或可避免的重复计算

### 内存
- 不必要的拷贝与临时对象
- 频繁小对象分配（考虑对象池/预分配）

### I/O 与系统调用
- 是否批量读写而非逐条操作
- 同步阻塞是否可异步化
- 日志/调试输出是否在热路径

### 并发
- 锁粒度是否过粗
- 是否存在 false sharing
- 线程数与 CPU 核心匹配

## 常见优化方向

- 减少系统调用与上下文切换
- 降低锁竞争（细粒度锁、无锁结构）
- 缓存友好（数据局部性）
- 避免不必要的内存分配与拷贝
- 异步 I/O、批量处理

## 输出格式

使用简体中文，包含：

1. 瓶颈定位与数据证据
2. **性能风险点**（位置 + 影响评估）
3. **优化建议表**（建议 / 预期收益 / 改动成本）
4. 优先级排序（先改高收益低风险项）

## Context

热路径源码、优化级别、baseline（延迟/吞吐/CPU/内存）、SLA（若有）。无数据时先测，禁止盲目改。

## Verification

功能测试通过；优化前后数据对比；编译选项与 baseline 一致；无线程安全回退。无提升或功能回归则回滚。

## 原则

- 先测量后优化，避免过早优化
- 关注热路径，忽略冷路径微优化
