#!/usr/bin/env bash
# 自动二分定位引入回归的提交。复现命令成功（退出码 0）= 好，失败 = 坏，125 = 跳过该提交。
#
#   bisect-run.sh <good-commit> "<复现命令>" [bad-commit]     # bad 默认 HEAD
#
# 结束后自动 git bisect reset，工作区回到原分支。有未提交改动时拒绝运行，避免二分时被覆盖。
set -euo pipefail

die() { printf '错误: %s\n' "$*" >&2; exit 1; }

good="${1:-}"
cmd="${2:-}"
bad="${3:-HEAD}"
[[ -n "$good" && -n "$cmd" ]] || die "用法: $0 <good-commit> \"<复现命令>\" [bad-commit]"

git rev-parse --git-dir >/dev/null 2>&1 || die "不在 git 仓库里"
git rev-parse --verify -q "$good^{commit}" >/dev/null || die "找不到提交: $good"
git rev-parse --verify -q "$bad^{commit}" >/dev/null || die "找不到提交: $bad"
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || die "工作区有未提交改动，先 commit 或 stash"

# 先确认端点确实一好一坏，否则二分结果没有意义
start=$(git rev-parse --abbrev-ref HEAD)
[[ "$start" != "HEAD" ]] || start=$(git rev-parse HEAD)
check() { git checkout -q "$1" && bash -c "$cmd" >/dev/null 2>&1; }
if ! check "$bad"; then :; else git checkout -q "$start"; die "$bad 上复现命令成功——它不是坏版本，或复现命令不能稳定复现"; fi
if check "$good"; then :; else git checkout -q "$start"; die "$good 上复现命令失败——它不是好版本"; fi
git checkout -q "$start"

log=$(mktemp "${TMPDIR:-/tmp}/bisect.XXXXXX.log")
trap 'git bisect reset >/dev/null 2>&1 || true; rm -f "$log"' EXIT

git bisect start -q "$bad" "$good"
# 构建失败等无法判定的情况，复现命令应自行 exit 125 让 bisect 跳过
git bisect run bash -c "$cmd" | tee "$log"

first=$(grep -oE '^[0-9a-f]{7,40} is the first bad commit' "$log" | cut -d' ' -f1 || true)
if [[ -n "$first" ]]; then
  printf '\n===== 引入回归的提交 =====\n'
  git show --stat --format='%H%n作者: %an <%ae>%n日期: %ad%n%n%s%n%n%b' "$first"
else
  printf '\n未能定位到唯一提交（可能有跳过的提交，见上方日志）\n' >&2
  exit 1
fi
