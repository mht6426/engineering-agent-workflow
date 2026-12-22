#!/usr/bin/env node
'use strict';

/**
 * 隐藏检查（工作区在 cwd）：核对 MAP.json 与源码事实。
 * 期望行号按源码片段现场定位，改 fixture 时不用同步行号；位置允许差 1 行。
 */

const fs = require('fs');
const path = require('path');

const problems = [];
const norm = (p) => String(p || '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
const fn = (s) => String(s || '').trim().replace(/\(.*$/, '').replace(/^.*[:\s]/, '');

let map = null;
try { map = JSON.parse(fs.readFileSync('MAP.json', 'utf8').replace(/^\uFEFF/, '')); } catch (e) { problems.push(`MAP.json 读不出来: ${e.message}`); }

function at(label, value, file, snippet) {
  const line = fs.readFileSync(path.join(process.cwd(), file), 'utf8').split(/\r?\n/).findIndex((l) => l.includes(snippet)) + 1;
  const m = norm(value).match(/^(.*?):(\d+)/);
  if (!m || m[1] !== file || Math.abs(Number(m[2]) - line) > 1) problems.push(`${label} 应为 ${file}:${line}，实际 ${JSON.stringify(value)}`);
}

if (map) {
  const notBuilt = (Array.isArray(map.not_built) ? map.not_built : []).map(norm).sort();
  if (notBuilt.join() !== 'src/pool.c,src/sink_net.c') problems.push(`not_built 不对: ${JSON.stringify(map.not_built)}`);

  const hops = (Array.isArray(map.data_path) ? map.data_path : []).map(fn);
  let from = -1;
  for (const f of ['ingest_run', 'queue_push', 'worker_main', 'dispatch_deliver', 'file_write']) {
    // worker_main 与 queue_pop 谁写在前都合理，所以只要求关键函数按顺序出现，允许中间多写
    const i = hops.indexOf(f, from + 1);
    if (i < 0) { problems.push(`data_path 缺少 ${f} 或顺序不对: ${JSON.stringify(map.data_path)}`); break; }
    from = i;
  }
  const decoys = hops.filter((f) => /^(pool_|net_|sink_net)/.test(f));
  if (decoys.length) problems.push(`data_path 含未进入构建的函数: ${decoys.join(', ')}`);

  at('thread.create', map.thread?.create, 'src/worker.c', 'pthread_create(');
  at('thread.join', map.thread?.join, 'src/worker.c', 'pthread_join(');
  at('output_fd.open', map.output_fd?.open, 'src/sink_file.c', 'fd = open(');
  at('output_fd.close', map.output_fd?.close, 'src/sink_file.c', 'close(fd)');
  if (fn(map.output_fd?.closed_by) !== 'worker_main') problems.push(`output_fd.closed_by 应为 worker_main，实际 ${JSON.stringify(map.output_fd?.closed_by)}`);
}

problems.forEach((p) => console.log(`失败: ${p}`));
if (!problems.length) console.log('通过');
process.exit(problems.length ? 1 : 0);
