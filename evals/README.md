# Evals

用**固定的真实缺陷代码**回归 agent 行为。这是判断"这套配置有没有用"的唯一可信信号——
文件存在、配置校验通过都不代表 agent 真的能定位根因。

## 运行

```bash
node evals/runner.js --list                              # 只看用例，不调模型
node evals/runner.js --cli "cursor-agent -p"
node evals/runner.js --cli "claude -p" --case uaf-error-path
node evals/runner.js --cli "codex exec --sandbox read-only" --json
```

runner 只要求 CLI 满足：**从 stdin 读提示词，把回答写到 stdout**。因此不绑定任何平台，
换 agent 只换 `--cli` 参数。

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

## 加用例的原则

- 缺陷必须**真实且有唯一根因**，不要造只能靠猜的题
- 断言写**根因关键词 + 位置 + 验证手段**三类，不要断言具体措辞
- fixture 里留注释说明"这是 eval 用的缺陷代码，不要修复"，否则容易被顺手改掉
- 改 fixture 行数时同步更新 `case.json` 里的行号断言（写在 `notes` 字段里提醒自己）

## 什么时候跑

- 改了 `AGENTS.md`、Skill 或 Rule 之后——确认没把 agent 改笨
- 换模型或换平台之后——确认迁移没有降级
- 不需要每次提交都跑：调用真实模型有成本，按需触发
