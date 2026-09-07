#!/usr/bin/env bash
# Portable installer. Requires Node.js.
# Usage: ./scripts/install-portable.sh --platform cursor|claude|generic --project /path [--skills] [--force]
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "${SCRIPT_DIR}/install-portable.js" "$@"
