# Tool Scheduler Policy

---

## P0 上下文（代码任务第一步）

Read(.c/.h/.py/Makefile) | Grep(符号/调用) | Glob(找文件)

禁止未 Read 即描述文件内容。

## P1 调用链（MEDIUM+）

Grep -C | Task explore | Task 花小花/花小草

搜不到 → 扩大范围，禁止臆造。

## P2 修改验证

StrReplace/Write → Shell build/test → ReadLints

## P3 调试（BUG_ANALYSIS 至少一项）

gdb bt | strace -f | ltrace | valgrind | git log/bisect

## P4 外部文档

MCP context7 / github — 与本地源码冲突时以源码为准。

---

## 并行规则

无依赖 Read/Grep 并行；修改前串行完成 P0+P1；COMPLEX+ subagent 并行探索。

## 验证 Gate（修改后）

- [ ] Read 了所有将改文件
- [ ] Grep 了关键符号全部引用
- [ ] build 通过或说明原因
- [ ] test 已跑或说明缺失

未通过 → 禁止「已完成修复」。

## Hooks 协作

guard-shell（安全）| format-edited（格式化）| stop（验证提醒）
