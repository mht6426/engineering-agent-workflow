#!/usr/bin/env bash
# sessionStart: 只注入项目契约，不倾倒用户级 OS 文档
set -euo pipefail

context=""

for f in AGENTS.md .cursor/project-context.md; do
  if [[ -f "$f" ]]; then
    context+="$(head -c 2500 "$f")"
    context+=$'\n\n'
  fi
done

if [[ -n "$context" ]]; then
  if command -v jq &>/dev/null; then
    jq -n --arg ctx "$context" '{additional_context: ("## Project Context\n" + $ctx)}'
  else
    echo '{}'
  fi
else
  echo '{}'
fi

exit 0
