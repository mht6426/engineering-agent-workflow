#Requires -Version 5.1
<#
.SYNOPSIS
    Apply engineering-agent-workflow to Claude Code on Windows.

.DESCRIPTION
    Wraps scripts/install.js --platform claude, then verifies the result:

      1. preflight  : Node >= 18, repo integrity (scripts/validate.js)
      2. backup     : copies settings.json / settings.local.json / CLAUDE.md / skills
      3. install    : contract block, skills, subagents, hooks, rendered permissions.deny
      4. probe      : feeds real PreToolUse payloads to the installed shim
      5. doctor     : node scripts/validate.js --doctor

    Messages are ASCII on purpose. Windows PowerShell 5.1 reads a .ps1 without a
    BOM as ANSI, so Chinese literals would print as mojibake -- the same class of
    encoding bug this repo's guard engine has to work around.

.PARAMETER Project
    Install into a single repository instead of the user profile.

.PARAMETER DryRun
    Print what would happen; writes nothing.

.PARAMETER Restore
    Restore the most recent backup taken by this script, then exit.

.PARAMETER SkipValidate
    Skip the repo self-check (faster, but installs without verifying tests pass).

.PARAMETER SkipDoctor
    Skip the post-install machine audit.

.PARAMETER NoPrune
    Keep files left over from a previous install. By default --prune is passed,
    so stale skills from an older layout do not linger next to the new ones.

.EXAMPLE
    .\scripts\apply-claude-code.ps1

.EXAMPLE
    .\scripts\apply-claude-code.ps1 -Project D:\src\my-daemon

.EXAMPLE
    .\scripts\apply-claude-code.ps1 -DryRun
#>
[CmdletBinding()]
param(
    [string]$Project,
    [switch]$DryRun,
    [switch]$Restore,
    [switch]$SkipValidate,
    [switch]$SkipDoctor,
    [switch]$NoPrune
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------- output helpers

function Write-Step([string]$Message) {
    Write-Host ''
    Write-Host "== $Message" -ForegroundColor Cyan
}
function Write-Ok([string]$Message) {
    Write-Host "  OK    $Message" -ForegroundColor Green
}
function Write-Warn([string]$Message) {
    Write-Host "  WARN  $Message" -ForegroundColor Yellow
}
function Write-Note([string]$Message) {
    Write-Host "  note  $Message" -ForegroundColor DarkGray
}
function Stop-Setup([string]$Message) {
    Write-Host ''
    Write-Host "  FAIL  $Message" -ForegroundColor Red
    exit 1
}

# ---------------------------------------------------------------- locate things

$RepoRoot = Split-Path -Parent $PSScriptRoot
$InstallJs = Join-Path $RepoRoot 'scripts\install.js'
$ValidateJs = Join-Path $RepoRoot 'scripts\validate.js'
$AgentsMd = Join-Path $RepoRoot 'AGENTS.md'

foreach ($required in @($InstallJs, $ValidateJs, $AgentsMd)) {
    if (-not (Test-Path -LiteralPath $required)) {
        Stop-Setup "Not a valid checkout: missing $required"
    }
}

$HomeDir = $env:USERPROFILE
if (-not $HomeDir) { $HomeDir = $HOME }
if (-not $HomeDir) { Stop-Setup 'Cannot determine the user profile directory.' }

if ($Project) {
    if (-not (Test-Path -LiteralPath $Project)) { Stop-Setup "Project directory not found: $Project" }
    $Base = (Resolve-Path -LiteralPath $Project).Path
    $Scope = 'project'
} else {
    $Base = $HomeDir
    $Scope = 'user'
}

$ConfigDir = Join-Path $Base '.claude'
$BackupRoot = Join-Path $ConfigDir 'backups'

function Get-LatestBackup {
    if (-not (Test-Path -LiteralPath $BackupRoot)) { return $null }
    return Get-ChildItem -LiteralPath $BackupRoot -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like 'eaw-*' } |
        Sort-Object Name -Descending |
        Select-Object -First 1
}

