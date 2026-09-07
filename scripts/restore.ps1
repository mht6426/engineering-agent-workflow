# Cursor config restore (Windows)
# Usage: .\scripts\restore.ps1
# Copies Cursor user-level adapters only. Does NOT copy context/workflows/*.md/verification.

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$CursorDir = Join-Path $env:USERPROFILE ".cursor"

Write-Host "Restoring to $CursorDir"

New-Item -ItemType Directory -Force -Path (Join-Path $CursorDir "hooks") | Out-Null
Copy-Item (Join-Path $Root "workflows\user-hooks\hooks.json") (Join-Path $CursorDir "hooks.json") -Force
Copy-Item (Join-Path $Root "workflows\user-hooks\hooks\*") (Join-Path $CursorDir "hooks") -Force

foreach ($pair in @(@("rules","rules"), @("os","os"), @("skills","skills"), @("agents","agents"))) {
    $src = Join-Path $Root $pair[0]
    if (Test-Path $src) {
        $dst = Join-Path $CursorDir $pair[1]
        New-Item -ItemType Directory -Force -Path $dst | Out-Null
        Copy-Item (Join-Path $src "*") $dst -Recurse -Force
        Write-Host "  restored: $($pair[1])"
    }
}

$profileSrc = Join-Path $Root "skills\skills-profile.json"
if (Test-Path $profileSrc) {
    Copy-Item $profileSrc (Join-Path $CursorDir "skills-profile.json") -Force
    Write-Host "  restored: skills-profile.json"
}

$agentsMd = Join-Path $Root "AGENTS.md"
if (Test-Path $agentsMd) {
    Copy-Item $agentsMd (Join-Path $CursorDir "AGENTS.md") -Force
    Write-Host "  restored: AGENTS.md (reference copy)"
}

Write-Host "Done. Restart Cursor."
Write-Host "Project install: .\scripts\install-portable.ps1 -Platform cursor -Project <path> -Skills"
Write-Host "Validate: node scripts/validate-config.js"
