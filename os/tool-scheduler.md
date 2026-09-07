# Tool hints（V3）

工具顺序由 **当前 Skill** 决定，不按固定 P0–P4 仪式执行。

| 阶段 | 工具 |
|------|------|
| 了解代码 | Read、Grep、Glob |
| 查调用链 | Grep -C、explore Subagent |
| 修改 | StrReplace/Write → build/test → lints |
| 调试 | gdb / strace / valgrind / pytest（按语言） |
| 外部文档 | MCP（如 context7）；与源码冲突以源码为准 |

修改后的最低验收：读过要改的文件、Grep 过关键符号、build 或说明原因、测试或说明缺失。然后执行对应 Skill 的 Verification 节。

硬门禁由 Hooks 负责，不靠模型背诵本文件。
