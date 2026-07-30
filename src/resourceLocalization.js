const skillEntries = {
  "ai-coding-agents": ["AI 编程代理编排", "组织多个 AI 编程代理协作完成软件开发任务。"],
  "code-quality": ["代码质量保障", "检查代码质量、安全风险与可维护性问题。"],
  debugging: ["程序调试", "按可复现、定位根因和验证修复的流程排查程序问题。"],
  documents: ["文档处理", "创建、读取、编辑和校验常见办公文档。"],
  "evaluating-llms-harness": ["大模型基准评测", "使用标准评测框架衡量和对比大语言模型能力。"],
  github: ["GitHub 协作", "通过 GitHub 命令行管理仓库、问题、合并请求和工作流。"],
  kanban: ["看板任务编排", "通过共享看板拆分、分派、跟踪和交接任务。"],
  "segment-anything-model": ["图像智能分割", "使用 SAM 按点、框或掩码分割图片对象。"],
  "serving-llms-vllm": ["vLLM 模型服务", "使用 vLLM 部署和运维高吞吐模型推理服务。"],
  "software-engineering-methodology": ["软件工程方法", "用系统化工程方法规划、实现、评审和验证软件变更。"],
  "water-monitoring-analysis": ["水监测数据分析", "分析水质监测数据并形成趋势、异常与风险结论。"],
  "water-plant-data-export": ["水厂数据导出", "按授权范围查询并导出水厂运行与监测数据。"],
  "agent-browser": ["浏览器自动化", "控制浏览器完成网页导航、点击、输入和页面检查。"],
  "compliance-brief": ["合规简报", "汇总环保合规信息并生成结构化简报。"],
  "daily-operations-report": ["每日运行报告", "查询运行与化验数据并生成每日运营报告。"],
  "daily-ops-report-writer": ["运行日报撰写", "根据运行、水质、设备和异常信息生成日报或周报草稿。"],
  "data-insight": ["数据洞察", "分析业务数据并提炼趋势、异常和行动建议。"],
  "equipment-patrol": ["设备巡检", "整理设备巡检信息并识别异常与维护事项。"],
  "effluent-compliance-check": ["出水合规核查", "按排放标准和许可要求核对出水指标、证据和风险动作。"],
  "fbs-connector": ["业务系统连接", "连接业务系统并读取授权范围内的数据。"],
  "file-tools": ["文件处理", "读取、整理和转换常见业务文件。"],
  gstack: ["工程协作工具栈", "为软件工程任务提供规划、开发和审查工作流。"],
  "influent-anomaly-watch": ["进水异常监测", "分析进水指标并识别异常波动。"],
  "influent-shock-load-response": ["进水冲击处置", "判读进水冲击负荷风险并形成稳定工艺的处置记录。"],
  "lab-sampling-qc": ["化验采样质控", "检查采样、保存、交接和质量控制的完整性。"],
  "meeting-notes": ["会议纪要", "把会议内容整理为摘要、决策和待办事项。"],
  "playwright-cli": ["网页流程测试", "通过浏览器自动化执行和验证网页操作流程。"],
  "pump-station-inspection": ["泵站巡检", "生成泵站巡检清单、异常判断和交接记录。"],
  "process-daily-report": ["工艺日报", "汇总污水处理工艺数据并生成运行日报。"],
  "sludge-ledger": ["污泥台账", "整理污泥产生、转运和处置记录。"],
  "sludge-bulking-diagnosis": ["污泥膨胀诊断", "结合污泥指标、镜检和负荷判断污泥膨胀诱因。"],
  "shift-handover-brief": ["运行交接班摘要", "把运行数据、异常、工单和风险整理成交接班摘要。"],
  "water-quality-trend-analysis": ["水质趋势分析", "分析进出水与工艺指标趋势，识别异常和达标风险。"],
  "online-monitoring-anomaly-check": ["在线监测异常核查", "核查在线监测异常，区分仪表、采样和真实水质问题。"],
  "aeration-do-optimization": ["曝气优化", "围绕溶解氧、氨氮和能耗给出曝气优化与观察步骤。"],
  "daily-news-briefing": ["每日新闻简报", "汇总每日热点并生成结构化新闻简报。"],
  airtable: ["Airtable 数据管理", "通过 Airtable API 管理表格、记录与批量数据。"],
  "apple-notes": ["苹果备忘录", "在 macOS 上读取、搜索、创建和整理备忘录。"],
  "apple-reminders": ["苹果提醒事项", "在 macOS 上创建、查询和管理提醒事项。"],
  "architecture-diagram": ["架构图生成", "生成系统架构、云资源和基础设施流程图。"],
  arxiv: ["arXiv 论文检索", "按关键词、作者、分类或论文编号检索 arXiv。"],
  "ascii-art": ["字符画制作", "制作 ASCII 字符画、终端横幅和字符图形。"],
  "ascii-video": ["字符视频制作", "把视频或音频转换为彩色 ASCII 视频或 GIF。"],
  audiocraft: ["AI 音频生成", "使用 AudioCraft 和 MusicGen 生成音乐与声音效果。"],
  "baoyu-infographic": ["中文信息图", "生成适合汇报、科普和运营场景的中文信息图。"],
  blogwatcher: ["博客订阅监控", "监控博客与 RSS/Atom 订阅源的内容更新。"],
  "claude-code": ["Claude Code 编程", "调用 Claude Code 协助完成软件开发任务。"],
  "claude-design": ["单页网页设计", "快速制作落地页、演示页和交互原型。"],
  "codebase-inspection": ["代码库检查", "统计代码语言、行数、文件占比和项目结构。"],
  codex: ["Codex 编程", "调用 Codex 协助分析、修改和验证代码。"],
  comfyui: ["ComfyUI 工作流", "使用 ComfyUI 生成图片、视频或音频并管理工作流。"],
  "design-md": ["设计规范文档", "编写、校验和导出 DESIGN.md 设计令牌规范。"],
  dogfood: ["网页验收测试", "像真实用户一样验收网页流程并整理缺陷证据。"],
  excalidraw: ["手绘图表", "生成手绘风格的架构图、流程图和时序图。"],
  findmy: ["查找设备", "在 macOS 上查询“查找”中的设备与位置状态。"],
  "gif-search": ["GIF 搜索", "搜索并获取适合聊天、文档或演示的 GIF。"],
  "github-auth": ["GitHub 鉴权", "配置 GitHub 的令牌、SSH 密钥与命令行登录。"],
  "github-code-review": ["GitHub 代码审查", "审查合并请求差异并生成代码审查意见。"],
  "github-issues": ["GitHub 问题管理", "创建、分派、标记和梳理 GitHub Issue。"],
  "github-pr-workflow": ["GitHub 合并请求流程", "处理分支、提交、CI、审查和合并流程。"],
  "github-repo-management": ["GitHub 仓库管理", "管理仓库、远端、分支、发布和派生项目。"],
  "google-workspace": ["Google Workspace", "管理 Gmail、日历、云端硬盘和在线文档。"],
  heartmula: ["AI 音乐生成", "根据歌词、风格和标签生成 AI 音乐作品。"],
  "hermes-agent": ["Hermes 配置与排障", "配置、扩展和排查 Hermes Agent。"],
  "hermes-agent-skill-authoring": ["Hermes 技能编写", "按规范编写和校验 Hermes 技能文件。"],
  himalaya: ["邮件处理", "通过 Himalaya 在终端处理邮件收发与整理。"],
  "huggingface-hub": ["Hugging Face 模型库", "搜索、下载和上传模型或数据集。"],
  humanizer: ["自然语言润色", "把生硬或模板化的文本改得自然流畅。"],
  imessage: ["iMessage 消息", "在 macOS 上读取、搜索和发送 iMessage。"],
  "jupyter-live-kernel": ["Jupyter 实时分析", "连接 Jupyter 内核迭代运行分析、绘图和实验代码。"],
  "kanban-orchestrator": ["看板任务编排", "拆分任务、分派执行者并协调看板工作流。"],
  "kanban-worker": ["看板任务执行", "领取、执行和交接看板中的具体任务。"],
  "llama-cpp": ["llama.cpp 本地推理", "运行本地 GGUF 模型并管理推理参数。"],
  "llm-wiki": ["大模型知识库", "构建和查询互链 Markdown 知识库。"],
  "lm-evaluation-harness": ["大模型评测", "使用 lm-eval-harness 运行标准模型评测。"],
  "macos-computer-use": ["macOS 桌面自动化", "在后台操作 macOS 应用和桌面界面。"],
  "manim-video": ["数学动画制作", "使用 Manim 制作数学、算法和工程动画。"],
  maps: ["地图与路线", "进行地理编码、地点查询、路线规划和时区查询。"],
  "nano-pdf": ["PDF 自然语言编辑", "用自然语言修改 PDF 中的文字和版式细节。"],
  "node-inspect-debugger": ["Node.js 调试", "使用 inspect 与调试协议定位 Node.js 问题。"],
  notion: ["Notion 内容管理", "通过 Notion API 管理页面、数据库和 Markdown。"],
  obsidian: ["Obsidian 笔记", "读取、搜索、创建和编辑 Obsidian 知识库笔记。"],
  "ocr-and-documents": ["OCR 与文档处理", "从 PDF、扫描件和图片中提取与整理文字。"],
  opencode: ["OpenCode 编程", "调用 OpenCode 协助完成软件开发任务。"],
  openhue: ["飞利浦 Hue 灯光", "控制 Hue 灯光、房间和场景。"],
  p5js: ["创意编程", "生成 p5.js 交互、三维和生成艺术作品。"],
  plan: ["执行计划编写", "把复杂目标整理成可执行的分步计划。"],
  polymarket: ["Polymarket 市场查询", "查询预测市场、价格、订单簿和历史数据。"],
  "popular-web-designs": ["流行网页设计", "参考成熟产品风格制作现代网页界面。"],
  powerpoint: ["PPT 演示文稿", "创建、读取和编辑 PPTX 幻灯片与备注。"],
  pretext: ["文字视觉演示", "制作基于排版和字符几何的浏览器演示。"],
  "python-debugpy": ["Python 调试", "使用 pdb 和 debugpy 调试本地或远程 Python。"],
  "requesting-code-review": ["代码审查请求", "提交前检查安全、质量和潜在回归。"],
  "research-paper-writing": ["研究论文写作", "辅助机器学习论文的实验设计、写作和投稿。"],
  "segment-anything": ["图像智能分割", "使用 SAM 按点、框或掩码分割图片对象。"],
  "simplify-code": ["代码精简", "清理近期改动并降低不必要的代码复杂度。"],
  sketch: ["Sketch 设计协作", "读取和处理 Sketch 设计文件与设计资源。"],
  songsee: ["音频特征分析", "提取频谱、梅尔谱、色度和 MFCC 等音频特征。"],
  "songwriting-and-ai-music": ["歌曲与 AI 音乐", "辅助歌词创作和 AI 音乐提示词编写。"],
  spike: ["技术方案探索", "快速调查技术可行性并产出验证结论。"],
  "systematic-debugging": ["系统化调试", "按可复现、定位根因和验证修复的流程调试。"],
  "teams-meeting-pipeline": ["Teams 会议纪要", "生成 Teams 会议摘要并跟踪相关任务。"],
  "test-driven-development": ["测试驱动开发", "通过先写契约测试再实现功能来降低回归。"],
  "touchdesigner-mcp": ["TouchDesigner 控制", "通过 MCP 控制 TouchDesigner 节点与参数。"],
  vllm: ["vLLM 模型部署", "使用 vLLM 部署高吞吐模型推理服务。"],
  "weights-and-biases": ["W&B 实验管理", "记录实验、参数扫描、模型和可视化面板。"],
  xurl: ["X 平台管理", "通过 X API 发帖、搜索、私信和管理媒体。"],
  "youtube-content": ["YouTube 内容整理", "把视频字幕整理为摘要、文章、帖子或脚本。"],
  yuanbao: ["元宝群组协作", "查询群组与成员并完成群内协作。"]
};

