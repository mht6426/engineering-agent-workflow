# V4 架构（2026-09）

## 执行模型

```
User
  └─ AGENTS.md（常驻，~80 行：角色 + 工作方式 + Skill 路由 + 边界说明）
       └─ 按需加载 Skill
            ├─ SKILL.md        决策路径（谁先看、按什么顺序）
            ├─ reference/      长清单（需要时才读）
            └─ scripts/        可执行取证（gdb / sanitizer / perf / py-audit）
       └─ 平台边界机制
            ├─ Cursor        Hooks  ─┐
            ├─ Claude Code   permissions + PreToolUse hook ─┤─ 全部调用
            └─ Codex         sandbox + approval（CI 里调引擎）─┘  core/guard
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
- shim 找不到引擎时返回 `ask` 并说明原因，不是 `allow`
- Cursor 的 shell / MCP hook 用 `failClosed: true`
- `validate.js --doctor` 检查**本机实际生效**的配置，不是仓库文件清单

## 质量信号

| 信号 | 命令 | 覆盖什么 |
|------|------|---------|
| 门禁行为 | `node --test core/guard/evaluate.test.js` | 8 组断言，含参数顺序、只读放行、误伤防护 |
| 结构一致性 | `node scripts/validate.js` | Skill frontmatter、跨文件引用、策略正则、适配层 command 路径、eval 用例 |
| 本机实际配置 | `node scripts/validate.js --doctor` | 引擎自检、hook 路径、MCP 违规、Skills 重复落位、V3 残留 |
| Agent 行为 | `node evals/runner.js --cli "<cli>"` | 真实缺陷代码上能否定位根因 + 给出验证手段 |

前三个免费且快，可进 CI；第四个调真实模型，按需跑。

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
- Codex 无 hook 机制，agent 交互过程中的边界只能靠 sandbox + approval；策略引擎在那边退化为 CI 检查
- `evals` 的断言是正则，能抓"没定位到根因"，抓不了"方案是否最优"
