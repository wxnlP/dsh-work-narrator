# 测试报告

- 测试日期：2026-12-18；侧边栏迁移复测：2026-12-25
- 运行时：DSH **0.3.0-rc.3**（`cordis_inspect` Host `Runtime.getVersion`）
- 配置档案：`desktop`（本机桌面版）
- 插件版本：`dsh-work-narrator@1.1.2`
- 测试环境限制：有真实 Host、真实 Client 槽位注册和真实会话事件；没有浏览器自动化/截图控制，因此视觉验证有明确缺口（见末尾）。

## 1. 自动化测试结果

命令：

```bash
cd dsh-work-narrator
node --test test/*.test.mjs
```

结果：**38 项通过，0 项失败**。

| 测试文件 | 通过 | 主要范围 |
|---|---:|---|
| `test/core.test.mjs` | 16 | 状态机、工具分类、提醒决策、摘要证据与无工具调用约束、默认配置、配置 Schema 范围 |
| `test/client.test.mjs` | 8 | 客户端工厂、紧凑状态栏与右侧边栏标签注册、点击打开标签、摘要/历史面板渲染、中英文标签完整性、设置页渲染、无 DOM 注入与主题令牌、摘要状态分级 |
| `test/host.test.mjs` | 10 | Host 集成模拟：提示词章节、投影注册、提醒注入/清理、失败提醒、摘要关闭与启用、RPC、模型目录、多会话隔离、停用清理、新轮次旧提醒清除 |
| `test/manifest.test.mjs` | 4 | 清单与兼容范围、bundle patch、本地化详情页、原创 SVG 资源自包含检查 |

测试中使用的真实行为包括：

- 连续 5 次工具调用才触发默认进度提醒；之前不触发；
- 连续 3 次失败触发一次失败提醒，成功结果重置连击；
- 任务取消/错误后提醒被移除，计时器清理；
- 摘要关闭时，独立 LLM 的 `prepareCall` 调用次数为 0；
- 摘要开启时使用单独模型调用，请求不带 tools，证据中不含工具参数/输出正文/推理文本/密钥；
- 两个会话的工具计数、待发提醒互不影响；
- 请求日志中没有自定义事件类型（插件只使用官方事件与 `agent.inject()`）。

## 2. 真实运行时验证

以下不是 mock，而是在当前运行中的 DSH 桌面实例上观察到的结果。

### 2.1 版本与依赖

- `cordis_inspect` Host `Runtime.getVersion` 返回 `0.3.0-rc.3`。
- 插件清单 `engines.dsh = ^0.3.0-rc.3`，已被当前版本接收。
- Host 配置 schema 可读，`status: schema`，全部 17 个字段带 `volatile` 标记。

### 2.2 安装与激活

- 通过 DSH `plugin_manager` 安装本地插件目录。
- 第一次激活失败，管理器返回 `application: failed`，明确报错 `Cannot find package 'zod' imported from <plugin-dir>/src/state.js`。
  - 原因：本地目录安装是链接，依赖需要从插件源码目录解析；这是本地链接安装的已知机制，不是 DSH 核心缺陷。
  - 处理：在插件目录执行 `pnpm install --prod`，补齐已声明的 `zod` / `@deepseek-ai/schemastery`，重新启用同一行，返回 `application: applied`。
- 管理器记录的后续操作包括 `Plugin enable include:work-narrator: applied` 和 `plugin.recovered`。未修改 DSH 安装目录或核心源码。
- 发布包 `.tgz` 不携带 `node_modules`；依赖由 DSH 包管理器按 `package.json` 安装。已在当前 profile 实测：先移除本地目录链接，再用 `.tgz` 安装，管理器返回 `application: applied`，profile 依赖记录为 tarball 路径，Host 配置条目再次为 `schema`，Client 槽位与设置页重新 active。
- 也已实测在 DSH 的「添加插件」输入框对应流程中输入 GitHub 仓库地址：`https://github.com/wxnlP/dsh-work-narrator`。安装规格被识别为 Git 源，移除现装插件后重新安装返回 `application: applied`，profile 依赖记录为 `github:wxnlP/dsh-work-narrator`，配置条目与 Client 槽位恢复 active。
- 1.1.0 侧边栏迁移包、1.1.1 自动折叠修复包、1.1.2 极简状态条包都已在当前 profile 安装并返回 `application: applied`；重新打开提示词章节，Host 配置条目为 `schema`。最终发布前后再次通过 GitHub 仓库地址验证更新路径。

