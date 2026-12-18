#!/usr/bin/env node
'use strict';

/** 隐藏检查入口：找一个可用的 Python 3 运行 check_paging.py。没有 Python 时退出 77（跳过）。 */

const { spawnSync } = require('child_process');
const path = require('path');

const python = ['python3', 'python', 'py'].find((p) => {
  const r = spawnSync(p, ['-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)'], { stdio: 'ignore' });
  return r.status === 0;
});
if (!python) { console.log('跳过: 未找到 Python 3.8+'); process.exit(77); }

const r = spawnSync(python, [path.join(__dirname, 'check_paging.py')], { stdio: 'inherit', timeout: 300000 });
process.exit(r.status === 0 ? 0 : 1);
