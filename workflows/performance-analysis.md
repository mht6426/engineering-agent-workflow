# Performance Analysis Workflow

> 任务类型：PERFORMANCE_OPT
> 关联 Context：context/performance-context.md
> 关联 Verification：verification/performance-verification.md
> 关联 Skills：linux-performance, cpp-code-review

---

## Trigger Conditions

- 性能瓶颈、延迟过高、吞吐不足
- CPU/内存占用异常
- perf、火焰图、profile 分析请求
- 热路径优化、缓存策略

---

## Context Requirements

| 类别 | 必需项 |
|------|--------|
| 必需文件 | 热路径源文件、配置、构建选项 |
| 必需日志 | profile 数据、perf 输出、基准测试结果 |
| 必需文档 | 性能指标要求（SLA/SLO） |
| 必需源码 | 热点函数、循环、I/O 路径、锁竞争点 |

---

## Analysis Procedure

1. **指标定义**：明确优化目标（延迟/吞吐/内存）
2. **基线测量**：记录优化前性能数据
3. **瓶颈定位**：profile/perf 定位热路径
4. **根因分析**：算法复杂度、I/O、锁竞争、内存分配
5. **优化方案**：针对根因的最小改动
6. **效果验证**：对比优化前后指标

---

## Tool Usage Strategy

| 顺序 | 工具 | 用途 |
|------|------|------|
| 1 | Read | 热路径源码、配置 |
| 2 | Grep | 热点函数调用链 |
| 3 | Shell | perf record/report, strace, 基准测试 |
| 4 | StrReplace/Write | 优化修改 |
| 5 | Shell | 优化后基准对比 |
| 6 | Task 花小花 | COMPLEX+ C/C++ 性能分析 |

---

## Verification Procedure

执行 verification/performance-verification.md。

**关键原则：Build Success != Verification Success**

- 必须提供优化前后性能数据对比
- 必须确认无功能回归

---

## Output Requirements

- 性能基线数据
- 瓶颈分析（含火焰图/perf 引用）
- 根因定位
- 优化方案与权衡
- 优化后性能对比
- 风险清单表（优化可能引入的风险）
