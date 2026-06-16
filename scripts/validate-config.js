#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

const required = [
  'os/router.md',
  'os/kernel.md',
  'os/tool-scheduler.md',
  'os/skill-map.json',
  'os/domain-packs/linux-c-dev.md',
  'os/domain-packs/python-dev.md',
  'os/domain-packs/debugging-flow.md',
  'rules/ai-os-engineering.mdc',
  'rules/linux-cpp-python-engineer.mdc',
  'skills/skills-profile.json',
  'workflows/user-hooks/hooks.json',
  'workflows/user-hooks/hooks/inject-os-context.js',
  'scripts/restore.ps1',
  'scripts/restore.sh',
];

let ok = true;
for (const rel of required) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) {
    console.error('MISSING:', rel);
    ok = false;
  }
}

try {
  const map = JSON.parse(fs.readFileSync(path.join(root, 'os/skill-map.json'), 'utf8'));
  if (!map.taskTypes || !map.taskTypes.BUG_ANALYSIS) {
    console.error('INVALID: os/skill-map.json structure');
    ok = false;
  }
} catch (e) {
  console.error('INVALID: os/skill-map.json', e.message);
  ok = false;
}

if (ok) {
  console.log('validate-config: OK (' + required.length + ' checks)');
  process.exit(0);
} else {
  process.exit(1);
}