const pluginEntries = {
  browser: ["浏览器自动化插件", "为 Agent 提供网页导航、点击、输入与页面检查能力。"],
  context_engine: ["上下文引擎插件", "按需加载和管理运行时上下文。"],
  dashboard_auth: ["控制台鉴权插件", "为管理控制台提供身份验证与访问控制。"],
  "disk-cleanup": ["磁盘清理插件", "检查并清理可安全移除的缓存和临时文件。"],
  google_meet: ["Google Meet 插件", "接入 Google Meet 会议与相关信息。"],
  "hermes-achievements": ["Hermes 成就插件", "记录并展示 Agent 使用过程中的成就。"],
  image_gen: ["图片生成插件", "根据文字描述生成或编辑图片。"],
  kanban: ["看板协作插件", "提供任务看板、分派和状态流转能力。"],
  "kb-search": ["知识库检索插件", "检索已授权的公共或个人知识库。"],
  memory: ["长期记忆插件", "保存和读取跨会话的长期信息。"],
  "model-providers": ["模型供应商插件", "接入并管理不同模型供应商。"],
  observability: ["可观测性插件", "收集运行状态、日志和诊断信息。"],
  platforms: ["消息平台插件", "连接不同消息与协作平台。"],
  "security-guidance": ["安全指导插件", "为敏感操作提供安全检查和指导。"],
  spotify: ["Spotify 音乐插件", "搜索音乐并控制 Spotify 播放。"],
  teams_pipeline: ["Teams 会议流水线插件", "处理 Teams 会议纪要与后续任务。"],
  video_gen: ["视频生成插件", "根据文字或图片生成视频内容。"],
  web: ["网页访问插件", "提供互联网搜索与网页正文提取能力。"]
};

