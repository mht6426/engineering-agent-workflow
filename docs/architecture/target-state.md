# 目标态（V3 已落地）

V2 的 Context / Workflow / Verification **三层平行 Markdown** 已合并进 Skills。后续只做增量，不再加 OS 层。

## 可选后续（非阻塞）

- 为 Skills 加少量 `scripts/` 可执行帮手（例如 gdb 包装），而不是再写流程文档
- 领域 Rule 仅放在目标 C/Python 仓库（完全去掉用户级 `linux-cpp-python-engineer.mdc`）
- Eval：用几个固定 Bug/Review 场景回归 Agent 行为，替代「文件是否存在」作为质量信号

## 非目标

- 不要恢复强制 Router → Context → Workflow → Verification 每轮 Read
- 不要恢复 `[OS]` header
- 不要把 filesystem MCP 加回来