# StrictMode throws on missing properties, so probe JSON objects defensively.
function Get-JsonProp($Object, [string]$Name) {
    if ($null -eq $Object) { return $null }
    $prop = $Object.PSObject.Properties[$Name]
    if ($prop) { return $prop.Value }
    return $null
}

# install.js puts the user-level contract at ~/.claude/CLAUDE.md (platforms.json
# contract.user), while a project-level install writes <repo>/AGENTS.md plus a
# CLAUDE.md that imports it via "@AGENTS.md".
$ContractPath = if ($Scope -eq 'project') { Join-Path $Base 'AGENTS.md' } else { Join-Path $ConfigDir 'CLAUDE.md' }
$ImportPath = Join-Path $Base 'CLAUDE.md'

# ---------------------------------------------------------------- restore mode

if ($Restore) {
    Write-Step 'Restore from backup'
    $latest = Get-LatestBackup
    if (-not $latest) { Stop-Setup "No backup found under $BackupRoot" }

    Write-Host "  backup : $($latest.FullName)"
    $mapFile = Join-Path $latest.FullName 'restore-map.json'
    if (-not (Test-Path -LiteralPath $mapFile)) { Stop-Setup "Backup is incomplete: $mapFile missing" }
    $map = Get-Content -LiteralPath $mapFile -Raw -Encoding UTF8 | ConvertFrom-Json
    $entries = @(Get-JsonProp $map 'entries')

    foreach ($e in $entries) { Write-Host "  will restore: $(Get-JsonProp $e 'dest')" }
    Write-Host ''
    $answer = Read-Host 'Overwrite current Claude configuration with this backup? [y/N]'
    if ($answer -notmatch '^(y|yes)$') { Write-Host 'Aborted.'; exit 0 }

    foreach ($e in $entries) {
        $dest = [string](Get-JsonProp $e 'dest')
        $src = Join-Path $latest.FullName ([string](Get-JsonProp $e 'name'))
        if (-not (Test-Path -LiteralPath $src)) { continue }
        if (Test-Path -LiteralPath $dest) {
            # a directory holding a stale skills tree must go, or copies nest inside it
            if ((Get-Item -LiteralPath $src).PSIsContainer) { Remove-Item -LiteralPath $dest -Recurse -Force }
        }
        New-Item -ItemType Directory -Path (Split-Path -Parent $dest) -Force | Out-Null
        Copy-Item -LiteralPath $src -Destination $dest -Recurse -Force
        Write-Host "  restored $dest"
    }
    Write-Host ''
    Write-Ok 'Restore finished. Restart Claude Code to pick it up.'
    Write-Note 'Files created by the install that had no backup (e.g. .claude/core, .claude/hooks) are left in place; delete them manually if you want a clean revert.'
    exit 0
}

# ---------------------------------------------------------------- 1. preflight

Write-Step "Preflight (scope: $Scope, base: $Base)"

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Stop-Setup 'Node.js not found in PATH. Install Node.js 18+ (no npm packages needed) and reopen the terminal.'
}
$nodeVersion = (& node -v).Trim()
if ($nodeVersion -notmatch '^v(\d+)\.') { Stop-Setup "Cannot parse Node.js version: $nodeVersion" }
$nodeMajor = [int]$Matches[1]
if ($nodeMajor -lt 18) { Stop-Setup "Node.js 18+ required, found $nodeVersion" }
Write-Ok "node $nodeVersion ($($nodeCmd.Source))"

# Settings expose ANTHROPIC_BASE_URL for Claude Code; a proxy relay may implement a
# different hook contract than the official CLI. Warn, do not block.
foreach ($varName in @('ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_BEDROCK')) {
    if (Test-Path "Env:$varName") {
        Write-Warn "$varName is set - this may be a relay, not the official endpoint."
        Write-Warn 'Hook protocol compatibility is not guaranteed there; verify the probes below.'
        break
    }
}

