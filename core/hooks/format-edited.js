#!/usr/bin/env node
'use strict';

/**
 * 编辑后格式化。平台无关：Cursor 的 afterFileEdit 与 Claude Code 的 PostToolUse 输入形状不同，
 * 这里同时兼容两者。
 *
 * 用 Node 而非 bash：宿主可能是 Windows。
 * 工具缺失时静默跳过——格式化是便利功能，不是门禁。
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// 每种扩展名按优先级尝试；第一个成功的胜出
const FORMATTERS = {
  '.c': [['clang-format', ['-i']]],
  '.h': [['clang-format', ['-i']]],
  '.cc': [['clang-format', ['-i']]],
  '.cpp': [['clang-format', ['-i']]],
  '.cxx': [['clang-format', ['-i']]],
  '.hpp': [['clang-format', ['-i']]],
  '.hxx': [['clang-format', ['-i']]],
  '.py': [['ruff', ['format']], ['black', ['-q']]],
};

const readStdin = () =>
  new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { data += c; });
    process.stdin.on('end', () => resolve(data.replace(/^\uFEFF/, '')));
  });

function extractPath(input) {
  const nested = input.tool_input || input.toolInput || {};
  return input.file_path || input.filePath || nested.file_path || nested.filePath || nested.path || '';
}

readStdin()
  .then((raw) => {
    let input = {};
    try {
      input = require('../guard/evaluate.js').parseHookInput(raw);
    } catch {
      return;
    }
    if (input.__salvaged) {
      const paths = input.__salvaged.file_path || [];
      if (paths.length !== 1) return;
      input = { file_path: paths[0] };
    }

    const filePath = extractPath(input);
    if (!filePath || !fs.existsSync(filePath)) return;

    const candidates = FORMATTERS[path.extname(filePath).toLowerCase()];
    if (!candidates) return;

    for (const [cmd, args] of candidates) {
      const r = spawnSync(cmd, [...args, filePath], {
        stdio: 'ignore',
        shell: process.platform === 'win32',
      });
      if (r.status === 0) return;
    }
  })
  .finally(() => process.stdout.write('{}'));
