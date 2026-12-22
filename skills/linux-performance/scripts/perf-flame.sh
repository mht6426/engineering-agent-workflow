#!/usr/bin/env bash
# 采样 CPU 热点并生成火焰图 / 折叠栈。先有数据，再谈优化。
#
#   perf-flame.sh --pid <pid> [seconds]
#   perf-flame.sh --cmd "./app --args" [seconds]
#
# 无 FlameGraph 工具时退化为输出折叠栈 + perf report 文本，仍然可用。
set -euo pipefail

die() { printf '错误: %s\n' "$*" >&2; exit 1; }

command -v perf >/dev/null 2>&1 || die "未找到 perf（apt install linux-tools-\$(uname -r)）"

mode="${1:-}"; target="${2:-}"; secs="${3:-30}"
[[ -n "$mode" && -n "$target" ]] || die "用法: $0 --pid <pid> [秒] | --cmd \"<命令>\" [秒]"

paranoid=$(cat /proc/sys/kernel/perf_event_paranoid 2>/dev/null || echo 3)
if [[ "$paranoid" -gt 1 ]]; then
  printf '提示: perf_event_paranoid=%s，可能无法采样。需要时执行:\n' "$paranoid" >&2
  printf '      sudo sysctl -w kernel.perf_event_paranoid=1\n' >&2
fi

# 产物写系统临时目录：写进当前目录会污染被测工程
outdir=$(mktemp -d "${TMPDIR:-/tmp}/perf-flame.XXXXXX")
data="$outdir/perf.data"

case "$mode" in
  --pid)
    [[ -d "/proc/$target" ]] || die "进程 $target 不存在"
    perf record -g --call-graph dwarf -o "$data" -p "$target" -- sleep "$secs"
    ;;
  --cmd)
    # shellcheck disable=SC2086
    perf record -g --call-graph dwarf -o "$data" -- $target
    ;;
  *) die "未知模式: $mode" ;;
esac

perf report -i "$data" --stdio --sort overhead,symbol 2>/dev/null | head -60 > "$outdir/top.txt"
printf '产物目录: %s\n热点摘要: %s\n' "$outdir" "$outdir/top.txt"

perf script -i "$data" > "$outdir/script.txt"

if command -v stackcollapse-perf.pl >/dev/null 2>&1 && command -v flamegraph.pl >/dev/null 2>&1; then
  stackcollapse-perf.pl "$outdir/script.txt" > "$outdir/folded.txt"
  flamegraph.pl "$outdir/folded.txt" > "$outdir/flame.svg"
  printf '火焰图: %s\n' "$outdir/flame.svg"
else
  printf '未找到 FlameGraph（github.com/brendangregg/FlameGraph），已保留原始 perf script 输出。\n' >&2
  printf '折叠栈可后续在有工具的机器生成: stackcollapse-perf.pl %s\n' "$outdir/script.txt" >&2
fi

printf '\n下一步: 记录 baseline 指标（延迟/吞吐/CPU/内存），优化后用同样命令复测对比。\n'