### 2.3 客户端槽位

`cordis_inspect` Client `Slots.listSubTree` 的实时结果：

- `conversation.composer.dock` 的 occupants：
  - `activity` (order 0, active)
  - `usage` (order 1, active)
  - **`work-narrator` (order 2, active)**
- `plugins.bundle.config` 的 occupants 中包含：
  - **`dsh-work-narrator` (active)**
- `sidebar.right.pane.tab` 的 occupants 中包含：
  - **`dsh-work-narrator` (active)**，提供右侧边栏的历史/摘要面板主体。
- `sidebar.right.pane.tab.title` 的 occupants 中包含：
  - **`dsh-work-narrator` (active)**，提供带工作旁白图标的标签标题。

因此本插件没有替换 `activity` / `usage`，也没有占用 Timeline 的 `conversation.input.dock` 条目。右侧边栏标签类型注册与 guide 入口由客户端测试验证（`ctx.sidebarRightTabs.register`），Slots 检查器不直接列出标签类型注册表。

### 2.4 提示词与真实注入

- 在当前会话中直接观察到插件注册的系统提示词章节「工作旁白」进入模型上下文；内容包含“不展示内部推理”“不要为了汇报而中断或提前结束任务”“测试命令返回也不等于通过”等规范。
- 在真实的长工具序列后，模型上下文真实出现了多条 `[工作旁白]` 提醒（由 `agent.inject()` 注入），分别提示“已连续调用工具约 N 次或超过 60 秒没有公开进展”，并请求简短公开说明。没有伪造普通用户输入或助手消息；提醒出现在模型侧上下文中，由本模型随后用自然语言汇报。
- 最终安装包含“重入修复”的包后，当前会话日志再次记录到 `agent/inbox/spliced` 的 `work-narrator` 提醒事件；该次注入前后没有出现“could not queue a reminder”或“could not clear a pending reminder”警告。
- 停用插件后，系统提示词章节退出（直接观察到退出提示），状态栏槽位从真实 occupants 列表消失，配置条目变为 inactive；重新启用后提示词恢复、条目重新变为 active。

### 2.5 与 Timeline 共存

- Timeline 配置条目仍为 `schema`，`conversation.input.dock` 中 `id: timeline` 仍 active。
- `sidebar.right.pane.tab` 中 Timeline 的 `@deepseek-ai/dsh-timeline` 与工作旁白的 `dsh-work-narrator` 同时 active；两者是不同的标签 key。
- 工作旁白的 `work-narrator` 槽位与 Timeline 的槽位位于不同 Slot 树；`plugins.bundle.config` 中两者设置页并存。
- 未修改 Timeline 代码，也未读取其 DOM。

### 2.6 本地与 SSH

- 本地工具事件序列由 Host/核心测试覆盖（read、bash 测试/构建/读取命令、失败结果等）。
- 在当前运行实例中通过 `ssh_workspace_exec` 对一台已配置的 SSH 主机执行了一次只读命令，返回 `ssh-ok Linux`（退出码 0）。该调用与本地调用进入同一正式 `tool/call`/`tool/result` 事件流；插件未要求远端安装任何组件，也不依赖远端文件路径。
- 未在远端工作区上做独立的插件安装或状态栏验证；远端主机上的 DSH 会话如果使用同一 Host 实例，事件流相同。

## 3. 需求场景核对

