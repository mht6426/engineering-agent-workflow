# 危险 API 与替代

命中不等于漏洞：先确认参数是否来自不可信输入、长度是否受限，再定级。

## C / C++

| API | 风险 | 替代 / 前提 |
|-----|------|------------|
| `gets` | 必然溢出 | `fgets` |
| `strcpy` / `strcat` / `sprintf` | 目标缓冲区溢出 | `snprintf`（检查返回值 ≥ size 即截断）、`strlcpy`（若可用）|
| `strncpy` | 不保证 NUL 结尾 | 手动补 `\0`，或 `snprintf` |
| `scanf("%s")` | 无长度限制 | `%63s` 指定宽度 |
| `printf(user)` / `syslog(pri, user)` | 格式化字符串 | `printf("%s", user)` |
| `memcpy(dst, src, ext_len)` | 外部长度未校验 | 先校验 `ext_len <= sizeof dst` |
| `malloc(n * size)` | 乘法溢出 → 分配过小 | `calloc(n, size)` 或 `__builtin_mul_overflow` |
| `alloca` / VLA（外部长度）| 栈耗尽 | 堆分配并设上限 |
| `system` / `popen` | 命令注入 | `execve` / `posix_spawn` 传参数数组 |
| `access` 后 `open` | TOCTOU | 直接 `open` 并处理错误；`O_NOFOLLOW`、`openat` |
| `tmpnam` / `mktemp` | 可预测路径 | `mkstemp` / `O_TMPFILE` |
| `rand` / `srand(time(0))` | 可预测 | `getrandom()` |
| `realpath` 做路径校验 | 校验与使用之间可被替换 | 以目录 fd 为根 `openat`，Linux 5.6+ 可用 `openat2(RESOLVE_BENEATH)` |
| `setuid` 程序未 `setgroups`/`setresuid` 完整降权 | 权限残留 | 先 `setgroups(0, NULL)`，再 `setresgid`、`setresuid`，并检查返回值 |

## Python

| API | 风险 | 替代 |
|-----|------|------|
| `subprocess.*(..., shell=True)` + 拼接 | 命令注入 | 参数列表；必须用 shell 时 `shlex.quote` |
| `os.system` / `os.popen` | 命令注入 | `subprocess.run([...])` |
| `eval` / `exec` | 代码执行 | `ast.literal_eval`（仅字面量）|
| `pickle.load(s)` / `marshal` / `shelve` | 反序列化即代码执行 | JSON / msgpack；必须用时对数据签名 |
| `yaml.load` | 构造任意对象 | `yaml.safe_load` |
| `tarfile.extractall` / `zipfile.extractall` | 路径遍历（`../`、符号链接）| Python 3.12+ `extractall(filter='data')`；否则逐项校验目标路径 |
| `tempfile.mktemp` | 竞态 | `NamedTemporaryFile` / `mkstemp` |
| `random` 生成 token | 可预测 | `secrets.token_urlsafe` |
| `requests(..., verify=False)` | 中间人 | 保持校验；自签证书用 `verify=<ca.pem>` |
| SQL 字符串拼接 / f-string | SQL 注入 | 参数化查询 |
| `open(base + user_path)` | 路径遍历 | `Path(base, p).resolve()` 后用 `is_relative_to(base)` 校验 |
| `xml.etree` 解析不可信 XML | 实体扩展 / XXE | `defusedxml` |
