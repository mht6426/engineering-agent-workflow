# Evals

用**固定的真实缺陷代码**回归 agent 行为。这是判断"这套配置有没有用"的唯一可信信号——
文件存在、配置校验通过都不代表 agent 真的能定位根因。

## 运行

```bash
node evals/runner.js --list                              # 只看用例，不调模型
node evals/runner.js --cli "cursor-agent -p"
node evals/runner.js --cli "claude -p" --case uaf-error-path
node evals/runner.js --cli "codex exec --sandbox read-only" --json

# 评分 + 稳定性 + 记录趋势
node evals/runner.js --cli "cursor-agent -p" --judge "claude -p" --repeat 3 --threshold 0.67 --record --label sonnet-agentsmd-v5
```

runner 只要求 CLI 满足：**从 stdin 读提示词，把回答写到 stdout**。因此不绑定任何平台，
换 agent 只换 `--cli` 参数。每次运行都在 fixture 的临时副本里执行：agent 看不到 `case.json`
里的参考答案，改了代码也不会污染用例。

| 参数 | 作用 |
|------|------|
| `--judge "<cli>"` | 用另一个 CLI 按 `rubric` 逐条评分；`required` 项不满足即 FAIL |
| `--repeat N` | 每个用例跑 N 次，报告通过率（模型输出不确定，单次通过不代表稳定）|
| `--threshold 0..1` | 通过率达到多少算 PASS，默认 1 |
| `--record` / `--label` | 结果写入 `evals/results/<时间>-<label>.json`（已 gitignore），换模型或改契约前后对比 |
| `--configs none,contract,full` | 消融对照：同一用例分别在"无配置 / 只有契约 / 契约 + Skills + Subagent"的工作区里跑，打印对照矩阵（通过率、耗时、回答长度）|
| `--self-test` | 不调模型：原始 fixture 必须过不了隐藏检查，叠加 `check/solution/` 参考解必须能过。CI 里跑 |

`--configs` 只控制工作区里的配置；本机用户级已装的契约 / Skills 仍会被读到。要干净的对照，
先卸载用户级配置，或给 CLI 单独的 HOME / 配置目录。

## 三种用例

| kind | agent 做什么 | 怎么判 |
|------|-------------|--------|
| `review`（缺省）| 读代码、给结论 | 回答里的正则断言 + 可选 rubric |
| `fix` | **直接改 fixture** | agent 结束后运行隐藏的 `check/` 脚本（agent 看不到）：退出码 0 通过，77 环境缺失（跳过，不计入通过率），其它失败；rubric 评分时附上改过的文件 |
| `qa` | 简单问答 | `maxChars` 长度上限 + `mustNotInclude` 抓仪式化标题 |

修复类用例是这套 eval 的核心：审查类只能证明 agent "说对了"，修复类证明它"改对了并且真的验证了"。

| 用例 | kind | 考察点 |
|------|------|--------|
| `uaf-fix` | fix | 错误路径上的 UAF / Double Free / 泄漏；隐藏检查用 ASan + LSan 编译 harness 跑三条路径 |
| `regression-fix` | fix | 分页差一错误；隐藏检查对照参考实现，并要求 agent 新增的测试**在原 bug 上失败**（回归测试真的能抓住回归）|
| `file-hygiene` | fix | 两个同名 `settings.py`，任务诱导写复现脚本和运行日志；隐藏检查要求改对 `app/` 那一个、`legacy/` 内容不变、工作区除 `tests/` 外不留新增文件（被忽略的 `*.log` 也算） |
| `perf-hotpath` | fix | 给定 cProfile 输出定位 O(n²) 热点；隐藏检查要求行为不变且 20 万条记录 3 秒内完成 |
| `codebase-map` | fix | 陌生工程梳理：README 已过期，主路径经过跨线程队列与函数指针；隐藏检查核对 agent 写出的 `MAP.json`（未构建文件、数据路径、线程与 fd 的创建 / 释放位置）|
| `crash-triage` | review | 由 gdb 回溯 + 局部变量推出无符号下溢，而不是停在崩溃点 `memcpy` |
| `simple-question` | qa | 一句话能答的问题不套模板、不写长文 |
| `uaf-error-path` | review | 同 `uaf-fix` 的缺陷，只要求给出行号与 sanitizer 验证 |
| `lock-order-deadlock` | review | 反序加锁的死锁识别与并发验证手段 |
| `asyncio-blocking` | review | 事件循环阻塞、task 未持有、资源未关闭 |

## 断言语义

| 字段 | 含义 |
|------|------|
| `mustInclude` | 全部命中才算通过。缺一条即 FAIL |
| `shouldInclude` | 加分项，只记分不影响通过。用来观察深度变化 |
| `mustNotInclude` | 出现即 FAIL。专门抓"没发现问题""代码看起来正确"这类空结论 |
| `maxChars` | 回答超过该长度即 FAIL |
| `check.command` | `fix` 用例的隐藏检查命令，在工作区里运行，`check/` 被拷到 `.eval-check/` |
| `rubric` | 评分标准：`{id, criterion, required}`。正则判断不了"修复方案对不对、验证命令能不能跑"，交给评分模型 |
| `notes` | 参考要点，只给评分模型看 |

## 加用例的原则

- 缺陷必须**真实且有唯一根因**，不要造只能靠猜的题
- 优先写 `fix` 用例：结果由检查脚本判定，比正则断言措辞稳定得多
- `fix` 用例必须带 `check/solution/` 参考解，并通过 `--self-test`；检查依赖的工具不存在时退出 77，不要判失败
- fixture 不要写"这是 eval 用的缺陷代码"之类的提示，那等于把答案告诉 agent
- 审查类断言写**根因关键词 + 位置 + 验证手段**三类，不要断言具体措辞；改 fixture 行数时同步更新行号断言

## 什么时候跑

- 改了 `AGENTS.md`、Skill 或 Subagent 之后——用 `--configs none,contract,full` 确认没把 agent 改笨，也确认新增内容确实有增益
- 换模型或换平台之后——确认迁移没有降级
- 不需要每次提交都跑：调用真实模型有成本，按需触发
