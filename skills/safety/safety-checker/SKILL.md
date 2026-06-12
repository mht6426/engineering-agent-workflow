---
name: safety-checker
description: 变更前快速安全扫描，侧重 Python/脚本及跨语言资源安全。C/C++ 深度内存与 RAII 审查由 cpp-code-review 覆盖。Use when doing a quick safety scan before merge, reviewing Python/scripts, or when the user asks about resource safety (not security audit).
metadata:
  category: safety
  priority: 10
  enabled: true
---

# Safety Checker

## 与 cpp-code-review 的分工

| 场景 | 使用 Skill |
|------|-----------|
| C/C++ 深度审查（内存、RAII、线程） | cpp-code-review |
| 变更前快速扫描 | safety-checker（本 skill） |
| Python / Shell 脚本资源安全 | safety-checker（本 skill） |
| 安全审计（注入、鉴权、密钥） | security-review（手动） |

## 检查清单

### 资源安全（全语言）
- [ ] 文件、socket、fd 是否正确关闭
- [ ] 异常路径是否释放资源
- [ ] 连接池 / 句柄是否泄漏

### Python / 脚本
- [ ] with / try-finally 是否正确使用
- [ ]  subprocess 调用是否防注入
- [ ] 临时文件是否清理

### 线程安全（通用）
- [ ] 共享状态是否有同步保护
- [ ] 锁顺序与 Deadlock 风险
- [ ] TOCTOU 竞态

### C/C++ 快速扫描（深度审查交给 cpp-code-review）
- [ ] 明显的空指针 / 越界风险
- [ ] 异常路径资源释放

## 输出格式

使用简体中文，输出**风险清单表**：

| 风险类型 | 等级 | 位置 | 描述 | 推荐修改 |
|---------|------|------|------|---------|

等级：高 / 中 / 低
