# V6 架构（2026-12）

V5 → V6 的变化与升级步骤见 [docs/migration/v5-to-v6.md](../migration/v5-to-v6.md)。

## 执行模型

```
User
  └─ AGENTS.md（常驻，~40 行：沟通 + 工作方式 + 交付要素 + 边界；无人设、无路由表、无输出模板）
       └─ 按 description 加载 Skill（9 个，只覆盖模型不会自带的领域知识与工具）
            ├─ SKILL.md        Context / Gotchas / Verification / 交付要点
            ├─ reference/      长清单（需要时才读）
            └─ scripts/        可执行取证（gdb / sanitizer / perf / bisect / sec-scan / test-runner / survey）
       └─ Subagent（独立上下文）
            ├─ reviewer        改完后独立审查，避免作者自审
            └─ verifier        宣布完成前独立跑构建 / 测试 / 复现
       └─ 验证门 hook：改了代码却没验证、验证失败、或留下新的未跟踪文件时退回一次
       └─ 平台边界机制（沙箱为主，正则门禁为辅）
            ├─ Cursor        sandbox.json + Hooks ─┐
            ├─ Claude Code   permissions + PreToolUse hook ─┤─ 全部调用 core/guard，
            ├─ Codex         sandbox + approval + PreToolUse ─┤  经 resolveForPlatform 落到平台语义
            └─ DSH           sandbox 模式 + approval 预设（无 hook 缝，不调 core/guard）┘
       └─ 输出按问题缩放
```

## 分层与依赖方向

| 层 | 内容 | 依赖 |
|----|------|------|
| 契约 | `AGENTS.md` 的受管理块（唯一正文，安装器经 `scripts/lib/render.js` 分发到各平台的项目级 / 用户级位置） | 无 |
| 能力 | `skills/<name>/`（SKILL.md + reference + scripts，扁平标准布局） | 无 |
| 隔离 | `subagents/*.md`（reviewer / verifier；安装器按平台渲染，Cursor 去掉 `tools:`，Claude 去掉 `readonly:`） | 引用 Skill 名，不复制清单 |
| 策略 | `core/policy/agent-policy.json`（数据）+ `core/guard/evaluate.js`（纯函数） | 无 |
| 适配 | `adapters/platforms.json`（落位事实）+ `adapters/{cursor,claude-code,codex,dsh}` | 依赖 core，**不含规则** |
| 工具 | `scripts/install.js`、`scripts/validate.js`、`evals/runner.js` | 依赖 core / skills / platforms.json |

DSH 是唯一没有 hook 缝的适配层：它只落位契约与 Skills，边界交给平台自身。

依赖单向向下。适配层可以整个删掉换新平台，契约、能力、策略不动。
安装器只有通用流程（按 `platforms.json` 落位契约与 Skills）加每个平台一个 `setup` 函数（只处理该平台特有的 hook / 配置）。

## 三个关键决定

### 1. 安全策略是数据，不是提示词

规则只在 `agent-policy.json`，判定只在 `evaluate.js`（纯函数 + 单测）。
各平台 shim 只做输入/输出格式转换。加平台不复制规则；改规则不碰适配层。
平台原生权限同样从策略渲染：Cursor `sandbox.json` 来自 `sandbox` 段，Claude `permissions.deny` 来自
`fileRead` / `fileWrite` 段与 shell 规则的 `native.claude`。正则译不成前缀匹配，所以 shell 规则只渲染显式声明的精确形式。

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

shell 判定先按引号拆成命令段（`;` `&&` `||` `|` `&` 换行与括号），逐段匹配规则并递归 `$()`、反引号与
`bash -c` / `eval` / `ssh` 的参数；引号里的文字只是数据，不触发规则；引号不配对时退回整条保守判定。
即便如此，正则门禁有平台盲区，也能被编码 / 脚本间接绕过（`python -c`、写脚本再运行）。策略的 `sandbox` 段（写入范围 + 网络默认拒绝的白名单）
由安装器渲染成平台沙箱配置，在操作系统层面生效；正则只负责明显危险命令的快速拒绝与可读的拒绝理由。
`fileWrite` 段禁止 agent 改写自身门禁配置，对应 Codex `workspace-write` 下 `.codex/`、`.agents/` 只读的做法。

