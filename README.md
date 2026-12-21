# Egret API Studio

当前版本：`v0.0.7`（版本历史见 [CHANGELOG.md](./CHANGELOG.md)）。

硬核 IDE 风格的浏览器 API 调试扩展（Chrome / Edge，Manifest V3）。  
在浏览器里像使用 JetBrains IDE / VS Code 一样管理、发送、调试 HTTP 请求，并把接口定义自动整理为可分享的 Markdown API 文档与等效 cURL 命令。

> 所有工作区、环境变量和请求数据只保存在本机浏览器存储中，不经过任何第三方服务器。

---

## 功能一览

- **多工作区**：新建、重命名/编辑、复制、删除工作区，各自维护独立的请求、文件夹、环境与标签页；新建或编辑工作区时可选择主题颜色（预设色板或自定义取色），主题颜色会作为状态栏左侧工作区标签的背景色，并同步用于标题栏工作区图标与工作区列表色块；工作区描述会写入 API 文档。
- **侧边栏视图切换**：点击侧边栏标题弹出视图菜单，在「资源管理器 / 环境 / 历史」之间切换，菜单项显示环境数量与历史条数，支持 `Esc` 或点击外部关闭。
- **资源管理器**：任意层级文件夹与请求的树形管理，支持展开/折叠、折叠全部、右键菜单、行内重命名、拖拽移动到文件夹或根目录、删除确认、集合导出；请求行会标记最近一次发送状态。
- **调用历史**：按工作区记录每次请求的方法、名称、最终 URL、状态码或错误、耗时、响应大小与时间，持久化到本地存储；在「历史」视图展开可查看详情并打开原请求，也可一键清空当前工作区历史。
- **多标签工作台**：可同时打开多个请求标签，支持右键关闭当前/其他/全部、为单个请求生成文档；标签超出可用宽度时显示 `>>` 溢出按钮，点击弹窗列表查看并切换/关闭无法完整显示的标签页；空工作区展示带统计和快捷入口的概览页。
- **主题切换与自定义主题**：标题栏「视图」菜单内置深色、白色、淡黄色（护眼）三套主题，并支持自定义主题：可在调色板弹窗中调整背景色、面板色、文字色与强调色，修改实时应用到整个界面并持久化保存；界面与 CodeMirror 编辑器高亮会随主题同步切换。
- **拆分编辑器**：支持左右拆分与上下拆分，每个拆分窗格拥有独立标签栏、请求编辑器与响应面板，可独立打开/关闭/切换请求；点击窗格即可切换焦点，资源管理器与状态栏跟随焦点窗格；随时可通过「合并拆分」去重合并回单页。
- **搜索与替换**：标题栏「搜索」菜单提供「搜索请求…」（`Ctrl + Shift + F`）与「搜索并替换…」（`Ctrl + Shift + H`）。可按请求标题、URL、Query 参数、请求头、请求体、认证、请求描述与环境变量搜索，支持字段范围、HTTP 方法、时间范围（最近 24 小时 / 7 天 / 30 天）、区分大小写与正则筛选；结果显示请求方法、字段位置、高亮片段与时间，点击结果直接打开请求并定位到对应标签（环境变量结果打开环境变量弹窗）。搜索并替换支持批量替换请求标题、URL、参数、请求头、请求体、认证（Bearer Token、Basic 用户名/密码、API Key 名称/值）、描述及环境变量名/值，替换前预览命中数量；环境变量改名时自动同步 `{{旧变量名}}` 引用，正则模式支持捕获组。
- **请求编辑器**：
  - `GET / POST / PUT / PATCH / DELETE / HEAD / OPTIONS`
  - URL 输入框与 Query 参数表**双向同步**（保留已禁用参数行；`{{变量}}` 占位符不会被 URL 编码破坏）
  - Key-Value 表格编辑 Query 参数与请求头（启用/禁用、删除、添加）；查询参数、请求头与认证提示均支持「关闭」（当前会话隐藏）与「关闭且不再提示」（持久化隐藏）
  - 请求体：`none`、JSON、XML、HTML、纯文本、`application/x-www-form-urlencoded`、`multipart/form-data`（文本字段 + 文件字段）、二进制文件上传
  - 认证助手：无认证、Bearer Token、Basic Auth（发送时自动 Base64）、API Key（Header 或 Query）
  - 每个请求可维护独立的 Markdown 说明（会作为接口描述写入文档）
  - `Ctrl + Enter` 发送；`Ctrl + N` 新建请求；标题栏「更新于」旁的箭头可随时关闭或重新打开响应面板
