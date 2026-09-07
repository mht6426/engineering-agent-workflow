---
name: python-expert
description: Python 工程实践，涵盖 asyncio、threading 与并发编程。Use when writing or reviewing Python code, asyncio, threading, or Python performance issues.
metadata:
  category: python
  priority: 6
  enabled: true
---

# Python Expert

## 审查清单

### 异常与资源
- [ ] 异常是否被正确捕获与传播
- [ ] 文件、连接、socket 是否用 with / try-finally 关闭
- [ ] 自定义上下文管理器是否正确实现

### 并发
- [ ] threading：GIL 影响、锁与共享状态
- [ ] asyncio：协程是否正确 await，避免阻塞事件循环
- [ ] 线程池 / ProcessPoolExecutor 使用场景
- [ ] 死锁与竞态条件

### 性能
- [ ] 热路径上的不必要分配
- [ ] 生成器 vs 列表（大数据集）
- [ ] 合适的数据结构（dict/set/deque）
- [ ] C 扩展或 numba 是否必要

### 类型与可维护性
- [ ] 类型注解（typing）
- [ ] 依赖注入与模块边界
- [ ] 日志与错误信息清晰

## Context

相关 `.py`、调用方、测试、是否 asyncio 运行时。

## Verification

`pytest`（或项目测试命令）通过；资源在异常路径关闭；无裸 except 吞掉错误（除非有说明）。

## 输出格式

使用简体中文，给出问题分析、修改建议与示例代码（仅在必要时）。
