# TL-Agent Web Prototype

面向内部业务场景的 Web 版 Agent 前端原型。项目基于 **Vue 3 + Vite 6** 构建，一套代码同时承载用户端与管理端：用户端负责对话、专家、技能市场和自动化任务；管理端负责品牌、技能、专家、专家团、知识库、MCP 与插件等后台配置。

> 当前前端通过 Hermes 后端的 `/v1` 与 `/api` 接口驱动 Agent 能力。开发环境由 Vite Proxy 注入后端鉴权，浏览器端不会接触 API Key。

---

## 项目速览

| 项目 | 说明 |
| --- | --- |
| 前端框架 | Vue 3, `<script setup>` |
| 构建工具 | Vite 6 |
| 入口策略 | `5173` 挂载用户端，`5174` 挂载管理端 |
| 对话渲染 | `marked` + `DOMPurify` |
| 后端对接 | Hermes `/v1/runs`, `/v1/runs/{id}/events`, `/api/*` |
| 身份隔离 | `X-Hermes-Session-Key` 使用工号作为会话身份 |
| 鉴权方式 | `Authorization: Bearer <key>` 由 Proxy / Nginx 注入 |

---

## 系统入口

| 入口 | 地址 | 面向对象 | 主要能力 |
| --- | --- | --- | --- |
| 用户端 | `http://127.0.0.1:5173` | 普通内部用户 | 新建任务、历史对话、专家调用、专家团、技能安装、自动化任务 |
| 管理端 | `http://127.0.0.1:5174` | 管理员 / 运维配置人员 | 品牌设置、技能管理、专家管理、知识库、MCP 服务、插件重载 |

`src/main.js` 会根据当前端口选择挂载 `App.vue` 或 `AdminApp.vue`，因此不需要额外的路由库。

```mermaid
flowchart LR
  Browser["浏览器"]
  UserApp["用户端 App.vue<br/>127.0.0.1:5173"]
  AdminApp["管理端 AdminApp.vue<br/>127.0.0.1:5174"]
  Proxy["Vite / Nginx Proxy<br/>注入 Bearer Key"]
  Hermes["Hermes Backend"]
  Runs["/v1/runs<br/>Run + SSE"]
  Api["/api/*<br/>目录、技能、任务、MCP"]

  Browser --> UserApp
  Browser --> AdminApp
  UserApp --> Proxy
  AdminApp --> Proxy
  Proxy --> Hermes
  Hermes --> Runs
  Hermes --> Api
```

---

## 核心功能

### 用户端

- 以工号登录，按 `X-Hermes-Session-Key` 隔离任务、会话、技能安装与自动化任务。
- 通过 `/v1/runs` 创建 Agent 任务，并使用 `fetch + ReadableStream` 解析 SSE 流式事件。
- 支持专家与专家团调用，将专家人设、方法论、输出格式、技能和工具链组合后发送给后端。
- 支持技能市场与“我的技能”安装状态，用户可按需启用技能。
- 支持自动化任务：创建、暂停、恢复、删除、立即运行和查看运行记录。
- 支持简体中文 / English 用户界面，语言偏好按工号保存并可跨设备恢复。
- 账号菜单提供帮助文档、站内意见反馈和邮件联系入口。
- Agent 回复使用 Markdown 渲染，并通过 DOMPurify 做 XSS 防护。

### 管理端

- 配置品牌信息，包括公司名、页面标题、Logo 与 favicon。
- 管理 Web 创建的文本 SOP 技能，支持新增、编辑、删除和刷新。
- 管理专家、专家团、知识库目录，并发布到全局 Catalog。
- 知识库创建支持分段、高质量索引与混合检索配置；Embedding / Rerank 模型统一在模型管理登记。
- 模型管理按对话、Embedding、Rerank 分类，新增/编辑使用模块内整页工作区；管理员可配置真实 Base URL、API Key、协议模式和上下文长度，密钥只随保存请求发送且不会进入浏览器存储。
- 查看用户意见反馈，支持数量统计、类型筛选、关键词搜索和反馈详情。
- 接入 MCP 服务，支持管理端添加 URL 型 MCP Server。
- 支持重载服务端插件目录，让自写插件进入可选工具列表。

---

## 目录结构

```text
prototype-front-2/
├─ src/
│  ├─ App.vue                 # 用户端主界面
│  ├─ AdminApp.vue            # 管理端主界面
│  ├─ main.js                 # 根据端口选择挂载入口
│  ├─ styles.css              # 用户端样式
│  ├─ admin.css               # 管理端样式
│  ├─ catalogStore.js         # 管理目录归一化、合成、读写
│  ├─ catalogSeeds.js         # 默认专家、技能、知识库种子数据
│  ├─ api/
│  │  └─ runsClient.js        # Hermes /v1 与 /api 客户端
│  └─ assets/
│     └─ workbuddy-mark.svg   # 默认品牌标识
├─ scripts/
│  ├─ start-dev.cjs           # 后台启动用户端开发服务
│  └─ start-admin-dev.cjs     # 后台启动管理端开发服务
├─ vite.config.js             # Vite 配置与后端代理
├─ package.json               # 项目脚本与依赖
└─ README.md
```

---

## 本地开发

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

从模板复制一份再填值（`.env.local` 含密钥、不入库）：

```bash
cp .env.example .env.local
```

`.env.local` 内容：

```ini
HERMES_API_TARGET=http://127.0.0.1:8642
HERMES_API_KEY=<后端 API_SERVER_KEY>
```

说明：

- `HERMES_API_TARGET` 指向 Hermes 后端，或指向 SSH 隧道暴露出来的本地端口。
- `HERMES_API_KEY` 只在 Vite Node 侧读取，用于代理层注入 `Authorization`。
- `.env.local` 含敏感信息，不应提交到仓库。

