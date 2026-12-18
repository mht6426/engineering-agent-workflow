"""隐藏检查（agent 看不到）。在工作区根目录运行。

行为不变（保留首次出现的顺序、queue 被取空）且 20 万条记录在时限内完成。
原实现是 O(n·k) 的列表查找加 O(n²) 的 pop(0)，要几十秒以上；正确实现在 1 秒内。
"""

import os
import random
import sys
import time

sys.path.insert(0, os.getcwd())
import dedup  # noqa: E402

LIMIT = 3.0


def reference(records):
    seen = set()
    out = []
    for r in records:
        key = (r["user"], r["event"])
        if key not in seen:
            seen.add(key)
            out.append(r)
    return out


small = [{"user": u, "event": e, "i": i} for i, (u, e) in enumerate([(1, "a"), (2, "a"), (1, "a"), (1, "b"), (2, "a")])]
q = list(small)
if dedup.process(q) != reference(small) or q:
    print("FAIL: 行为改变了（顺序、保留哪一条或 queue 未被取空）")
    sys.exit(1)

rng = random.Random(7)
big = [{"user": rng.randrange(5000), "event": f"e{rng.randrange(10)}", "i": i} for i in range(200_000)]
want = reference(big)
q = list(big)
t0 = time.perf_counter()
got = dedup.process(q)
elapsed = time.perf_counter() - t0

if got != want or q:
    print("FAIL: 大数据量下结果与参考实现不一致，或 queue 未被取空")
    sys.exit(1)
if elapsed > LIMIT:
    print(f"FAIL: 20 万条耗时 {elapsed:.2f}s，超过 {LIMIT}s——瓶颈没有消除")
    sys.exit(1)
print(f"OK: 结果一致，20 万条耗时 {elapsed:.3f}s")
