# Performance Verification

> 对应 Workflow：workflows/performance-analysis.md

---

## 核心原则

**Build Success != Verification Success**

优化后编译通过不代表性能提升。必须有数据对比。

---

## Build Checks

- [ ] 优化后 build 通过
- [ ] 编译优化级别与 baseline 一致（对比公平）

## Test Checks

- [ ] 功能测试全部通过（优化不能破坏功能）
- [ ] 性能基准测试可复现

## Review Checks

- [ ] 优化针对已定位的瓶颈（非盲目微优化）
- [ ] 无牺牲可读性的过度优化
- [ ] 线程安全未因优化破坏

## Regression Checks

- [ ] 优化前后性能数据对比表
- [ ] 达到或接近目标指标
- [ ] 其他指标未退化（如内存换速度）

## Risk Checks

- [ ] 风险清单表已输出
- [ ] 优化引入的复杂度已评估
- [ ] 边界条件性能已验证

---

## 验证失败处理

性能未提升或功能回归 -> 回滚优化，重新分析瓶颈。
