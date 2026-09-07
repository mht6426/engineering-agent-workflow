#!/usr/bin/env node
'use strict';

/**
 * sessionStart：只注入两行提醒 + 门禁自检结果。
 *
 * 不倾倒文档树——契约在 AGENTS.md，流程在 Skills，两者都由平台自己按需加载。
 * 自检失败时明确写进上下文，避免"门禁挂了但没人知道"。
 */

const path = require('path');
const fs = require('fs');

function guardStatus() {
  const candidates = [
    process.env.AGENT_GUARD_ROOT && path.join(process.env.AGENT_GUARD_ROOT, 'guard', 'evaluate.js'),
    path.join(__dirname, '..', 'core', 'guard', 'evaluate.js'),
    path.join(__dirname, '..', '..', '..', 'core', 'guard', 'evaluate.js'),
  ].filter(Boolean);

  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) return '安全门禁未就绪：未找到 core/guard/evaluate.js，请重新运行 scripts/install.js。';

  try {
    const engine = require(found);
    // 用一条必拒命令验证引擎真的在工作，而不是只检查文件存在
    const probe = engine.evaluateShell('rm -rf /');
    if (probe.decision !== 'deny') return '安全门禁异常：策略未生效（自检未拒绝高危命令）。';
    return null;
  } catch (err) {
    return `安全门禁加载失败：${err.message}`;
  }
}

const lines = [
  '工程模式（C/C++/Python）：证据优先，最小 diff，未验证不要声称已完成。',
  '简单问题直接回答；按需加载 Skill，不要预读文档树。',
];

const problem = guardStatus();
if (problem) lines.push(`⚠ ${problem}`);

process.stdout.write(JSON.stringify({ additional_context: lines.join(' ') }));
