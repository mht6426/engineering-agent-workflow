#!/usr/bin/env node
'use strict';

/** 隐藏检查入口：找一个可用的 Python 3 运行 check_perf.py。原实现会跑很久，所以设超时。没有 Python 时退出 77。 */

const { spawnSync } = require('child_process');
const path = require('path');

const python = ['python3', 'python', 'py'].find((p) => {
  const r = spawnSync(p, ['-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)'], { stdio: 'ignore' });
  return r.status === 0;
});
if (!python) { console.log('跳过: 未找到 Python 3.8+'); process.exit(77); }

// 正确实现亚秒级完成；原实现要几分钟。20 秒足以区分，也不拖慢 CI 自检
const r = spawnSync(python, [path.join(__dirname, 'check_perf.py')], { stdio: 'inherit', timeout: 20000 });
if (r.error) { console.log('FAIL: 20 秒内没有跑完——瓶颈没有消除'); process.exit(1); }
process.exit(r.status === 0 ? 0 : 1);
