#!/usr/bin/env bash
# Deploy project-level hooks to a Linux C/Python repo
# Usage: bash /path/to/cursor-config/scripts/install-project-hooks.sh [project_root]

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONFIG_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
TEMPLATE_DIR="$CONFIG_ROOT/workflows/project-hooks-template"
TARGET_DIR="${1:-.}"

cd "$TARGET_DIR"
mkdir -p .cursor/hooks

cp "$TEMPLATE_DIR/hooks.json" .cursor/hooks.json
cp "$TEMPLATE_DIR/hooks/"*.sh .cursor/hooks/
chmod +x .cursor/hooks/*.sh

if [[ ! -f .cursor/project-context.md ]]; then
  cp "$TEMPLATE_DIR/project-context.md.example" .cursor/project-context.md
  echo "Created .cursor/project-context.md (please edit)"
fi

if [[ ! -f AGENTS.md ]]; then
  cp "$TEMPLATE_DIR/AGENTS.md.example" AGENTS.md
  echo "Created AGENTS.md from template (please edit build/test)"
fi

echo "Project hooks installed at: $(pwd)/.cursor/"