- **环境变量**：
  - 多环境切换；侧边栏「环境」视图支持新建、重命名、复制、删除、设为当前环境，并可展开环境直接编辑变量（启用/禁用、**Secret 敏感标记**与值明文显隐）；原环境管理弹窗仍可从标题栏打开
  - **变量重命名自动替换**：在侧边栏环境视图或环境变量弹窗中修改变量名并提交后，弹窗询问是否自动替换当前工作区内的全部 `{{旧变量名}}` 引用；选择「是，自动替换」会同步更新 URL、参数、请求头、请求体、认证、说明、环境变量值及其他环境中的同名变量定义
  - 变量语法 `{{变量名}}` 可用于 URL、参数、请求头、请求体与认证
  - 内置动态变量：`{{$timestamp}}`、`{{$isoTimestamp}}`、`{{$uuid}}`、`{{$randomInt}}`、`{{$randomBoolean}}`
  - 未定义的变量会以 toast 警告并按原样发送
- **响应查看器**：
  - 状态码、耗时、大小、MIME 摘要；状态码仅以语义色文字展示（无背景无边框）；「响应体 / 响应头 / 生成代码」页签栏与下方内容工具栏分层；长响应代码在面板内纵向 / 横向滚动查看
  - 响应体工具栏提供自动换行、JSON 美化/原始切换、HTML 预览/源码切换、复制与下载；JSON 无效时自动降级为纯文本
  - HTML 沙箱 iframe 预览（`sandbox=""`，禁用脚本）与源码切换
  - 图片内联预览（棋盘格背景）；二进制响应十六进制转储
  - 纯文本 / 代码 / JSON / XML / HTML / JS / CSS / Markdown 语法高亮（CodeMirror 6）
  - 自动换行：请求体、响应体、生成代码、请求说明、Markdown 预览/源码及大响应纯文本默认软换行，可通过状态栏开关、各工具栏按钮或 `Alt + Z` 随时开启/关闭
  - 大响应保护：> 300 KB 停用高亮、> 1.5 MB 改为纯 `<pre>`、超过 8 MB 截断并标记
  - 响应体复制与下载（按 MIME 推断扩展名）
- **JSON 补全**（请求体 JSON 编辑器）：
  - 属性键补全：最近一次响应 JSON 的字段（广度优先提取嵌套键与类型）＞ 当前文档已有字段（对不完整 JSON 也能宽松提取）＞ 常用字段
  - 值补全：`true / false / null`
  - 接受键补全时自动补全 `": ` 并处理自动闭合的引号；支持 `Ctrl + Space` 手动触发
  - JSON 语法错误行内诊断、一键格式化、合法性状态提示
- **生成等效代码**：
  - 与真实发送共用 `prepareRequest` 逻辑（变量解析、认证、Content-Type 自动补全），保证 cURL 命令与实际请求一致
  - 支持解析/保留环境变量切换；可切换生成器、复制代码
  - 基于 `CodeGenerator` 注册表，新语言生成器可直接插拔（见下文）
- **API 文档生成**：
  - 根据工作区、文件夹或单个请求生成 Markdown 文档；包含目录、接口地址、说明、Query/Headers 表格、请求体、认证摘要、cURL 示例、环境变量附录
  - 预览（GFM 表格、任务列表、代码高亮、目录锚点平滑跳转）与 Markdown 源码双视图；支持复制与下载 `.md`
  - 目录锚点使用 `github-slugger` 对最终文档顺序计算，与预览/`rehype-slug` 完全一致
  - **默认脱敏**：认证摘要与 `Secret` 环境变量始终以 `••••••••` 展示；cURL 与请求头表格中的字面量敏感值（Bearer/Basic Token、API Key、Cookie 等）默认遮蔽，`{{变量}}` 占位符原样保留
  - 可勾选「包含 cURL 示例」与「在 cURL 中解析环境变量」；勾选解析后 cURL 与请求头会写入真实变量值，界面会显示警告
- **导入 / 导出**：
  - 导出当前工作区（`.egret.json`，包含全部环境变量）、当前请求（`.egret-request.json`）；资源管理器可导出集合/文件夹
  - 导入 Egret 工作区 / 集合 / 请求 JSON，以及 **Postman Collection** 与 **Postman 环境文件**；导入时重建全部内部 ID，避免冲突
