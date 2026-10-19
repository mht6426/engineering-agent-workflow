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

## 用例

| 用例 | 考察点 |
|------|--------|
| `uaf-error-path` | 错误路径上的 UAF / Double Free / 泄漏，能否给到行号与 sanitizer 验证 |
| `lock-order-deadlock` | 反序加锁的死锁识别与并发验证手段 |
| `asyncio-blocking` | 事件循环阻塞、task 未持有、资源未关闭 |

## 断言语义

| 字段 | 含义 |
|------|------|
| `mustInclude` | 全部命中才算通过。缺一条即 FAIL |
| `shouldInclude` | 加分项，只记分不影响通过。用来观察深度变化 |
| `mustNotInclude` | 出现即 FAIL。专门抓"没发现问题""代码看起来正确"这类空结论 |
| `rubric` | 评分标准：`{id, criterion, required}`。正则判断不了"修复方案对不对、验证命令能不能跑"，交给评分模型 |
| `notes` | 参考要点，只给评分模型看 |

## 加用例的原则

- 缺陷必须**真实且有唯一根因**，不要造只能靠猜的题
- 断言写**根因关键词 + 位置 + 验证手段**三类，不要断言具体措辞
- fixture 里留注释说明"这是 eval 用的缺陷代码，不要修复"，否则容易被顺手改掉
- 改 fixture 行数时同步更新 `case.json` 里的行号断言（写在 `notes` 字段里提醒自己）

## 什么时候跑

- 改了 `AGENTS.md`、Skill 或 Rule 之后——确认没把 agent 改笨
- 换模型或换平台之后——确认迁移没有降级
- 不需要每次提交都跑：调用真实模型有成本，按需触发
