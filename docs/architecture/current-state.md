# V4 架构（2026-09）

## 执行模型

```
User
  └─ AGENTS.md（常驻，~80 行：角色 + 工作方式 + Skill 路由 + 边界说明）
       └─ 按需加载 Skill
            ├─ SKILL.md        决策路径（谁先看、按什么顺序）
            ├─ reference/      长清单（需要时才读）
            └─ scripts/        可执行取证（gdb / sanitizer / perf / py-audit）
       └─ 平台边界机制（沙箱为主，正则门禁为辅）
            ├─ Cursor        sandbox.json + Hooks ─┐
            ├─ Claude Code   permissions + PreToolUse hook ─┤─ 全部调用 core/guard，
            └─ Codex         sandbox + approval + PreToolUse ─┘  经 resolveForPlatform 落到平台语义
       └─ 输出按问题缩放
```

## 分层与依赖方向

| 层 | 内容 | 依赖 |
|----|------|------|
| 契约 | `AGENTS.md` | 无 |
| 能力 | `skills/**`（SKILL.md + reference + scripts） | 无 |
| 策略 | `core/policy/agent-policy.json`（数据）+ `core/guard/evaluate.js`（纯函数） | 无 |
| 适配 | `adapters/{cursor,claude-code,codex}` | 依赖 core，**不含规则** |
| 工具 | `scripts/install.js`、`scripts/validate.js`、`evals/runner.js` | 依赖 core / skills |

依赖单向向下。适配层可以整个删掉换新平台，契约、能力、策略不动。

## 三个关键决定

### 1. 安全策略是数据，不是提示词

规则只在 `agent-policy.json`，判定只在 `evaluate.js`（纯函数 + 单测）。
各平台 shim 只做输入/输出格式转换。加平台不复制规则；改规则不碰适配层。

判定引擎同时是 CLI，任何平台/CI 都能直接调用：

```bash
echo '{"type":"shell","command":"git push --force origin main"}' | node core/guard/evaluate.js
```

### 2. 默认拒绝未知

MCP 从"枚举危险工具"反转为"只放行登记过的只读工具"。新增 server、平台新加工具，
默认都是人工确认——不会因为策略没跟上而静默放行。

### 3. 门禁不静默失效

- `sessionStart` 自检会真的判一条必拒命令，失败就把警告写进上下文
- shim 找不到引擎时拦截 shell 并说明原因，不是 `allow`
- Cursor 的 shell / MCP / preToolUse hook 用 `failClosed: true`
- `validate.js --doctor` 检查**本机实际生效**的配置，并直接运行已安装的 shim，不是仓库文件清单

### 4. 引擎判 ask ≠ 平台会弹确认

Cursor 的 shell / `preToolUse` hook 与 Codex 的 PreToolUse 都不执行 `ask`——返回 ask 等于放行。
各平台对 ask 的支持情况作为数据写在策略的 `platforms` 段（附 evidence），shim 调
`resolveForPlatform()` 按规则 `fallback`（缺省 `askFallback: deny`）改判。平台修复后只改数据。

### 5. 沙箱为主，正则为辅

正则门禁有平台盲区，也能被编码 / 脚本间接绕过。策略的 `sandbox` 段（写入范围 + 网络默认拒绝的白名单）
由安装器渲染成平台沙箱配置，在操作系统层面生效；正则只负责明显危险命令的快速拒绝与可读的拒绝理由。
`fileWrite` 段禁止 agent 改写自身门禁配置，对应 Codex `workspace-write` 下 `.codex/`、`.agents/` 只读的做法。

## 质量信号

| 信号 | 命令 | 覆盖什么 |
|------|------|---------|
| 门禁行为 | `npm test` | 引擎、三个平台 shim 端到端、安装器、eval runner |
| 结构一致性 | `node scripts/validate.js` | Skill frontmatter、跨文件引用、策略正则与平台段、适配层 command 路径、eval 用例与 rubric |
| 本机实际配置 | `node scripts/validate.js --doctor` | 引擎自检、已安装 shim 的实际判定、hook 路径、沙箱、MCP 违规与只读端点、Skills 重复落位、V3 残留 |
| Agent 行为 | `node evals/runner.js --cli "<cli>" [--judge "<cli>"] [--repeat N]` | 正则断言抓"没定位到根因"，rubric 评分抓"方案与验证是否正确"，重复运行看稳定性 |

前三个免费且快，可进 CI；第四个调真实模型，按需跑，`--record` 记录到 `evals/results/` 对比趋势。

## Skills 落位策略

| 平台 | 位置 | 原因 |
|------|------|------|
| Cursor / Codex / generic | `.agents/skills`、`~/.agents/skills` | 跨工具约定，一份多用 |
| Claude Code | `.claude/skills`（扁平目录名） | 它暂不读 `.agents/skills` |

安装脚本用 manifest 记录每个平台装了哪些文件，`--prune` 只清理**同一平台**上次的遗留，
同一仓库并存多平台不会互删。

## 已知限制

- Cursor 设置里的 **User Rules** 存在应用数据库中，脚本读不到、改不了，只能提示人工检查
- MCP 配置不会被自动改写（里面有 token），只做体检并给出结论
- 命中 Cursor 命令 allowlist 的命令会跳过沙箱（实测 hook 的 deny 仍生效）；allowlist 存在应用数据库里，脚本改不了，只能提示保持精简
- 平台送来的 hook 输入不一定是合法 JSON：实测 Cursor 在中文 Windows 上带 BOM，且把 UTF-8 按 GBK 误解码。引擎 `parseHookInput` 解析失败时抢救 ASCII 关键字段判定（多候选取最严，歧义即拒绝）；回放样本在 `core/guard/evaluate.test.js` 与 `scripts/install.test.js`
- Codex hook 需在 `/hooks` 中按哈希信任，未信任时不执行；托管工具（WebSearch 等）不走 hook
- 正则门禁可被间接执行绕过（base64、写脚本再运行），真正的边界是沙箱
- rubric 评分依赖另一个模型，存在评分噪声；用 `--repeat` 与必须项降低误判，不要只看单次结果