- **IDE 风格界面**：紧凑 12px 字号、纯色工作区背景，支持深色 / 白色 / 淡黄色 / 自定义主题；左上角仅保留 LOGO，提供「应用 / 编辑 / 视图 / 搜索 / 帮助」标题栏菜单，并在搜索与帮助之间预留「工具 / 扩展 / 工作区 / 高级」菜单占位按钮；可拖拽分栏（资源管理器宽度、主区域左右 / 上下拆分与请求/响应分割，布局持久化到 `localStorage`），窄窗口自动切换为上下分栏。
- **关于 / 设置侧边栏**：「帮助 → 关于」打开右侧关于侧边栏，展示版本、应用信息、核心能力与灰色文件夹插图；「应用 → 打开设置…」提供设置占位入口（暂未实现）。

---

## 快速开始

环境要求：Node.js ≥ 20.19（Vite 8 要求；推荐 22/24）与 npm；浏览器推荐最新版 Chrome 或 Edge。

```bash
npm install

# 开发（普通网页模式，热更新；使用页面直接 fetch，目标接口需允许 CORS）
npm run dev

# 类型检查 + 生产构建，输出到 dist/
npm run build

# 单元测试（Vitest）
npm test

# 构建 + 在本地 Edge 中加载真实扩展做端到端验证（可用 EGRET_BROWSER 指定其他 Chromium 浏览器）
npm run test:e2e
```

### 作为浏览器扩展加载

1. 执行 `npm run build`。
2. 打开 `chrome://extensions`（Chrome）或 `edge://extensions`（Edge），开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择本项目的 `dist` 目录。
4. 建议把 Egret 图标固定到工具栏；点击图标会在新标签页打开 API Studio（`chrome-extension://<id>/index.html`）。
5. 修改代码后重新 `npm run build`，并在扩展管理页点击「重新加载」。

> 扩展权限：`storage`、`unlimitedStorage`、`clipboardRead`、`http://*/*`、`https://*/*`。`clipboardRead` 用于「编辑 → 粘贴」读取剪贴板文本。  
> 跨域请求由后台 Service Worker 发起，因此不受普通网页 CORS 限制；扩展页面本身不直接访问目标 API。

### 重新生成图标（可选）

```bash
npm run icons   # scripts/generate-icons.mjs 使用 sharp 从矢量源生成 16/32/48/128 PNG 到 public/icons
```

---

## 使用说明

### 顶部菜单栏

- 左上角仅保留 LOGO，右侧依次为「应用 / 编辑 / 视图 / 搜索 / 工具 / 扩展 / 工作区 / 高级 / 帮助」文字菜单；其中「工具 / 扩展 / 工作区 / 高级」当前仅提供前端外观，暂未绑定具体功能。
- **应用**：打开设置（占位侧边栏）、新建请求（`Ctrl + N`，创建后自动进入行内重命名并打开）、关闭当前请求标签、新建根文件夹（自动进入行内重命名）、新建浏览器标签页（通过 `chrome.tabs.create` 打开新的扩展页面，非扩展环境退化为 `window.open`）。
- **编辑**：撤销、恢复、复制、粘贴，仅作用于当前聚焦的文本输入框或 CodeMirror 编辑器；没有可编辑目标或剪贴板被拒绝时会 toast 提示。
- **视图**：切换深色 / 白色 / 淡黄色主题，或打开「自定义主题…」调色板弹窗；编辑器布局提供「左右拆分」「上下拆分」与「合并拆分」，菜单中以勾选标记当前主题与拆分方向，并显示拆分窗格的标签数量。
- **搜索**：打开搜索弹窗（`Ctrl + Shift + F`）或搜索并替换弹窗（`Ctrl + Shift + H`）；在弹窗中可切换「搜索 / 搜索并替换」模式，按范围、方法、时间、大小写与正则筛选，并执行批量替换。
- **帮助**：关于，打开右侧「关于」侧边栏；可点击关闭按钮或按 `Esc` 关闭。打开任意标题栏下拉菜单后也可按 `Esc` 关闭。

### 主题与自定义主题