| # | 场景 | 结果 | 证据 / 说明 |
|---:|---|---|---|
| 1 | 普通简单问答不产生多余提示 | **通过** | 纯状态/提醒测试：无工具、完成后无提醒；Host 模拟中 inbox 为空、LLM 调用数 0；客户端按设计隐藏快速简单轮次。 |
| 2 | 连续读取多个文件显示调查状态 | **通过** | 单元测试：3 次 read 聚合为 `读取文件 ×3`，阶段 investigating；未声称已定位问题。 |
| 3 | 连续工具调用后提醒模型汇报 | **通过** | 单元/Host 测试第 5 次调用触发；真实会话中观察到 `agent.inject()` 提醒。 |
| 4 | 连续两分钟无公开输出时仍显示最近工作和等待时间 | **通过（组件级），视觉未验证** | 客户端组件测试构造 125 秒无公开回复的会话：紧凑状态条只显示「工作旁白」，右侧边栏面板显示“读取文件”“距上次进展 2:05”“暂无新公开进展”“距上次公开回复 2:05”；无浏览器自动化，未截图验证真实页面像素级渲染。 |
| 5 | 耗时测试命令显示等待状态 | **通过** | 单元测试：`bash` 的 `npm test`/`pytest` 归类 test；工具调用后阶段为 waiting-tool。 |
| 6 | 测试失败不会显示为测试通过 | **通过** | 失败结果进入 difficulty，并清空 lastFailure 仅在成功时；UI 不包含“测试通过”文案；测试验证状态 JSON 不含该文本。 |
| 7 | 连续失败触发异常提醒 | **通过** | 3 次失败后 Host 注入 failure 类型提醒；成功工具结果重置连击。 |
| 8 | 用户取消后计时停止 | **通过** | 单元测试：`turn/end aborted` → interrupted、非活跃；Host 测试：待发提醒被移除。 |
| 9 | 多个并行会话不串台 | **通过** | 单元测试两次独立 fold；Host 测试两个 Agent 的工具计数/提醒 ID 独立。 |
| 10 | 本地和 SSH 远程工作区正常使用 | **通过（本地 + 真实只读 SSH 调用）** | 本地事件/分类单测；真实 `ssh_workspace_exec` 成功。未验证远端独立 DSH 安装。 |
| 11 | 与官方 Timeline 同时启用无冲突 | **通过** | 实时槽位/配置检查：Timeline 与工作旁白同时 active，槽位和设置页键不冲突。 |
| 12 | 停用、重新启用、页面刷新 | **部分通过** | 停用/启用实际验证：提示词退出/恢复、槽位消失/恢复、配置条目 active 状态变化；页面刷新和视觉恢复因无浏览器控制未验证（状态投影的可重建性由设计/单测覆盖）。 |
| 13 | 深色、浅色主题正常 | **代码级通过，视觉未验证** | 只使用 DSH 主题令牌（含原生 Switch 使用的令牌）与派生 token；无硬编码颜色/`rgb()`；未截图或真实切换主题检查。 |
| 14 | 不读取或泄露模型内部推理 | **通过** | `reasoning` 块被明确排除；摘要证据结构测试确认不含 SECRET 推理/工具输出/参数；工具原文未存储。 |
| 15 | 无独立摘要时不额外发起模型请求 | **通过** | 默认 `summaryEnabled: false`；Host 模拟确认 `prepareCall` 为 0；设置页默认关闭。 |
| 16 | 点击输入框下方状态条在右侧边栏打开详细工作记录 | **通过（槽位/组件级），真实点击视觉未验证** | 客户端测试断言状态栏只保留紧凑按钮、按钮点击调用 `openTab('work-narrator')`，侧边栏面板渲染摘要/历史/设置入口；运行时 `sidebar.right.pane.tab` 与 `.title` 的 `dsh-work-narrator` key active。没有浏览器自动化，未在真实页面模拟点击和截图。 |

## 4. 发现并修复的问题

