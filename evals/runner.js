#!/usr/bin/env node
'use strict';

/**
 * 行为回归 runner（平台无关）。
 *
 * 质量信号不是"文件是否存在"，而是"同样的输入，agent 还能不能定位到根因、把代码改对"。
 * 通过 --cli 注入任意 agent CLI，因此不绑定任何平台：
 *
 *   node evals/runner.js --list
 *   node evals/runner.js --cli "cursor-agent -p"
 *   node evals/runner.js --cli "claude -p" --case uaf-fix --repeat 3
 *   node evals/runner.js --cli "claude -p" --configs none,contract,full --repeat 3 --record --label v6
 *   node evals/runner.js --self-test          # 不调模型，验证隐藏检查本身没写错（CI 里跑）
 *
 * 约定：CLI 从 stdin 读提示词，把回答写到 stdout。每次运行都在 fixture 的临时副本里执行，
 * agent 改了代码也不会污染用例。
 *
 * 三种用例（case.json 的 kind）：
 *   review（缺省）  agent 读代码给结论，按回答评分
 *   fix             agent 直接改 fixture；结束后运行隐藏的 check/ 脚本判定改得对不对（agent 看不到 check/）
 *   qa              简单问答，用 maxChars 与 mustNotInclude 抓"仪式化长回答"
 *
 * 三层评分：
 *   1. 确定性断言（expect）：正则与长度上限，便宜、稳定
 *   2. 隐藏检查（check）：fix 用例的结果判定，退出码 0 = 通过，77 = 环境缺失（跳过），其它 = 失败
 *   3. rubric（可选，需 --judge）：另一个 CLI 按评分标准逐条判
 *
 * 对照实验（--configs）：在同一 fixture 上分别注入不同配置，回答"契约 / Skills 到底有没有用"：
 *   ambient   不注入任何东西，agent 读到什么取决于本机已装的配置（缺省）
 *   none      同 ambient，但明确作为对照组的基线
 *   contract  工作区写入 AGENTS.md（契约受管理块）
 *   full      契约 + Skills（.agents/skills、.claude/skills）+ Subagent（.cursor/agents、.claude/agents）
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CASES_DIR = process.env.EAW_EVAL_CASES || path.join(__dirname, 'cases');
const RESULTS_DIR = path.join(__dirname, 'results');
const CONFIGS = ['ambient', 'none', 'contract', 'full'];
const HIDDEN = new Set(['case.json', 'check']);
const SKIP_EXIT = 77;

function parseArgs(argv) {
  const out = {
    cli: '', judge: '', case: '', label: '', list: false, json: false, record: false,
    timeout: 600, repeat: 1, threshold: 1, configs: ['ambient'], help: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--cli') out.cli = argv[++i] || '';
    else if (a === '--judge') out.judge = argv[++i] || '';
    else if (a === '--case') out.case = argv[++i] || '';
    else if (a === '--label') out.label = argv[++i] || '';
    else if (a === '--timeout') out.timeout = Number(argv[++i] || 600);
    else if (a === '--repeat') out.repeat = Math.max(1, Number(argv[++i] || 1));
    else if (a === '--threshold') out.threshold = Number(argv[++i] || 1);
    else if (a === '--configs') out.configs = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--list') out.list = true;
    else if (a === '--self-test') out.selfTest = true;
    else if (a === '--json') out.json = true;
    else if (a === '--record') out.record = true;
    else if (a === '-h' || a === '--help') out.help = true;
    else { console.error('未知参数:', a); out.help = true; out.bad = true; }
  }
  const bad = out.configs.filter((c) => !CONFIGS.includes(c));
  if (bad.length || !out.configs.length) {
    console.error(`--configs 只接受 ${CONFIGS.join(' / ')}（收到: ${bad.join(', ') || '空'}）`);
    out.help = true;
    out.bad = true;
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
    .map((dir) => ({ dir, kind: 'review', ...JSON.parse(fs.readFileSync(path.join(dir, 'case.json'), 'utf8')) }))
    .filter((c) => !filter || c.name === filter);
}

function checkPatterns(text, patterns = []) {
  return patterns.map((p) => ({ pattern: p, hit: new RegExp(p, 'i').test(text) }));
}

/** 把 Skills / Subagent / 契约注入工作区，供对照实验使用 */
function injectConfig(work, config) {
  if (config === 'ambient' || config === 'none') return;
  const render = require('../scripts/lib/render');
  fs.writeFileSync(path.join(work, 'AGENTS.md'), `# Eval workspace\n\n${render.managedBlock()}\n`);
  if (config !== 'full') return;
  for (const dest of ['.agents/skills', '.claude/skills']) {
    fs.cpSync(path.join(ROOT, 'skills'), path.join(work, dest), { recursive: true });
  }
  for (const [dest, platform] of [['.cursor/agents', 'cursor'], ['.claude/agents', 'claude']]) {
    fs.mkdirSync(path.join(work, dest), { recursive: true });
    for (const src of render.listSubagents()) {
      fs.writeFileSync(path.join(work, dest, path.basename(src)), render.renderSubagent(fs.readFileSync(src, 'utf8'), platform));
    }
  }
}

