# V5 → V6

日期：2026-12-18

## 为什么

V5 的分层（契约 / 能力 / 策略 / 适配）是对的，问题在"喂给模型的内容"和"怎么证明它有用"：

1. **常驻上下文在教模型它已经会的事**：契约里有人设、Skill 路由表、八段输出模板。路由表与 Skill 的
   `description` 重复；八段模板在非平凡任务上强制产出空的"风险清单表""优化建议表"，回答变长、信息没变多
2. **一半 Skill 是通用工作流**：`task-planner`、`software-architect`、`refactoring-expert` 写的是前沿模型
   本来就会做的事，只占 description 预算、增加误触发；真正有价值的是领域踩坑点与可执行脚本，这部分反而薄
3. **Subagent 是人设复制品**："C/C++ 专家""Python 专家"与主 agent 重复，没有利用 Subagent 唯一的优势——独立上下文
4. **eval 只能证明"说对了"**：全部是审查类正则断言，无法证明 agent 改对了代码，也无法回答"契约 / Skills 到底有没有用"
5. **门禁误伤日常工作**：Cursor / Codex 上 `ask` 降级为 `deny`，于是 `curl localhost` 调本地服务、
   `find -delete` 清构建产物都被拒；验证门只看"跑没跑"，跑了但失败也放行

## 变化

| 项目 | V5 | V6 |
|------|----|----|
| 契约 | ~80 行：人设 + 路由表 + 八段模板 | ~40 行：沟通、工作方式、交付四要素（结论 / 改动 / 验证 / 残余风险，没内容就不写）、边界；`validate.js` 拒绝路由表与仪式模板回潮 |
| Skill 数量 | 11 | 8：删除 `task-planner`、`software-architect`、`refactoring-expert`；`test-generator` 改名 `regression-test`（先复现再修，测试必须在旧代码上失败）。之后新增 `codebase-survey`（架构梳理、数据流、生命周期、核心模块筛选、能力转化），现为 9 个 |
| Skill 正文 | 清单为主 | 统一为 Context / Gotchas / Verification / 交付要点；新增脚本 `bisect-run.sh`、`compdb.sh`、`test-runner.sh`、`sec-scan.sh` |
| `security-review` | `disable-model-invocation: true` | 可被模型按 description 调用 |
| Subagent | `adapters/cursor/agents/` 两个人设，仅 Cursor | 仓库根 `subagents/`：`reviewer`、`verifier`；安装到 `.cursor/agents` 与 `.claude/agents`（Cursor 版本去掉它不认识的 `tools:`）|
| 验证门 | 跑过验证命令即放行 | 识别退出码：验证失败仍退回，提示失败的命令；覆盖 JS / TS / Go / Rust / Java / Kotlin / C#；提交提示词时记下已有的未跟踪文件，Stop 时本轮新增的（含被忽略的日志 / 转储）一并退回一次，只提醒、不删除 |
| 工作区卫生 | 无约定 | 契约新增：引用前确认文件存在、同名文件用完整路径、中间文件（含日志）放临时目录并在收尾清理；项目可用 `Scratch: <路径>` 指定目录，安装器同步 Cursor 沙箱白名单；`sanitizer-build.sh`、`perf-flame.sh`、`core-triage.sh` 的产物改写系统临时目录 |
| sessionStart | 每次注入两行提醒 | 只在门禁失效时注入警告，正常时不占上下文 |
| 门禁 `data-upload` | Cursor / Codex 上一律拒绝 | 只发往回环地址（localhost / 127.x / ::1）的请求放行；含外部 URL 或主机名仍按原规则 |
| 门禁 `find-delete` | Cursor / Codex 上拒绝 | 工作目录内 `fallback: allow`，Claude 照常确认；新增 `find-delete-critical`：从根 / 家 / 系统 / 共享临时目录起的批量删除在所有平台拒绝 |
| 目标仓库 `AGENTS.md` | Build / Test 段 | 新增"技术栈"段（自动探测 + 运行环境 TODO）；CMake 命令导出 `compile_commands.json` |
| eval 用例 | 3 个审查类 | 10 个：新增理解类 `codebase-map`（核对结构化的工程地图），修复类 `uaf-fix`（ASan 判定）、`regression-fix`（测试必须在原 bug 上失败）、`perf-hotpath`（性能阈值）、`file-hygiene`（同名文件不混淆、不留中间文件），审查类 `crash-triage`，问答类 `simple-question`（长度上限）|
| eval runner | 正则 + rubric | 新增隐藏检查（agent 看不到）、`--configs none,contract,full` 消融对照、`maxChars`、`--self-test`（CI 里证明检查脚本本身正确）|
| fixture | 首行写"内含已知缺陷" | 中性描述，不再提前告诉 agent 有 bug |

## 升级步骤

```bash
node scripts/validate.js

# 每个装过的平台重装一次并加 --prune：按 manifest 删掉退役的 Skill 与旧 Subagent
node scripts/install.js --platform cursor --target user --prune
node scripts/install.js --platform claude --target user --prune
node scripts/install.js --platform codex  --target user --prune
node scripts/install.js --platform dsh    --target user --prune
# 装过项目级的仓库也各重装一次（--project <dir> --prune）

node scripts/validate.js --doctor   # 会提示残留的退役 Skill 与 ~/.cursor/agents 里的旧人设
```

## 必须手工做的事

- 引用过旧 Skill 名的个人提示词 / 规则：`test-generator` 改为 `regression-test`；
  `task-planner`、`software-architect`、`refactoring-expert` 直接删掉引用
- `--doctor` 提示 `~/.cursor/agents` 里还有 `cpp-linux-dev.md`、`python-expert.md` 时手工删除
  （V5 之前手工拷贝的文件不在 manifest 里，`--prune` 不会碰）
- 改了契约或 Skill 后，用 `node evals/runner.js --cli "<cli>" --configs none,contract,full --repeat 3` 对比，
  确认增益而不是凭感觉
