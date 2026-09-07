# Platform adapters

适配层的职责只有两件：**把契约与 Skills 放到平台认识的位置**，**把统一策略翻译成平台的边界机制**。

不要在适配层里写规则。规则在 `core/policy/agent-policy.json`，判定在 `core/guard/evaluate.js`；
每个平台的 hook shim 只做输入/输出格式转换（Cursor 用 `permission` + snake_case 字段，
Claude Code 用 `hookSpecificOutput.permissionDecision` + exit 2）。

## 平台能力对照

| | Cursor | Claude Code | Codex |
|---|---|---|---|
| 原生读 `AGENTS.md` | 是（含子目录嵌套） | **否**，需 `CLAUDE.md` 首行 `@AGENTS.md` | 是 |
| Skills 目录 | `.cursor/skills`、`.agents/skills`、`~/.agents/skills`，并兼容 `.claude/skills`、`.codex/skills` | `.claude/skills`、`~/.claude/skills` | `.agents/skills`（`~/.codex/skills` 已弃用）|
| Skill 按文件 glob 触发 | 支持（`paths` frontmatter）| 不支持 | 不支持 |
| Hook 机制 | 丰富（约 20 个事件，可 deny/ask）| 有（PreToolUse / PostToolUse 等）| **无** |
| 权限声明式配置 | 命令 allowlist + sandbox | `settings.json` 的 deny/ask/allow 规则 | `sandbox_mode` + `approval_policy` |
| 插件分发 | Cursor Plugin / Agent Plugins | plugins + marketplace | — |

因此三者的边界实现方式不同：

- **Cursor**：Hooks 拦截 shell / MCP / 文件读取 / 提示词
- **Claude Code**：`permissions` 是硬边界（模型无法绕过），PreToolUse hook 表达策略细则；
  注意 hook 返回 `allow` 只是跳过提示，**不能**放宽 settings 里的 deny/ask
- **Codex**：没有 hook，靠 `workspace-write` + `on-request` 两层；策略引擎改用于 CI / pre-commit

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
