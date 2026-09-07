# Cursor adapter

## 安装

```bash
node scripts/install.js --platform cursor --target user --prune     # 用户级（所有窗口）
node scripts/install.js --platform cursor --project /path/to/repo    # 项目级
```

装完**重启 Cursor**，然后：

```bash
node scripts/validate.js --doctor
```

## 落位

| 源 | 用户级目标 | 项目级目标 | 作用 |
|----|-----------|-----------|------|
| `core/{policy,guard,hooks}` | `~/.cursor/core/` | `<repo>/.cursor/core/` | 策略与判定引擎 |
| `hooks/guard.js`、`hooks/session-start.js` | `~/.cursor/hooks/` | `<repo>/.cursor/hooks/` | 门禁 shim |
| `hooks/hooks.json` | `~/.cursor/hooks.json` | `<repo>/.cursor/hooks.json` | 事件注册 |
| `rules/engineering.mdc` | `~/.cursor/rules/` | — | 唯一 alwaysApply 规则 |
| `agents/*.md` | `~/.cursor/agents/` | — | Subagent（薄壳，清单在 Skill 里）|
| `skills/` | `~/.agents/skills/` | `<repo>/.agents/skills/` | 与 Codex 共用同一份 |

**路径基准**：用户级 hooks 的相对路径以 `~/.cursor/` 为基准（`./hooks/x.js`），
项目级以仓库根为基准（`.cursor/hooks/x.js`）。安装脚本会替换 `{{HOOKS_DIR}}` / `{{CORE_DIR}}`，不要手改。

Skills 放 `.agents/skills` 而不是 `.cursor/skills`：Cursor 与 Codex 都读这个目录，一份即可。

## Hooks

| 事件 | 脚本 | failClosed | 作用 |
|------|------|-----------|------|
| `sessionStart` | `session-start.js` | — | 两行提醒 + **门禁自检**（真跑一条必拒命令）|
| `beforeShellExecution` | `guard.js` | true | 不可逆操作拒绝，破坏性操作确认 |
| `beforeMCPExecution` | `guard.js` | true | 默认拒绝未知 server / 非只读工具 |
| `beforeReadFile` | `guard.js` | false | 凭据类文件不进上下文 |
| `beforeSubmitPrompt` | `guard.js` | false | 对话中的密钥拦截 |
| `afterFileEdit` | `core/hooks/format-edited.js` | — | clang-format / ruff |
| `stop` | prompt 型 | — | 提醒确认 build/test 与错误路径，不要求仪式化声明 |

shell 与 MCP 用 `failClosed: true`：门禁脚本挂掉时**阻断**而不是放行。
如果本机没有 Node，会导致命令被拦——这是有意的取舍，可自行改为 `false`，
但那样门禁失效时不会有任何提示（V3 的老问题）。

即使 `failClosed: false`，`guard.js` 找不到引擎时也会返回 `ask` 并说明原因，不会静默放行。

## Subagent

- `C/C++ Linux 系统开发专家`
- `Python 工程实践专家`
- 通用探索用内置 `explore`

名称必须与 `agents/*.md` 的 `name:` 完全一致。这些文件只有角色定位与 subagent 特有要求
（结论必须带文件:行，因为主 agent 看不到子 agent 读过的内容），审查清单一律在 Skill 里。

简历/面试类 Subagent 在 `extras/`，不随本适配层安装。

## 必须手工做的一件事

Cursor 设置里的 **User Rules** 存在应用数据库中，脚本读不到也改不了。
如果那里还留着旧的长人设（尤其是"所有回复都用八段模板"），它会与 `AGENTS.md` 的
"输出按问题缩放"冲突，且优先级更高。请手工删到只剩一句指向 `AGENTS.md` 的话。

## MCP

安装脚本**不会**改写 `~/.cursor/mcp.json`（那里有 token）。推荐配置见 `core/mcp/servers.json`：

- `context7`：库文档，与源码冲突时以源码为准
- `github`：官方远程 MCP（OAuth），不要用已停维护的 `@modelcontextprotocol/server-github`
- **不要装 filesystem MCP**：与内置文件工具重复，会把挂载目录整体暴露给模型，且写操作绕过编辑审批

`validate.js --doctor` 会用同一策略引擎检查你实际装了什么。

## Cursor Plugin

`.cursor-plugin/plugin.json` 已就位，可直接把本仓库作为 Plugin 从 Customize 页安装/升级，
不必再依赖安装脚本。仓库根另有一份符合 Agent Plugins 开放标准的 `plugin.json`（只含 skills + MCP）。
