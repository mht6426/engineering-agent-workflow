# Feature Design Verification

> 对应 Workflow：workflows/feature-design.md

---

## 核心原则

设计阶段 Verification 侧重方案完整性与可行性。

---

## Build Checks

- [ ] N/A（设计阶段）
- [ ] 如涉及原型，build 通过

## Test Checks

- [ ] 验收标准可测试
- [ ] 测试策略已规划

## Review Checks

- [ ] 需求全覆盖
- [ ] 至少 2 种方案已对比
- [ ] 接口定义完整
- [ ] 模块拆分合理
- [ ] 实施计划可执行

## Regression Checks

- [ ] 对现有功能影响已评估
- [ ] 兼容性方案已说明
- [ ] 迁移路径已规划（如适用）

## Risk Checks

- [ ] 风险清单表已输出
- [ ] 回滚策略已定义
- [ ] 依赖风险已识别
- [ ] 长期维护成本已评估

---

## 验证失败处理

需求遗漏或方案不可行 -> 补充设计，禁止输出最终方案。
