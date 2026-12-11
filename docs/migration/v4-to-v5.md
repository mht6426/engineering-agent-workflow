# V4 → V5

日期：2026-12-11

## 为什么

V4 的分层（契约 / 能力 / 策略 / 适配）是对的，但随着平台增加（DSH），暴露出三个结构性问题：

1. **加一个平台要改的地方太多**：安装器、校验器、测试、文档各写一遍平台事实，加 DSH 改了 7 个文件
2. **Skill 源目录用分类嵌套，与标准布局不一致**：Agent Skills 标准、Claude Code、DSH 都只认
   `skills/<name>/SKILL.md`，安装器被迫为部分平台拍平；`AGENTS.md` 与 Subagent 里写的
   `review/cpp-code-review` 在拍平后的平台上与实际名字不符
3. **"单一事实来源"有漏洞**：Claude 的 `permissions` 手写在 `settings.json`，与策略漂移——
   `Bash(git config --global:*)` 把策略允许的只读查询也拦了；`curl:*`、`wget:*`、`git push:*`、
   `docker run:*` 的 ask 比策略宽得多，日常命令频繁弹确认

## 变化

| 项目 | V4 | V5 |
|------|----|----|
| Skill 源布局 | `skills/<分类>/<名字>/` | `skills/<名字>/`（标准布局），`validate.js` 拒绝嵌套 |
| Skill 引用 | `review/cpp-code-review` | 裸名 `cpp-code-review`；`validate.js` 校验路由表与 Subagent 引用 |
| Skill 数量 | 14 | 11：`safety-checker`、`git-review` 并入 `code-reviewer`；删除 `context-manager`（各平台已有自动压缩与 Todo） |
| 平台落位事实 | 散在 `install.js` / `validate.js` | `adapters/platforms.json`，安装器与 `--doctor` 共读 |
| DSH Skills 位置 | `.dsh/skills`（为扁平单独一份） | 与 Cursor / Codex 共用 `.agents/skills`（DSH 本就扫描它） |
| Claude permissions | 手写在模板里 | 安装器从策略渲染：`fileRead` → `Read(...)`、`fileWrite` → `Edit(...)`、shell 规则的 `native.claude` |
| 契约来源 | 安装器读 `templates/AGENTS.md.tmpl` 里的另一份契约，Cursor 规则再写一份 | 仓库 `AGENTS.md` 的受管理块是唯一正文；模板与 `engineering.mdc` 只剩占位，`validate.js` 校验 |
| 用户级契约 | 只有 DSH | Cursor（alwaysApply 规则）/ Claude（`~/.claude/CLAUDE.md` 受管理块）/ Codex（`~/.codex/AGENTS.md`）/ DSH |
| Shell 门禁 | 整条命令跑正则，`rm -rf / ; echo` 之类串联可绕过；引号里的文字会误报 | 按引号拆段逐段判定，递归 `$()`、反引号、`bash -c` / `eval` / `ssh`；shell 读凭据、写门禁配置也拦 |
| `.env.example` 等 | 拒读 | 放行（已提交的示例文件，`git show` 本来就能读到）；`.env`、`.env.local` 仍拒 |
| 格式化 hook | 编辑后无条件整文件格式化 | 仅当仓库有 `.clang-format` / ruff / black 配置时执行，避免整文件重排 |
| 完成前验证 | Cursor 用 prompt 型 stop hook 让模型自查；Claude / Codex 无 | `core/hooks/verify-gate.js` 三平台共用：改了代码未跑构建 / 测试就退回一次，确定性判断、不额外调用模型 |
| 目标仓库 `AGENTS.md` | Build / Test 段是 TODO | 新建时按构建文件探测并填好命令（已有文件不动） |
| Claude 旧 permissions | 需手工删 | 重装时自动剔除本工具写过的条目（精确匹配），用户自己的条目保留 |
| `--prune` | 只删文件 | 同时删掉因此变空的目录（如 V4 的分类目录） |
| CI | 无 | `.github/workflows/ci.yml`：Linux / Windows × Node 20 / 22 跑 `validate.js` |

## 升级步骤

```bash
node scripts/validate.js

# 每个装过的平台重装一次并加 --prune：按 manifest 删掉 V4 的嵌套 Skills 与空分类目录
node scripts/install.js --platform cursor --target user --prune
node scripts/install.js --platform claude --target user --prune
node scripts/install.js --platform dsh    --target user --prune   # 会清掉 ~/.dsh/skills
node scripts/install.js --platform codex  --target user --prune   # 新增：用户级契约 + Skills
# 已做过项目级安装的仓库也各重装一次（--project <dir> --prune），项目 AGENTS.md 的契约块会同步为新正文

node scripts/validate.js --doctor
```

## 必须手工做的事

- 引用过旧 Skill 名的个人提示词 / 规则：`safety-checker`、`git-review` 改为 `code-reviewer`
- Cursor 设置里的 User Rules（存在数据库里，脚本改不了）：删掉与契约重复的人设
- Cursor 用户级规则与项目 `AGENTS.md` 在装过项目级的仓库里会同时加载同一份契约（约 70 行），
  介意 token 的话二选一：只装用户级，或只在项目里装
