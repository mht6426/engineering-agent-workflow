# DSH（DeepSeek Harness）

DSH 的适配层只做两件事：把**契约**放到它读的位置，把 **Skills** 放到它扫得着的目录里。
源目录已是扁平的 `skills/<name>/`，所以 DSH 与 Cursor / Codex 共用 `.agents/skills`，不再单独落一份。
这里没有 hook shim——边界由 DSH 自己的沙箱与审批承担，见下文「边界」一节。

## 平台事实（对照随发行版的包）

| 能力 | DSH 的实际行为 | 来源包 |
|---|---|---|
| 读 `AGENTS.md` | 原生。用户级链 `$DSH_HOME/AGENTS.md` → `<agentsHome>/AGENTS.md`，项目级链从 `.git` 根到 cwd；`AGENTS.local.md`/`CLAUDE.local.md` 作为叠加 | `@deepseek-ai/dsh-agent-instructions`（`dsh-base` 默认启用） |
| 技能根与优先级 | `<repo>/.dsh/skills`(100) → `<repo>/.agents/skills`(200) → `customSkillDirs`(300) → `~/.dsh/skills`(400) → `~/.agents/skills`(500) | `@deepseek-ai/dsh-skill-filesystem` |
| 技能布局 | **只发现一层**：`<root>/<name>/SKILL.md` 或 `<root>/<name>.md`。嵌套 `**/SKILL.md` 明确不发现 | 同上 |
| 刷新 | 技能根被 watch，增删改名无需重启；切换工作目录后项目指令链在下一次请求前重载 | 同上 |
| `ask` 语义 | 由 approval 预设与 answerer 决定，fail-closed | `@deepseek-ai/dsh-user-approval`、`@deepseek-ai/dsh-permission-presets` |
| Hook 桥接 | 发行版**未携带** `@deepseek-ai/dsh-hooks-claude-code` / `dsh-hooks-codex`，无法直接复用本工程的 hook 配置 | —— |

## 安装

```bash
# 用户级：契约进用户级指令链，Skills 进 ~/.agents/skills
node scripts/install.js --platform dsh --target user --prune

# 项目级：契约进 <repo>/AGENTS.md，Skills 进 <repo>/.agents/skills（只影响该仓库）
node scripts/install.js --platform dsh --project /path/to/repo
```

落位：

```
user      ~/.dsh/AGENTS.md          受管理块，跨项目契约（不含任何仓库的 build/test）
          ~/.agents/skills/<name>/  一层布局，含各自 reference/ 与 scripts/
project   <repo>/.agents/skills/<name>/
          <repo>/AGENTS.md          受管理块追加，不覆盖仓库自己写的事实
```

两边可以同时存在：项目级 rank 200 会盖过用户级 rank 500 的同名技能。
V4 装过的 `~/.dsh/skills` 用 `--prune` 重装即可清理（按 manifest 删除），`--doctor` 会提示残留。

## 边界（重要）

`core/guard/evaluate.js` 在 DSH 上**没有执行缝**：本平台不注册 PreToolUse，
发行版也没有携带 Claude Code hooks 桥接包。所以：

- 真正的边界是 DSH 的 **sandbox 模式**（`read-only` / `workspace-write` / 全权限）与 **approval 预设**
- `agent-policy.json` 的 shell 规则在 DSH 会话里不生效；它只用于装了 hook 的 Cursor / Claude Code / Codex，
  以及 CI 里的显式调用
- 想让正则门禁在 DSH 生效，需要自己写一个 Cordis 插件挂到工具拦截 seam 上，或等发行版带 hooks 桥接包

## 已知限制

- **技能必须扁平**：嵌套的 `<分类>/<技能>/SKILL.md` 在 DSH 里不可见。源目录本身就是扁平的，
  `validate.js` 拒绝嵌套源布局，`--doctor` 会把已安装的嵌套布局判为错误
- **`disable-model-invocation: true` 的技能不进模型目录**：`security-review`、`test-generator`
  两个技能带此字段（Cursor 有产品内等价能力），在 DSH 里只保留人工调用入口。
  该字段是源仓库的事实，安装器不篡改
- **Cursor 专用字段被忽略**：`paths:`（按文件 glob 触发）不影响 DSH，DSH 靠 `description` 匹配
- **指令预算**：用户级链与项目级链各自受 `maxBytes`（`dsh-base` 默认 65536 字节）约束，
  `AGENTS.md` 超预算会被截断或省略
