# Architecture Review Workflow

> 任务类型：ARCH_REVIEW
> 关联 Context：context/architecture-context.md
> 关联 Verification：verification/architecture-verification.md
> 关联 Skills：software-architect

---

## Trigger Conditions

- 架构评审、设计评审、模块边界讨论
- 系统拆分、微服务/模块划分
- 技术选型、方案权衡
- 依赖关系、耦合度分析
- 新系统/子系统设计评估

---

## Context Requirements

| 类别 | 必需项 |
|------|--------|
| 必需文件 | 架构文档、模块源码目录结构、接口定义文件 |
| 必需日志 | 无（除非评审运行时问题） |
| 必需文档 | README、ARCHITECTURE.md、设计文档、API 契约 |
| 必需源码 | 核心模块、接口层、依赖边界代码 |

---

## Analysis Procedure

1. **约束识别**：性能、可用性、扩展性、安全、兼容性
2. **现状分析**：模块划分、依赖关系、数据流
3. **边界评估**：单一职责、耦合度、内聚性
4. **接口审查**：API 契约、错误处理、版本兼容
5. **风险识别**：技术债、单点故障、扩展瓶颈
6. **改进建议**：至少 2 种方案及权衡分析

---

## Tool Usage Strategy

| 顺序 | 工具 | 用途 |
|------|------|------|
| 1 | Read | 架构文档、核心模块源码 |
| 2 | Glob | 模块目录结构 |
| 3 | Grep | 模块间依赖、接口调用 |
| 4 | Task explore | COMPLEX+ 并行探索多模块 |
| 5 | MCP context7 | 外部框架文档（与源码冲突以源码为准） |

---

## Verification Procedure

执行 verification/architecture-verification.md。

评审类任务不要求 build，但要求设计一致性和风险覆盖验证。

---

## Output Requirements

- 架构图（mermaid 或 ASCII）
- 模块职责与边界说明
- 权衡分析表
- 风险清单表
- 改进建议（分短期/长期）
