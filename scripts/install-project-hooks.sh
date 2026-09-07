#!/usr/bin/env bash
# Backward compatible: Cursor project hooks only (no --skills).
# Usage: bash scripts/install-project-hooks.sh /path/to/your/project
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET="${1:-.}"
exec node "${SCRIPT_DIR}/install-portable.js" --platform cursor --project "${TARGET}"
