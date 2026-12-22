#!/usr/bin/env bash
# C/C++ 与 Python 安全扫描。只产出证据、不改代码；缺失的工具明确列出，跳过的维度不能当作已通过。
#
#   sec-scan.sh [路径...]     # 默认当前目录
set -uo pipefail

targets=("${@:-.}")
missing=()
hits=0

has_lang() { find "${targets[@]}" -type f \( "$@" \) -not -path '*/.git/*' -print -quit 2>/dev/null | grep -q .; }
run() {
  local name="$1"; shift
  if ! command -v "$1" >/dev/null 2>&1; then missing+=("$name"); return 0; fi
  printf '\n===== %s =====\n' "$name"
  "$@" || hits=1
}

if has_lang -name '*.c' -o -name '*.h' -o -name '*.cc' -o -name '*.cpp' -o -name '*.hpp'; then
  # --minlevel=2 过滤掉大量 Info 级噪声；结果仍需人工确认输入是否可控
  run "flawfinder (C/C++ 危险 API)" flawfinder --minlevel=2 --columns --quiet "${targets[@]}"
  run "cppcheck (C/C++ 缺陷)" cppcheck --enable=warning,portability --inline-suppr --quiet --error-exitcode=1 "${targets[@]}"
fi

if has_lang -name '*.py'; then
  run "bandit (Python)" bandit -q -r -ll "${targets[@]}"
  if [[ -f requirements.txt || -f pyproject.toml ]]; then
    run "pip-audit (依赖漏洞)" pip-audit
  fi
fi

# semgrep 覆盖两种语言；--metrics=off 不上报数据
run "semgrep (规则集)" semgrep scan --quiet --metrics=off --error --config p/c --config p/python "${targets[@]}"

printf '\n===== 硬编码凭据快扫 =====\n'
grep -rnIE --exclude-dir=.git --exclude-dir=node_modules \
  '(password|passwd|secret|api[_-]?key|token)\s*[:=]\s*["'"'"'][^"'"'"']{8,}' "${targets[@]}" && hits=1 || printf '未发现\n'

if [[ ${#missing[@]} -gt 0 ]]; then
  printf '\n未安装因而跳过: %s\n' "${missing[*]}" >&2
  printf '这些维度尚未扫描，不要在结论里当作已通过。\n' >&2
fi

exit $hits
