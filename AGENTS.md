# self-english 开发协作规则

本文件适用于整个 `self-english` 仓库。开始工作前读 `README.md`、相关实现和 `tests/`。涉及下文“须先批准”的事项，必须取得用户明确授权。

## 范围与纪律

- 单人使用的本地英语学习应用：Python + FastAPI + SQLite + `app/static/`（原生 HTML/CSS/JS）。桌面和手机浏览器共用同一套前端与服务，另有一个只包现有页面的安卓壳；不预建账号、多租户、运营后台、iOS 或应用商店发布。
- 默认只改本仓库；`self-tools` 只作设计/实现参考，保持本仓库可独立启动。改前看 `git status`，保留用户已有修改，只提交本任务所需文件。
- 最小完整改动：沿用现有启动方式、依赖和数据路径，不为小需求换框架、换数据库或拆服务。

## 快速上手

- 依赖用 `uv sync`（以 `pyproject.toml` 和 `uv.lock` 为准）。`requirements.txt` 只列三项，缺 `websockets`，不要当完整依赖源；改依赖后重新 `uv lock`/`uv sync` 并提交 `uv.lock`。
- 启动：`uv run uvicorn app.main:app --host 0.0.0.0 --port 8000`。本机打开 http://127.0.0.1:8000；手机用电脑局域网 IP。
- 启动时 `app/learning.py` 的 `init()` 会创建/迁移/种子 `data/learning.db`。`data/app.db` 只是可重建词句库；没有它时课程仍可学，词句库会提示构建。`data/learning.db` 是真实学习记录（已忽略），不要为测试删除、覆盖或重置它。
- 单元测试（PowerShell）：
  ```powershell
  $env:SELF_ENGLISH_VOICE_API_KEY=''; $env:SELF_ENGLISH_VOICE_WORKSPACE=''
  uv run python -m unittest tests.test_learning tests.test_ai -v
  ```
  本机 `.env` 会被 `app.ai.settings` 在导入时载入；已配置百炼语音时，`test_ai` 的 voice-closed 用例会失败，所以先清空这两个变量，或换到没有 `.env` 的环境。
- 单测示例：`uv run python -m unittest tests.test_learning.LearningDbTest.test_seed_is_idempotent -v`。
- 离线队列 JS 测试：`node --test tests/offline.test.cjs`。仓库没有 CI、lint 或 typecheck 配置；提交前以上述 unittest 和 Node 测试为准。
- 浏览器回归（临时学习库 + 样例词库，只监听 127.0.0.1）：
  ```powershell
  uv run --with playwright==1.62 playwright install chromium
  $env:SELF_ENGLISH_AI_PROVIDER='off'
  uv run --with playwright==1.62 python -m tests.browser_learning
  ```
  不关 AI 且 `.env` 有密钥时，回归会真实调用 DeepSeek。未实际跑过不要写“通过”。
- 词库构建：`uv run python scripts\download_sources.py`，再 `uv run python scripts\build_catalog.py`。需要 `data/raw/`，不是常规测试前置；脚本在临时库校验成功后整体替换 `data/app.db`。
- 安卓壳：改 `app/static/` 后运行 `uv run python scripts\pack_shell.py`，再 `cd shell`、`npm install`、`npx cap sync android`。`shell/www/` 是生成物且被忽略，不要手改；`shell/android` 已存在时不要重复 `npx cap add android`。壳内跟读录音/实时语音靠 `AndroidManifest.xml` 声明的 `RECORD_AUDIO` + `MODIFY_AUDIO_SETTINGS`（Capacitor 的 BridgeWebChromeClient 会在页面请求麦克风时运行时申请，未声明会被系统直接拒绝）；真机录音尚未验证，不可用时保留文字入口。

## 架构与数据