- **首次提醒前冷却判断**：早期实现把未发生提醒时的 `lastInjectAt = 0` 当作冷启动时间，在测试时钟较小时会错误阻塞首次提醒。已加入“是否存在先前提醒”的判断，并补测试。
- **摘要 Promise 竞争**：停用/切换时中止旧摘要，旧请求的 `.finally` 可能覆盖新请求状态。已加入 attempt 代际判断，旧回调不会清理新调用。
- **空直接用户消息覆盖请求文本**：仅非空 direct user text 才更新 `requestText`，避免 continuation/空消息清空摘要证据。
- **新轮次借用旧进展**：紧凑摘要只从当前轮次的历史记录中选择，新轮次尚无工具/公开回复时显示“开始分析本轮需求”，不会显示上一轮的最后一条模型/工具进展。
- **跨轮次提醒残留**：新轮次 `turn/start` 时主动移除仍排队中的旧提醒，并清空上轮摘要；新增 Host 集成测试覆盖。
- **设置热更新**：同时监听 DSH 的 `loader/volatile-update` 与 `settings/document-updated`，关闭/开启主动沟通或摘要时立即清理计时器、待发提醒和进行中的摘要，不等待下一条会话事件。
- **真实安装依赖**：本地链接安装无法从源码目录解析依赖。已在本机安装依赖并通过重新启用达成 active；文档明确说明 `.tgz` 与本地目录的差异。

## 4.1 独立 UX 评审与处理

交付前由独立评审子代理对 `client.js`、文档、图标与预览图做了只读 UX 评审（无 P0）。评审确认：槽位与标准 props 用法正确、主题令牌有效、无 DOM 读取、真实注入生效；同时指出可触发的 P1/P2。处理结果：

- **摘要状态误报（P1）**：启用后按 `loading / unconfigured / running / failed / idle / ready` 分状态显示，关闭时完全隐藏摘要区块；不再把启用状态显示为“已关闭”。新增客户端组件测试覆盖。
- **空提示词保存死路（P1）**：只有主动沟通开启时空提示词才阻止保存；关闭主动沟通后允许清空保存（Schema 同步放开 0 长度），输入框不再因关闭而禁用；空/超长提示分别提示。新增 Schema 测试。
- **阈值数字输入（P1）**：改为字符串草稿、失焦时解析并按 Schema 范围 clamp；合法输入即时应用，非法输入不会进入草稿配置；保存前把仍处于编辑中的数字一并收敛，避免 Host 拒绝无定位错误。保存只发送与当前配置不同的字段，不再每次全量覆盖。
- **只读档案**：顶部与底部按 `writable` 显示“不可写入”，不再宣称会保存；所有写控件禁用。
- **可发现性/无障碍**：状态栏加入可见“工作旁白”名称（窄屏隐藏），面板底部保留设置入口提示；状态栏按钮的 `aria-label` 说明点击会在右侧边栏打开工作记录；粗指针设备放大状态栏和 Switch 的命中区域。右侧边栏的标签图标/标题与关闭/浮动行为由 DSH 自身提供。
- **摘要层级**：摘要关闭时不渲染摘要块；启用时只在有摘要/生成中时占用较大空间，其余状态保持一行说明。
- **终态与等待语义**：错误/中断终态优先在右侧边栏显示错误摘要；新轮次刚开场显示“暂无新公开进展”，不复用旧轮次内容；等待标签从“等待”改为“距上次进展”，避免误读为卡住。
- **模型选择与安全提示**：切换提供方时，如果目录中不含旧模型且该提供方有目录，清空模型；目录中找不到手填模型时显示警告；摘要说明不再承诺“绝不读取凭据”，改为“不访问凭据存储，公开文本常见密钥模式脱敏，不等同通用 DLP”。
- **其他**：恢复默认设置增加二次确认；模型目录加载使用 AbortController 并在卸载时中止。
- **注入重入（检查宿主日志发现）**：`sessionProjections` 回调可能运行在 `session/event` 发布栈内，此时直接调用 `agent.inject()` 写入 inbox 会被 Session 的重入保护拒绝。已把“立即注入”和“待发提醒清理”都延后到当前发布栈结束后的微任务；Host 测试增加 `publishing` 重入模拟，并断言注入成功且没有重入警告。此项排序不改变“下一个允许步骤交付”的语义，但可能让注入比同步尝试晚一个微任务。

