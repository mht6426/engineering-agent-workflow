#!/usr/bin/env bash
# Python 变更的静态+动态体检。跳过缺失的工具，但会明确说明跳过了什么。
#
#   py-audit.sh [路径...]     # 默认当前目录
#
# 不自动修改代码；只产出证据。
set -euo pipefail

targets=("${@:-.}")
missing=()
failed=0

run() {
  local name="$1"; shift
  if ! command -v "$1" >/dev/null 2>&1; then missing+=("$name"); return 0; fi
  printf '\n===== %s =====\n' "$name"
  "$@" || { failed=1; printf '[%s] 报告了问题\n' "$name" >&2; }
}

run "ruff (lint)"        ruff check "${targets[@]}"
run "mypy (类型)"         mypy "${targets[@]}"
# 裸 except / 资源未关闭 / 硬编码密钥等安全模式
run "bandit (安全)"       bandit -q -r "${targets[@]}"
# 把警告当错误跑测试，暴露未关闭的文件/socket 与协程未 await
run "pytest (-W error)"  pytest -x -W error::ResourceWarning -W error::RuntimeWarning "${targets[@]}"

if [[ ${#missing[@]} -gt 0 ]]; then
  printf '\n未安装因而跳过: %s\n' "${missing[*]}" >&2
  printf '这些维度尚未验证，不要在结论里当作已通过。\n' >&2
fi

printf '\n手工确认项（工具覆盖不到）:\n'
printf '  - 异常路径是否释放资源（with / try-finally）\n'
printf '  - asyncio 中是否有阻塞调用（同步 I/O、time.sleep、CPU 密集）\n'
printf '  - 共享状态的锁粒度与竞态\n'

exit $failed
