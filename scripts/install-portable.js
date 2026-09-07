#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function usage() {
  console.log(`Usage: node scripts/install-portable.js --project <dir> [--platform cursor|claude|generic] [--skills] [--force]

  generic  Copy AGENTS.md (and skills to .agents/skills if --skills)
  cursor   AGENTS.md + project hooks; skills to .cursor/skills (nested) if --skills
  claude   AGENTS.md + CLAUDE.md; skills flattened to .claude/skills if --skills
`);
}

function parseArgs(argv) {
  const out = { platform: 'generic', project: '', skills: false, force: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--platform') out.platform = String(argv[++i] || '').toLowerCase();
    else if (a === '--project') out.project = argv[++i] || '';
    else if (a === '--skills') out.skills = true;
    else if (a === '--force') out.force = true;
    else if (a === '-h' || a === '--help') out.help = true;
    else {
      console.error('Unknown arg:', a);
      out.help = true;
    }
  }
  return out;
}

function copyFile(src, dest, force, label) {
  if (fs.existsSync(dest) && !force) {
    console.log('skip (exists):', label || dest);
    return false;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log('copied:', label || dest);
  return true;
}

function copyDirContents(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const from = path.join(srcDir, ent.name);
    const to = path.join(destDir, ent.name);
    if (ent.isDirectory()) copyDirContents(from, to);
    else fs.copyFileSync(from, to);
  }
}

function listSkillDirs(skillsRoot) {
  const found = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (ent.name === 'SKILL.md') found.push(path.dirname(p));
    }
  }
  walk(skillsRoot);
  return found;
}

function skillEnabled(srcDir) {
  const text = fs.readFileSync(path.join(srcDir, 'SKILL.md'), 'utf8');
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return true;
  if (/disable-model-invocation:\s*true/.test(fm[1])) return false;
  if (/^\s*enabled:\s*false\s*$/m.test(fm[1])) return false;
  return true;
}

function installSkills(project, platform) {
  const skillsRoot = path.join(ROOT, 'skills');
  const dirs = listSkillDirs(skillsRoot);
  for (const srcDir of dirs) {
    if (!skillEnabled(srcDir)) {
      console.log('skip (disabled):', path.basename(srcDir));
      continue;
    }
    const rel = path.relative(skillsRoot, srcDir);
    const name = path.basename(srcDir);
    let dest;
    if (platform === 'cursor') dest = path.join(project, '.cursor', 'skills', rel);
    else if (platform === 'claude') dest = path.join(project, '.claude', 'skills', name);
    else dest = path.join(project, '.agents', 'skills', name);
    copyDirContents(srcDir, dest);
    console.log('skill:', dest);
  }
}

function installCursorHooks(project, force) {
  const template = path.join(ROOT, 'workflows', 'project-hooks-template');
  const cursorDir = path.join(project, '.cursor');
  const hooksDir = path.join(cursorDir, 'hooks');
  fs.mkdirSync(hooksDir, { recursive: true });
  fs.copyFileSync(path.join(template, 'hooks.json'), path.join(cursorDir, 'hooks.json'));
  const hookSrc = path.join(template, 'hooks');
  for (const f of fs.readdirSync(hookSrc)) {
    fs.copyFileSync(path.join(hookSrc, f), path.join(hooksDir, f));
  }
  console.log('copied: .cursor/hooks.json + hooks/');

  const pc = path.join(cursorDir, 'project-context.md');
  const example = path.join(template, 'project-context.md.example');
  if (!fs.existsSync(pc) || force) {
    fs.copyFileSync(example, pc);
    console.log(fs.existsSync(pc) ? 'copied: .cursor/project-context.md' : '');
  } else {
    console.log('skip (exists): .cursor/project-context.md');
  }
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.project) {
    usage();
    process.exit(args.project ? 0 : 1);
  }
  if (!['cursor', 'claude', 'generic'].includes(args.platform)) {
    console.error('Invalid --platform');
    process.exit(1);
  }

  const project = path.resolve(args.project);
  if (!fs.existsSync(project) || !fs.statSync(project).isDirectory()) {
    console.error('Project dir not found:', project);
    process.exit(1);
  }

  copyFile(path.join(ROOT, 'AGENTS.md'), path.join(project, 'AGENTS.md'), args.force, 'AGENTS.md');

  if (args.platform === 'claude') {
    copyFile(path.join(ROOT, 'CLAUDE.md'), path.join(project, 'CLAUDE.md'), args.force, 'CLAUDE.md');
  }

  if (args.platform === 'cursor') {
    installCursorHooks(project, args.force);
  }

  if (args.skills) {
    installSkills(project, args.platform);
  }

  console.log('OK:', args.platform, project);
}

main();