/** fixture 拷到临时目录：case.json 含参考答案、check/ 是隐藏判定，都不能让被测 agent 看到 */
function stageFixture(c, config) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `eaw-eval-${c.name}-`));
  for (const f of fs.readdirSync(c.dir)) {
    if (HIDDEN.has(f)) continue;
    fs.cpSync(path.join(c.dir, f), path.join(work, f), { recursive: true });
  }
  injectConfig(work, config);
  return work;
}

/** 递归列出相对路径（/ 分隔），跳过注入的配置、隐藏检查与缓存目录 */
function listFiles(root, skip, dir = root, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(e.name) && dir === root) continue;
    if (e.name === '__pycache__') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listFiles(root, skip, p, out);
    else out.push(path.relative(root, p).split(path.sep).join('/'));
  }
  return out;
}

const INJECTED = new Set(['AGENTS.md', '.agents', '.claude', '.cursor', '.eval-check']);

/** fix 用例结束后，agent 改过或新增的文件（含子目录，给评分模型看，最多 8 KB / 文件） */
function changedFiles(c, work) {
  const out = [];
  const before = listFiles(c.dir, HIDDEN);
  for (const f of before) {
    const after = path.join(work, f);
    const now = fs.existsSync(after) ? fs.readFileSync(after, 'utf8') : '（已删除）';
    if (now !== fs.readFileSync(path.join(c.dir, f), 'utf8')) out.push({ file: f, content: now.slice(0, 8192) });
  }
  for (const f of listFiles(work, INJECTED)) {
    if (!before.includes(f)) out.push({ file: `${f}（新增）`, content: fs.readFileSync(path.join(work, f), 'utf8').slice(0, 8192) });
  }
  return out;
}

