# Feature Design Workflow

> 任务类型：FEATURE_DESIGN
> 关联 Context：context/feature-context.md
> 关联 Verification：verification/feature-verification.md
> 关联 Skills：software-architect, task-planner

---

## Trigger Conditions

- 新功能设计、新模块规划
- 接口设计、API 设计
- 需求到方案的转化
- 功能扩展、能力增强设计

---

## Context Requirements

| 类别 | 必需项 |
|------|--------|
| 必需文件 | 现有架构相关模块、接口文件 |
| 必需文档 | 需求描述、约束条件、现有架构文档 |
| 必需源码 | 待扩展模块、依赖模块、接口层 |
| 依赖信息 | 第三方库、内部服务、构建系统 |

---

## Analysis Procedure

1. **需求澄清**：功能与非功能需求、验收标准
2. **约束识别**：性能、兼容性、交付时间、团队能力
3. **现状分析**：现有模块、可复用组件、扩展点
4. **方案生成**：至少 2-3 种可行方案
5. **模块拆分**：单一职责、低耦合、高内聚
6. **接口设计**：API 契约、数据流、错误处理
7. **实施计划**：分阶段任务、依赖顺序、风险回滚

---

## Tool Usage Strategy

| 顺序 | 工具 | 用途 |
|------|------|------|
| 1 | Read | 需求文档、现有架构、相关模块 |
| 2 | Grep | 现有接口、扩展点、类似实现 |
| 3 | Glob | 模块结构、配置文件 |
| 4 | Task explore | 大范围代码库探索 |
| 5 | MCP context7 | 框架/SDK 文档参考 |

---

## Verification Procedure

执行 verification/feature-verification.md。

设计阶段验证：需求覆盖、接口完整性、风险识别完整性。

---

## Output Requirements

- 需求分析
- 多方案对比与权衡表
- 推荐方案与模块设计
- 接口定义
- 分阶段实施计划
- 风险清单表与回滚策略