- `app/main.py` 是 FastAPI 入口和 `/api/*` 路由，其余路径回退到 `app/static/index.html`。`app/static/app.js` 是单页 hash 路由（`#/today|vocab|reading|talk|progress`），页面常规读写主要走 `api()`；改页面先找这里。
- `app/learning.py` 负责学习业务、schema 迁移、种子、复习排期、进度并发；`app/catalog.py` 只读 `data/app.db`；`app/ai/` 是可选 DeepSeek/百炼封装，失败必须降级到关键词脚本或文字。
- 课程正文在 `app/lessons/cet4_unit1.py`、`cet4_unit2.py`，由 `app/seed.py` 底部的 `LESSONS = [*CET4_UNIT1, *CET4_UNIT2]` 汇总。`seed.py` 上半部的 A1 常量只被旧测试引用，目前不会进入课表；新课加到 `app/lessons/` 并汇总到 `LESSONS`。
- 课程清单和顺序来自 `seed.LESSONS`。`seed_lesson()` 对课/词/对话/短文 upsert，但 questions/goals 用 `INSERT OR IGNORE`；删课、改 ID 或改已有题目/目标不会更新旧库行，需要迁移。改课程后同步 `tests/test_learning.py` 的固定断言（首课 `cet4-01-drop-course`、6+6 分布、文章长度与标记）及 `README.md`。
- 数据库分离：`data/app.db` 可重建；真实学习进度、复习卡、对话、配置只能写 `data/learning.db`。测试/手动实验用 `SELF_ENGLISH_LEARNING_DB` 指向临时库。
- 写入幂等：进度/标词/评分/对话用 `operation_id` 去重；进度用 `expected_revision`，评分用 `expected_due` 检测旧页面/跨端冲突，冲突返回 409，不能静默覆盖。客户端不自行计算复习到期日。
- 离线：`app/static/offline.js` 同时供浏览器和 Node 测试使用，保持 UMD/`module.exports`；新增可离线写接口必须同步 `queueKind`、乐观快照和 `tests/offline.test.cjs`。积压队列串行重放，网络失败保留队列，卸载站点数据/壳会丢队列。
- 缓存/壳：改 `app/static` 的 CSS/JS 后递增 `app/static/index.html` 中对应 `?v=`，否则浏览器或壳可能继续用旧文件；壳改完必须重新 `pack_shell.py` + `npx cap sync android`。
- 离线同步设计细节见 `docs/superpowers/specs/2026-12-04-phone-shell-lan-sync-design.md`（已实现，小米 15 真机未验证）。不要把公网地址或远程隧道作为默认方案。

## 前端规则

- 保持同一套响应式界面：桌面侧栏、手机底部导航；关键流程在 1366×850 和 393×852 等尺寸可用，阅读/对话不横向滚动，输入区不被底部导航遮挡，触控目标约 44px 且不依赖悬停。
- 首页先给当前任务、继续学习和到期复习；加载、空结果、失败、权限拒绝、重试分别有清晰反馈。词卡先显示题面，用户主动翻开后再显示答案和评分。
- 首页停留约 30 秒且有到期复习卡时，可自动弹翻牌复习；弹窗显示英文、音标、中文释义、例句和来源，评分仍走现有 `/api/review/cards/{expression_id}/result`，不另算间隔，不刷新整页。
- 中文按需显示，英文材料保持完整，默认简体中文。用户输入、词典文本、模型回复按文本渲染；确需富文本必须清理不可信内容。
- 视觉采用「教材批注风」：衬线标题与正文，英文标题/文章正文/对话英文用 Newsreader，中文标题与正文用 Songti SC, STSong, SimSun, Noto Serif SC, serif，元信息/小标签/数字计数用 IBM Plex Mono 小字号加字距，按钮与导航中文用宋体加字距；亮色纸面 #FDFCF7、墨色 #1B1917、次级 #6E6A61、横线 #DDD8CC、批注红 #B3372A（只用于正在读/当前标记/生词下划线/导航选中刻度线）、蓝笔 #2F4E79（语法/短语标记）、完成绿 #3E6B4F（克制使用），主按钮墨黑底纸白字；暗色暖墨底 #171512、纸字 #EDE6D6、次级 #A39A88、横线 #38332A、批注红 #E07A63、蓝笔 #8FB0D9、完成绿 #7FB08F，主按钮纸白底墨字；卡片/面板去背景去阴影去边框，以横线和留白分隔，列表行横线分隔，标签/chips 去底色改等宽小字文本，课程数字节点去方框用斜体衬线数字（未读灰、当前批注红加下划线、完成绿对勾或绿数字），正在读用批注红波浪下划线不用胶囊，进度圆环细线墨色/绿，底部导航与侧栏纸面加横线，选中态墨字加批注红刻度线，弹窗/popover/输入框纸面底加横线边框，按钮圆角 6px、输入与弹窗 10px、圆形元素（进度圆环、圆点、播放按钮等）保持圆形；跟随系统并记住手动选择；禁用粉彩、毛玻璃、点阵、渐变与悬浮卡片阴影，不要另建默认配色。
- 视觉换肤只改配色、圆角、层次与组件质感，不改原有页面结构、导航入口、课程流程或复习逻辑；参考图里的能量星、每日关卡、错题池等不要新增为实现功能。首页可保留真实进度摘要（完成篇数、到期复习、剩余篇数、阶段标签），但不得新增锁关卡、积分或伪造评分。
- 数据以服务端 API 为准；浏览器走同源路径，壳走保存的家里地址。`localStorage` 只存主题、草稿等界面偏好。保存失败保留输入并支持重试。保留词句库的旅行/商务/阅读筛选、搜索和分页。
- 音频/麦克风要明示可用性；不可用时保留文字练习。

