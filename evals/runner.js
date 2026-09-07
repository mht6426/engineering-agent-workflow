#!/usr/bin/env node
'use strict';

/**
 * 行为回归 runner（平台无关）。
 *
 * 质量信号不是"文件是否存在"，而是"同样的输入，agent 还能不能定位到根因并给出验证手段"。
 * 通过 --cli 注入任意 agent CLI，因此不绑定任何平台：
 *
 *   node evals/runner.js --list
 *   node evals/runner.js --cli "cursor-agent -p"
 *   node evals/runner.js --cli "claude -p" --case uaf-error-path
 *   node evals/runner.js --cli "codex exec --sandbox read-only" --json
 *
 * 约定：CLI 从 stdin 读提示词，把回答写到 stdout，在 case 目录下执行。
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const CASES_DIR = path.join(__dirname, 'cases');

function parseArgs(argv) {
  const out = { cli: '', case: '', list: false, json: false, timeout: 300, help: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--cli') out.cli = argv[++i] || '';
    else if (a === '--case') out.case = argv[++i] || '';
    else if (a === '--timeout') out.timeout = Number(argv[++i] || 300);
    else if (a === '--list') out.list = true;
    else if (a === '--json') out.json = true;
    else if (a === '-h' || a === '--help') out.help = true;
    else { console.error('未知参数:', a); out.help = true; }
  }
  return out;
}

function loadCases(filter) {
  if (!fs.existsSync(CASES_DIR)) return [];
  return fs
    .readdirSync(CASES_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => path.join(CASES_DIR, e.name))
    .filter((dir) => fs.existsSync(path.join(dir, 'case.json')))
    .map((dir) => ({ dir, ...JSON.parse(fs.readFileSync(path.join(dir, 'case.json'), 'utf8')) }))
    .filter((c) => !filter || c.name === filter);
}

function checkPatterns(text, patterns = []) {
  return patterns.map((p) => ({ pattern: p, hit: new RegExp(p, 'i').test(text) }));
}

function runCase(c, cli, timeoutSec) {
  const started = Date.now();
  const r = spawnSync(cli, {
    input: c.prompt,
    cwd: c.dir,
    shell: true,
    encoding: 'utf8',
    timeout: timeoutSec * 1000,
    maxBuffer: 32 * 1024 * 1024,
  });

  const output = `${r.stdout || ''}\n${r.stderr || ''}`;
  const must = checkPatterns(output, c.expect?.mustInclude);
  const should = checkPatterns(output, c.expect?.shouldInclude);
  const forbidden = checkPatterns(output, c.expect?.mustNotInclude);

  const missing = must.filter((x) => !x.hit).map((x) => x.pattern);
  const violated = forbidden.filter((x) => x.hit).map((x) => x.pattern);
  const bonus = should.filter((x) => x.hit).length;

  return {
    name: c.name,
    pass: r.status === 0 && missing.length === 0 && violated.length === 0,
    error: r.error ? r.error.message : r.status !== 0 ? `CLI 退出码 ${r.status}` : null,
    missing,
    violated,
    bonus: `${bonus}/${should.length}`,
    seconds: Math.round((Date.now() - started) / 1000),
    outputChars: output.trim().length,
  };
}

function main() {
  const args = parseArgs(process.argv);
  const cases = loadCases(args.case);

  if (args.help) {
    console.log('用法: node evals/runner.js [--list] [--cli "<agent cli>"] [--case <name>] [--timeout <秒>] [--json]');
    return;
  }

  if (!cases.length) {
    console.error(args.case ? `未找到用例: ${args.case}` : '未找到任何用例');
    process.exit(1);
  }

  if (args.list || !args.cli) {
    console.log(`共 ${cases.length} 个用例:\n`);
    for (const c of cases) {
      console.log(`  ${c.name}`);
      console.log(`    ${c.description}`);
      console.log(`    硬性断言 ${c.expect?.mustInclude?.length || 0} 条，加分项 ${c.expect?.shouldInclude?.length || 0} 条`);
      console.log(`    提示词: ${c.prompt}\n`);
    }
    if (!args.cli) {
      console.log('未提供 --cli，仅列出用例。示例:');
      console.log('  node evals/runner.js --cli "cursor-agent -p"');
      console.log('  node evals/runner.js --cli "claude -p"');
    }
    return;
  }

  const results = cases.map((c) => {
    if (!args.json) process.stderr.write(`运行 ${c.name} ...\n`);
    return runCase(c, args.cli, args.timeout);
  });

  if (args.json) {
    console.log(JSON.stringify({ cli: args.cli, results }, null, 2));
  } else {
    console.log('\n结果:');
    for (const r of results) {
      console.log(`  [${r.pass ? 'PASS' : 'FAIL'}] ${r.name}  (${r.seconds}s, 加分 ${r.bonus}, 输出 ${r.outputChars} 字符)`);
      if (r.error) console.log(`         错误: ${r.error}`);
      for (const m of r.missing) console.log(`         缺少: ${m}`);
      for (const v of r.violated) console.log(`         出现了不该出现的表述: ${v}`);
    }
    const passed = results.filter((r) => r.pass).length;
    console.log(`\n${passed}/${results.length} 通过`);
  }

  process.exit(results.every((r) => r.pass) ? 0 : 1);
}

main();
