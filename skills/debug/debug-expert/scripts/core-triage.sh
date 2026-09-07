#!/usr/bin/env bash
# Core dump / 活进程一键取证。输出可直接贴进分析。
#
#   core-triage.sh <program> <core>     # 分析 core 文件
#   core-triage.sh --pid <pid> [program] # 附加到活进程（hang / 死锁）
#
# 只读操作：不修改被调试进程状态，附加结束后 detach。
set -euo pipefail

die() { printf '错误: %s\n' "$*" >&2; exit 1; }

command -v gdb >/dev/null 2>&1 || die "未找到 gdb，请先安装（apt install gdb / yum install gdb）"

GDB_CMDS='
set pagination off
set print pretty on
echo \n===== 基本信息 =====\n
info program
echo \n===== 崩溃线程栈 =====\n
bt full
echo \n===== 线程列表 =====\n
info threads
echo \n===== 全部线程栈 =====\n
thread apply all bt
echo \n===== 崩溃帧局部变量 =====\n
frame 0
info locals
info args
echo \n===== 寄存器 =====\n
info registers
echo \n===== 已加载模块 =====\n
info sharedlibrary
'

if [[ "${1:-}" == "--pid" ]]; then
  pid="${2:-}"
  [[ -n "$pid" ]] || die "用法: $0 --pid <pid> [program]"
  [[ -d "/proc/$pid" ]] || die "进程 $pid 不存在"
  prog="${3:-}"
  out="gdb-live-${pid}-$(date +%Y%m%d-%H%M%S).txt"
  # shellcheck disable=SC2086
  gdb -batch -p "$pid" ${prog:+"$prog"} \
      -ex "$(printf '%s' "$GDB_CMDS" | tr '\n' ';' | sed 's/;;*/;/g')" \
      >"$out" 2>&1 || true
else
  prog="${1:-}"
  core="${2:-}"
  [[ -n "$prog" && -n "$core" ]] || die "用法: $0 <program> <core>  或  $0 --pid <pid>"
  [[ -x "$prog" ]] || die "可执行文件不存在或无执行权限: $prog"
  [[ -r "$core" ]] || die "core 文件不可读: $core"
  out="gdb-core-$(basename "$prog")-$(date +%Y%m%d-%H%M%S).txt"
  printf '%s' "$GDB_CMDS" >/tmp/core-triage.gdb
  gdb -batch -x /tmp/core-triage.gdb "$prog" "$core" >"$out" 2>&1 || true
  rm -f /tmp/core-triage.gdb
fi

printf '已写入: %s\n' "$out"

# 缺少调试符号时结论不可靠，必须显式告警而不是静默产出垃圾栈
if grep -qE '\?\?|no debugging symbols|Missing separate debuginfo' "$out"; then
  printf '\n警告: 栈中存在 ?? 或缺少调试符号，结论不可靠。\n' >&2
  printf '      请用 -g 重新构建，或安装 debuginfo 包后重跑。\n' >&2
fi

printf '\n提示: core 未生成时检查 ulimit -c 与 /proc/sys/kernel/core_pattern\n'
