# 前端工作总结

> 前端的**概括性**工作记录。每完成一项工作，在「工作日志」追加一条概要。
> 项目说明见 `README.md`；详细的版本迭代说明（按模块、提交仓库用）另行生成、不在此文档。
> 配套后端工作总结见 `hermes-agent-main/WORK_SUMMARY.zh-CN.md`。

---

## 截至目前已完成（基线概览）

- **用户端（`App.vue`，:5173）**：工号登录；对话 / 任务台（`/v1/runs` + SSE 流式）；专家召唤；专家团；技能市场；自动化任务（创建 / 暂停 / 恢复 / 删除 / 立即运行实时进度 / 查看记录）。
- **管理端（`AdminApp.vue`，:5174）**：登录；基础设置 / 品牌；技能管理；专家管理；专家团管理；知识库；MCP 接入；插件重载。
- **基础设施**：`main.js` 按端口分发用户端 / 管理端；`api/runsClient.js` 统一对接 `/v1` + `/api`；`catalogStore.js` 归一化 / 合成 / 兜底；vite proxy 注入 Bearer。

---

## 工作日志（最新在上）

### 2026-06-23 · 技能模块重做（前端）
- **技能市场页**：装饰假卡片 → 真实 `/v1/skills` 目录（真实分类筛选 + 搜索，去掉假的下载量 / 评分 / SkillHub / 套件三 tab）。
- **已安装**：改为按工号 opt-in 集合（`/api/my-skills`），安装 / 移除即时落盘（乐观更新 + 失败回滚）。
- **聊天「选择技能」**：单选装饰 → **多选**，且真正并入 `skills` 透传 `/v1/runs`（修复"手选技能从未进 run"的 bug；与专家技能去重合并）。
- `runsClient.js` 新增：`fetchMySkills` / `saveMySkills`（用户）、`fetchManagedSkills` / `createSkill` / `updateSkill` / `deleteSkill`（管理员）。
- **管理端技能管理页**：新增「新建文本 SOP 技能」表单（名 / 分类 / 版本 / 描述 / Markdown 正文）+ 对 `web_managed` 技能的编辑 / 删除；预置技能只读。
- `npm run build` 通过。
- 配套后端见 `hermes-agent-main/WORK_SUMMARY.zh-CN.md` 同日条目。
