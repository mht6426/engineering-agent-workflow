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
| `core/policy` 的 `sandbox` 段 | `~/.cursor/sandbox.json` | `<repo>/.cursor/sandbox.json` | 沙箱写入范围与网络白名单（与已有文件合并）|
| `rules/engineering.mdc` | `~/.cursor/rules/` | — | 唯一 alwaysApply 规则；安装时用仓库 `AGENTS.md` 受管理块填充 `{{CONTRACT}}` |
| `subagents/*.md`（仓库根） | `~/.cursor/agents/` | `<repo>/.cursor/agents/` | `reviewer` / `verifier`；渲染时去掉 Cursor 不认识的 `tools:` |
| `skills/` | `~/.agents/skills/` | `<repo>/.agents/skills/` | 与 Codex 共用同一份 |

**路径基准**：用户级 hooks 的相对路径以 `~/.cursor/` 为基准（`./hooks/x.js`），
项目级以仓库根为基准（`.cursor/hooks/x.js`）。安装脚本会替换 `{{HOOKS_DIR}}` / `{{CORE_DIR}}`，不要手改。

Skills 放 `.agents/skills` 而不是 `.cursor/skills`：Cursor 与 Codex 都读这个目录，一份即可。

## Hooks

| 事件 | 脚本 | failClosed | 作用 |
|------|------|-----------|------|
| `sessionStart` | `session-start.js` | — | **门禁自检**（真跑一条必拒命令）；只在失效时注入一行警告，正常时不占上下文 |
| `beforeShellExecution` | `guard.js` | true | 不可逆操作拒绝；需确认的操作按策略 `fallback` 改判（见下）|
| `preToolUse`（`Write\|Delete\|StrReplace…`）| `guard.js` | true | agent 不得改写门禁配置、`~/.ssh`、shell 启动脚本 |
| `beforeMCPExecution` | `guard.js` | true | 默认拒绝未知 server / 非只读工具 |
| `beforeReadFile` | `guard.js` | false | 凭据类文件不进上下文 |
| `beforeSubmitPrompt` | `guard.js` | false | 对话中的密钥拦截 |
| `afterFileEdit` | `core/hooks/format-edited.js` | — | 仓库有 `.clang-format` / ruff / black 配置时才格式化 |
| `beforeSubmitPrompt` / `afterFileEdit` / `afterShellExecution` / `stop` | `core/hooks/verify-gate.js` | — | 验证门：改了代码未跑构建 / 测试、或本轮新增了未被 git 跟踪的文件（含被忽略的日志）时退回一次（`followup_message`），第二次放行；只提醒不删除，确定性判断，不额外调用模型 |

shell 与 MCP 用 `failClosed: true`：门禁脚本挂掉时**阻断**而不是放行。
如果本机没有 Node，会导致命令被拦——这是有意的取舍，可自行改为 `false`，
但那样门禁失效时不会有任何提示（V3 的老问题）。

即使 `failClosed: false`，`guard.js` 找不到引擎时也会拦截 shell 并说明原因，不会静默放行。

### shell hook 的 `ask` 不生效

Cursor 目前**不执行** `beforeShellExecution` / `preToolUse` 返回的 `ask`：命令不弹确认直接运行
（`preToolUse` 见官方文档；shell 见 [forum #155438](https://forum.cursor.com/t/beforeshellexecution-returns-permission-ask-but-sandboxed-agent-shell-still-runs-the-command-sandbox-true/155438)）。
`deny` 是可靠的：2026-10 实测 Cursor 3.17.8，命中 allowlist 的命令同样会被 hook 拦下。
因此 shim 按 `agent-policy.json` 的 `platforms.cursor` 改判：数据丢失 / 提权 / 外发类改为 `deny`，
agent 会把命令交给你手动执行；`chmod-777`、全局安装这类卫生规则 `fallback: "allow"`。
Cursor 修复后，从 `platforms.cursor.askUnenforced` 删掉 `shell` 即可恢复确认。

### Windows：hook 输入可能不是合法 JSON

实测 Cursor 3.17.8 在中文 Windows 上：stdin 以 UTF-8 BOM 开头；内容被按 GBK 误解码再转回 UTF-8，
奇数字节的中文会吞掉紧随的一个字节，`\"` 变成 `"`，JSON 损坏。旧 shim 在 BOM 上解析失败后一律放行，
门禁从安装起就没生效过，而 doctor 用的是干净的 JSON，所以一直显示正常。

现在由引擎的 `parseHookInput` 统一处理：去 BOM；解析失败时抢救 `hook_event_name` / `tool_name` /
`command` / `file_path` 等 ASCII 字段，所有出现都作为候选、取最严；command 额外按每个引号截断生成候选，
防止提前闭合的字符串藏住后半段；事件名缺失或有歧义则拒绝。Linux 上没有这个问题，走正常 JSON 路径。

## 沙箱

`sandbox.json` 由策略的 `sandbox` 段渲染：`workspace_readwrite`，网络默认拒绝，只放行 GitHub / PyPI / npm。
项目 `AGENTS.md` 用 `Scratch:` 指定了仓库外目录时，项目级安装会把它加进 `additionalReadwritePaths`。
**命中命令 allowlist 的命令会跳过沙箱**——allowlist 越宽，沙箱越形同虚设，请在 Cursor 设置里保持精简。

## Subagent

| 名称 | 何时用 | 为什么要独立上下文 |
|------|--------|-------------------|
| `reviewer` | 非平凡改动后、宣布完成前 | 作者自审有确认偏差；审查者只看需求、代码与工具输出 |
| `verifier` | 声称"已修复"之前 | 独立跑构建 / 测试 / 复现，冗长输出不污染主上下文 |
| 内置 `explore` | 大范围找代码 | 只回传结论 |

V5 的"C/C++ 专家""Python 专家"人设 Subagent 已退役：领域知识由 Skill 按需加载，
人设只会和主 agent 重复。重装时加 `--prune` 清理，`--doctor` 会提示残留。

简历/面试类 Subagent 在 `extras/`，不随本适配层安装。

## 必须手工做的一件事

Cursor 设置里的 **User Rules** 存在应用数据库中，脚本读不到也改不了。
如果那里还留着旧的长人设（尤其是"所有回复都用八段模板"），它会与 `AGENTS.md` 的
"输出按问题缩放"冲突，且优先级更高。请手工删到只剩一句指向 `AGENTS.md` 的话。

## MCP

安装脚本**不会**改写 `~/.cursor/mcp.json`（那里有 token）。推荐配置见 `core/mcp/servers.json`：

- `context7`：库文档，与源码冲突时以源码为准
- `github`：官方远程 MCP（OAuth），推荐只读端点 `https://api.githubcopilot.com/mcp/x/all/readonly`
  （服务端移除全部写工具）；不要用已停维护的 `@modelcontextprotocol/server-github`
- **不要装 filesystem MCP**：与内置文件工具重复，会把挂载目录整体暴露给模型，且写操作绕过编辑审批

`validate.js --doctor` 会用同一策略引擎检查你实际装了什么。

## Cursor Plugin

`.cursor-plugin/plugin.json` 已就位，可直接把本仓库作为 Plugin 从 Customize 页安装/升级，
不必再依赖安装脚本。仓库根另有一份符合 Agent Plugins 开放标准的 `plugin.json`（只含 skills + MCP）。
