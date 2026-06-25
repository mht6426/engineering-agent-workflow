# Refactoring Verification

> 对应 Workflow：workflows/refactoring.md

---

## 核心原则

**Build Success != Verification Success**

重构后编译通过不代表行为等价。必须通过测试 baseline 对比。

---

## Build Checks

- [ ] 每步重构后 build 通过
- [ ] 最终 build 无警告增加

## Test Checks

- [ ] 重构前测试 baseline 已记录
- [ ] 重构后全部测试通过
- [ ] 测试数量未减少（除非有说明）

## Review Checks

- [ ] 外部接口未意外变更
- [ ] 无新增全局状态或副作用
- [ ] 代码风格与项目一致
- [ ] 最小改动原则

## Regression Checks

- [ ] 行为等价性确认（测试覆盖或手动验证）
- [ ] 性能无意外退化
- [ ] 所有 Grep 到的引用点已更新

## Risk Checks

- [ ] 风险清单表已输出
- [ ] 未重构区域未受影响
- [ ] 回滚方案可行

---

## 验证失败处理

测试失败 -> 回滚当前步骤，禁止继续下一步重构。
