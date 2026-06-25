# Refactoring Workflow

> 任务类型：REFACTORING
> 关联 Context：context/refactor-context.md
> 关联 Verification：verification/refactor-verification.md
> 关联 Skills：refactoring-expert, cpp-code-review

---

## Trigger Conditions

- 重构、解耦、技术债清理
- 代码结构优化、模块拆分
- 命名规范、接口统一
- 消除重复代码、提取公共模块

---

## Context Requirements

| 类别 | 必需项 |
|------|--------|
| 必需文件 | 待重构模块全部源文件 |
| 必需文档 | 接口契约、测试计划 |
| 必需源码 | 调用链上下游、所有引用点 |
| 测试覆盖 | 现有单元测试、集成测试 |

---

## Analysis Procedure

1. **范围界定**：明确重构边界，避免范围蔓延
2. **依赖分析**：Grep 全部引用点、调用链
3. **测试基线**：确认现有测试通过（重构前 baseline）
4. **重构计划**：小步增量、每步可验证
5. **接口兼容**：保持外部接口不变或提供迁移路径
6. **逐步实施**：提取 -> 重命名 -> 移动 -> 删除

---

## Tool Usage Strategy

| 顺序 | 工具 | 用途 |
|------|------|------|
| 1 | Read | 待重构文件全部内容 |
| 2 | Grep | 符号全部引用、调用关系 |
| 3 | Shell | 重构前 build + test baseline |
| 4 | StrReplace/Write | 小步增量修改 |
| 5 | Shell | 每步 build + test |
| 6 | ReadLints | 静态检查 |

---

## Verification Procedure

执行 verification/refactor-verification.md。

**关键原则：Build Success != Verification Success**

- 必须通过重构前测试 baseline 对比
- 必须通过行为等价性确认（非仅编译通过）

---

## Output Requirements

- 重构范围与动机
- 依赖关系图
- 分步重构计划
- 每步修改说明
- 接口兼容性说明
- 验证建议（含 test 命令）
