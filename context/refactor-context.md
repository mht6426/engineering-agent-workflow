# Refactoring Context Builder

> 对应 Workflow：workflows/refactoring.md
> 对应任务类型：REFACTORING

---

## 收集清单

### 1. Target Modules

- [ ] 待重构文件列表
- [ ] 模块职责描述
- [ ] 重构动机（技术债、耦合、重复）

**收集方式**：Glob / Read / 用户输入

### 2. Call Chain

- [ ] 全部引用点（Grep 符号）
- [ ] 调用方与被调用方
- [ ] 跨模块依赖

**收集方式**：Grep -r 符号名

### 3. Test Coverage

- [ ] 现有单元测试
- [ ] 集成测试
- [ ] 测试运行命令

**收集方式**：Glob test_* / Read 测试配置 / Shell 运行测试

### 4. Interface Contracts

- [ ] 公共 API 签名
- [ ] 数据结构定义
- [ ] 行为契约（文档或测试）

**收集方式**：Read 头文件 / Read 测试用例

### 5. Technical Debt

- [ ] 已知问题清单
- [ ] 重复代码位置
- [ ] 不良模式（全局状态、过长函数）

**收集方式**：Grep TODO/FIXME / 代码审查

---

## 上下文充分性判断

| 级别 | 条件 |
|------|------|
| SUFFICIENT | 目标文件 + 全部引用 + 测试 baseline |
| PARTIAL | 有文件但无测试覆盖 |
| INSUFFICIENT | 范围不明确 |
