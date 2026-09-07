# MCP 配置

- `mcp.json`：Cursor MCP 模板（无本机路径、无 token）

## 推荐

1. 将 `mcp.json` 合并到 `%USERPROFILE%\.cursor\mcp.json` 或项目 `.cursor/mcp.json`
2. **GitHub**：官方远程 MCP `https://api.githubcopilot.com/mcp/`（OAuth）。旧包 `@modelcontextprotocol/server-github` 已于 2025-04 停止维护，见 [github/github-mcp-server](https://github.com/github/github-mcp-server)
3. **context7**：库文档。源码与文档冲突时以源码为准
4. **不要**安装 filesystem MCP（与 Cursor/IDE 内置 Read/Glob/Write 重复，且容易把整个家目录暴露给模型）

本地无 OAuth 时，可用 Docker 跑官方镜像：

```json
"github": {
  "command": "docker",
  "args": ["run", "-i", "--rm", "-e", "GITHUB_PERSONAL_ACCESS_TOKEN", "ghcr.io/github/github-mcp-server"],
  "env": {
    "GITHUB_PERSONAL_ACCESS_TOKEN": "${env:GITHUB_PERSONAL_ACCESS_TOKEN}"
  }
}
```

不要把 Token 写入仓库。本地覆盖：`mcp/mcp.local.json`（gitignored）。
