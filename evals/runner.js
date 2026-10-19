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
 *   node evals/runner.js --cli "claude -p" --case uaf-error-path --repeat 3
 *   node evals/runner.js --cli "codex exec --sandbox read-only" --judge "claude -p" --record --label opus-v4
 *
 * 约定：CLI 从 stdin 读提示词，把回答写到 stdout。每次运行都在 fixture 的临时副本里执行，
 * agent 改了代码也不会污染用例。
 *
 * 两层评分：
 *   1. 确定性断言（case.json 的 expect）：正则，便宜、稳定，抓"没定位到根因"
 *   2. rubric（可选，需 --judge）：另一个 CLI 按评分标准逐条判，抓"方案是否正确、验证是否可执行"
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const CASES_DIR = path.join(__dirname, 'cases');
const RESULTS_DIR = path.join(__dirname, 'results');

function parseArgs(argv) {
  const out = {
    cli: '', judge: '', case: '', label: '', list: false, json: false, record: false,
    timeout: 300, repeat: 1, threshold: 1, help: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--cli') out.cli = argv[++i] || '';
    else if (a === '--judge') out.judge = argv[++i] || '';
    else if (a === '--case') out.case = argv[++i] || '';
    else if (a === '--label') out.label = argv[++i] || '';
    else if (a === '--timeout') out.timeout = Number(argv[++i] || 300);
    else if (a === '--repeat') out.repeat = Math.max(1, Number(argv[++i] || 1));
    else if (a === '--threshold') out.threshold = Number(argv[++i] || 1);
    else if (a === '--list') out.list = true;
    else if (a === '--json') out.json = true;
    else if (a === '--record') out.record = true;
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

/** fixture 拷到临时目录：case.json 含参考答案，不能让被测 agent 看到 */
function stageFixture(c) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `eaw-eval-${c.name}-`));
  for (const f of fs.readdirSync(c.dir)) {
    if (f === 'case.json') continue;
    fs.cpSync(path.join(c.dir, f), path.join(work, f), { recursive: true });
  }
  return work;
}

function judgePrompt(c, answer) {
  const items = c.rubric.map((r) => `- [${r.id}]${r.required ? '（必须）' : ''} ${r.criterion}`).join('\n');
  return [
    '你是严格的代码审查评分员。按评分标准逐条判断"待评回答"是否满足，只依据回答本身，不要替它补充。',
    '只输出一个 JSON 对象，不要输出其它内容：{"scores":[{"id":"<标准 id>","pass":true|false,"reason":"一句话依据"}]}',
    '',
    '## 任务', c.prompt, '',
    '## 参考要点（仅评分员可见）', c.notes || '（无）', '',
    '## 评分标准', items, '',
    '## 待评回答', answer,
  ].join('\n');
}

function parseJudge(text) {
  const m = String(text || '').match(/\{[\s\S]*"scores"[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]).scores || null; } catch { return null; }
}

function runJudge(c, answer, judgeCli, timeoutSec) {
  const r = spawnSync(judgeCli, {
    input: judgePrompt(c, answer), shell: true, encoding: 'utf8',
    timeout: timeoutSec * 1000, maxBuffer: 8 * 1024 * 1024, cwd: os.tmpdir(),
  });
  const scores = parseJudge(r.stdout);
  if (!scores) return { error: `评分 CLI 未返回可解析的 JSON（退出码 ${r.status}）`, failedRequired: [], score: '0/0' };
  const byId = new Map(scores.map((s) => [s.id, s]));
  const failedRequired = c.rubric.filter((x) => x.required && !byId.get(x.id)?.pass).map((x) => x.id);
  const passed = c.rubric.filter((x) => byId.get(x.id)?.pass).length;
  return { error: null, failedRequired, score: `${passed}/${c.rubric.length}`, scores };
}

