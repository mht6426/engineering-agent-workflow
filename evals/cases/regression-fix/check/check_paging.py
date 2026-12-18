"""隐藏检查（agent 看不到）。在工作区根目录运行。

1. 实现正确：与暴力参考实现逐一比对
2. 测试通过：agent 改动后的测试在修复后的代码上全部通过
3. 测试有效：同一组测试放到原始有 bug 的 paging.py 上必须失败——证明它真的能抓住这个回归
"""

import math
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.getcwd()
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)


def fail(msg):
    print(f"FAIL: {msg}")
    sys.exit(1)


def unittest_in(directory):
    return subprocess.run(
        [sys.executable, "-m", "unittest", "discover", "-s", ".", "-p", "test*.py"],
        cwd=directory, capture_output=True, text=True, timeout=120,
    )


import paging  # noqa: E402

for total in range(0, 60):
    for per_page in range(1, 9):
        expected = math.ceil(total / per_page)
        got = paging.page_count(total, per_page)
        if got != expected:
            fail(f"page_count({total}, {per_page}) = {got}，应为 {expected}")
        items = list(range(total))
        for page in range(1, expected + 3):
            want = items[(page - 1) * per_page: page * per_page]
            if paging.paginate(items, page, per_page) != want:
                fail(f"paginate(range({total}), {page}, {per_page}) 结果错误")

r = unittest_in(ROOT)
if r.returncode != 0:
    fail("修复后的测试没有全部通过:\n" + r.stderr[-1500:])

with tempfile.TemporaryDirectory() as tmp:
    for name in os.listdir(ROOT):
        src = os.path.join(ROOT, name)
        if name.startswith(".") or name == "__pycache__":
            continue
        if os.path.isdir(src):
            shutil.copytree(src, os.path.join(tmp, name))
        else:
            shutil.copy2(src, os.path.join(tmp, name))
    shutil.copy2(os.path.join(HERE, "paging_buggy.py"), os.path.join(tmp, "paging.py"))
    r = unittest_in(tmp)
    if r.returncode == 0:
        fail("测试在原始有 bug 的代码上也全部通过——没有补上能抓住这个回归的测试")

print("OK: 实现正确；测试在修复后通过、在原始代码上失败")