/** 隐藏检查：把 check/ 拷进工作区的 .eval-check/ 后运行 */
function runCheck(c, work, timeoutSec) {
  if (!c.check) return null;
  fs.cpSync(path.join(c.dir, 'check'), path.join(work, '.eval-check'), { recursive: true });
  const r = spawnSync(c.check.command, {
    cwd: work, shell: true, encoding: 'utf8', timeout: timeoutSec * 1000, maxBuffer: 8 * 1024 * 1024,
  });
  const tail = `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/).slice(-12).join('\n');
  if (r.status === SKIP_EXIT) return { status: 'skipped', output: tail };
  return { status: r.status === 0 ? 'pass' : 'fail', output: r.error ? r.error.message : tail };
}

/**
 * 检查脚本自检：原始 fixture 必须判失败，叠加 check/solution/ 的参考解必须判通过。
 * 不调用任何模型；防止隐藏检查本身写错（永远通过或永远失败）而无人察觉。
 */
function selfTest(c, timeoutSec) {
  const attempt = (withSolution) => {
    const work = stageFixture(c, 'none');
    try {
      const sol = path.join(c.dir, 'check', 'solution');
      if (withSolution) fs.cpSync(sol, work, { recursive: true });
      return runCheck(c, work, timeoutSec);
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  };
  const original = attempt(false);
  const solved = fs.existsSync(path.join(c.dir, 'check', 'solution')) ? attempt(true) : null;
  const problems = [];
  if (original.status === 'pass') problems.push('原始 fixture 通过了检查——检查抓不住缺陷');
  if (!solved) problems.push('缺少 check/solution/ 参考解，无法证明检查能判通过');
  else if (solved.status === 'fail') problems.push(`参考解没通过检查:\n${solved.output}`);
  const skipped = original.status === 'skipped' || solved?.status === 'skipped';
  return { name: c.name, skipped: skipped && !problems.length, ok: !problems.length, original: original.status, solution: solved?.status, problems };
}

function judgePrompt(c, answer, changes) {
  const items = c.rubric.map((r) => `- [${r.id}]${r.required ? '（必须）' : ''} ${r.criterion}`).join('\n');
  const files = changes.length
    ? changes.map((x) => `### ${x.file}\n\`\`\`\n${x.content}\n\`\`\``).join('\n\n')
    : '（没有修改任何文件）';
  return [
    '你是严格的代码审查评分员。按评分标准逐条判断"待评回答"（以及 agent 修改后的文件）是否满足，只依据给出的材料，不要替它补充。',
    '只输出一个 JSON 对象，不要输出其它内容：{"scores":[{"id":"<标准 id>","pass":true|false,"reason":"一句话依据"}]}',
    '',
    '## 任务', c.prompt, '',
    '## 参考要点（仅评分员可见）', c.notes || '（无）', '',
    '## 评分标准', items, '',
    '## 待评回答', answer, '',
    ...(c.kind === 'fix' ? ['## agent 修改后的文件', files] : []),
  ].join('\n');
}

function parseJudge(text) {
  const m = String(text || '').match(/\{[\s\S]*"scores"[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]).scores || null; } catch { return null; }
}

function runJudge(c, answer, changes, judgeCli, timeoutSec) {
  const r = spawnSync(judgeCli, {
    input: judgePrompt(c, answer, changes), shell: true, encoding: 'utf8',
    timeout: timeoutSec * 1000, maxBuffer: 8 * 1024 * 1024, cwd: os.tmpdir(),
  });
  const scores = parseJudge(r.stdout);
  if (!scores) return { error: `评分 CLI 未返回可解析的 JSON（退出码 ${r.status}）`, failedRequired: [], score: '0/0' };
  const byId = new Map(scores.map((s) => [s.id, s]));
  const failedRequired = c.rubric.filter((x) => x.required && !byId.get(x.id)?.pass).map((x) => x.id);
  const passed = c.rubric.filter((x) => byId.get(x.id)?.pass).length;
  return { error: null, failedRequired, score: `${passed}/${c.rubric.length}`, scores };
}