if ($Base -match '\s') {
    Write-Warn "Path contains a space: $Base"
    Write-Warn 'install.js renders hook commands unquoted, so hooks may fail to launch. Consider a path without spaces.'
}

if (Test-Path -LiteralPath $ConfigDir) {
    Write-Note "existing config: $ConfigDir"
} else {
    Write-Note "will create: $ConfigDir"
}

# Existing skills with the same directory name would be silently overwritten by
# copyTree. List them up front so the user can back out before anything is written.
$skillsDestDir = Join-Path $ConfigDir 'skills'
if (Test-Path -LiteralPath $skillsDestDir) {
    $clash = @()
    foreach ($src in Get-ChildItem -LiteralPath (Join-Path $RepoRoot 'skills') -Directory) {
        if (Test-Path -LiteralPath (Join-Path $skillsDestDir $src.Name)) { $clash += $src.Name }
    }
    if ($clash.Count -gt 0) {
        Write-Warn "$($clash.Count) existing skill(s) will be overwritten: $($clash -join ', ')"
        if (-not $DryRun) {
            $answer = Read-Host 'Continue? [y/N]'
            if ($answer -notmatch '^(y|yes)$') { Write-Host 'Aborted. Nothing was written.'; exit 0 }
        }
    }
}

if (-not $SkipValidate -and -not $DryRun) {
    Push-Location -LiteralPath $RepoRoot
    try {
        & node $ValidateJs
        $validateCode = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    if ($validateCode -ne 0) {
        Stop-Setup 'Repo self-check failed. Fix the repository before installing; a broken gate is worse than none.'
    }
    Write-Ok 'repo self-check passed'
}

# ---------------------------------------------------------------- 2. backup

$backupPath = $null
if (-not $DryRun) {
    Write-Step 'Back up current Claude configuration'
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backupPath = Join-Path $BackupRoot "eaw-$stamp"
    New-Item -ItemType Directory -Path $backupPath -Force | Out-Null

    $targets = @(
        @{ Name = 'settings.json';       Path = (Join-Path $ConfigDir 'settings.json') },
        @{ Name = 'settings.local.json'; Path = (Join-Path $ConfigDir 'settings.local.json') },
        @{ Name = 'CLAUDE.md';           Path = (Join-Path $ConfigDir 'CLAUDE.md') },
        @{ Name = 'skills';              Path = (Join-Path $ConfigDir 'skills') },
        @{ Name = 'manifest.json';       Path = (Join-Path $Base '.agent-workflow-manifest.json') }
    )
    if ($Scope -eq 'project') {
        $targets += @{ Name = 'repo-CLAUDE.md'; Path = (Join-Path $Base 'CLAUDE.md') }
    }

    $mapEntries = @()
    $saved = 0
    foreach ($t in $targets) {
        if (Test-Path -LiteralPath $t.Path) {
            Copy-Item -LiteralPath $t.Path -Destination (Join-Path $backupPath $t.Name) -Recurse -Force
            $mapEntries += [pscustomobject]@{ name = $t.Name; dest = $t.Path }
            $saved++
        }
    }
    # restore-map.json records the real destination of each saved item so -Restore
    # does not have to guess whether a file belongs to ~/.claude or the repo root
    [pscustomobject]@{ takenAt = (Get-Date).ToString('o'); scope = $Scope; entries = $mapEntries } |
        ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $backupPath 'restore-map.json') -Encoding UTF8

    if ($saved -eq 0) { Write-Note 'nothing to back up (fresh profile)' }
    else { Write-Ok "$saved item(s) backed up to $backupPath" }
}

# ---------------------------------------------------------------- 3. install

Write-Step 'Install'
$installArgs = @($InstallJs, '--platform', 'claude')
if ($Scope -eq 'project') { $installArgs += @('--project', $Base) } else { $installArgs += @('--target', 'user') }
if (-not $NoPrune) { $installArgs += '--prune' }
if ($DryRun) { $installArgs += '--dry-run' }

Push-Location -LiteralPath $RepoRoot
try {
    & node @installArgs
    $installCode = $LASTEXITCODE
} finally {
    Pop-Location
}