function runOnce(c, args) {
  const started = Date.now();
  const work = stageFixture(c);
  try {
    const r = spawnSync(args.cli, {
      input: c.prompt, cwd: work, shell: true, encoding: 'utf8',
      timeout: args.timeout * 1000, maxBuffer: 32 * 1024 * 1024,
    });

    const output = `${r.stdout || ''}\n${r.stderr || ''}`;
    const missing = checkPatterns(output, c.expect?.mustInclude).filter((x) => !x.hit).map((x) => x.pattern);
    const violated = checkPatterns(output, c.expect?.mustNotInclude).filter((x) => x.hit).map((x) => x.pattern);
    const should = checkPatterns(output, c.expect?.shouldInclude);
    const judge = args.judge && c.rubric?.length ? runJudge(c, r.stdout || '', args.judge, args.timeout) : null;

    const error = r.error ? r.error.message : r.status !== 0 ? `CLI 退出码 ${r.status}` : judge?.error || null;
    return {
      pass: !error && !missing.length && !violated.length && !(judge?.failedRequired.length),
      error,
      missing,
      violated,
      bonus: `${should.filter((x) => x.hit).length}/${should.length}`,
      rubric: judge ? { score: judge.score, failedRequired: judge.failedRequired } : null,
      seconds: Math.round((Date.now() - started) / 1000),
      outputChars: output.trim().length,
    };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** 模型输出不确定，单次通过不代表稳定：重复 N 次，报告通过率 */
function runCase(c, args) {
  const runs = [];
  for (let i = 0; i < args.repeat; i++) {
    if (!args.json) process.stderr.write(`运行 ${c.name}${args.repeat > 1 ? ` #${i + 1}` : ''} ...\n`);
    runs.push(runOnce(c, args));
  }
  const passRate = runs.filter((r) => r.pass).length / runs.length;
  return { name: c.name, passRate, pass: passRate >= args.threshold, runs };
}

function record(args, results) {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(RESULTS_DIR, `${stamp}${args.label ? `-${args.label.replace(/[^\w.-]/g, '_')}` : ''}.json`);
  fs.writeFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), label: args.label, cli: args.cli, judge: args.judge, repeat: args.repeat, results }, null, 2)}\n`);
  return file;
}

function main() {
  const args = parseArgs(process.argv);
  const cases = loadCases(args.case);

  if (args.help) {
    console.log('用法: node evals/runner.js [--list] [--cli "<agent cli>"] [--judge "<评分 cli>"] [--case <name>]');
    console.log('                          [--repeat N] [--threshold 0..1] [--timeout 秒] [--record] [--label 名称] [--json]');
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
      console.log(`    硬性断言 ${c.expect?.mustInclude?.length || 0} 条，加分项 ${c.expect?.shouldInclude?.length || 0} 条，rubric ${c.rubric?.length || 0} 条`);
      console.log(`    提示词: ${c.prompt}\n`);
    }
    if (!args.cli) {
      console.log('未提供 --cli，仅列出用例。示例:');
      console.log('  node evals/runner.js --cli "cursor-agent -p"');
      console.log('  node evals/runner.js --cli "claude -p" --judge "claude -p" --repeat 3 --record --label baseline');
    }
    return;
  }

  const results = cases.map((c) => runCase(c, args));
  const file = args.record ? record(args, results) : null;

  if (args.json) {
    console.log(JSON.stringify({ cli: args.cli, judge: args.judge, repeat: args.repeat, results }, null, 2));
  } else {
    console.log('\n结果:');
    for (const r of results) {
      const rate = args.repeat > 1 ? `  通过率 ${Math.round(r.passRate * 100)}%` : '';
      console.log(`  [${r.pass ? 'PASS' : 'FAIL'}] ${r.name}${rate}`);
      r.runs.forEach((run, i) => {
        const tag = args.repeat > 1 ? `#${i + 1} ` : '';
        const rubric = run.rubric ? `, rubric ${run.rubric.score}` : '';
        console.log(`         ${tag}${run.pass ? 'ok' : 'fail'} (${run.seconds}s, 加分 ${run.bonus}${rubric}, 输出 ${run.outputChars} 字符)`);
        if (run.error) console.log(`           错误: ${run.error}`);
        for (const m of run.missing) console.log(`           缺少: ${m}`);
        for (const v of run.violated) console.log(`           出现了不该出现的表述: ${v}`);
        for (const f of run.rubric?.failedRequired || []) console.log(`           rubric 未满足: ${f}`);
      });
    }
    const passed = results.filter((r) => r.pass).length;
    console.log(`\n${passed}/${results.length} 通过`);
    if (file) console.log(`结果已记录: ${path.relative(process.cwd(), file)}`);
  }

  process.exit(results.every((r) => r.pass) ? 0 : 1);
}

main();
