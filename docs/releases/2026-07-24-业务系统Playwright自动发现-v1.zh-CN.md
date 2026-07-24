# 业务系统 Playwright 自动发现 v1

## 变更

- 后台“注册并自动发现”改为异步任务：连接保存后立即展示发现进度，不再等待同步探测完成。
- 页面轮询管理员可见的发现任务，展示排队、登录、文档探测、页面探索、资源分析、接口验证和发布阶段及百分比。
- 正在运行的任务支持停止；系统行在发现期间禁用测试、重新发现和删除，避免连接目录与运行任务竞争。
- 系统列表显示已发布操作数、当前任务消息、失败原因或完成摘要；刷新页面后可从服务端任务记录恢复进度。
- 新增复杂设备管理实验页，包含部门字典、POST 查询、分页、详情和删除按钮，用于验证自动探索只触发读取动作。
- 未引入或使用 Graphify。

## 文件

- `src/BusinessSystemsAdmin.vue`
- `src/LabApp.vue`
- `src/api/runsClient.js`
- `docs/releases/2026-07-24-业务系统Playwright自动发现-v1.zh-CN.md`
- 后端 `docs/releases/WORK.md`

## 验证与部署

- 两份 Vue SFC 解析通过。
- 本任务唯一一次 `npm run build` 通过，共转换 619 个模块；最终资源为 `index-CAGCp3L-.js`、`index-nKXGEzy6.css` 和 `answerChartRuntime-CvBwvmlO.js`。
- 后端 Playwright 集成测试已验证复杂实验页的登录、GET/POST 查询、分页、详情依赖和删除请求零触发。
- 前端源码与构建产物按哈希资源优先、`index.html` 最后覆盖的顺序发布；不修改或 reload nginx。
- `dist` 可由源码重建，未产生非 Git backup；代码和文档保持未提交，未执行 commit/push。