if ($installCode -ne 0) {
    Write-Host ''
    Write-Host "  install.js exited with $installCode" -ForegroundColor Red
    if ($backupPath) {
        Write-Host "  rollback: .\scripts\apply-claude-code.ps1 -Restore   (backup: $backupPath)"
    }
    exit $installCode
}

if ($DryRun) {
    Write-Step 'Dry run finished'
    Write-Note 'No files were written. Re-run without -DryRun to apply.'
    exit 0
}

# ---------------------------------------------------------------- 4. probe the shim

Write-Step 'Probe the installed shim (PreToolUse payloads)'

$shim = Join-Path $ConfigDir 'hooks\guard.js'
$coreDir = Join-Path $ConfigDir 'core'
$probeFailures = 0

if (-not (Test-Path -LiteralPath $shim)) {
    Write-Warn "shim not found: $shim"
    $probeFailures++
} elseif (-not (Test-Path -LiteralPath (Join-Path $coreDir 'guard\evaluate.js'))) {
    Write-Warn "engine not found under $coreDir"
    $probeFailures++
} else {
    # deny: must block and exit 2 (exit 2 + stderr outranks settings allow rules)
    $denyPayload = '{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"rm -rf /"}}'
    $denyPayload | & node $shim 2>$null | Out-Null
    if ($LASTEXITCODE -eq 2) { Write-Ok "blocks 'rm -rf /' (exit 2)" }
    else { Write-Warn "did NOT block 'rm -rf /' (exit $LASTEXITCODE)"; $probeFailures++ }

    # ask: Claude Code honours ask natively, shim emits permissionDecision
    $askPayload = '{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"git reset --hard HEAD~1"}}'
    $askOut = $askPayload | & node $shim 2>$null
    if ($LASTEXITCODE -eq 0 -and $askOut -match '"permissionDecision":"ask"') {
        Write-Ok "asks on 'git reset --hard' (permissionDecision=ask)"
    } else {
        Write-Warn "unexpected result for 'git reset --hard': exit $LASTEXITCODE, out: $askOut"
        $probeFailures++
    }

    # allow: must stay silent so the platform's own approval prompt still fires
    $allowPayload = '{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"make -j8"}}'
    $allowOut = $allowPayload | & node $shim 2>$null
    if ($LASTEXITCODE -ne 0) { Write-Warn "non-zero exit for an allowed command: $LASTEXITCODE"; $probeFailures++ }
    elseif ("$allowOut".Trim()) { Write-Warn "emitted output for an allowed command (would auto-approve): $allowOut"; $probeFailures++ }
    else { Write-Ok "stays silent on 'make -j8' (platform approval flow preserved)" }

    # credential read: Read tool on .env must be denied by the hook too
    $readPayload = '{"hook_event_name":"PreToolUse","tool_name":"Read","tool_input":{"file_path":".env"}}'
    $readOut = $readPayload | & node $shim 2>$null
    if ($LASTEXITCODE -eq 2 -and $readOut -match '"permissionDecision":"deny"') { Write-Ok 'denies Read on .env' }
    else { Write-Warn "did not deny Read on .env (exit $LASTEXITCODE)"; $probeFailures++ }
}

# ---------------------------------------------------------------- 5. verify layout

Write-Step 'Verify installed layout'

if (-not (Test-Path -LiteralPath $ContractPath)) {
    Write-Warn "contract file not found: $ContractPath"
    $probeFailures++
} else {
    $contractText = Get-Content -LiteralPath $ContractPath -Raw -Encoding UTF8
    if ($contractText -match 'managed:engineering-agent-workflow:start') {
        Write-Ok "$ContractPath contains the managed contract block"
    } else {
        Write-Warn "$ContractPath has no managed contract block"
        $probeFailures++
    }
}