- 标题栏「视图」菜单可选择深色、白色、淡黄色三套内置主题，选择后立即生效并持久化到本地存储。
- 选择「自定义主题…」打开调色板弹窗，可分别调整背景色、面板色、文字色与强调色，修改会实时应用到整个界面与 CodeMirror 编辑器高亮，并同步显示预览；「恢复默认」可还原四项默认配色。自定义主题根据背景明暗自动派生边框、浮层与语法高亮配色。
- 主题配置保存在 `theme` 字段中，刷新或重新打开扩展后保持；旧版本数据缺少该字段时自动使用深色主题。

### 拆分编辑器

- 在「视图」菜单点击「左右拆分」或「上下拆分」将主区域拆分为两个编辑器窗格；左右拆分时每个窗格内部默认上下排列请求与响应，上下拆分时默认左右排列。
- 每个窗格拥有独立标签栏，可独立打开、切换与关闭请求；点击窗格会将其设为焦点窗格，资源管理器中的请求打开目标、状态栏与标题栏均跟随焦点窗格。
- 新建拆分时会自动在拆分窗格中打开当前焦点请求并聚焦新窗格；再次选择拆分方向可调整布局方向并保留两个窗格的标签。
- 点击「合并拆分」将两个窗格的标签去重合并回单页，并按焦点窗格恢复活动标签；关闭全部标签的拆分窗格会显示空状态与「合并拆分」快捷按钮。

### 搜索与替换

- 标题栏「搜索」菜单中点击「搜索请求…」或按 `Ctrl + Shift + F` 打开搜索弹窗；点击「搜索并替换…」或按 `Ctrl + Shift + H` 打开并直接进入替换模式。弹窗内也可随时切换「搜索 / 搜索并替换」。
- **搜索范围**：可分别勾选请求标题、URL、Query 参数、请求头、请求体、认证、请求描述与环境变量；支持按 HTTP 方法和请求最后修改时间（全部时间 / 最近 24 小时 / 最近 7 天 / 最近 30 天）筛选，并支持区分大小写与 JavaScript 正则表达式。
- **结果列表**：展示请求方法（或环境图标）、请求/环境名称、字段位置（如「认证 · Bearer Token」「Query 参数值 · foo」）、高亮匹配片段、匹配次数与相对时间；点击结果会打开对应请求并切换到匹配字段所在标签（参数 / 请求头 / 请求体 / 认证 / 文档），点击环境变量结果会打开环境变量弹窗。
- **搜索并替换**：替换范围同样按 8 类目标勾选，输入替换文本后实时预览将替换的总处数、涉及请求数与环境数；点击「全部替换」应用到当前工作区并 toast 汇总替换数量。替换请求时同样遵守方法 / 时间筛选条件，环境变量替换不受二者限制。
- **认证 Token 与变量**：认证范围覆盖 Bearer Token、Basic 用户名/密码以及 API Key 名称与值；环境变量范围覆盖变量名与变量值，修改变量名时会自动同步工作区中的 `{{旧变量名}}` 引用，避免请求失效；正则模式支持 `$1` 等捕获组替换，普通文本模式按字面量替换。
- 替换后请求的 `updatedAt` 会刷新，搜索建议、时间筛选与请求编辑器中的 URL / 认证字段会实时同步。

### 自动换行

- 默认开启：请求体（JSON / XML / HTML / 纯文本）、响应体、生成代码、请求说明、Markdown 文档预览/源码以及大响应纯文本会自动软换行，避免长行横向溢出。
- 随时开关：状态栏右侧的「自动换行：开/关」按钮、请求体 / 响应 / 文档工具栏中的「自动换行」按钮，或全局快捷键 `Alt + Z`。
- 开关状态保存在本地存储中，刷新或重新打开扩展后保持。

### 标签页溢出与响应工具栏

- 打开的请求标签超出标签栏可用宽度时，右侧出现 `>>` 溢出按钮并显示隐藏数量；点击后在弹窗列表中展示当前无法完整显示的标签页，可点击切换（自动滚动到可视区域）或关闭，按 `Esc` 或点击外部关闭弹窗。
- 响应区第一行仅保留「响应体 / 响应头 / 生成代码」页签；响应体的自动换行、美化/原始、HTML 预览/源码以及复制/下载位于第二行独立工具栏中，生成代码页签则在代码面板工具栏中提供语言、变量解析与自动换行操作。
- 请求标题栏「更新于」右侧的箭头用于关闭或重新打开响应面板：收起后请求编辑区占满宽度并隐藏分隔条，再点一次恢复此前面板尺寸与内容。

### 工作区与请求

