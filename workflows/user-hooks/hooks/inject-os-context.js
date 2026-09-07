#!/usr/bin/env node
'use strict';
// User-level sessionStart: keep this tiny. Project AGENTS.md is injected by project hooks.
process.stdout.write(JSON.stringify({
  additional_context: [
    'Engineering mode for C/C++/Python: evidence first, minimal diff, verify before claiming done.',
    'Simple questions: answer directly. Do not require [OS] headers or 8-section reports.',
    'Load Skills on demand. Hard safety is enforced by hooks.',
  ].join(' '),
}));
