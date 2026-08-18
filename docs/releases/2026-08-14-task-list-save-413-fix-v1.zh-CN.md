# 任务列表保存 413 修复 v1

## 变更

- 前端整列表保存前移除可由已完成任务回合重建的 `conversation.history`，保留内存中的完整历史，并在加载无历史字段的旧快照时按已完成回合重建。
- 任务列表快照在公网 nginx 默认 1 MB 请求体限制下保持可保存，避免页面显示“任务列表保存失败”。
- 生产内部 nginx `ai.conf` 同步设置 `client_max_body_size 20M`；未修改 gateway 或前端 dist 以外的运行配置。

## 验证

- `conversation.history` 从当前 `u1002` 快照移除后，预计保存请求约 779 KB，低于公网 1 MB 限制。
- 前端构建与任务列表布局检查待本次源码变更后执行。

## 部署

- 前端源码已同步生产工作区，前端构建产物按发布流程更新。
- nginx 配置备份：`/usr/local/lib/agent-deploy/backups/task-list-save-413-20260814_155335/ai.conf`。