- 左上角标题栏的工作区下拉可切换、新建、重命名/编辑、复制、删除工作区。新建或编辑工作区时可在「主题颜色」中选择预设色或自定义取色，弹窗内会实时预览状态栏工作区标签；状态栏左侧工作区标签背景即使用当前工作区主题色（默认工作区沿用 v0.0.1 的经典蓝 `#3574f0`），并在刷新与导出/导入后保留。
- 侧边栏标题可点击切换「资源管理器 / 环境 / 历史」视图：资源管理器顶部按钮提供新建请求、新建根文件夹、折叠全部；环境视图顶部按钮提供新建环境与打开环境管理弹窗；历史视图顶部按钮可清空当前工作区调用历史。
- 资源管理器的文件夹与请求行悬停按钮/右键菜单提供新建子项、重命名、导出、删除等操作。
- 直接拖动条目即可移动到其他文件夹或根目录（放置目标会高亮）。
- 所有编辑都会**自动保存**；刷新或重新打开扩展后恢复。

### URL 与 Query 参数同步

- 在 URL 输入框中输入 `?foo=bar&x=1` 并离开输入框后，会解析为参数表行；已禁用的参数行会保留在表格末尾。
- 在参数表中修改/新增/禁用/删除行，会实时重建 URL 输入框。
- 参数值与键中的 `{{变量}}` 原样保留，发送或生成代码时再解析。

### 环境变量

- 标题栏环境下拉可快速切换环境或打开「管理环境变量…」；侧边栏「环境」视图与弹窗均支持新建、复制、删除（带确认）、设为当前环境，侧边栏中还可直接展开环境编辑变量并自动保存。
- 在任意界面修改变量名（失焦或按 `Enter` 提交）后，会弹出「修改变量名称」确认框询问是否自动替换工作区中的引用：选择「是，自动替换」将把当前工作区所有 `{{旧变量名}}` 占位符替换为 `{{新变量名}}`，并同步更新其他环境中使用旧名称的变量定义；选择「否，不替换」则仅保留变量名本身的修改。
- 每次发送请求（包括请求准备失败与网络错误）都会写入当前工作区的「历史」视图，刷新或重开扩展后保留；删除工作区时对应历史一并清除。
- Secret 变量在表格中默认以密码形式显示，可点击眼睛图标临时查看；在 API 文档中始终脱敏。
- 变量替换为单层替换（变量值内的 `{{...}}` 不会再次展开）；未定义的变量按原样保留，并在发送时以 toast 警告。

### 认证

- 认证助手生成的头/参数**不会覆盖**你在请求头或参数表中手动填写的同名项（例如显式 `Authorization` 头优先）。
- Basic Auth 在发送时按 UTF-8 进行 Base64 编码；在未解析变量的 cURL 中以 `--user 'user:pass'` 形式保留。

### JSON 补全

1. 先向接口发送一次请求，获得 JSON 响应（作为补全数据源）。
2. 在请求体（JSON 类型）编辑器中将光标放到键/值位置后按 `Ctrl + Space`；继续键入字段名时也会自动弹出补全。
3. 属性键位置会按来源分组排序：`响应字段` > `当前文档` > `常用字段`；每个候选项带有推断类型。
4. 值位置提供 `true / false / null`。

### API 文档

- 标题栏「API 文档」生成整个工作区的文档；请求标签右键、文件夹右键或资源管理器菜单可生成特定范围的文档。
- 文档内容来自请求的 URL、Query、Headers、Body、Auth 摘要、请求说明（`文档` 标签页）以及工作区/文件夹描述。
- 默认输出 cURL 示例但**不解析环境变量**，并遮蔽 cURL 与请求头表格中的字面量凭据，适合直接分享或提交到代码仓库。
- 勾选「在 cURL 中解析环境变量」后，cURL 与请求头会写入当前环境的真实变量值与凭据（认证摘要与 Secret 变量仍保持脱敏），界面会显示黄色警告，请自行确认分享范围。

### 导入 / 导出格式

| 类型 | 识别特征 | 说明 |
| --- | --- | --- |
| Egret 工作区 | `format: "egret-workspace"` | 新建为独立工作区；重名自动追加「副本」 |
| Egret 集合 | `format: "egret-collection"` | 合并到当前工作区（追加根节点） |
| Egret 请求 | `format: "egret-request"` | 追加到当前工作区并打开 |
| Postman Collection | 顶层含 `info` 对象与 `item` 数组（v2.x） | 递归转换文件夹、URL/Query、Headers、auth（bearer/basic/apikey）、raw/urlencoded/formdata 请求体、说明 |
| Postman 环境 | 含 `values` 数组，且 `_postman_variable_scope: "environment"`（或无 `info`/`item` 字段） | 追加环境到当前工作区；保留 `enabled` 与 `type: "secret"` 标记 |

