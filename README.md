# cursor-config

Personal Cursor IDE backup: **AI Engineering OS** + Rules + Skills + Hooks + MCP templates.

Designed for **Linux C/C++/Python** development with engineering-execution mode (not chat mode).

## Architecture

```
User Input
  -> Rules (ai-os-engineering + linux-cpp-python-engineer)
  -> OS Layer (.cursor/os/)
       Router -> Kernel -> Tool Scheduler -> Domain Pack -> Skills
  -> Hooks (security + format + validation)
```

## Directory Layout

```
cursor-config/
├── os/                    # AI Engineering OS (core)
│   ├── router.md          # Task classification & strategy
│   ├── kernel.md          # Code First, 3-phase analysis
│   ├── tool-scheduler.md  # Tool priority & validation gate
│   ├── skill-map.json     # Task -> Skill/Pack mapping
│   └── domain-packs/      # linux-c-dev, python-dev, debugging-flow
├── rules/                 # Cursor Rules (.mdc, alwaysApply)
├── skills/                # 14 Agent Skills + skills-profile.json
├── workflows/             # User hooks + project hooks template
├── mcp/                   # MCP server templates
├── scripts/               # restore / install / validate
└── knowledge/             # Reserved
```

## Quick Start

### 1. Clone & restore (Windows)

```powershell
git clone https://github.com/YOUR_USER/cursor-config.git
cd cursor-config
.\scripts\restore.ps1
```

### 2. Linux / macOS

```bash
git clone https://github.com/YOUR_USER/cursor-config.git
cd cursor-config
chmod +x scripts/restore.sh scripts/install-project-hooks.sh
./scripts/restore.sh
```

### 3. Validate

```bash
node scripts/validate-config.js
```

### 4. Project hooks (SSH Remote Linux repo)

```bash
bash /path/to/cursor-config/scripts/install-project-hooks.sh /path/to/your/project
```

Edit `AGENTS.md` and `.cursor/project-context.md` with build/test commands.

## OS Layer Summary

| Component | File | Role |
|-----------|------|------|
| Task Router | os/router.md | BUG/ARCH/REFACTOR/PERF/FEATURE/REVIEW classification |
| Execution Kernel | os/kernel.md | Evidence-based analysis, output contract |
| Tool Scheduler | os/tool-scheduler.md | Read/Grep first, build/test gate |
| Domain Packs | os/domain-packs/*.md | C, Python, Debug workflows |
| Skill Map | os/skill-map.json | Auto-load skills by task type |

## Rules (two-layer)

| Rule | Purpose |
|------|---------|
| ai-os-engineering.mdc | **How** to execute (pipeline, [OS] header) |
| linux-cpp-python-engineer.mdc | **What** to output (language, review, sections) |

## Hooks

**User-level** (`~/.cursor/`, via restore.ps1):

| Hook | Event | Purpose |
|------|-------|---------|
| inject-os-context.js | sessionStart | Inject OS summary each session |
| guard-shell.js | beforeShellExecution | Block dangerous commands |
| scan-secrets.js | beforeSubmitPrompt | Detect secrets in prompts |
| guard-mcp.js | beforeMCPExecution | Confirm GitHub write ops |

**Project-level** (`.cursor/` in each repo):

| Hook | Event | Purpose |
|------|-------|---------|
| inject-context.sh | sessionStart | AGENTS.md + project context |
| format-edited.sh | afterFileEdit | clang-format / ruff |
| stop prompt | stop | OS validation gate reminder |

## MCP Setup

See [mcp/README.md](mcp/README.md). Requires Node.js and `GITHUB_PERSONAL_ACCESS_TOKEN`.

## Security

- No tokens or secrets in repo
- Use private GitHub repo
- Local overrides: `mcp/mcp.local.json` (gitignored)

## Upload to GitHub

```bash
cd cursor-config
git add .
git status
git commit -m "feat: AI Engineering OS for Linux C/C++/Python development"
git push origin main
```
