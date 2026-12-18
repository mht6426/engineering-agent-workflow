'use strict';

/**
 * 探测目标仓库的技术栈与构建 / 测试 / 检查命令，填进新建的 AGENTS.md。
 * 只认根目录下明确的构建文件，宁可留 TODO 也不猜；每条命令都注明依据，方便人工核对。
 * 验证门（core/hooks/verify-gate.js）读的就是 Build / Test 段。
 */

const fs = require('fs');
const path = require('path');

function detectCommands(dir) {
  const has = (f) => fs.existsSync(path.join(dir, f));
  const read = (f) => (has(f) ? fs.readFileSync(path.join(dir, f), 'utf8') : '');
  const build = [];
  const test = [];
  const lint = [];
  const stack = [];

  if (has('CMakeLists.txt')) {
    stack.push('C/C++（CMake）');
    // 顺带导出 compile_commands.json：clangd / clang-tidy 靠它理解宏与 include 路径
    build.push('# 依据 CMakeLists.txt', 'cmake -S . -B build -DCMAKE_BUILD_TYPE=Debug -DCMAKE_EXPORT_COMPILE_COMMANDS=ON', 'cmake --build build -j');
    test.push('# 依据 CMakeLists.txt', 'ctest --test-dir build --output-on-failure');
  } else if (has('meson.build')) {
    stack.push('C/C++（Meson）');
    build.push('# 依据 meson.build', 'meson setup build', 'meson compile -C build');
    test.push('# 依据 meson.build', 'meson test -C build');
  } else if (has('Makefile') || has('GNUmakefile')) {
    stack.push('C/C++（Make）');
    const mk = read('Makefile') || read('GNUmakefile');
    build.push('# 依据 Makefile', 'make -j"$(nproc)"');
    const target = ['test', 'check'].find((t) => new RegExp(`^${t}\\s*:`, 'm').test(mk));
    if (target) test.push(`# 依据 Makefile 的 ${target} 目标`, `make ${target}`);
  } else if (has('configure.ac') || has('configure')) {
    stack.push('C/C++（autotools）');
    build.push('# 依据 autotools', has('configure') ? './configure' : 'autoreconf -fi && ./configure', 'make -j"$(nproc)"');
    test.push('# 依据 autotools', 'make check');
  }

  const pyproject = read('pyproject.toml');
  const python = pyproject || has('setup.py') || has('setup.cfg');
  if (python || has('requirements.txt')) {
    const tool = has('uv.lock') ? 'uv' : has('poetry.lock') ? 'poetry' : /\[tool\.hatch/.test(pyproject) ? 'hatch' : '';
    const ver = (pyproject.match(/requires-python\s*=\s*["']([^"']+)["']/) || [])[1];
    stack.push(`Python${ver ? ` ${ver}` : ''}${tool ? `（${tool}）` : ''}`);
  }
  if (has('tox.ini')) test.push('# 依据 tox.ini', 'tox');
  else if (python || has('pytest.ini') || has('conftest.py') || /\[tool\.pytest/.test(pyproject)) {
    test.push('# 依据 Python 项目文件', 'python -m pytest -x');
  }
  if (/\[tool\.ruff/.test(pyproject) || has('ruff.toml') || has('.ruff.toml')) lint.push('ruff check .');
  if (/\[tool\.mypy/.test(pyproject) || has('mypy.ini')) lint.push('mypy .');
  if (has('.clang-format')) lint.push('clang-format --dry-run --Werror <改动的文件>');
  if (has('.clang-tidy')) lint.push(`clang-tidy -p ${has('CMakeLists.txt') ? 'build' : '.'} <改动的文件>`);

  return { build, test, lint, stack };
}

/** 渲染成 AGENTS.md 里的命令块；没探测到时保留 TODO 提示人工补 */
function commandBlock(lines, todo) {
  return lines.length ? lines.join('\n') : `# TODO: ${todo}`;
}

/** 技术栈段：探测结果 + 需要人工补的运行环境 */
function stackBlock(stack) {
  const lines = stack.map((s) => `- ${s}`);
  lines.push('- TODO：运行环境（内核 / glibc / 编译器 / Python 版本）与并发模型（线程、事件循环、多进程）');
  return lines.join('\n');
}

module.exports = { detectCommands, commandBlock, stackBlock };