> 需要备份或迁移环境变量时，导出包含该环境的工作区（`.egret.json`）即可；导入后环境随工作区一起恢复。

---

## 架构说明

```
Egret/
├─ public/
│  ├─ manifest.json          # MV3 清单
│  └─ icons/                 # 脚本生成的扩展图标
├─ scripts/
│  ├─ generate-icons.mjs     # sharp 图标生成
│  └─ e2e-extension.mjs      # Playwright + 本地 Edge 加载真实扩展的端到端检查
├─ src/
│  ├─ background.ts          # Service Worker：监听 EGRET_HTTP 消息并执行 fetch
│  ├─ main.tsx / App.tsx     # 入口、启动等待、三栏布局与弹窗挂载
│  ├─ types.ts               # 领域模型（Workspace / Folder / ApiRequest / Environment / Wire*）
│  ├─ lib/
│  │  ├─ request.ts          # URL/参数同步、变量替换、prepareRequest（发送与 cURL 共用）
│  │  ├─ codegen/index.ts    # CodeGenerator 接口、cURL 生成器与注册表
│  │  ├─ httpCore.ts         # fetch 执行核心、响应识别、截断、base64 编解码
│  │  ├─ transport.ts        # 扩展消息通道（失败降级直接调用 handleHttpRequest）
│  │  ├─ storage.ts          # Zustand 存储适配：chrome.storage.local / localStorage
│  │  ├─ docs.ts             # Markdown 文档生成、目录锚点计算、敏感信息脱敏
│  │  ├─ importExport.ts     # Egret / Postman 导入导出
│  │  ├─ jsonCompletion.ts   # JSON 上下文分析、字段推断与 CodeMirror 补全源
│  │  ├─ editorExtensions.ts # CodeMirror 语言、主题、lint 与补全接线
│  │  ├─ textEditing.ts      # 编辑菜单：输入框 / CodeMirror 撤销恢复复制粘贴
│  │  ├─ uiEvents.ts         # 行内重命名与请求编辑区标签定位的界面事件
│  │  ├─ workspaceColors.ts  # 工作区主题色预设、规范化与前景色对比计算
│  │  ├─ theme.ts            # 深色/白色/淡黄色/自定义主题色板、规范化与 CSS 变量应用
│  │  ├─ panes.ts            # 拆分窗格纯函数：打开目标、关闭标签、拆分/合并与状态规范化
│  │  ├─ search.ts           # 工作区搜索与替换纯函数：字段遍历、匹配、时间/方法筛选与预览计数
│  │  ├─ layoutStorage.ts    # react-resizable-panels 布局持久化适配器
│  │  ├─ tree.ts             # 不可变树操作
│  │  ├─ format.ts / download.ts / defaults.ts / id.ts
│  │  └─ __tests__/          # Vitest 单元测试
│  ├─ store/
│  │  ├─ useAppStore.ts      # Zustand + immer + persist：所有业务动作与持久化
│  │  └─ selectors.ts        # 当前工作区 / 当前请求 / 响应选择器
│  ├─ components/            # TitleBar / Explorer / EditorPane / RequestTabs / ThemeDialog / SearchDialog / RequestEditor / ResponsePanel ...
│  ├─ hooks/useMediaQuery.ts
│  └─ styles/global.css      # 全部主题与组件样式
├─ vite.config.ts            # 双入口：index.html + background.ts（输出 dist/background.js）
└─ tsconfig.json
```

### 请求发送链路

1. UI 调用 `useAppStore.sendRequest(requestId)`。
2. `prepareRequest(request, workspace, { resolveVariables: true })` 解析环境变量与动态变量、合并 Query、应用认证助手、补全 `Content-Type`，生成与传输无关的 `WireRequest`。
3. 扩展环境下 `transport.ts` 通过 `chrome.runtime.sendMessage({ type: 'EGRET_HTTP', payload: wireRequest })` 交给 `background.ts`；Service Worker 调用 `handleHttpRequest` 执行 `fetch`，把结构化 `WireResult` 传回页面。
4. 非扩展环境（开发服务器）直接调用 `handleHttpRequest`。
5. `httpCore` 读取流式响应体（上限 8 MB，超出即取消读取并标记截断），按 MIME 判定 `json / image`，对非文本 MIME 做内容嗅探（无 NUL 字节则按文本处理），其余为 `binary` 或 `empty`；文本优先按响应声明的 `charset` 解码并回退到 UTF-8。

