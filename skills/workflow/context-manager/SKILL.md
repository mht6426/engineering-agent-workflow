---
name: context-manager
description: 长对话上下文管理与信息整理。Use in long conversations, when context is getting large, when resuming work across sessions, or when the user needs a summary of current state.
metadata:
  category: workflow
  priority: 16
  enabled: true
---

# Context Manager

## 适用场景

- 长对话中信息分散，需要整理
- 跨会话恢复工作进度
- 多任务并行时需要状态快照
- 用户要求总结当前进展

## 管理策略

### 1. 状态快照
维护当前工作状态：
- **目标**：用户要达成什么
- **已完成**：已做的变更与结论
- **进行中**：当前正在处理的任务
- **待办**：尚未开始的步骤
- **阻塞项**：需要用户输入或外部依赖

### 2. 关键决策记录
- 已确认的技术选型
- 用户明确表达的偏好与约束
- 已排除的方案及原因

### 3. 文件与代码追踪
- 已修改的文件列表
- 关键函数/模块位置
- 相关配置与环境信息

## 输出格式

使用简体中文，输出结构化摘要：

```markdown
## 当前目标
## 进展摘要
## 关键决策
## 已修改文件
## 下一步行动
## 待确认事项
```

## 原则

- 只保留与当前任务相关的上下文
- 避免重复已确认的信息
- 切换话题时主动更新快照
