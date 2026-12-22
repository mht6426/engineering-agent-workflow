#!/usr/bin/env bash
# 生成 compile_commands.json，让 clangd / clang-tidy 按真实编译参数解析代码。
# 没有它时，宏、条件编译、include 路径都只能靠猜，跳转与静态检查都不可靠。
#
#   compdb.sh [构建目录]      # 默认 build
#
# 只在构建目录里生成，再把它链接（或复制）到仓库根；不改动任何源文件。
set -euo pipefail

die() { printf '错误: %s\n' "$*" >&2; exit 1; }

build="${1:-build}"
root=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
cd "$root"

if [[ -f compile_commands.json ]]; then
  printf '已存在: %s/compile_commands.json（%s 条）\n' "$root" "$(grep -c '"file"' compile_commands.json || true)"
  exit 0
fi

if [[ -f CMakeLists.txt ]]; then
  command -v cmake >/dev/null 2>&1 || die "未找到 cmake"
  cmake -S . -B "$build" -DCMAKE_EXPORT_COMPILE_COMMANDS=ON >/dev/null
elif [[ -f meson.build ]]; then
  command -v meson >/dev/null 2>&1 || die "未找到 meson"
  [[ -d "$build" ]] || meson setup "$build" >/dev/null
elif [[ -f Makefile || -f GNUmakefile || -f configure ]]; then
  command -v bear >/dev/null 2>&1 || die "Make / autotools 项目需要 bear（apt install bear），它通过拦截真实编译命令生成数据库"
  [[ -f Makefile || -f GNUmakefile ]] || ./configure >/dev/null
  # 必须完整重编一次：增量构建里没执行的编译命令不会被记录
  bear --output "$build/compile_commands.json" -- make -B -j"$(nproc)" >/dev/null
else
  die "未识别的构建系统（找不到 CMakeLists.txt / meson.build / Makefile / configure）"
fi

db="$build/compile_commands.json"
[[ -s "$db" ]] || die "未生成 $db——检查构建是否成功"

ln -sf "$build/compile_commands.json" compile_commands.json 2>/dev/null || cp "$db" compile_commands.json
printf '已生成: %s（%s 条编译命令），并链接到仓库根\n' "$db" "$(grep -c '"file"' "$db" || true)"
printf '提示: compile_commands.json 通常应加入 .gitignore\n'
