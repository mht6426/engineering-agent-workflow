# Architecture Verification

> 对应 Workflow：workflows/architecture-review.md

---

## 核心原则

架构评审的 Verification 侧重设计质量，不要求 build。

---

## Build Checks

- [ ] N/A（评审阶段通常不涉及构建）
- [ ] 如涉及原型代码，build 通过

## Test Checks

- [ ] N/A（评审阶段）
- [ ] 改进建议中是否包含测试策略

## Review Checks

- [ ] 所有核心模块已审查
- [ ] 模块边界清晰、职责单一
- [ ] 依赖关系无循环依赖
- [ ] 接口设计完整（含错误处理）
- [ ] 至少 2 种方案已对比

## Regression Checks

- [ ] 改进建议不破坏现有接口（或提供迁移路径）
- [ ] 性能/安全约束已考虑

## Risk Checks

- [ ] 风险清单表已输出
- [ ] 单点故障已识别
- [ ] 技术债影响已评估
- [ ] 长期维护成本已讨论

---

## 验证失败处理

设计不一致或风险未覆盖 -> 补充分析，禁止输出最终评审结论。
