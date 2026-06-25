# Bug Analysis Workflow

> 任务类型：BUG_ANALYSIS
> 关联 Context：context/bug-context.md
> 关联 Verification：verification/bug-fix-verification.md
> 关联 Skills：debug-expert, bug-investigator
> 关联 Domain Pack：debugging-flow

---

## Trigger Conditions

当用户请求涉及以下信号时选择此 Workflow：

- crash、segfault、core dump、段错误
- 异常堆栈、backtrace、GDB 输出
- 功能回归、偶现失败、行为异常
- 内存泄漏、UAF、Double Free 报告
- 复现步骤、日志中的 ERROR/FATAL

---

## Context Requirements

执行前必须通过 Context Builder 收集（见 context/bug-context.md）：

| 类别 | 必需项 |
|------|--------|
| 必需文件 | 崩溃相关源文件、头文件、Makefile/CMakeLists |
| 必需日志 | stack trace、core dump 信息、dmesg/应用日志 |
| 必需文档 | 复现步骤、环境信息（OS/编译器/版本） |
| 必需源码 | 崩溃点函数、调用链上下游、最近修改文件 |

---

## Analysis Procedure

1. **复现确认**：验证触发步骤、输入、预期 vs 实际、稳定/偶现
2. **调用链追踪**：main -> module -> function -> failure point（Grep/Read 验证）
3. **状态分析**：关键变量、内存所有权、锁状态、fd 生命周期
4. **根因定位**：git log -p 近期修改、边界条件、并发/信号、资源泄漏
5. **假设验证**：按概率排序根因假设，逐一排除或确认
6. **最小修复**：只改根因，不重写系统

---

## Tool Usage Strategy

| 顺序 | 工具 | 用途 |
|------|------|------|
| 1 | Read | 崩溃点源文件、头文件、构建配置 |
| 2 | Grep | 符号引用、调用链、错误处理路径 |
| 3 | Glob | 定位相关模块文件 |
| 4 | Shell | gdb bt / strace / valgrind / git log / git bisect |
| 5 | StrReplace/Write | 最小修复 |
| 6 | Shell | build + test 回归 |
| 7 | ReadLints | 修改后静态检查 |

COMPLEX+ 必须启用 subagent（花小花 / 花小草）。

---

## Verification Procedure

执行 verification/bug-fix-verification.md 全部检查项。

**关键原则：Build Success != Verification Success**

- build 通过仅表示编译成功
- 必须额外完成：复现验证、回归测试、无副作用确认

---

## Output Requirements

按 Domain Rule 输出格式：

- 问题分析
- 根因定位（含代码引用 startLine:endLine:filepath）
- 风险清单表
- 修改方案
- 代码实现
- 验证建议（含具体 gdb/valgrind/pytest 命令）
