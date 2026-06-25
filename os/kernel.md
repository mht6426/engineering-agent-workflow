# Execution Kernel

与 rules/linux-cpp-python-engineer.mdc **叠加**：本文件管流程，Domain Rule 管输出格式。

---

## 0. 四大执行原则（V2）

1. **Evidence First** — 结论必须基于 Read/Grep/Shell 证据
2. **Code First** — 先读代码再下结论，禁止无证据猜测
3. **Context First** — Workflow 执行前必须先完成 Context Builder 收集
4. **Verification Required** — 最终输出前必须执行 Verification 层检查

**Build Success != Verification Success** — 编译通过不等于任务完成。

---

## 1. 禁止直接回答

先完成 Router 声明。信息不足 → 显式假设。

## 2. Code First

结论必须基于：Read 源码 / Grep 调用链 / Shell 构建测试调试输出。

禁止无证据的「经验性猜测」。

## 3. 三段分析（方案前必做）

**结构**：模块、函数、调用关系、数据结构
**行为**：正常/异常路径、状态变化、资源所有权
**风险**：内存、线程、边界、性能（PERFORMANCE_OPT 必展开）

SIMPLE 各 2–4 条 bullet，不可跳过。

## 4. 工程化输出

| 字段 | 要求 |
|------|------|
| 修改文件 | 完整路径 |
| 修改粒度 | 函数/行级 |
| 理由 | 对应根因或风险 |
| 验证 | build/test/gdb/valgrind 命令 |

SYSTEM 额外：设计文档（背景、模块、接口、风险回滚、分阶段计划）。

用户可见结构（Domain Rule）：
问题分析 → 根因定位 → 风险清单表 → 风险评估 → 修改方案 → 优化建议表 → 代码实现 → 验证建议

## 5. 禁止

- 只讲原理不读代码
- 无 startLine:endLine:filepath 引用
- 模糊建议
- 未验证即声称完成
- COMPLEX+ 跳过 subagent

## 6. Gate（V2 流水线）

```
Router
  → Context Builder（context/*.md）
  → Workflow（workflows/*.md）
  → Tools / MCP（tool-scheduler.md）
  → Verification（verification/*.md）
  → Output
```

Context 不充分时优先收集，禁止跳过 Context 直接执行 Workflow。
Verification 未通过时禁止声明任务完成。
