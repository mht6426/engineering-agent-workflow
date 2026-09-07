# Python Development Pack

短参考。完整流程以 `skills/python/python-expert` 为准。

适用：.py 脚本、asyncio 服务、工具链、测试。

## 资源

with 语句 / try-finally | 文件、socket、DB 连接关闭 | 生成器/迭代器清理

## 并发

threading vs asyncio | GIL 影响 | 共享状态锁 | asyncio Task 取消与超时

## 异常

具体异常类型 | 不裸 except | 异常路径资源释放 | 日志含上下文

## 性能

热路径 profile | 避免重复 I/O | 合适数据结构 | asyncio 避免阻塞调用

## 调试

pytest -x | pdb/ipdb | logging 分级 | asyncio debug mode

## BUG 路径

复现 → 调用栈 → 状态 → 最小用例 → 修复 + pytest