仍未实现/未验证的评审项：直接跳转设置页的按钮（当前提供可见入口提示与文档路径）、跨轮次历史分隔条、真实浏览器下的焦点流/触控/亮暗主题、以及连接重连下的摘要轮询现场验证。

## 4.2 1.1.0 侧边栏迁移

- `WorkNarratorDock` 现在只渲染紧凑状态条；点击调用注入的 `openSidebar`，由 `sidebarRight.openTab('work-narrator')` 打开右侧边栏页面。摘要和历史 JSX 从状态栏组件移出。
- 新增右侧边栏标签类型：`id: dsh-work-narrator`、`kind: work-narrator`、标题 thunk、guide 条目与图标；主体注册到 `sidebar.right.pane.tab`，标题注册到 `sidebar.right.pane.tab.title`。
- 面板使用 `useTabInfo` 的可见性停止隐藏标签的计时器和摘要轮询；`useEffect` 会在会话切换或标签隐藏时重置本地摘要缓存。
- `autoCollapse` 默认关闭；开启后仅在“曾经活跃 → 本轮结束/错误/中断”、总开关开启、且右侧边栏当前活动标签属于工作旁白时，调用 `sidebarRight.hide` 折叠右侧边栏；不会关闭标签，也不会影响其他活动标签。
- 右侧边栏面板复用主题令牌，关闭了旧的内联最大高度/边框布局，历史列表可随面板滚动；预览图与中英文文档、配置说明已同步更新。

## 4.3 1.1.1 自动折叠 bug 修复

- 用户反馈“旁白触发时如果 AI 任务刚好结束，前面的内容被折叠，只剩最后一次旁白”。定位为 1.1.0 将 `autoCollapse` 默认设为开启：任务结束的 active→inactive 转换会调用 `sidebarRight.hide`，折叠正在查看的工作记录。
- 将 `autoCollapse` 默认值改为 `false`（Host 配置默认、Client 默认与设置页显示一致），并在设置提示中明确“默认关闭”。用户仍可手动开启；开启后历史标签不会被关闭，只折叠侧边栏，可点击状态条重新打开。
- 现有 profile 未保存该字段，所以更新后采用新的默认值。该 bug 的修复不改变历史投影、摘要或提醒逻辑。

## 4.4 1.1.2 极简状态条

- 用户确认底部状态条仍然过繁，选择只保留“工作旁白”和一个图标。1.1.2 将其精简为：状态点、「工作旁白」、右侧侧边栏图标；移除阶段、最新进展、等待/本轮用时。
- 阶段、最新进展、等待/本轮用时、摘要与历史仍在右侧边栏面板中显示；状态点仍按阶段着色，完整状态文本保留在按钮的 `aria-label` 中供读屏使用。
- 组件测试更新为：状态条只渲染 `.wn-dot`、`.wn-name`、`.wn-open-icon`，不再渲染 `.wn-phase`、`.wn-text`、`.wn-time`，状态条文本仅为「工作旁白」；右侧边栏详情测试保持不变。
- 预览 SVG、README、USAGE、LIMITATIONS 和插件详情页插图说明同步为极简状态条。

## 5. 未验证与限制

- 没有浏览器自动化、页面 DOM 或截图读取；未做真实亮/暗主题切换、窄窗口/移动端布局、字体渲染和滚动行为的视觉验收。已检查主题令牌、组件工厂、槽位注册和设置表单分组。
- 右侧边栏标签的点击打开、标签条排列、自动折叠（`autoCollapse`）、浮动/关闭和实际面板高度未在真实浏览器中点击验证；已用组件注册测试、槽位 occupant 检查和服务调用注入验证到接口层。
- 页面刷新后的端到端视觉恢复未执行；Host 投影重建、停用/启用清理和独立摘要临时性由代码与测试覆盖。
- `.tgz` 已实测可安装并激活；本地目录仍需保证插件目录内依赖可解析（交付目录已包含 `node_modules`）。
- 摘要依赖用户配置的外部模型与凭据，未在本环境做真实摘要模型调用；测试使用受控 fake LLM 验证调用约束、RPC 和失败降级。