### 3. 启动页面

```bash
npm run dev
```

打开用户端：

```text
http://127.0.0.1:5173
```

启动管理端：

```bash
npm run dev:admin
```

打开管理端：

```text
http://127.0.0.1:5174
```

也可以使用后台启动脚本：

```bash
npm run start:dev
npm run start:admin
```

后台脚本会把 Vite 输出写入：

- `vite-dev.log`
- `vite-dev.err.log`
- `vite-admin-dev.log`
- `vite-admin-dev.err.log`

---

## 构建与预览

```bash
npm run build
npm run preview
```

构建产物输出到 `dist/`。

生产部署建议：

- 使用 Nginx 或等价静态服务托管 `dist/`。
- 将 `/v1` 和 `/api` 反向代理到 Hermes 后端。
- 在反向代理层注入 `Authorization: Bearer <key>`。
- 由代理层处理 CORS、Origin、Referer 等跨域细节。
- 不要把后端 API Key 写入前端代码、构建产物或浏览器可见配置。

---

## 后端契约

### Run 与 SSE

```mermaid
sequenceDiagram
  participant UI as Web UI
  participant Proxy as Proxy
  participant Hermes as Hermes

  UI->>Proxy: POST /v1/runs
  Proxy->>Hermes: 注入 Authorization 后转发
  Hermes-->>Proxy: { run_id }
  Proxy-->>UI: { run_id }
  UI->>Proxy: GET /v1/runs/{run_id}/events
  Proxy->>Hermes: text/event-stream
  Hermes-->>UI: SSE events
```

关键点：

- 创建任务使用 `POST /v1/runs`。
- 流式事件使用 `GET /v1/runs/{run_id}/events`。
- 前端没有使用原生 `EventSource`，因为它不方便携带自定义请求头。
- `runsClient.js` 使用 `fetch` + `ReadableStream` 手动解析 SSE。

### 常用接口

| 接口 | 用途 |
| --- | --- |
| `GET /v1/skills` | 获取后端真实可用技能 |
| `GET /v1/toolsets` | 获取后端可用工具集 |
| `GET /api/catalog` | 读取全局管理目录 |
| `PUT /api/catalog` | 保存全局管理目录 |
| `GET /api/web-conversations` | 读取当前工号的会话列表 |
| `POST /api/web-conversations` | 保存当前工号的会话列表 |
| `GET /api/my-skills` | 获取当前工号已安装技能 |
| `PUT /api/my-skills` | 保存当前工号已安装技能 |
| `GET/PUT /api/user-preferences` | 读取 / 保存当前工号界面语言 |
| `POST /api/feedback` | 提交当前工号的站内意见反馈 |
| `GET /api/feedback` | 管理员读取用户意见反馈列表 |
| `GET /api/jobs` | 获取当前工号自动化任务 |
| `POST /api/jobs` | 创建自动化任务 |
| `POST /api/jobs/{id}/run-now` | 立即执行一次自动化任务 |
| `GET /api/jobs/{id}/output` | 查看自动化任务运行记录 |
| `GET /api/mcp-servers` | 获取 MCP 服务列表 |
| `POST /api/mcp-servers` | 新增 MCP 服务 |
| `POST /api/plugins/reload` | 重载服务端插件目录 |

---

## 数据与配置流

```mermaid
flowchart TD
  Seeds["catalogSeeds.js<br/>默认专家、知识库、技能"]
  Catalog["/api/catalog<br/>管理端发布目录"]
  Store["catalogStore.js<br/>归一化、合并、兜底"]
  User["用户端<br/>专家 / 专家团 / 知识库展示"]
  Admin["管理端<br/>编辑并发布"]

  Seeds --> Store
  Catalog --> Store
  Store --> User
  Admin --> Catalog
```

目录合成策略：

- 后端 Catalog 优先。
- 种子数据作为兜底，避免后端暂不可用时页面空白。
- 同名项目通过 `mergeByName` 去重。
- `enabled: false` 的项目不会在用户端展示。

---

## 安全注意事项

- 不要提交 `.env.local`、API Key、Token 或生产后端地址中的敏感凭证。
- 前端只发送 `X-Hermes-Session-Key`，不直接保存后端 Bearer Key。
- Markdown 回复必须继续经过 DOMPurify 清洗后再渲染。
- 管理端操作涉及全局目录、技能、MCP 与插件重载，建议后端继续做管理员校验。
- 如果 API Key 曾经暴露，应在后端重新生成并同步更新部署环境。

---

## 开发约定

- 继续沿用无路由、双入口端口分发的结构，除非后续真的需要复杂路由。
- 新增后端接口优先集中封装在 `src/api/runsClient.js`。
- 涉及专家、技能、知识库、品牌配置的数据结构，优先在 `catalogStore.js` 做归一化。
- 用户端样式放在 `src/styles.css`，管理端样式放在 `src/admin.css`。
- 代码注释保持短而具体，避免解释显而易见的语句。

---

## 常见问题

### 页面能打开，但接口 403 或无响应

检查 `.env.local` 中的 `HERMES_API_TARGET` 与 `HERMES_API_KEY` 是否正确；如果后端在远端机器上，确认 SSH 隧道或反向代理是否已连通。

### 管理端改了配置，用户端没有立刻更新

用户端在页面 focus / visibility change 时会刷新管理目录。可以切回页面、刷新页面，或确认 `/api/catalog` 是否保存成功。

### SSE 没有持续输出

检查 `/v1/runs/{run_id}/events` 是否返回 `text/event-stream`，以及代理层是否禁用了流式缓冲。

### 技能市场为空

用户端技能市场来自 `GET /v1/skills`。先确认 Hermes 后端是否已暴露真实技能列表；接口失败时前端会兜底为空数组。
