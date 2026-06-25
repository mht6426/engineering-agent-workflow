# Architecture Review Context Builder

> 对应 Workflow：workflows/architecture-review.md
> 对应任务类型：ARCH_REVIEW

---

## 收集清单

### 1. Architecture Documents

- [ ] ARCHITECTURE.md / 设计文档
- [ ] README 中的架构说明
- [ ] API 文档 / 接口契约

**收集方式**：Read / Glob docs/

### 2. Module Structure

- [ ] 目录结构与模块划分
- [ ] 构建系统模块定义
- [ ] 包/命名空间组织

**收集方式**：Glob / Read Makefile/CMakeLists

### 3. Dependencies

- [ ] 模块间 import/include 关系
- [ ] 外部依赖（第三方库、服务）
- [ ] 循环依赖检测

**收集方式**：Grep include/import / Read 依赖配置

### 4. Interfaces

- [ ] 公共 API 定义
- [ ] 内部接口边界
- [ ] 数据流与协议

**收集方式**：Grep 导出符号 / Read 头文件

### 5. Constraints

- [ ] 性能/可用性/安全要求
- [ ] 兼容性约束
- [ ] 团队/技术栈限制

**收集方式**：Read 需求文档 / 用户输入

---

## 上下文充分性判断

| 级别 | 条件 |
|------|------|
| SUFFICIENT | 架构文档 + 核心模块源码 |
| PARTIAL | 无文档但有清晰目录结构 |
| INSUFFICIENT | 无法定位模块边界 |