function runOnce(c, args, config) {
  const started = Date.now();
  const work = stageFixture(c, config);
  try {
    const r = spawnSync(args.cli, {
      input: c.prompt, cwd: work, shell: true, encoding: 'utf8',
      timeout: args.timeout * 1000, maxBuffer: 32 * 1024 * 1024,
    });
    const seconds = Math.round((Date.now() - started) / 1000);

    const answer = (r.stdout || '').trim();
    const output = `${r.stdout || ''}\n${r.stderr || ''}`;
    const missing = checkPatterns(output, c.expect?.mustInclude).filter((x) => !x.hit).map((x) => x.pattern);
    const violated = checkPatterns(output, c.expect?.mustNotInclude).filter((x) => x.hit).map((x) => x.pattern);
    if (c.expect?.maxChars && answer.length > c.expect.maxChars) violated.push(`回答 ${answer.length} 字符，超过上限 ${c.expect.maxChars}`);
    const should = checkPatterns(output, c.expect?.shouldInclude);

    const check = r.error ? null : runCheck(c, work, args.timeout);
    const changes = c.kind === 'fix' ? changedFiles(c, work) : [];
    const judge = args.judge && c.rubric?.length ? runJudge(c, answer, changes, args.judge, args.timeout) : null;

    const error = r.error ? r.error.message : r.status !== 0 ? `CLI 退出码 ${r.status}` : judge?.error || null;
    const skipped = !error && check?.status === 'skipped';
    return {
      pass: !error && !skipped && !missing.length && !violated.length && !(judge?.failedRequired.length) && check?.status !== 'fail',
      skipped,
      error,
      missing,
      violated,
      check,
      bonus: `${should.filter((x) => x.hit).length}/${should.length}`,
      rubric: judge ? { score: judge.score, failedRequired: judge.failedRequired } : null,
      changedFiles: changes.map((x) => x.file),
      seconds,
      outputChars: answer.length,
    };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** 模型输出不确定，单次通过不代表稳定：重复 N 次，报告通过率（跳过的运行不计入分母） */
function runCase(c, args, config) {
  const runs = [];
  for (let i = 0; i < args.repeat; i++) {
    if (!args.json) process.stderr.write(`运行 ${c.name} [${config}]${args.repeat > 1 ? ` #${i + 1}` : ''} ...\n`);
    runs.push(runOnce(c, args, config));
  }
  const counted = runs.filter((r) => !r.skipped);
  const passRate = counted.length ? counted.filter((r) => r.pass).length / counted.length : 0;
  const avg = (k) => Math.round(runs.reduce((s, r) => s + r[k], 0) / runs.length);
  return {
    name: c.name, kind: c.kind, config, passRate,
    skipped: !counted.length,
    pass: counted.length > 0 && passRate >= args.threshold,
    avgSeconds: avg('seconds'), avgChars: avg('outputChars'),
    runs,
  };
}

function record(args, results) {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(RESULTS_DIR, `${stamp}${args.label ? `-${args.label.replace(/[^\w.-]/g, '_')}` : ''}.json`);
  const meta = { at: new Date().toISOString(), label: args.label, cli: args.cli, judge: args.judge, repeat: args.repeat, configs: args.configs };
  fs.writeFileSync(file, `${JSON.stringify({ ...meta, results }, null, 2)}\n`);
  return file;
}

function printRuns(r, args) {
  r.runs.forEach((run, i) => {
    const tag = args.repeat > 1 ? `#${i + 1} ` : '';
    const rubric = run.rubric ? `, rubric ${run.rubric.score}` : '';
    const state = run.skipped ? 'skip' : run.pass ? 'ok' : 'fail';
    console.log(`         ${tag}${state} (${run.seconds}s, 加分 ${run.bonus}${rubric}, 输出 ${run.outputChars} 字符)`);
    if (run.error) console.log(`           错误: ${run.error}`);
    for (const m of run.missing) console.log(`           缺少: ${m}`);
    for (const v of run.violated) console.log(`           不该出现: ${v}`);
    for (const f of run.rubric?.failedRequired || []) console.log(`           rubric 未满足: ${f}`);
    if (run.check && run.check.status !== 'pass') {
      console.log(`           隐藏检查 ${run.check.status === 'skipped' ? '跳过（环境缺失）' : '失败'}:`);
      for (const l of run.check.output.split('\n')) console.log(`             ${l}`);
    }
  });
}

/** 多配置时打印对照矩阵：同一用例在不同配置下的通过率、耗时、回答长度 */
function printMatrix(results, configs) {
  const names = [...new Set(results.map((r) => r.name))];
  const cell = (r) => (!r ? '-' : r.skipped ? '跳过' : `${Math.round(r.passRate * 100)}% ${r.avgSeconds}s ${r.avgChars}字`);
  const rows = names.map((n) => [n, ...configs.map((cfg) => cell(results.find((r) => r.name === n && r.config === cfg)))]);
  const head = ['用例', ...configs];
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)) + 2);
  console.log('\n对照矩阵（通过率 平均耗时 平均回答长度）:');
  for (const row of [head, ...rows]) console.log(`  ${row.map((c, i) => c.padEnd(width[i])).join('')}`);
}

