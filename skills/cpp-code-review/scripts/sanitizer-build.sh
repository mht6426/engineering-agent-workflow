#!/usr/bin/env bash
# 用 Sanitizer 复跑目标，把"看起来没问题"变成"工具证明没问题"。
#
#   sanitizer-build.sh asan  <build-cmd> -- <run-cmd>   # 内存错误 / 泄漏
#   sanitizer-build.sh tsan  <build-cmd> -- <run-cmd>   # 数据竞争 / 锁顺序
#   sanitizer-build.sh ubsan <build-cmd> -- <run-cmd>   # 未定义行为
#
# 示例:
#   sanitizer-build.sh asan "make -B" -- "./tests/run_all"
#
# 注意: ASan 与 TSan 不能同时启用；TSan 需要 -fPIE。
set -euo pipefail

die() { printf '错误: %s\n' "$*" >&2; exit 1; }

kind="${1:-}"
[[ -n "$kind" ]] || die "用法: $0 <asan|tsan|ubsan> <build-cmd> -- <run-cmd>"
shift

build_cmd=""
run_cmd=""
seen_sep=0
for arg in "$@"; do
  if [[ "$arg" == "--" ]]; then seen_sep=1; continue; fi
  if [[ $seen_sep -eq 0 ]]; then build_cmd+="$arg "; else run_cmd+="$arg "; fi
done
[[ -n "$build_cmd" ]] || die "缺少构建命令"

case "$kind" in
  asan)  flags="-fsanitize=address,leak -fno-omit-frame-pointer -g -O1"
         export ASAN_OPTIONS="detect_leaks=1:abort_on_error=0:print_stacktrace=1:strict_string_checks=1:detect_stack_use_after_return=1" ;;
  tsan)  flags="-fsanitize=thread -fno-omit-frame-pointer -g -O1 -fPIE"
         export TSAN_OPTIONS="halt_on_error=0:second_deadlock_stack=1:history_size=7" ;;
  ubsan) flags="-fsanitize=undefined,integer-divide-by-zero,float-divide-by-zero -fno-sanitize-recover=all -g -O1"
         export UBSAN_OPTIONS="print_stacktrace=1" ;;
  *)     die "未知 sanitizer: $kind（可选 asan / tsan / ubsan）" ;;
esac

printf '=== [%s] 构建 ===\n%s\nCFLAGS/CXXFLAGS += %s\n\n' "$kind" "$build_cmd" "$flags"

# 追加而非覆盖调用者已有的 flags
export CFLAGS="${CFLAGS:-} $flags"
export CXXFLAGS="${CXXFLAGS:-} $flags"
export LDFLAGS="${LDFLAGS:-} $flags"

eval "$build_cmd" || die "构建失败——先修构建，不要跳过 sanitizer 验证"

if [[ -z "$run_cmd" ]]; then
  printf '\n构建完成。未提供运行命令，请手动执行目标并观察 %s 报告。\n' "$kind"
  exit 0
fi

printf '\n=== [%s] 运行 ===\n%s\n\n' "$kind" "$run_cmd"
# 日志写系统临时目录：写进当前目录会在被测工程里留下未跟踪文件
log=$(mktemp "${TMPDIR:-/tmp}/sanitizer-${kind}.XXXXXX.log")
set +e
eval "$run_cmd" 2>&1 | tee "$log"
rc=${PIPESTATUS[0]}
set -e

printf '\n日志: %s\n' "$log"
if grep -qE 'ERROR: (Address|Thread|Leak)Sanitizer|runtime error:|WARNING: ThreadSanitizer' "$log"; then
  printf '结论: %s 报告了问题——修复后重跑，不要以"测试通过"结案。\n' "$kind" >&2
  exit 1
fi
[[ $rc -eq 0 ]] || { printf '结论: 目标退出码 %d（非 sanitizer 报错）\n' "$rc" >&2; exit "$rc"; }
printf '结论: %s 未报告问题（注意: 只覆盖了本次实际执行到的路径）\n' "$kind"
