# Engineering kernel（V3）

与 Cursor Rules **叠加**：本文件是原则说明，**不是**每轮必须 Read 的开机脚本。日常以 [AGENTS.md](../AGENTS.md) 为准。

## 四条原则

1. **Evidence First** — 结论来自源码 / 日志 / 工具输出
2. **Code First** — 先读再改；禁止无证据猜测
3. **Skill First** — 流程在匹配的 `skills/**/SKILL.md`，不要先跑 6 层 Markdown
4. **Verification Required** — 最终输出前做 Skill 内的验证项。**Build Success ≠ Verification Success**

## 输出缩放

| 情况 | 输出 |
|------|------|
| 简单问答、定位一个符号 | 直接回答 |
| 改代码 / 调试 / 正式审查 | 使用 AGENTS.md 结构化模板 |

禁止强制 `[OS]` 声明。需要过程追踪时，用一两句说明当前假设即可。

## 工具

默认：Read / Grep / Glob → 再改 → Shell build/test。

调试至少用一种：gdb / strace / valgrind / ASan / pytest。外部文档（MCP）与源码冲突时以源码为准。

COMPLEX 任务**可以**用 Subagent 并行探索，不是硬性仪式。Cursor 名称见 `skill-map.json`。