function main() {
  const args = parseArgs(process.argv);
  const cases = loadCases(args.case);

  if (args.help) {
    console.log('用法: node evals/runner.js [--list] [--cli "<agent cli>"] [--judge "<评分 cli>"] [--case <name>]');
    console.log('                          [--configs ambient|none,contract,full] [--repeat N] [--threshold 0..1]');
    console.log('                          [--timeout 秒] [--record] [--label 名称] [--json]');
    console.log('       node evals/runner.js --self-test     # 不调模型：验证隐藏检查能区分原始缺陷与参考解');
    process.exit(args.bad ? 1 : 0);
  }

  if (!cases.length) {
    console.error(args.case ? `未找到用例: ${args.case}` : '未找到任何用例');
    process.exit(1);
  }

  if (args.selfTest) {
    const fixCases = cases.filter((c) => c.check);
    const reports = fixCases.map((c) => selfTest(c, args.timeout));
    if (args.json) console.log(JSON.stringify({ selfTest: reports }, null, 2));
    else {
      console.log(`检查脚本自检（${fixCases.length} 个带隐藏检查的用例）:`);
      for (const r of reports) {
        const state = !r.ok ? 'FAIL' : r.skipped ? 'SKIP' : 'OK  ';
        console.log(`  [${state}] ${r.name}  原始 fixture → ${r.original}，参考解 → ${r.solution || '无'}`);
        for (const p of r.problems) console.log(`         ${p.split('\n').join('\n         ')}`);
      }
    }
    process.exit(reports.every((r) => r.ok) ? 0 : 1);
  }

  if (args.list || !args.cli) {
    console.log(`共 ${cases.length} 个用例:\n`);
    for (const c of cases) {
      console.log(`  ${c.name}  [${c.kind}]`);
      console.log(`    ${c.description}`);
      const checks = c.check ? '，隐藏检查 1 个' : '';
      console.log(`    硬性断言 ${c.expect?.mustInclude?.length || 0} 条，加分项 ${c.expect?.shouldInclude?.length || 0} 条，rubric ${c.rubric?.length || 0} 条${checks}`);
      console.log(`    提示词: ${c.prompt}\n`);
    }
    if (!args.cli) {
      console.log('未提供 --cli，仅列出用例。示例:');
      console.log('  node evals/runner.js --cli "cursor-agent -p"');
      console.log('  node evals/runner.js --cli "claude -p" --judge "claude -p" --repeat 3 --record --label baseline');
      console.log('  node evals/runner.js --cli "claude -p" --configs none,contract,full --repeat 3   # 对照实验');
    }
    return;
  }

  if (!args.json && args.configs.some((c) => c !== 'ambient')) {
    console.error('提示: 对照实验只控制工作区里的配置；本机用户级已装的契约 / Skills 仍会被 agent 读到。');
    console.error('      要得到干净的对照，先卸载用户级配置，或给 CLI 加隔离参数（例如单独的 HOME / 配置目录）。\n');
  }

  const results = [];
  for (const c of cases) for (const config of args.configs) results.push(runCase(c, args, config));
  const file = args.record ? record(args, results) : null;

  if (args.json) {
    console.log(JSON.stringify({ cli: args.cli, judge: args.judge, repeat: args.repeat, configs: args.configs, results }, null, 2));
  } else {
    console.log('\n结果:');
    for (const r of results) {
      const rate = args.repeat > 1 && !r.skipped ? `  通过率 ${Math.round(r.passRate * 100)}%` : '';
      const tag = args.configs.length > 1 || r.config !== 'ambient' ? ` [${r.config}]` : '';
      console.log(`  [${r.skipped ? 'SKIP' : r.pass ? 'PASS' : 'FAIL'}] ${r.name}${tag}${rate}`);
      printRuns(r, args);
    }
    if (args.configs.length > 1) printMatrix(results, args.configs);
    const counted = results.filter((r) => !r.skipped);
    const skipped = results.length - counted.length;
    console.log(`\n${counted.filter((r) => r.pass).length}/${counted.length} 通过${skipped ? `，${skipped} 个因环境缺失跳过` : ''}`);
    if (file) console.log(`结果已记录: ${path.relative(process.cwd(), file)}`);
  }

  process.exit(results.every((r) => r.pass || r.skipped) ? 0 : 1);
}

main();
