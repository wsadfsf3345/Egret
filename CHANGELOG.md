# 更新日志

本项目的版本号遵循 [语义化版本 2.0.0](https://semver.org/lang/zh-CN/)（`主版本.次版本.修订号`），
Git 标签格式为 `v主版本.次版本.修订号`（例如 `v0.0.1`）。

## 0.0.1 - 2026-12-18

首个公开版本，提供可加载到 Chrome / Edge 的 Manifest V3 扩展「Egret API Studio」。

### 新增

- **多工作区与请求管理**：多工作区切换、任意层级文件夹、多标签工作台、拖拽排序/移动、右键菜单、行内重命名与删除确认。
- **HTTP 请求调试**：支持 GET / POST / PUT / PATCH / DELETE / HEAD / OPTIONS；URL 与 Query 参数双向同步；Key-Value 编辑请求头与参数；支持 JSON / XML / HTML / 文本 / URL Encoded / multipart/form-data / 二进制请求体；内置 Bearer、Basic、API Key 认证助手。
- **环境变量**：多环境管理与切换、Secret 敏感标记、`{{变量}}` 替换、内置动态变量（时间戳、UUID、随机数等）。
- **响应查看器**：状态码/耗时/大小/MIME 摘要，JSON 美化与原始切换，HTML 沙箱预览，图片与二进制 hex 预览，大响应降级保护。
- **JSON 补全**：基于最近一次 JSON 响应、当前文档与常用字段的键补全，以及 `true / false / null` 值补全和语法诊断。
- **等效代码生成**：与真实发送共用请求准备逻辑的 cURL 生成器，支持解析/保留环境变量切换；基于 `CodeGenerator` 注册表可扩展新语言。
- **Markdown API 文档**：按工作区/文件夹/请求生成，包含目录、参数表格、认证摘要、cURL 示例与环境变量附录；支持预览/源码切换、目录锚点跳转与默认敏感信息脱敏。
- **导入 / 导出**：支持 Egret 工作区/集合/请求与 Postman Collection、Postman 环境文件。
- **架构与质量**：React 19 + TypeScript + Vite + Zustand + CodeMirror 6；后台 Service Worker 负责跨域请求；使用 `chrome.storage.local` 持久化数据；提供 Vitest 单元测试与真实 Edge 扩展 E2E 脚本。
