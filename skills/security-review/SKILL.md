---
name: security-review
description: C/C++ 与 Python 代码的安全审计：危险 API、注入、内存安全、反序列化、凭据与权限。Use when the user asks for a security review or audit, asks about vulnerabilities or attack surface, or when a change touches parsing of untrusted input, privilege, authentication or secrets.
---

# Security Review

平台自带安全审查（如 Cursor Security Review）可用时，可以直接用；本 Skill 补充 C/C++ / Python 的专项扫描与判读。

## Context

攻击面先于代码：哪些输入**不可信**（网络、文件、环境变量、命令行、IPC），以什么权限运行（root、setuid、capabilities、容器）。
只审从不可信输入可达的路径；不可达的"危险调用"降级为 Info。

## 先扫描，再人工判读

```bash
scripts/sec-scan.sh src/          # flawfinder / cppcheck / semgrep / bandit / pip-audit，缺的工具会明确列出
```

扫描器误报多：每条命中都要回到源码确认**输入是否可控、长度是否受限**，确认后才算问题。

危险 API 与对应替代：[reference/dangerous-apis.md](reference/dangerous-apis.md)

## 审查维度

1. **内存安全（C/C++）** — 外部长度字段未校验即用于 `memcpy` / 分配；整数溢出后分配过小；格式化字符串可控
2. **注入** — `system` / `popen` / `subprocess(shell=True)` 拼接；SQL 拼接；路径拼接导致 `../` 遍历
3. **反序列化** — `pickle` / `yaml.load` / `marshal` 处理不可信数据
4. **权限** — setuid 程序未降权；TOCTOU（`access` 后 `open`）；临时文件用可预测路径
5. **凭据与日志** — 硬编码密钥；日志打印 token / 密码；错误信息泄露内部路径

## Gotchas

- **`strncpy` / `snprintf` 不等于安全**：长度参数本身来自外部时照样越界
- **`yaml.load(..., Loader=FullLoader)` 仍不安全**于不可信输入，用 `safe_load`
- **`tarfile.extractall` / `zipfile`** 解压不可信归档存在路径遍历；Python 3.12+ 用 `filter='data'`
- **`realpath` 校验后再 `open`** 存在竞态；用 `openat` + `O_NOFOLLOW`，或在打开后用 `fstat` 校验
- **随机数**：令牌、nonce 用 `secrets` / `getrandom()`，不用 `random` / `rand()`

## Verification

每条发现包含：位置（文件:行）、不可信输入如何到达、攻击场景、修复建议；扫描器跳过的维度写明"未覆盖"。

## 交付要点

按 Critical / High / Medium / Low 分级；Critical 给出可落地的修复代码。