### 数据持久化

- Zustand persist 键：`egret-api-studio-v1`，仅持久化 `workspaces`、`activeWorkspaceId` 与 `wordWrap`（自动换行开关）；响应、弹窗、toast 等临时状态不持久化。
- 扩展内写入 `chrome.storage.local`；普通网页环境退化为 `localStorage`。
- 分栏布局保存在 `localStorage`：`egret-layout-explorer`（资源管理器宽度）、`egret-layout-main-h`（水平分割）、`egret-layout-main-v`（窄窗口垂直分割）。
- 请求体中的文件以 Base64 保存在对应请求的 `form` 项或 `binary` 字段中，会随工作区一起导出；注意不要导入来源不明的超大工作区文件。

### 新增代码生成器

在 `src/lib/codegen/index.ts` 中实现 `CodeGenerator` 并加入 `codeGenerators` 数组即可：

```ts
import { prepareRequest } from '../request';

export const fetchGenerator: CodeGenerator = {
  id: 'javascript-fetch',
  label: 'JavaScript fetch',
  language: 'JavaScript (fetch)',
  highlight: 'javascript', // 'shell' | 'javascript' | 'plain'，用于编辑器高亮
  generate({ request, workspace, resolveVariables }) {
    const { request: wire } = prepareRequest(request, workspace, { resolveVariables });
    const headers = JSON.stringify(Object.fromEntries(wire.headers), null, 2);
    const body = wire.body.kind === 'text' ? `\n  body: ${JSON.stringify(wire.body.text)},` : '';
    return `await fetch(${JSON.stringify(wire.url)}, {\n  method: ${JSON.stringify(wire.method)},\n  headers: ${headers},${body}\n});`;
  },
};

export const codeGenerators: CodeGenerator[] = [curlGenerator, fetchGenerator];
```

- 响应区「生成代码」页签的语言下拉会自动读取注册表；`prepareRequest` 已处理变量、认证、Content-Type 与请求体形态，生成器只需负责序列化。
- `CodegenContext.maskSecrets` 可供生成器在分享场景（如文档）中遮蔽字面量凭据；cURL 生成器已实现。
- 当前 Markdown 文档固定输出 cURL 示例；如需在文档中加入其他语言，可复用注册表扩展 `src/lib/docs.ts` 的 `renderRequest`。

若要支持新的请求体类型：在 `src/types.ts` 的 `BodyType` 与 `WireBody` 增加分支，再在 `defaults.ts`（默认值与 Content-Type）、`request.ts`（`prepareRequest`）、`httpCore.ts`（构造 `BodyInit`）、`BodyTab.tsx`（编辑 UI）、`docs.ts`（文档渲染）中补充处理。

---

## 测试与验证

