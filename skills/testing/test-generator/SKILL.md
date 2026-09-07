---
name: test-generator
description: 测试用例生成、测试策略设计与覆盖率评审。Use when the user asks to generate tests, design test strategy, review test coverage, or create test cases for new or existing code.
disable-model-invocation: true
metadata:
  category: testing
  priority: 14
  enabled: false
---

# Test Generator

## 测试策略

| 层级 | 目标 | 工具示例 |
|------|------|----------|
| 单元测试 | 函数/类行为 | gtest, pytest |
| 集成测试 | 模块协作 | 自定义 harness |
| 回归测试 | 防止旧 bug 复现 | 固定用例集 |

## 好测试的特征

- **独立**：不依赖执行顺序或外部状态
- **可重复**：每次运行结果一致
- **快速**：单元测试秒级完成
- **可读**：测试名描述场景与期望
- **有意义**：覆盖真实行为，非 trivial assert

## 生成流程

1. **分析被测代码**
   - 公开接口与输入/输出
   - 分支条件与边界值
   - 依赖的外部模块（需 mock 的部分）
   - 异常与错误路径

2. **设计用例**
   - 正常路径（happy path）
   - 边界值（空、零、最大值、溢出）
   - 异常输入（null、非法参数）
   - 并发场景（如适用）

3. **选择框架**
   - C/C++：Google Test (gtest)，fixture 管理 setup/teardown，Mock 外部依赖
   - Python：pytest fixtures / parametrize / mock，asyncio 用 pytest-asyncio
   - 匹配项目现有测试风格

4. **生成代码或评审现有测试**
   - 测试名清晰描述场景
   - 断言覆盖关键行为
   - 识别覆盖缺口并给出补充建议

## 用例命名规范

```
TEST(ModuleName, MethodName_Scenario_ExpectedResult)
test_function_name_when_condition_then_result  # Python
```

## 输出格式

使用简体中文：测试策略 → 用例设计 / 覆盖缺口 → 可直接使用的测试代码（如需生成）。

## 原则

- 测试行为而非实现细节
- 每个测试独立、可重复
- 不生成 trivial 测试（仅 assert true）
- 优先覆盖高风险路径
- C/C++ 内存相关测试配合 valgrind / ASan