## 红线（禁止）

- 把真实学习进度、复习记录、对话或个人配置写入 `data/app.db`；通过重建、初始化、测试或安装流程清空/覆盖用户学习库、教材或备份。
- 提交密钥、令牌、真实凭据、私人录音、对话记录、用户数据库及其备份或 SQLite sidecar（`-wal`/`-shm`/`-journal`）；把密钥、原始语音或完整对话写入普通日志、报错或前端产物。
- 提交 `data/raw/`、生成的数据库、批量下载词典、未确认可再分发的音视频；收录《新概念英语》原文、CET 真题或未署名外部教材。外部内容记录来源和许可（参见 `data/SOURCES.txt`）。
- 把脚本回复标成 AI 回复、系统朗读标成真人录音、未执行验证标成通过，或用完成率、转写差异、模拟数据冒充真实口语/发音能力。

## 执行前须获得批准

- 修改其他仓库；迁移前后端框架或数据库类型；引入需单独部署的基础服务；平台级重构。
- 删除、清空、覆盖或不可逆迁移真实数据；更改现有数据库路径且可能影响用户数据；废弃用户仍依赖的功能或 API 行为（先说明影响、备份方式和恢复步骤）。
- 将局域网服务暴露到公网、更改访问控制范围、配置远程隧道或扩大默认监听范围（测试启动也不得扩大）。
- 接入会把录音、对话或私人学习记录发往第三方的功能，或启用会产生费用的默认工作流（说明传输内容、用途与预计费用；已批准的范围可继续）。
- 强制推送、重写远端历史、删除共享分支，或执行未获授权的发布/部署。

## 验证与交付

- 涉及学习状态写入、迁移或复习排期，重点覆盖重试去重、保存后重启、旧数据升级、词库重建后 `data/learning.db` 保留；相关测试在 `tests/test_learning.py`。
- 改共用界面至少验证桌面与手机尺寸关键流程；跨端进度/复习用两个独立客户端访问同一服务验证续学与同步。只有真实设备实测才能写“真机验证”；壳/LAN 同步的小米 15 真机验证尚未完成。
- 改词句库回归筛选、搜索、分页；涉及音频、外部服务或权限时分别验证可用与降级路径。
- 变更安装、启动、配置或数据迁移时同步更新 `README.md`。交付说明：改动内容、实际执行的验证及结果、未验证事项、启动方式，以及影响兼容性和用户数据的决定。
