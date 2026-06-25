# Bug Analysis Context Builder

> 对应 Workflow：workflows/bug-analysis.md
> 对应任务类型：BUG_ANALYSIS

将用户 Bug 报告转化为结构化上下文收集步骤。

---

## 收集清单

### 1. Stack Trace / 崩溃信息

- [ ] 完整 stack trace 或 backtrace
- [ ] core dump 路径（如有）
- [ ] 信号类型（SIGSEGV/SIGABRT 等）
- [ ] 崩溃线程与寄存器状态

**收集方式**：用户提供 / Read 日志文件 / Shell gdb bt

### 2. Logs

- [ ] 应用日志（ERROR/FATAL 级别）
- [ ] 系统日志（dmesg、journalctl）
- [ ] 崩溃前后时间窗口日志

**收集方式**：Read 日志文件 / Grep 关键字

### 3. Related Source Files

- [ ] 崩溃点函数所在文件
- [ ] 调用链上下游文件
- [ ] 相关头文件与数据结构定义

**收集方式**：Read / Grep 符号 / Glob 模块文件

### 4. Recent Modifications

- [ ] git log -p -- <file> 近期提交
- [ ] git bisect 范围（如适用）
- [ ] 关联 PR/Issue

**收集方式**：Shell git log / git diff

### 5. Build Configuration

- [ ] Makefile / CMakeLists / Kbuild
- [ ] 编译选项（-g -O2 -fsanitize）
- [ ] 目标平台与编译器版本

**收集方式**：Read 构建文件 / Shell 构建命令

---

## 上下文充分性判断

| 级别 | 条件 |
|------|------|
| SUFFICIENT | stack trace + 源文件 + 复现步骤 |
| PARTIAL | 有日志但无 stack trace，或无法稳定复现 |
| INSUFFICIENT | 仅描述现象，无日志无代码 |

PARTIAL/INSUFFICIENT 时必须在 [OS] 声明中列出 Assumptions，并优先收集缺失项。