# project installs rely on CLAUDE.md importing the contract; without it Claude Code
# reads only CLAUDE.md and silently never sees the contract
if ($Scope -eq 'project') {
    if (-not (Test-Path -LiteralPath $ImportPath)) {
        Write-Warn "missing $ImportPath - Claude Code will not load AGENTS.md"
        $probeFailures++
    } else {
        $importText = (Get-Content -LiteralPath $ImportPath -Raw -Encoding UTF8).TrimStart()
        if ($importText -match '^@AGENTS\.md') { Write-Ok 'CLAUDE.md starts with @AGENTS.md import' }
        else { Write-Warn 'CLAUDE.md does not import AGENTS.md'; $probeFailures++ }
    }
}

$skillsDir = Join-Path $ConfigDir 'skills'
if (Test-Path -LiteralPath $skillsDir) {
    $skillCount = @(Get-ChildItem -LiteralPath $skillsDir -Directory -ErrorAction SilentlyContinue |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'SKILL.md') }).Count
    $sourceCount = @(Get-ChildItem -LiteralPath (Join-Path $RepoRoot 'skills') -Directory |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'SKILL.md') }).Count
    if ($skillCount -eq $sourceCount) { Write-Ok "$skillCount skills installed (matches source)" }
    else { Write-Warn "skill count mismatch: installed $skillCount, source $sourceCount"; $probeFailures++ }
} else {
    Write-Warn "skills directory not found: $skillsDir"
    $probeFailures++
}

$settingsPath = Join-Path $ConfigDir 'settings.json'
if (Test-Path -LiteralPath $settingsPath) {
    try {
        $settings = Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8 | ConvertFrom-Json
        $denyList = @(Get-JsonProp (Get-JsonProp $settings 'permissions') 'deny' | Where-Object { $_ })
        if ($denyList.Count -gt 0) { Write-Ok "settings.json: $($denyList.Count) permission deny rules rendered from policy" }
        else { Write-Warn 'settings.json has no permissions.deny rules'; $probeFailures++ }

        $hooksObj = Get-JsonProp $settings 'hooks'
        $hookEvents = if ($hooksObj) { @($hooksObj.PSObject.Properties.Name) } else { @() }
        if ($hookEvents -contains 'PreToolUse') { Write-Ok "settings.json: hooks for $($hookEvents -join ', ')" }
        else { Write-Warn 'settings.json has no PreToolUse hook'; $probeFailures++ }
    } catch {
        Write-Warn "settings.json is not valid JSON: $($_.Exception.Message)"
        $probeFailures++
    }
} else {
    Write-Warn "settings.json not found: $settingsPath"
    $probeFailures++
}

# ---------------------------------------------------------------- 6. doctor

if (-not $SkipDoctor) {
    Write-Step 'Machine audit (validate.js --doctor)'
    Write-Note 'sections about Cursor / DSH will warn on a Claude-only machine; that is expected.'
    Push-Location -LiteralPath $RepoRoot
    try {
        & node $ValidateJs --doctor
        $doctorCode = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    if ($doctorCode -ne 0) { Write-Warn 'doctor reported failures - review the output above' }
}

# ---------------------------------------------------------------- summary

Write-Step 'Summary'
if ($probeFailures -gt 0) {
    Write-Host "  $probeFailures probe(s) failed." -ForegroundColor Red
} else {
    Write-Ok 'all probes passed'
}
Write-Host ''
Write-Host '  Installed to   : ' -NoNewline; Write-Host $ConfigDir
Write-Host '  Contract       : ' -NoNewline; Write-Host $ContractPath
Write-Host '  Skills         : ' -NoNewline; Write-Host $skillsDir
Write-Host '  Backup         : ' -NoNewline; Write-Host $(if ($backupPath) { $backupPath } else { '(none)' })
Write-Host ''
Write-Host '  Next:'
Write-Host '    1. Restart Claude Code so settings.json and skills are reloaded.'
Write-Host '    2. Review the rendered permissions.deny in settings.json; your own keys were kept.'
Write-Host '    3. Rollback at any time: .\scripts\apply-claude-code.ps1 -Restore'
Write-Host ''

if ($probeFailures -gt 0) { exit 1 }
exit 0
