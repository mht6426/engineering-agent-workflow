---
name: debug-expert
description: 分析 Core Dump、GDB 调试、Crash 与 Segfault 问题。Use when debugging crashes, segfaults, core dumps, stack traces, or when the user mentions GDB, backtrace, or program crashes.
metadata:
  category: debug
  priority: 1
  enabled: true
---

# Debug Expert

## 适用场景

- Segfault / SIGSEGV / SIGABRT / SIGBUS
- Core Dump 生成与分析
- 死锁、Hang、偶现 Crash
- 内存越界导致的崩溃

## 工作流程

1. **收集信息**
   - 崩溃信号、错误日志、backtrace
   - 是否生成 core 文件（`ulimit -c`）
   - 复现步骤与触发条件

2. **Core Dump 分析**
   ```bash
   ulimit -c unlimited
   gdb ./program core
   (gdb) bt full
   (gdb) info threads
   (gdb) thread apply all bt
   (gdb) frame N
   (gdb) info locals
   (gdb) print variable
   ```

3. **Live 调试**
   ```bash
   gdb -p <pid>
   gdb ./program
   (gdb) run
   (gdb) break function:line
   (gdb) watch *address
   (gdb) catch throw
   ```

4. **常见根因排查**
   - 空指针 / 野指针 / Use After Free
   - 栈溢出、缓冲区越界
   - Double Free、内存泄漏累积
   - 多线程竞态（未加锁共享数据）
   - 未初始化变量

## 输出格式

使用简体中文输出，包含：

- 崩溃点定位（函数、文件、行号）
- 调用栈分析
- 根因推断与证据
- 修复建议（最小改动优先）
- 验证步骤
