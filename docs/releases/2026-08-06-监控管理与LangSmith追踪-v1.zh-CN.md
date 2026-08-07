# 监控管理与 LangSmith 追踪 v1

## 变更

- 管理后台新增“监控管理”，固定地址 `/admin/monitoring`。
- 页面提供运行概览、Run 追踪、告警事件、监控设置四个页签。
- 运行概览展示 Run 总数、运行中、成功率、P95 耗时、Token、当前告警和趋势。
- Run 追踪支持按入口、状态、关键词筛选与分页；Cloud Trace 已上传时可跳转 LangSmith 查看完整调用树。
- 告警事件支持待处理、已确认、已恢复筛选，管理员可确认待处理告警。
- 监控设置支持三个运行入口阈值、错误率、刷新与保留期、三个环境 Project；运行期 API Key 状态只读且不返回凭据。
- 默认每 15 秒轮询，页面不可见或离开监控模块时停止；布局覆盖桌面、平板和 375px 手机宽度。
- 视觉沿用现有 Easy Admin 浅色运维界面，不引入图表或图标依赖。

## 验证

- 本地 `npm run build` 通过，共转换 629 个模块。
- in-app Browser 使用管理员登录态验证四个监控页签均可打开，默认阈值、保留期和三个 Project 正确，Cloud 状态显示“未启用 / API Key 未配置”。
- 375px 与 1440px 视口均无页面级水平溢出，浏览器控制台无错误。
- 新资源 `index-Yg4uyY4-.js`、`index-Bz63euZf.css` 均为 200，MIME 分别为 `application/javascript`、`text/css`。

## 部署

- 已按哈希资源优先、`index.html` 最后顺序发布生产；未修改或 reload nginx。
- 源码同步时 staging 目录模式曾短暂传播到项目根目录并导致 nginx 500，已在最终检查前恢复 app/web 根目录 `0755` 和任务文件 `0644`；首页及后台深链恢复 200。
- 当前资源：`assets/index-Yg4uyY4-.js`、`assets/index-Bz63euZf.css`、`assets/AlibabaPuHuiTi-2-55-Regular-DmhZZWZO.woff2`。
- staging：`/usr/local/lib/agent-deploy/staging/2026-08-06/monitoring-langsmith-20260806_210257`；未产生非 Git backup。
