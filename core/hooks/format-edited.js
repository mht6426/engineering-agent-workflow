#!/usr/bin/env node
'use strict';

/**
 * 编辑后格式化。平台无关：Cursor 的 afterFileEdit 与 Claude Code 的 PostToolUse 输入形状不同，
 * 这里同时兼容两者。
 *
 * 只在仓库声明了格式化配置时才动手：格式化器作用于整个文件，没有配置时 clang-format 会退回 LLVM 风格、
 * ruff / black 用默认风格，改一行就可能重排整个文件，违背"最小 diff"。
 *
 * 用 Node 而非 bash：宿主可能是 Windows。不经 shell 启动格式化器，路径里的空格或 & 不会被解释。
 * 工具或配置缺失时静默跳过——格式化是便利功能，不是门禁。
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const C_FAMILY = new Set(['.c', '.h', '.cc', '.cpp', '.cxx', '.hpp', '.hxx']);

/** 从文件所在目录向上找配置，到仓库根（含 .git）或文件系统根为止；返回第一个命中的格式化命令 */
function findFormatter(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!C_FAMILY.has(ext) && ext !== '.py') return null;

  for (let dir = path.dirname(path.resolve(filePath)); ; dir = path.dirname(dir)) {
    const has = (name) => fs.existsSync(path.join(dir, name));
    if (C_FAMILY.has(ext)) {
      if (has('.clang-format') || has('_clang-format')) return ['clang-format', ['-i', '--style=file']];
    } else {
      if (has('ruff.toml') || has('.ruff.toml')) return ['ruff', ['format']];
      if (has('pyproject.toml')) {
        const text = fs.readFileSync(path.join(dir, 'pyproject.toml'), 'utf8');
        if (/^\[tool\.ruff(\.format)?\]/m.test(text)) return ['ruff', ['format']];
        if (/^\[tool\.black\]/m.test(text)) return ['black', ['-q']];
      }
    }
    if (has('.git') || path.dirname(dir) === dir) return null;
  }
}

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

if (require.main === module) {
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

      const formatter = findFormatter(filePath);
      if (!formatter) return;
      const [cmd, args] = formatter;
      spawnSync(cmd, [...args, filePath], { stdio: 'ignore', windowsHide: true });
    })
    .finally(() => process.stdout.write('{}'));
}

module.exports = { findFormatter };
