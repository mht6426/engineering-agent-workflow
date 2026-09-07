#!/usr/bin/env bash
# 编辑后按扩展名自动格式化（C++ / Python）
set -euo pipefail

input=$(cat)
file_path=""

if command -v jq &>/dev/null; then
  file_path=$(echo "$input" | jq -r '.file_path // .path // empty')
else
  file_path=$(echo "$input" | grep -oP '"(file_path|path)"\s*:\s*"\K[^"]+' | head -1 || true)
fi

if [[ -z "$file_path" || ! -f "$file_path" ]]; then
  exit 0
fi

case "$file_path" in
  *.cpp|*.cc|*.cxx|*.h|*.hpp|*.hxx)
    if command -v clang-format &>/dev/null; then
      clang-format -i "$file_path" 2>/dev/null || true
    fi
    ;;
  *.py)
    if command -v ruff &>/dev/null; then
      ruff format "$file_path" 2>/dev/null || true
    elif command -v black &>/dev/null; then
      black -q "$file_path" 2>/dev/null || true
    fi
    ;;
esac

exit 0