#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

const required = [
  'AGENTS.md',
  'CLAUDE.md',
  'adapters/README.md',
  'adapters/cursor.md',
  'adapters/claude-code.md',
  'adapters/agents-md.md',
  'os/router.md',
  'os/kernel.md',
  'os/tool-scheduler.md',
  'os/skill-map.json',
  'os/domain-packs/linux-c-dev.md',
  'os/domain-packs/python-dev.md',
  'os/domain-packs/debugging-flow.md',
  'rules/ai-os-engineering.mdc',
  'rules/linux-cpp-python-engineer.mdc',
  'agents/cpp-linux-dev.md',
  'agents/python-expert.md',
  'agents/linux-c-resume-coach.md',
  'skills/skills-profile.json',
  'skills/debug/bug-investigator/SKILL.md',
  'skills/review/code-reviewer/SKILL.md',
  'workflows/user-hooks/hooks.json',
  'workflows/user-hooks/hooks/inject-os-context.js',
  'workflows/code-review.md',
  'context/README.md',
  'verification/README.md',
  'scripts/restore.ps1',
  'scripts/restore.sh',
  'scripts/install-portable.js',
  'mcp/mcp.json',
  'docs/migration/v2-to-v3.md',
];

let ok = true;
for (const rel of required) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) {
    console.error('MISSING:', rel);
    ok = false;
  }
}

const gone = [
  'context/bug-context.md',
  'verification/bug-fix-verification.md',
];
for (const rel of gone) {
  if (fs.existsSync(path.join(root, rel))) {
    console.error('STALE (should be merged into skills):', rel);
    ok = false;
  }
}

try {
  const map = JSON.parse(fs.readFileSync(path.join(root, 'os/skill-map.json'), 'utf8'));
  const blob = JSON.stringify(map);
  if (blob.includes('花小花') || blob.includes('花小草')) {
    console.error('INVALID: skill-map.json still uses 花小花/花小草');
    ok = false;
  }
  if (!map.taskTypes || !map.taskTypes.CODE_REVIEW || !map.taskTypes.BUG_ANALYSIS) {
    console.error('INVALID: os/skill-map.json structure');
    ok = false;
  }
  const cpp = map.cursorSubagents && map.cursorSubagents.cpp;
  if (cpp !== 'C/C++ Linux 系统开发专家') {
    console.error('INVALID: cursorSubagents.cpp name mismatch');
    ok = false;
  }
} catch (e) {
  console.error('INVALID: os/skill-map.json', e.message);
  ok = false;
}

try {
  const mcp = JSON.parse(fs.readFileSync(path.join(root, 'mcp/mcp.json'), 'utf8'));
  const raw = JSON.stringify(mcp);
  if (raw.includes('server-filesystem') || raw.includes('filesystem')) {
    console.error('INVALID: mcp.json should not include filesystem MCP');
    ok = false;
  }
  if (raw.includes('@modelcontextprotocol/server-github')) {
    console.error('INVALID: mcp.json still uses deprecated GitHub MCP package');
    ok = false;
  }
} catch (e) {
  console.error('INVALID: mcp/mcp.json', e.message);
  ok = false;
}

const rule = fs.readFileSync(path.join(root, 'rules/ai-os-engineering.mdc'), 'utf8');
if (/Pipeline \(mandatory/.test(rule) || /\[OS\] header \(required\)/.test(rule)) {
  console.error('INVALID: alwaysApply rule still mandates V2 pipeline / [OS] header');
  ok = false;
}

const inject = fs.readFileSync(
  path.join(root, 'workflows/user-hooks/hooks/inject-os-context.js'),
  'utf8'
);
if (inject.includes('router.md')) {
  console.error('INVALID: sessionStart still dumps router.md');
  ok = false;
}

if (ok) {
  console.log('validate-config: OK (' + required.length + ' checks, V3)');
  process.exit(0);
} else {
  process.exit(1);
}
