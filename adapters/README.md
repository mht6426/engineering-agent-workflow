# Platform adapters

适配层的职责只有两件：**把契约与 Skills 放到平台认识的位置**，**把统一策略翻译成平台的边界机制**。

不要在适配层里写规则。规则在 `core/policy/agent-policy.json`，判定在 `core/guard/evaluate.js`；
每个平台的 hook shim 只做输入/输出格式转换（Cursor 用 `permission` + snake_case 字段，
Claude Code 用 `hookSpecificOutput.permissionDecision` + exit 2）。

## 平台能力对照

| | Cursor | Claude Code | Codex |
|---|---|---|---|
| 原生读 `AGENTS.md` | 是（含子目录嵌套） | 仅在没有 `CLAUDE.md` 时（v2.1.277+）；有则需首行 `@AGENTS.md` | 是 |
| Skills 目录 | `.cursor/skills`、`.agents/skills`、`~/.agents/skills`，并兼容 `.claude/skills`、`.codex/skills` | `.claude/skills`、`~/.claude/skills` | `.agents/skills`（`~/.codex/skills` 已弃用）|
| Skill 按文件 glob 触发 | 支持（`paths` frontmatter）| 支持（`paths`）| 不支持 |
| Hook 机制 | 丰富；shell / `preToolUse` 只认 `deny`，`ask` 不生效 | PreToolUse 支持 deny / ask | PreToolUse 只认 `deny`（v0.117+，需 `/hooks` 信任）|
| 权限声明式配置 | 命令 allowlist + `sandbox.json` | `settings.json` 的 deny/ask/allow 规则 | `sandbox_mode` + `approval_policy` |
| 插件分发 | Cursor Plugin / Agent Plugins | plugins + marketplace | plugins |

`ask` 能否真正弹出确认因平台而异，写在 `core/policy/agent-policy.json` 的 `platforms` 段：
不执行 `ask` 的事件上，shim 调 `resolveForPlatform()` 按规则的 `fallback` 改判，而不是原样返回 `ask` 被静默放行。

- **Cursor**：`sandbox.json` 管沙箱内命令的写入与网络；Hooks 拦截 shell / MCP / 文件读写 / 提示词
- **Claude Code**：`permissions` 是硬边界（模型无法绕过），PreToolUse hook 表达策略细则；
  hook 放行时**不输出**——返回 `allow` 会跳过本该出现的权限提示，等于替用户批准
- **Codex**：`workspace-write` + `on-request` 是第一道边界；PreToolUse hook 复用 Claude Code 的 shim（`--platform codex`）

## 安装

```bash
node scripts/install.js --platform cursor --target user --prune
node scripts/install.js --platform claude --project /path/to/repo
node scripts/install.js --platform codex  --project /path/to/repo
node scripts/install.js --platform generic --project /path/to/repo --dry-run
```

## 加一个新平台

1. 在 `adapters/<platform>/` 写 shim：读平台事件 → 调 `core/guard/evaluate.js` → 按平台格式回应
2. 在 `scripts/install.js` 加一个 `install<Platform>()`，落位契约 + Skills + core
3. 在 `scripts/validate.js` 的必需文件清单里登记
4. 用 `evals/runner.js --cli "<新平台 CLI>"` 确认行为没有降级

不要为新平台复制 Skills 或规则文本——只加落位与格式转换。

细节：[cursor/README.md](cursor/README.md) · [claude-code/README.md](claude-code/README.md) · [codex/README.md](codex/README.md)
