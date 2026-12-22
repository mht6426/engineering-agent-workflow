#!/usr/bin/env bash
# 探测项目的测试框架与运行方式，输出"跑全部"与"跑单个用例"的命令。只读，不执行测试。
#
#   test-runner.sh [仓库目录]
set -euo pipefail

root="${1:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
cd "$root"
found=0

say() { found=1; printf '%-10s %s\n' "$1" "$2"; }

# ---- Python ----
if [[ -f pyproject.toml || -f setup.cfg || -f pytest.ini || -f tox.ini || -f conftest.py ]]; then
  if grep -qsE '^\[tool\.pytest|^\[pytest\]|^\[tool:pytest\]' pyproject.toml pytest.ini setup.cfg tox.ini 2>/dev/null \
     || [[ -f conftest.py ]] || compgen -G "tests/test_*.py" >/dev/null || compgen -G "test/test_*.py" >/dev/null; then
    say "框架" "pytest"
    say "全部" "python -m pytest -x"
    say "单个" "python -m pytest -x path/to/test_file.py::test_name   # 或 -k '关键字'"
  elif grep -rqsl 'import unittest' --include='test*.py' . 2>/dev/null; then
    say "框架" "unittest"
    say "全部" "python -m unittest discover -v"
    say "单个" "python -m unittest tests.test_module.TestClass.test_name"
  fi
  [[ -f tox.ini ]] && say "tox" "tox -e <env>   # CI 可能以 tox 为准"
fi

# ---- C / C++ ----
if [[ -f CMakeLists.txt ]]; then
  say "构建" "cmake -S . -B build -DCMAKE_BUILD_TYPE=Debug && cmake --build build -j"
  say "全部" "ctest --test-dir build --output-on-failure"
  say "单个" "ctest --test-dir build -R '<测试名正则>' --output-on-failure"
  if grep -rqsE 'gtest|GTest|googletest' CMakeLists.txt cmake 2>/dev/null; then
    say "框架" "GoogleTest"
    say "单个" "./build/<test-binary> --gtest_filter='Suite.Case'   # --gtest_repeat=200 复现偶现"
  elif grep -rqsE 'Catch2|catch_discover_tests' CMakeLists.txt cmake 2>/dev/null; then
    say "框架" "Catch2"
    say "单个" "./build/<test-binary> '<测试名>'"
  fi
elif [[ -f meson.build ]]; then
  say "全部" "meson test -C build"
  say "单个" "meson test -C build <测试名> --print-errorlogs"
elif [[ -f Makefile || -f GNUmakefile ]]; then
  for t in check test tests; do
    if grep -qE "^${t}\s*:" Makefile GNUmakefile 2>/dev/null; then say "全部" "make ${t}"; break; fi
  done
fi

# ---- 测试目录 ----
for d in tests test t unittests; do [[ -d "$d" ]] && say "目录" "$d/"; done

if [[ $found -eq 0 ]]; then
  printf '未探测到测试框架。先看项目 AGENTS.md 的 Test 段或 CI 配置（.github/workflows、.gitlab-ci.yml）\n' >&2
  exit 1
fi
