# Bug Fix Verification

> 对应 Workflow：workflows/bug-analysis.md

---

## 核心原则

**Build Success != Verification Success**

编译通过不代表 Bug 已修复。必须完成以下全部适用检查。

---

## Build Checks

- [ ] 完整构建通过（或说明无法构建的原因）
- [ ] 无新增编译警告（或说明接受的警告）
- [ ] 链接成功，产物可执行

## Test Checks

- [ ] 原有测试全部通过
- [ ] 新增回归测试覆盖修复点
- [ ] 复现步骤验证：修复前 FAIL -> 修复后 PASS

## Review Checks

- [ ] 修改仅针对根因，非掩盖症状
- [ ] 错误路径资源正确释放
- [ ] 无新增 UAF/泄漏/越界风险
- [ ] 代码引用准确（startLine:endLine:filepath）

## Regression Checks

- [ ] 相关模块功能未退化
- [ ] 边界条件仍正确处理
- [ ] 并发/信号路径无新竞态

## Risk Checks

- [ ] 风险清单表已输出
- [ ] 副作用已评估
- [ ] 偶现问题需说明验证次数与结果

---

## 验证失败处理

任一项未通过 -> 禁止声明「已完成修复」，必须继续调查或说明阻塞原因。
