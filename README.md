# cursor-config

个人 Cursor IDE 配置备份，便于换设备后快速恢复 Rules、Skills、MCP 等。

## 目录结构

```
cursor-config/
├── rules/          # Cursor Rules（.mdc）
├── skills/         # 自定义 Agent Skills + skills-profile.json
├── mcp/            # MCP 服务器配置模板
├── workflows/      # Hooks / Automations（预留）
├── knowledge/      # 知识库文档（预留）
└── scripts/        # 一键恢复脚本
```

## 当前已备份内容

| 目录 | 内容 |
|------|------|
| rules/ | linux-cpp-python-engineer.mdc（全局 Rule） |
| skills/ | 14 个自定义 Skill + skills-profile.json |
| mcp/ | filesystem / github / context7 配置模板 |
| workflows/ | 占位，待补充 |
| knowledge/ | 占位，待补充 |

> 不包含 skills-cursor/（Cursor 内置 Skills，由客户端自动管理）。

## 新设备恢复

### Windows

```powershell
git clone https://github.com/<your-username>/cursor-config.git
cd cursor-config
.\scripts\restore.ps1
```

### macOS / Linux

```bash
git clone https://github.com/<your-username>/cursor-config.git
cd cursor-config
chmod +x scripts/restore.sh
./scripts/restore.sh
```

## MCP 前置条件

1. 安装 Node.js
2. 设置 GITHUB_PERSONAL_ACCESS_TOKEN 环境变量
3. 详见 mcp/README.md

## 安全说明

- 仓库中不包含 Token、密钥或本机绝对路径
- 建议设为 Private 仓库