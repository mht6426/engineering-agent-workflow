---
name: cpp-code-review
description: C/C++ 代码审查，涵盖内存管理、线程安全、RAII 与资源管理。Use when reviewing C/C++ code, pull requests, or when the user asks about memory leaks, thread safety, or RAII.
metadata:
  category: review
  priority: 2
  enabled: true
---

# C/C++ Code Review

## 审查清单

### 内存
- [ ] malloc/new 与 free/delete 配对
- [ ] 智能指针使用是否合理（unique_ptr / shared_ptr）
- [ ] Use After Free、Double Free
- [ ] 内存泄漏（异常路径是否释放）
- [ ] 数组/缓冲区越界

### 线程安全
- [ ] 共享数据是否有 Mutex 保护
- [ ] 锁顺序是否一致（避免 Deadlock）
- [ ] 条件变量使用是否正确
- [ ] 原子操作 vs 锁的选择
- [ ] 静态/单例初始化线程安全

### RAII 与资源
- [ ] 文件、socket、fd 是否正确关闭
- [ ] 析构函数是否释放所有资源
- [ ] 异常安全等级（basic / strong / nothrow）
- [ ] 拷贝/移动语义是否正确

### 性能
- [ ] 不必要的拷贝（考虑 move、引用）
- [ ] STL 容器选择是否合适
- [ ] 热路径上的锁竞争

## Context

diff 或待审文件、头文件契约、并发模型（若涉及）。C/C++ 深度清单见上；Python 用 `python-expert`。

## Verification

问题须带位置；Critical 未处理不得建议合并；资源/错误路径已看。

## 输出格式

使用简体中文，输出：

1. **问题分析**
2. **风险清单表**（类型 / 等级 / 描述 / 建议）
3. **修改建议**（按 Critical / Suggestion / Nice-to-have 分级）
4. **代码示例**（仅在有明确改进点时给出）
