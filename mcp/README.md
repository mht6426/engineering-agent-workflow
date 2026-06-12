# MCP 配置

## 文件说明

- `mcp.json`：Cursor MCP 服务器配置模板（已去除本机绝对路径，便于跨设备复用）

## 安装步骤

1. 安装 Node.js（建议 LTS 版本）
2. 设置 GitHub Token 环境变量（如使用 github MCP）
3. 将 `mcp.json` 复制到 `%USERPROFILE%\.cursor\mcp.json`
4. 重启 Cursor

## 注意事项

- 不要将 Token 写入仓库
- filesystem 允许目录默认为用户主目录，可按需修改
