---
name: python-expert
description: Python 工程实践，涵盖 asyncio、threading 与并发编程。Use when writing or reviewing Python code, asyncio, threading, or Python performance issues.
paths:
  - "**/*.py"
  - "**/pyproject.toml"
  - "**/requirements*.txt"
---

# Python Expert

## Context

相关 `.py` 与调用方、是否跑在 asyncio 事件循环里、测试命令、Python 版本与依赖管理方式（venv / poetry / uv）。

## 审查顺序

1. **资源** — 文件、socket、DB 连接、子进程是否在**异常路径**也被关闭
2. **异常** — 是否捕获了具体类型；是否有裸 `except` 吞掉错误；异常信息是否带上下文
3. **并发** — asyncio 里有没有同步阻塞调用；线程共享状态有没有锁；任务取消与超时
4. **正确性细节** — 可变默认参数、闭包late binding、`is` 与 `==`、浮点比较
5. **性能** — 仅热路径；先 profile 再改

完整分项清单：[reference/checklist.md](reference/checklist.md)

## asyncio 高频陷阱

| 症状 | 根因 |
|------|------|
| 并发数上去但延迟线性增长 | 事件循环里有同步阻塞（`requests`、`time.sleep`、同步文件 I/O、CPU 密集） |
| 任务静默消失 | `create_task` 返回值未持有被 GC；或异常未被 `await` 取出 |
| 关闭时报 "Task was destroyed but it is pending" | 未 `cancel` + `await` 收尾 |
| 超时后资源没释放 | `wait_for` 取消后没有在 `finally` 里清理 |
| 偶发数据错乱 | `await` 之间的状态被其它协程改动（协程内不是原子的） |

排查手段：`PYTHONASYNCIODEBUG=1`、`loop.set_debug(True)`（会报慢回调）、`asyncio.all_tasks()` dump 未完成任务。

## 体检

```bash
scripts/py-audit.sh src/            # ruff + mypy + bandit + pytest(-W error)
```

脚本会明确列出**未安装因而跳过**的检查项——跳过的维度不能当作已通过。

## Verification

- 项目测试命令通过（`pytest` / `tox` / `make test`）
- `-W error::ResourceWarning` 下无未关闭资源告警
- 异常路径已实际走过（用测试触发，不是"看起来会释放"）
- asyncio 改动确认无阻塞调用进入事件循环
- 类型注解遵循项目既有风格，不为了通过 mypy 大面积加 `Any` 或 `# type: ignore`

## 输出格式

简体中文：问题分析 → 风险清单表 → 修改建议 → 示例代码（仅必要时）→ 验证命令。
