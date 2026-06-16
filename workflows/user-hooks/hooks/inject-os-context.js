#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const home = process.env.USERPROFILE || process.env.HOME || '';
const osDir = path.join(home, '.cursor', 'os');
const parts = [];
for (const name of ['README.md', 'router.md']) {
  const file = path.join(osDir, name);
  if (fs.existsSync(file)) parts.push(fs.readFileSync(file, 'utf8').slice(0, 1200));
}
if (!parts.length) { process.stdout.write('{}'); process.exit(0); }
const context = '## AI Engineering OS (session)\n\n' + parts.join('\n\n---\n\n');
process.stdout.write(JSON.stringify({ additional_context: context.slice(0, 2800) }));
