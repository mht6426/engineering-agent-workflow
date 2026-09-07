---
name: security-review
description: 安全审计与漏洞审查。Use when performing security audits, vulnerability reviews, or when the user asks about security risks.
disable-model-invocation: true
metadata:
  category: security
  priority: 13
  enabled: false
---

# Security Review

Cursor 内置 **Security Review** subagent 可用时优先走产品能力。本 Skill 供其它平台或离线清单使用。

## 审查维度

### 输入验证
- 缓冲区溢出、格式化字符串
- 命令注入、SQL 注入
- 路径遍历（../）

### 认证与授权
- 权限检查是否完整
- 敏感操作是否有鉴权
- 默认凭证、硬编码密钥

### 内存安全（C/C++）
- 未初始化内存
- 整数溢出
- Use After Free / Double Free

### 网络安全
- 明文传输敏感数据
- TLS 配置
- 证书校验

### 配置与部署
- 最小权限原则
- 调试接口是否暴露
- 日志是否泄露敏感信息

## 输出格式

使用简体中文，按严重程度分级：

- 🔴 **Critical**：必须修复
- 🟡 **High/Medium**：建议修复
- 🟢 **Low/Info**：可选改进

每条包含：位置、风险描述、攻击场景、修复建议。
