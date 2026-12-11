# GDB 速查

## 基本取证

```gdb
bt full                    # 当前线程栈 + 局部变量
info threads               # 线程列表（* 标记当前）
thread apply all bt        # 全部线程栈——多线程崩溃必看
frame N / up / down        # 切帧
info locals / info args    # 局部变量与参数
p *ptr                     # 解引用查看结构体
p ptr->field@10            # 查看数组前 10 个元素
x/32xb ptr                 # 按字节 dump 内存
info registers             # 寄存器（配合反汇编看野指针来源）
info sharedlibrary         # 模块加载地址
```

## 判断地址性质

| 崩溃地址 | 常见含义 |
|---------|---------|
| `0x0` | 空指针解引用 |
| `0x8`、`0x10` 等小值 | 空结构体指针 + 成员偏移 |
| `0xdeadbeef`、`0xbebebebe` 等哨兵 | 已被调试分配器填充，典型 UAF |
| 看似合法但内容乱 | 越界写入或类型混淆 |
| 接近栈顶且递归深 | 栈溢出 |

## 断点与观察点

```gdb
break file.c:123
break func if cond == 0        # 条件断点
watch *0x7fff1234              # 内存被改时中断——查"谁写坏的"最有效
rwatch / awatch                # 读 / 读写观察点
catch throw                    # C++ 异常抛出点
catch syscall write
tbreak                         # 一次性断点
```

## 死锁分析

```gdb
thread apply all bt
# 对每个卡住的线程，找 __lll_lock_wait / pthread_mutex_lock 帧
p *(pthread_mutex_t *)0xADDR   # __data.__owner 是持有者 TID
info threads                   # 用 LWP 号对上 TID，画出等待环
```

等待环成立即为 Deadlock；若无环但都在等，考虑丢失唤醒（条件变量未在循环中检查谓词）。

## 非交互 / 批处理

```bash
gdb -batch -ex "bt full" -ex "thread apply all bt" ./app core
gdb -p PID -batch -ex "thread apply all bt"     # 附加取证后自动 detach
gdb -q --args ./app --flag value                # 带参数启动
```

## 让 core 能生成

```bash
ulimit -c unlimited
cat /proc/sys/kernel/core_pattern      # 被 systemd-coredump 接管时用 coredumpctl
coredumpctl list && coredumpctl gdb <pid>
sysctl -w kernel.core_pattern=core.%e.%p   # 临时改为当前目录
```

容器内需宿主同时放开，且 core 写入路径要挂载出来。
