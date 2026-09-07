# Python 审查分项清单

## 资源与异常

- [ ] 文件、socket、DB 连接、锁、子进程用 `with` 或 `try/finally` 关闭
- [ ] 自定义上下文管理器的 `__exit__` 在异常时也正确清理
- [ ] 生成器提前退出时的清理（`finally` 里的释放是否会被跳过）
- [ ] 无裸 `except:` 与 `except Exception: pass`（除非有明确注释说明为什么）
- [ ] 捕获的是具体异常类型，不是用宽泛捕获掩盖 bug
- [ ] 异常链保留：`raise NewError(...) from e`
- [ ] 日志包含足够上下文（哪个对象、哪个参数），而不是只有 `str(e)`
- [ ] 临时文件用 `tempfile` 并确保清理
- [ ] `subprocess` 不用 `shell=True` 拼接外部输入；超时参数已设置

## 并发

- [ ] asyncio：事件循环中无同步阻塞调用；CPU 密集用 `run_in_executor` 或进程池
- [ ] `create_task` 的返回值被持有，异常被消费（否则静默丢失）
- [ ] 取消与超时：`asyncio.timeout` / `wait_for` 后在 `finally` 清理
- [ ] `await` 前后的共享状态假设是否仍然成立（协程切换点）
- [ ] threading：共享可变状态是否加锁；GIL 不保护复合操作（`+=`、check-then-act）
- [ ] 锁顺序一致；不在持锁时调用可能再次加锁的回调
- [ ] `ThreadPoolExecutor` vs `ProcessPoolExecutor` 选择与任务类型匹配（I/O vs CPU）
- [ ] 进程池传参需可 pickle；不要跨进程共享可变对象
- [ ] 信号处理与优雅退出：是否等待在途任务完成

## 正确性细节

- [ ] 可变默认参数（`def f(x=[])`）
- [ ] 循环中的闭包捕获（late binding）
- [ ] `is` 用于值比较（除 `None`）
- [ ] 字典遍历中修改字典
- [ ] 浅拷贝 vs 深拷贝
- [ ] 相对导入与循环导入
- [ ] 字符串编码假设（`open` 未指定 `encoding` 时依赖平台默认）

## 性能（仅热路径）

- [ ] 热路径上的重复属性查找、重复 `import`、重复正则编译
- [ ] 大数据集用生成器而非一次性列表
- [ ] 数据结构选择：`set`/`dict` 查找替代列表线性扫描；`deque` 用于队列
- [ ] 频繁字符串拼接改用 `join`
- [ ] 批量数据库/网络操作替代逐条往返
- [ ] 必要时才引入 C 扩展 / numpy / Cython；先 profile（`cProfile`、`py-spy`）

## 类型与可维护性

- [ ] 类型注解遵循项目既有风格与严格度
- [ ] 公开接口有注解；不用 `Any` 掩盖设计问题
- [ ] 模块边界清晰，避免循环依赖
- [ ] 依赖版本可复现（lock 文件）
