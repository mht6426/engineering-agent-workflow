#!/usr/bin/env bash
# Cursor config restore (Linux / macOS)
# Copies Cursor user-level adapters only. Does NOT copy context/workflows/*.md/verification.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONFIG_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CURSOR_DIR="${HOME}/.cursor"

echo "==> Restoring to ${CURSOR_DIR}"

mkdir -p "${CURSOR_DIR}/rules" "${CURSOR_DIR}/os" "${CURSOR_DIR}/skills" "${CURSOR_DIR}/hooks" "${CURSOR_DIR}/agents"

if [[ -d "${CONFIG_ROOT}/rules" ]]; then
  cp -r "${CONFIG_ROOT}/rules/"* "${CURSOR_DIR}/rules/"
  echo "  restored: rules"
fi

if [[ -d "${CONFIG_ROOT}/os" ]]; then
  cp -r "${CONFIG_ROOT}/os/"* "${CURSOR_DIR}/os/"
  echo "  restored: os"
fi

if [[ -d "${CONFIG_ROOT}/skills" ]]; then
  cp -r "${CONFIG_ROOT}/skills/"* "${CURSOR_DIR}/skills/"
  echo "  restored: skills"
fi

if [[ -d "${CONFIG_ROOT}/agents" ]]; then
  cp -r "${CONFIG_ROOT}/agents/"* "${CURSOR_DIR}/agents/"
  echo "  restored: agents"
fi

if [[ -f "${CONFIG_ROOT}/skills/skills-profile.json" ]]; then
  cp "${CONFIG_ROOT}/skills/skills-profile.json" "${CURSOR_DIR}/skills-profile.json"
  echo "  restored: skills-profile.json"
fi

if [[ -f "${CONFIG_ROOT}/AGENTS.md" ]]; then
  cp "${CONFIG_ROOT}/AGENTS.md" "${CURSOR_DIR}/AGENTS.md"
  echo "  restored: AGENTS.md (reference copy)"
fi

if [[ -d "${CONFIG_ROOT}/workflows/user-hooks/hooks" ]]; then
  cp "${CONFIG_ROOT}/workflows/user-hooks/hooks.json" "${CURSOR_DIR}/hooks.json" 2>/dev/null || true
  cp "${CONFIG_ROOT}/workflows/user-hooks/hooks/"* "${CURSOR_DIR}/hooks/" 2>/dev/null || true
  echo "  restored: user hooks"
fi

echo "==> Done. Restart Cursor."
echo "Project install: ./scripts/install-portable.sh --platform cursor --project <path> --skills"
echo "Validate: node scripts/validate-config.js"
