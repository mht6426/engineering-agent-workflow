# Codex adapter

## 安装

```bash
node scripts/install.js --platform codex --project /path/to/repo
```

落位：`<repo>/AGENTS.md`（受管理块合并）、`<repo>/.agents/skills/`、`<repo>/.agents/core/`。

Codex 原生读项目根 `AGENTS.md`，无需桥接。Skills 官方位置是 `.agents/skills`
（仓库级，会从工作目录向上扫到仓库根）与 `~/.agents/skills`（用户级）；
`~/.codex/skills` 是旧位置，仅为兼容保留，新东西不要放那里。

## 能力边界：没有 Hook，用 sandbox + approval

Codex 没有 hook 机制，边界由两层构成：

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

## 策略引擎在 Codex 侧怎么用

既然没有 hook，就把同一份策略挪到 CI / pre-commit 上，避免"换平台后防护归零"：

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
