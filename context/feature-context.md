# Feature Design Context Builder

> 对应 Workflow：workflows/feature-design.md
> 对应任务类型：FEATURE_DESIGN

---

## 收集清单

### 1. Requirements

- [ ] 功能需求描述
- [ ] 非功能需求（性能、安全、可用性）
- [ ] 验收标准

**收集方式**：用户输入 / Read 需求文档

### 2. Existing Architecture

- [ ] 当前系统架构文档
- [ ] 待扩展模块源码
- [ ] 类似功能现有实现

**收集方式**：Read / Grep 类似模式

### 3. Constraints

- [ ] 技术栈限制
- [ ] 兼容性要求
- [ ] 交付时间与资源

**收集方式**：用户输入 / Read 项目规范

### 4. Interfaces

- [ ] 现有公共 API
- [ ] 待设计的新接口
- [ ] 上下游数据格式

**收集方式**：Read 头文件/API 文档 / Grep 接口定义

### 5. Dependencies

- [ ] 内部模块依赖
- [ ] 第三方库
- [ ] 构建与部署依赖

**收集方式**：Read 依赖配置 / Grep import

---

## 上下文充分性判断

| 级别 | 条件 |
|------|------|
| SUFFICIENT | 需求 + 现有架构 + 约束 |
| PARTIAL | 需求清晰但架构未知 |
| INSUFFICIENT | 需求模糊 |