function hasChinese(value) {
  return /[\u3400-\u9fff]/.test(String(value || ""));
}

function resourceKey(resource) {
  return String(resource?.key || resource?.name || "").trim();
}

export function localizedSkillName(skill, fallbackNames = {}) {
  const key = resourceKey(skill);
  const sourceName = String(skill?.name || "").trim();
  const displayName = String(skill?.display_name || "").trim();
  return skillEntries[key]?.[0] || displayName || fallbackNames[key] || (hasChinese(sourceName) ? sourceName : "扩展技能");
}

export function localizedSkillDescription(skill, fallbackDescriptions = {}) {
  const key = resourceKey(skill);
  const description = String(skill?.description || "").trim();
  return skillEntries[key]?.[1] || fallbackDescriptions[key] || (hasChinese(description) ? description : `${localizedSkillName(skill, fallbackDescriptions)}相关任务的标准技能。`);
}

export function localizedPluginName(plugin) {
  const key = resourceKey(plugin);
  const sourceName = String(plugin?.name || "").trim();
  return pluginEntries[key]?.[0] || (hasChinese(sourceName) ? sourceName : "扩展插件");
}

export function localizedPluginDescription(plugin) {
  const key = resourceKey(plugin);
  const description = String(plugin?.description || "").trim();
  return pluginEntries[key]?.[1] || (hasChinese(description) ? description : "为 Agent 提供扩展能力的服务器插件。");
}