## 质量信号

| 信号 | 命令 | 覆盖什么 |
|------|------|---------|
| 门禁行为 | `npm test` | 引擎、三个平台 shim 端到端、安装器、eval runner |
| 结构一致性 | `node scripts/validate.js` | Skill / Subagent frontmatter、Skill 与 Subagent 引用存在、退役 Skill 不被引用、契约无路由表与仪式模板、策略正则与平台段、适配层 command 路径、eval 用例结构 |
| 检查脚本自检 | `node evals/runner.js --self-test` | 修复类用例的隐藏检查：原始 fixture 判失败、参考解判通过（不调模型）|
| 本机实际配置 | `node scripts/validate.js --doctor` | 引擎自检、已安装 shim 的实际判定、hook 路径、沙箱、MCP 违规与只读端点、Skills 重复落位、V3 残留 |
| Agent 行为 | `node evals/runner.js --cli "<cli>" [--configs none,contract,full] [--judge "<cli>"] [--repeat N]` | 修复类由隐藏检查判"改对没有"，审查类正则断言抓"没定位到根因"，rubric 抓"方案与验证是否正确"，消融对照证明每层配置的增益 |

门禁行为、结构一致性、检查脚本自检已进 CI（`.github/workflows/ci.yml`，Linux / Windows × Node 20 / 22；C 用例在没有编译器的 Windows 上自动跳过）；本机配置只在本机有意义；Agent 行为调真实模型，按需跑，`--record` 记录到 `evals/results/` 对比趋势。

## Skills 落位策略

| 平台 | 位置 | 原因 |
|------|------|------|
| Cursor / Codex / DSH / generic | `.agents/skills`、`~/.agents/skills` | 跨工具约定，一份多用 |
| Claude Code | `.claude/skills` | 它暂不读 `.agents/skills` |

源目录本身是扁平的 `skills/<name>/`（Agent Skills 标准布局），所以各平台原样复制，不需要转换。
DSH 与 Claude Code 只发现一层，`validate.js` 因此拒绝嵌套的源布局。

安装脚本用 manifest 记录每个平台装了哪些文件，`--prune` 只清理**同一平台**上次的遗留，
同一仓库并存多平台不会互删。

## 已知限制

- Cursor 设置里的 **User Rules** 存在应用数据库中，脚本读不到、改不了，只能提示人工检查
- MCP 配置不会被自动改写（里面有 token），只做体检并给出结论
- 命中 Cursor 命令 allowlist 的命令会跳过沙箱（实测 hook 的 deny 仍生效）；allowlist 存在应用数据库里，脚本改不了，只能提示保持精简
- 平台送来的 hook 输入不一定是合法 JSON：实测 Cursor 在中文 Windows 上带 BOM，且把 UTF-8 按 GBK 误解码。引擎 `parseHookInput` 解析失败时抢救 ASCII 关键字段判定（多候选取最严，歧义即拒绝）；回放样本在 `core/guard/evaluate.test.js` 与 `scripts/install.test.js`
- Codex hook 需在 `/hooks` 中按哈希信任，未信任时不执行；托管工具（WebSearch 等）不走 hook
- DSH 上 `core/guard` 没有执行缝：发行版未携带 `dsh-hooks-claude-code` 桥接包，正则门禁只在 Cursor / Claude Code /
  Codex 与 CI 里生效；DSH 的边界是它自己的 sandbox 模式与 approval 预设
- DSH 的技能发现只有一层（`<root>/<name>/SKILL.md`）：嵌套的分类目录装进去也不会出现，
  `--doctor` 会把已安装的嵌套布局判为错误（V4 残留用 `--prune` 重装清理）
- Claude `settings.json` 是合并写入：V4 手写的宽泛 `permissions.ask` 等旧条目不会被自动删除，见迁移文档
- 正则门禁可被间接执行绕过（base64、写脚本再运行），真正的边界是沙箱
- rubric 评分依赖另一个模型，存在评分噪声；用 `--repeat` 与必须项降低误判，不要只看单次结果