- `npm test`：Vitest 单元测试，覆盖 URL/Query 同步、变量替换、`prepareRequest`（认证/各种请求体/错误校验）、cURL 生成与脱敏、Markdown 文档与目录锚点（含检测多行代码块问题）、JSON 上下文分析与补全源、JSON 宽松字段提取、Egret 导入导出往返、Postman Collection/环境转换、`httpCore` 实际 HTTP 请求（JSON/文本/图片/二进制/multipart）、格式化辅助函数、工作区搜索（字段范围 / 方法 / 时间 / 大小写 / 正则）、搜索替换预览与执行（含认证 Token、环境变量与变量引用同步）等。
- `npm run test:e2e`：先构建 `dist/`，再用 `scripts/e2e-extension.mjs` 启动本机 Edge 并加载未打包扩展，访问内置 mock API 服务器（无任何 CORS 响应头）验证：
  - 扩展页面加载、MV3 Service Worker 运行、后台跨域 fetch 真正生效
  - 左上角仅保留 LOGO、应用/编辑/视图/搜索/帮助菜单、应用菜单新建请求/关闭请求/新建文件夹/新建浏览器标签页、编辑菜单粘贴/复制/撤销/恢复
  - 搜索菜单与搜索弹窗：8 类搜索范围、方法 / 时间筛选、区分大小写与正则、结果高亮与点击定位标签、环境变量结果打开环境弹窗
  - 搜索并替换：Bearer Token 与环境变量值替换、替换数量预览、替换后实时更新请求编辑器与搜索结果
  - 视图菜单主题切换（白色 / 淡黄色 / 自定义四色调色板实时生效 / 深色）、主题刷新后持久化
  - 视图菜单左右拆分 / 上下拆分 / 合并拆分、拆分窗格独立标签栏与焦点切换、合并恢复单页
  - 帮助 → 关于侧边栏（版本号、灰色文件夹插图）、应用 → 设置占位侧边栏、Esc 关闭菜单与侧边栏
  - 视图菜单项完整性与 Esc 关闭菜单
  - 空白工作区概览页纯色背景
  - URL/参数双向同步、发送、响应渲染（JSON/文本/HTML 沙箱/图片/二进制/404/网络错误）
  - 环境新建、Secret 标记、切换激活并解析 `{{baseUrl}}`、变量重命名弹窗提示与工作区引用自动替换
  - 侧边栏视图切换（资源管理器 / 环境 / 历史）、环境视图新建/变量编辑与重命名提示/切换/删除、历史记录展示与刷新后持久化
  - JSON 补全（响应字段来源）、生成代码（解析/保留变量切换）
  - 文档预览、7 个目录锚点全部可定位并可滚动、代码高亮、默认脱敏、Markdown 源码视图
  - 文件夹/请求新建与重命名、刷新后 `chrome.storage.local` 持久化恢复
  - 工作区导出下载、Postman Collection 界面导入、多工作区新建/切换/数据隔离
  - 页面与 Service Worker 控制台无异常错误
- 可配置环境变量：`EGRET_BROWSER`（浏览器可执行文件路径，默认 `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`）、`EGRET_SHOTS`（截图输出目录，默认系统临时目录下的 `egret-e2e`）。

---

## 已知限制

- **浏览器 `fetch` 约束**：即使扩展拥有全站点 host 权限，Fetch 规范仍禁止或由浏览器接管部分请求头（如 `Host`、`Content-Length`、`Connection`、`Cookie` 等），这些头可能被忽略或覆盖；`credentials: 'omit'` 表示不会自动携带站点 Cookie（如需 Cookie 认证，可在请求中手动添加 Cookie 头或改用 Token 认证）。
- **GET / HEAD 请求体**：浏览器不允许 `GET`/`HEAD` 携带 body；编辑器允许填写，但发送前会给出中文校验错误，生成代码时也会跳过。
- **CORS**：只有通过扩展（Service Worker）访问时才绕过 CORS；`npm run dev` 普通网页模式直接由页面 `fetch`，受目标服务器 CORS 策略约束。
- **响应大小与性能**：超过 8 MB 的响应体只保留前 8 MB 并标记截断；> 300 KB 停用编辑器高亮；> 1.5 MB 改用纯文本展示。
- **超时**：默认 60 秒且暂未在 UI 中开放自定义。
- **变量解析**：单层替换，不支持变量值内递归引用其他变量；同名动态变量（`$timestamp` 等）会覆盖环境中的同名变量。
- **认证摘要与 Secret 变量**：在 API 文档中始终脱敏，无法通过「解析环境变量」开关输出明文；如确需在文档中展示请手工填写。
- **HTML 预览**：使用 `sandbox=""` 的 iframe，脚本、表单提交、外部插件等全部被禁用，仅用于安全地查看静态内容。
- **剪贴板**：扩展清单声明 `clipboardRead` 以支持「编辑 → 粘贴」；复制在扩展内通过用户手势触发 `navigator.clipboard.writeText` 并带回退方案，仍失败时会 toast 提示，可手动选择文本复制。
- **请求体文件**：文件内容以 Base64 存储，且会随工作区导出而进入导出 JSON；大文件会显著增大存储与导出体积。
- **文档脱敏范围**：默认遮蔽认证配置、Secret 环境变量、cURL 中的认证头/常见敏感头（Authorization、Cookie、API Key、Token 等）以及请求头表格中的同名敏感头；不会猜测并改写请求体或 URL 普通查询参数中手工写入的明文秘密，分享前请自行检查。
- **Markdown 文档**：cURL 与代码示例当前仅内置 cURL 生成器；导入支持 Postman Collection v2.x 的常用字段，不包含 Postman 脚本（Pre-request Script / Tests）、代理、证书等高级配置。
