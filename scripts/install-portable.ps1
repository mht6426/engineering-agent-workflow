# Portable installer. Requires Node.js.
# Usage: .\scripts\install-portable.ps1 --platform cursor --project C:\src\foo --skills
$ErrorActionPreference = "Stop"
$script = Join-Path $PSScriptRoot "install-portable.js"
& node $script @args
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
