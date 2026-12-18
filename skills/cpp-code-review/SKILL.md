---
name: cpp-code-review
description: C/C++ 代码审查与修改，涵盖所有权、内存安全、线程安全、RAII 与错误路径资源释放。Use when reviewing or changing C/C++ code or diffs, or when the user asks about memory leaks, UAF, data races, lock ordering or RAII.
paths:
  - "**/*.c"
  - "**/*.h"
  - "**/*.cc"
  - "**/*.cpp"
  - "**/*.cxx"
  - "**/*.hpp"
  - "**/*.hxx"
---

# C/C++ Code Review

## Context（先收集，缺失就声明为假设）

待审 diff 或文件、被改函数的头文件契约、调用方、并发模型（哪些线程会进入）、错误路径。

大仓库先生成编译数据库，让 clangd / `clang-tidy` 能准确跳转与分析（宏、条件编译不再靠猜）：

```bash
scripts/compdb.sh            # 按 CMake / Meson / bear 自动选择，产出 compile_commands.json
```

## 审查顺序（按发现严重问题的概率排序）

1. **所有权与生命周期** — 谁分配、谁释放、跨线程 / 跨模块传递时所有权是否明确
2. **错误路径** — 提前 return / `goto err` / 异常抛出时，已获取的资源是否释放
3. **并发** — 共享数据是否有锁保护、锁顺序是否一致、临界区是否调用了可能阻塞或再次加锁的函数
4. **边界** — 长度计算、off-by-one、有符号 / 无符号混用、`NULL` 与 0 长度输入
5. **性能** — 仅在热路径上讨论；冷路径的微优化不提

完整分项清单：[reference/checklist.md](reference/checklist.md)
内核 / 驱动 / 嵌入式额外约束：[reference/kernel-driver.md](reference/kernel-driver.md)

## 用工具证明，而不是"看起来没问题"

```bash
scripts/sanitizer-build.sh asan  "make -B" -- "./tests/run_all"         # 内存错误与泄漏
scripts/sanitizer-build.sh tsan  "make -B" -- "./tests/run_concurrent"  # 数据竞争与锁顺序
scripts/sanitizer-build.sh ubsan "make -B" -- "./tests/run_all"         # 未定义行为
```

静态检查可补充 `clang-tidy -p build --checks='bugprone-*,cert-*,concurrency-*'`，但不能替代运行时验证。

## Gotchas

- **`realloc` 失败时原指针仍有效**：`p = realloc(p, n)` 失败会泄漏原块；释放后未置 `NULL` 的成员会被析构路径再 `free` 一次
- **`size_t` 下溢**：`len - 1` 在 `len == 0` 时变成巨大值；`for (size_t i = n - 1; i >= 0; --i)` 永不结束
- **`strncpy` 不保证 NUL 结尾**；`snprintf` 返回的是"本应写入"的长度，拿它做偏移会越界
- **`errno` 只在失败后立即有效**：中间夹一次 `printf` / `free` 就可能被改写
- **迭代器 / 引用失效**：`vector::push_back`、`unordered_map` rehash 之后，旧引用全部悬空
- **条件变量**：`wait` 必须在循环里检查谓词（虚假唤醒）；通知方修改谓词时必须持锁
- **`std::mutex` 不可重入**：持锁时调用另一个会加同一把锁的成员函数即自死锁
- **TSan 需要全部代码插桩**：未插桩的第三方库会产生误报或漏报；ASan 与 TSan 不能同时启用

## Verification

- 每条问题带**位置**（文件:行）与**触发条件**，不写"可能有风险"这类无法验证的结论
- 错误路径与异常路径已逐条看过，不只看 happy path
- 涉及内存 / 并发的结论，要么有 sanitizer 输出，要么明确标注"未实测，仅静态推断"
- Critical 未处理不建议合并

## 交付要点

问题按 Critical / Suggestion / Nice-to-have 分级，每条含位置、触发条件、改法；附验证命令。代码示例仅在有明确改法时给。
