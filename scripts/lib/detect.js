'use strict';

/**
 * 探测目标仓库的构建 / 测试 / 检查命令，填进新建的 AGENTS.md。
 * 只认根目录下明确的构建文件，宁可留 TODO 也不猜；每条命令都注明依据，方便人工核对。
 * 验证门（core/hooks/verify-gate.js）读的就是这几段。
 */

const fs = require('fs');
const path = require('path');

function detectCommands(dir) {
  const has = (f) => fs.existsSync(path.join(dir, f));
  const read = (f) => (has(f) ? fs.readFileSync(path.join(dir, f), 'utf8') : '');
  const build = [];
  const test = [];
  const lint = [];

  if (has('CMakeLists.txt')) {
    build.push('# 依据 CMakeLists.txt', 'cmake -S . -B build -DCMAKE_BUILD_TYPE=Debug', 'cmake --build build -j');
    test.push('# 依据 CMakeLists.txt', 'ctest --test-dir build --output-on-failure');
  } else if (has('meson.build')) {
    build.push('# 依据 meson.build', 'meson setup build', 'meson compile -C build');
    test.push('# 依据 meson.build', 'meson test -C build');
  } else if (has('Makefile') || has('GNUmakefile')) {
    const mk = read('Makefile') || read('GNUmakefile');
    build.push('# 依据 Makefile', 'make -j"$(nproc)"');
    const target = ['test', 'check'].find((t) => new RegExp(`^${t}\\s*:`, 'm').test(mk));
    if (target) test.push(`# 依据 Makefile 的 ${target} 目标`, `make ${target}`);
  } else if (has('configure.ac') || has('configure')) {
    build.push('# 依据 autotools', has('configure') ? './configure' : 'autoreconf -fi && ./configure', 'make -j"$(nproc)"');
    test.push('# 依据 autotools', 'make check');
  }

  const pyproject = read('pyproject.toml');
  const python = pyproject || has('setup.py') || has('setup.cfg');
  if (has('tox.ini')) test.push('# 依据 tox.ini', 'tox');
  else if (python || has('pytest.ini') || has('conftest.py') || /\[tool\.pytest/.test(pyproject)) {
    test.push('# 依据 Python 项目文件', 'python -m pytest -x');
  }
  if (/\[tool\.ruff/.test(pyproject) || has('ruff.toml') || has('.ruff.toml')) lint.push('ruff check .');
  if (/\[tool\.mypy/.test(pyproject) || has('mypy.ini')) lint.push('mypy .');
  if (has('.clang-format')) lint.push('clang-format --dry-run --Werror <改动的文件>');
  if (has('.clang-tidy')) lint.push(`clang-tidy -p ${has('CMakeLists.txt') ? 'build' : '.'} <改动的文件>`);

  return { build, test, lint };
}

/** 渲染成 AGENTS.md 里的命令块；没探测到时保留 TODO 提示人工补 */
function commandBlock(lines, todo) {
  return lines.length ? lines.join('\n') : `# TODO: ${todo}`;
}

module.exports = { detectCommands, commandBlock };
