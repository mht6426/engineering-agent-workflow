# Debugging Flow

短参考。完整流程以 `skills/debug/bug-investigator` 与 `debug-expert` 为准。

## Step 1 复现

触发步骤 | 输入 | 预期 vs 实际 | 稳定/偶现

无法复现 → 缩小范围，禁止直接 patch。

## Step 2 调用链

```
main -> module -> function -> failure point
```

Grep/Read 验证，禁止臆造。

## Step 3 状态

关键变量 | 内存所有权 | 锁状态 | fd 生命周期

## Step 4 定位优先级

1. 最近修改 git log -p
2. 边界 NULL/0/MAX/EOF/EINTR
3. 并发/信号/中断
4. 资源泄漏累积

## Step 5 最小修复

只改根因 | 不重写系统 | 回归测试 | 走 tool-scheduler Gate
