#!/usr/bin/env bash
# sessionStart: inject AGENTS.md, project-context, user OS summary
set -euo pipefail

context=""

for f in AGENTS.md .cursor/project-context.md; do
  if [[ -f "$f" ]]; then
    context+="$(head -c 2500 "$f")"
    context+=$'\n\n'
  fi
done

if [[ -f "${HOME}/.cursor/os/README.md" ]]; then
  context+="$(head -c 800 "${HOME}/.cursor/os/README.md")"
  context+=$'\n\n'
fi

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
