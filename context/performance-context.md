# Performance Analysis Context Builder

> 对应 Workflow：workflows/performance-analysis.md
> 对应任务类型：PERFORMANCE_OPT

---

## 收集清单

### 1. Performance Metrics

- [ ] 当前性能数据（延迟、吞吐、CPU、内存）
- [ ] 目标指标（SLA/SLO）
- [ ] 基准测试脚本

**收集方式**：用户提供 / Shell 基准测试

### 2. Profile Data

- [ ] perf record/report 输出
- [ ] 火焰图
- [ ] strace/ltrace 摘要

**收集方式**：Shell perf / 用户提供

### 3. Hot Path Source

- [ ] 热点函数源码
- [ ] 循环与 I/O 密集区
- [ ] 锁竞争点

**收集方式**：Grep 热点符号 / Read 源文件

### 4. Build Configuration

- [ ] 编译优化级别（-O0/-O2/-O3）
- [ ] 调试符号（-g）
- [ ] Sanitizer 选项

**收集方式**：Read Makefile/CMakeLists

### 5. Resource Usage

- [ ] 内存分配模式
- [ ] 线程/进程数
- [ ] I/O 模式

**收集方式**：Shell valgrind/massif / 系统监控

---

## 上下文充分性判断

| 级别 | 条件 |
|------|------|
| SUFFICIENT | 性能数据 + 热路径源码 |
| PARTIAL | 有现象无 profile 数据 |
| INSUFFICIENT | 仅「很慢」无数据 |
