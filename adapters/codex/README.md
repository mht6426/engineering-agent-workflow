# Codex adapter

## 安装

```bash
node scripts/install.js --platform codex --target user --prune      # 全局契约 + Skills
node scripts/install.js --platform codex --project /path/to/repo   # 项目契约 + Skills + 门禁
```

用户级落位：`~/.codex/AGENTS.md`（受管理块合并，块外内容保留）、`~/.agents/skills/`。
不装 hook：`hooks.json` 用 `git rev-parse` 定位仓库内的 shim，只能项目级生效。

项目级落位：`<repo>/AGENTS.md`（受管理块合并）、`<repo>/.agents/skills/`、`<repo>/.agents/core/`、
`<repo>/.codex/hooks.json` + `<repo>/.codex/hooks/guard.js`。

Codex 原生读项目根 `AGENTS.md`，无需桥接。Skills 官方位置是 `.agents/skills`
（仓库级，会从工作目录向上扫到仓库根）与 `~/.agents/skills`（用户级）；
`~/.codex/skills` 是旧位置，仅为兼容保留，新东西不要放那里。

## 能力边界：sandbox + approval 为主，PreToolUse hook 为辅

第一道边界是 sandbox + approval：

```toml
approval_policy = "on-request"
sandbox_mode    = "workspace-write"

[sandbox_workspace_write]
network_access = false
```

把 `config.toml.example` 手工合并进 `~/.codex/config.toml` 或项目 `.codex/config.toml`
（脚本不自动改写，避免破坏你已有的 profile 配置）。

几个要点：

- `workspace-write` 下 `.git/`、`.codex/`、`.agents/` 仍是只读。这正是
  "agent 不能改自己的行为配置、不能销毁你的回滚点"，不要想办法绕过
- 网络默认关闭。装依赖时临时开，别长期开着
- 非交互 / CI 用 `read-only` + `approval_policy = "never"`：需要审批的动作会被**自动拒绝**，
  不是自动同意
- 不要用 `danger-full-access` 或 `--dangerously-bypass-approvals-and-sandbox`

## PreToolUse hook

Codex v0.117（2026-03）起支持 `PreToolUse`，默认开启，协议与 Claude Code 同形，
所以直接复用 `adapters/claude-code/hooks/guard.js`，用 `--platform codex` 切换语义：

| 工具 | 判定 |
|------|------|
| `Bash` | `evaluateShell`；Codex 不支持 `ask`（返回 ask 会被记为 hook 失败并**继续执行**），按策略 `fallback` 改判 |
| `apply_patch` | 从补丁头 `*** Update File:` 取路径，`evaluateFileWrite` 拒绝改写门禁配置 / 凭据 |
| `mcp__*` | `evaluateMcp`；deny 直接拦，ask 不输出，交给 Codex 原生审批 |

同一份 `hooks.json` 还注册了验证门（`PostToolUse` 记录编辑与命令，`Stop` 时改了代码却没跑构建 / 测试就以
`decision: block` 退回一次，第二次放行），脚本是 `.agents/core/hooks/verify-gate.js`。

两点必须知道：

- **信任**：Codex 按哈希信任每个 hook。首次启动（或 hook 内容变化后）运行 `/hooks` 审核并信任，否则不执行
- hook 是护栏不是完整边界：托管工具（如 WebSearch）不走 hook 路径

## 策略引擎在 CI 里怎么用

同一份策略也可以挪到 CI / pre-commit 上，覆盖 hook 之外的路径：

```bash
# 单条命令判定（deny 时退出码 2）
echo '{"type":"shell","command":"git push --force origin main"}' | node .agents/core/guard/evaluate.js

# MCP 调用判定
echo '{"type":"mcp","server":"filesystem","tool":"write_file"}' | node .agents/core/guard/evaluate.js
```

可以包一个 git pre-push hook，用同一策略拦住受保护分支的 force push——
这样无论 agent 跑在哪个平台，边界都一致。

## 验证

```bash
node scripts/validate.js --doctor
node evals/runner.js --cli "codex exec --sandbox read-only"
```
