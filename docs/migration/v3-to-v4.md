# V3 → V4

日期：2026-09-07

## 为什么

V3 已经做对了方向（去仪式化、按需 Skill、Hooks 硬门禁），但有三个结构性问题：

1. **同一份人设存在四处**：Cursor User Rules、`rules/*.mdc`、`agents/*.md`、`skills/*`。
   其中 User Rules 要求"所有回复用八段模板"，与 `AGENTS.md` 的"输出按问题缩放"直接冲突，
   而且优先级最高、不在版本控制里
2. **分发方式落后于平台**：手写 `restore.ps1/.sh` + `install-portable.*` 三平台各拷一份，
   而 Cursor Plugin 与 `.agents/skills` 跨工具约定已经把这件事标准化
3. **校验对象错了**：`validate-config.js` 只检查仓库文件是否存在，于是仓库全绿、
   本机却装着自己明令禁止的 filesystem MCP 和已停维护的 GitHub MCP

## 变化

| 项目 | V3 | V4 |
|------|----|----|
| 安全规则 | 硬编码在 3 个 hook 脚本的正则数组里 | `core/policy/agent-policy.json`（数据）+ `core/guard/evaluate.js`（纯函数 + 单测）|
| MCP 门禁 | 枚举 5 个写工具，其余放行 | 只放行登记的只读工具，未知 server 一律 ask |
| 门禁失效 | `failClosed: false`，静默放行 | shell/MCP `failClosed: true`；引擎缺失降级为 ask；sessionStart 自检 |
| 文件读取 | 无保护 | `beforeReadFile` 拦截 `.env`、私钥、`.aws/credentials` 等 |
| Skill 内容 | 纯清单文本 | 决策路径 + `reference/` 长清单 + `scripts/` 可执行取证 |
| Skill frontmatter | 含非标准 `metadata.enabled`（平台根本不认） | 标准字段 + Cursor 的 `paths` glob 触发 |
| 领域 Rule | `linux-cpp-python-engineer.mdc` 按 glob 触发 | 删除，改用 Skill 的 `paths` |
| Skills 落位 | 三平台各拷一份到各自目录 | `.agents/skills` 一份供 Cursor + Codex；Claude 单独一份 |
| 安装 | `restore.ps1` / `restore.sh` / `install-portable.{js,ps1,sh}` | 单一 `scripts/install.js`，支持 `--prune` / `--dry-run` |
| 配置漂移 | 只覆盖不清理 | manifest 按平台记录 + `--prune` |
| AGENTS.md 分发 | 目标仓已有就 skip（人设静默丢失） | 受管理块合并，保留用户写的构建/测试/坑 |
| Claude Code 契约 | 文档声称它读 AGENTS.md（**事实错误**） | `CLAUDE.md` 首行 `@AGENTS.md` 导入，安装脚本自动插入 |
| Codex | 只有"拷文件"说明 | sandbox + approval 配置样例 + 策略引擎在 CI 的用法 |
| 质量信号 | "文件是否存在" | 门禁单测 + 结构校验 + `--doctor` 体检 + `evals` 行为回归 |
| 项目 hooks | bash + `jq`（Windows 上不工作） | Node 实现，跨平台 |
| 无关内容 | 简历教练 Subagent 随工程契约全局安装 | 移到 `extras/`，不参与安装 |

## 删除的目录

`os/`、`context/`、`verification/`、`workflows/`、`knowledge/`、`mcp/`、`rules/`、`agents/`

前四个是"指向别处的重定向页"，无运行时消费者；`os/skill-map.json` 与
`skills/skills-profile.json` 是两份没人读的索引，只会与磁盘漂移。
`linux-c-dev.md` 里真正有价值的内核/驱动约束并入了
`skills/review/cpp-code-review/reference/kernel-driver.md`。

## 升级步骤

```bash
# 1. 校验仓库
node scripts/validate.js

# 2. 看本机现在有什么问题（不做修改）
node scripts/validate.js --doctor

# 3. 安装并清理上一版遗留
node scripts/install.js --platform cursor --target user --prune

# 4. 重启 Cursor，再体检一次
node scripts/validate.js --doctor
```

## 必须手工做的三件事

安装脚本不会替你动这些，因为它们涉及你的凭据或存在应用数据库里：

1. **删掉 filesystem MCP**（`~/.cursor/mcp.json`）。它把挂载目录整体暴露给模型，
   写操作还绕过编辑审批
2. **GitHub MCP 换官方远程版**（`https://api.githubcopilot.com/mcp/`，OAuth），
   停用 `@modelcontextprotocol/server-github` 与常驻写权限 PAT
3. **精简 Cursor 设置里的 User Rules**，只留一句指向 `AGENTS.md`。
   那份长人设与 V4 的"输出按问题缩放"冲突，且优先级高于仓库里的一切

第 3 条最容易被忽略：不做的话，`AGENTS.md` 改得再好也会被 User Rules 盖住。
