#!/usr/bin/env bash
# 梳理陌生代码库前的取证：列出候选位置，供打开源码确认。只读，不生成任何文件。
#
#   survey.sh [目录]           # 默认当前目录；大仓库建议先指定子目录
#   LIMIT=40 survey.sh src     # 每节最多显示的条数，默认 20
#
# 全部基于文本匹配：会命中注释与字符串，也看不到宏展开与运行时注册，不能直接当结论。
set -euo pipefail

die() { printf '错误: %s\n' "$*" >&2; exit 1; }

dir="${1:-.}"
limit="${LIMIT:-20}"
[[ -d "$dir" ]] || die "目录不存在: $dir"
[[ "$limit" =~ ^[0-9]+$ ]] || die "LIMIT 必须是数字: $limit"
cd "$dir"

in_git=0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 && in_git=1

skip='(^|/)(third_party|thirdparty|3rdparty|vendor|external|node_modules|\.git|\.venv|venv|build|dist|out|__pycache__)/'
if [[ $in_git -eq 1 ]]; then
  all=$(git -c core.quotepath=off ls-files -co --exclude-standard)
else
  all=$(find . -type f | sed 's|^\./||')
fi
all=$(grep -Ev "$skip" <<<"$all" | sort -u || true)
[[ -n "$all" ]] || die "没有可分析的文件（第三方与构建目录已排除）"

pick() { grep -E "$1" <<<"$all" || true; }
code=$(pick '\.(c|h|cc|cpp|cxx|hpp|hxx|py|go|rs|java|kt|js|ts)$')
builds=$(pick '(^|/)(CMakeLists\.txt|(GNU)?[Mm]akefile|Kbuild|meson\.build|pyproject\.toml|setup\.py|Cargo\.toml|go\.mod|package\.json|pom\.xml|build\.gradle(\.kts)?)$|\.(cmake|mk)$')

section() { printf '\n== %s ==\n' "$1"; }
# 截断时报总数：静默截断会让人以为看到的就是全部
show() { awk -v n="$limit" 'NR <= n { print substr($0, 1, 200) } END { if (!NR) print "（未发现）"; else if (NR > n) printf "... 共 %d 条，只显示前 %d 条（LIMIT=N 调整）\n", NR, n }'; }
search() { # search <文件列表> <正则>
  [[ -n "$1" ]] || return 0
  tr '\n' '\0' <<<"$1" | xargs -0 -r grep -nHsE -- "$2" || true
}

section "规模（按扩展名，文件数）"
sed -nE 's/.*\.([A-Za-z0-9_]+)$/\1/p' <<<"$all" | sort | uniq -c | sort -rn | show

section "构建文件与目标"
printf '%s\n' "$builds" | sed '/^$/d' | show
search "$builds" '^[[:space:]]*(add_executable|add_library|executable|library|shared_library|static_library|obj-[ymn$(]|\[\[?bin|\[project\.scripts|"(main|bin)"[[:space:]]*:)|^[A-Za-z0-9_./-]+[[:space:]]*:([^=]|$)' | show

section "构建文件里没提到的 C/C++ 源文件（可能是死代码）"
c_src=$(pick '\.(c|cc|cpp|cxx)$')
if [[ -z "$c_src" || -z "$builds" ]]; then
  printf '（不适用）\n'
else
  build_text=$(tr '\n' '\0' <<<"$builds" | xargs -0 -r cat)
  if grep -qE 'GLOB|wildcard|%\.o' <<<"$build_text"; then
    printf '注意: 构建文件用了通配规则，下面的结果可能误报，以 compile_commands.json 为准\n'
  fi
  awk '
    function mentioned(name,   rest, i, prev) {
      rest = text
      while ((i = index(rest, name)) > 0) {
        prev = i > 1 ? substr(rest, i - 1, 1) : " "
        if (prev !~ /[A-Za-z0-9_-]/) return 1
        rest = substr(rest, i + length(name))
      }
      return 0
    }
    FNR == NR { text = text $0 "\n"; next }
    {
      base = $0; sub(/.*\//, "", base)
      obj = base; sub(/\.[^.]*$/, ".o", obj)
      if (!mentioned(base) && !mentioned(obj)) print
    }' <(printf '%s\n' "$build_text") <(printf '%s\n' "$c_src") | show
fi

section "程序入口"
search "$code" '^[[:space:]]*(int|void|auto)[[:space:]]+(main|wmain|WinMain)[[:space:]]*\(|__name__[[:space:]]*==|^func main\(|^[[:space:]]*(pub )?(async )?fn main\(|public static void main|module_init\(' | show

section "改动热点（最近 2000 次提交，次数 文件）"
if [[ $in_git -eq 1 ]] && git rev-parse -q --verify HEAD >/dev/null 2>&1; then
  if [[ "$(git rev-parse --is-shallow-repository)" == true ]]; then printf '注意: 浅克隆，历史不完整\n'; fi
  { git -c core.quotepath=off log -n 2000 --no-merges --format= --name-only --relative -- . | sed '/^$/d' | grep -Ev "$skip" || true; } | sort | uniq -c | sort -rn | show
else
  printf '（没有 git 历史）\n'
fi

section "被依赖排行（引用次数 头文件或模块）"
{
  search "$code" '^[[:space:]]*#[[:space:]]*include[[:space:]]*"' | sed -E 's/.*include[[:space:]]*"([^"]+)".*/\1/'
  search "$(pick '\.py$')" '^[[:space:]]*(from|import)[[:space:]]+[A-Za-z_.]' | sed -E 's/^[^:]*:[0-9]+:[[:space:]]*(from|import)[[:space:]]+([A-Za-z0-9_.]+).*/\2/'
} | sort | uniq -c | sort -rn | show

section "线程 / 进程 / 事件循环：创建"
search "$code" 'pthread_create|std::j?thread|std::async|\b(v?fork|clone|posix_spawn[a-z]*|execv[pe]*|execl[pe]*|popen|daemon)[[:space:]]*\(|kthread_(run|create)|epoll_create|io_uring_queue_init|QThread|threading\.Thread|ThreadPoolExecutor|ProcessPoolExecutor|multiprocessing\.|subprocess\.|create_task\(|asyncio\.run\(|\bgo func|thread::spawn|tokio::spawn|new Thread\(' | show

section "线程 / 进程：回收与退出"
search "$code" 'pthread_(join|detach|cancel|exit)|\.(join|detach)\(\)|\bwait(pid|id)?[[:space:]]*\(|kthread_stop|request_stop|\.shutdown\(|\.cancel\(|sigaction[[:space:]]*\(|\bsignal[[:space:]]*\(|atexit' | show

section "资源：获取"
search "$code" '\b(open|openat|fopen|socket|accept4?|mmap|shm_open|sem_open|eventfd|timerfd_create|pipe2?|dlopen|opendir)[[:space:]]*\(' | show

section "资源：释放"
search "$code" '\b(close|fclose|munmap|shm_unlink|sem_close|dlclose|closedir|shutdown)[[:space:]]*\(' | show

section "间接调用（grep 函数名找不到调用方时查这里）"
search "$code" '\(\*[[:space:]]*[A-Za-z_][A-Za-z0-9_]*\)[[:space:]]*\(|std::function<|\bvirtual\b|dlsym[[:space:]]*\(|[A-Za-z_]*register[A-Za-z_]*[[:space:]]*\(|_ops\b.*=|importlib|entry_points|getattr\(' | show

printf '\n以上是候选位置。逐条打开源码确认后再下结论。\n'
