# 工作旁白 Work Narrator

[![GitHub release](https://img.shields.io/github/v/release/wxnlP/dsh-work-narrator?label=release)](https://github.com/wxnlP/dsh-work-narrator/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

为 DeepSeek Harness **0.3.0-rc.3** 开发的独立 Host + Client 插件 Bundle。它不重复 Timeline 的任务树和完成百分比，而是补上长时间工作中“模型现在在做什么、有没有公开进展、为什么停下来了”的沟通层。

主要能力：

- 通过 `ctx.systemPrompt.section()` 添加可编辑、可关闭、可恢复默认的主动沟通规范。
- 通过正式 `sessionProjections` 从已提交会话事件增量计算每会话独立工作状态。
- 在连续工具调用、长时间没有公开反馈或连续失败时，通过 `agent.inject()` 在下一个允许的模型步骤提醒模型简短汇报，不唤醒驱动器、不调用 `followup()`、不伪造普通用户输入或助手消息、不打断请求。
- 在 `conversation.composer.dock` 显示原生风格紧凑状态栏；点击后在右侧边栏的「工作旁白」标签中查看带时间的历史、摘要和计时。
- 在插件详情页提供中文设置表单，包含总开关、提示词、模式、阈值、历史数量、自动折叠与独立摘要。
- 可选独立摘要**默认关闭**；开启后才使用所选轻量模型，读取范围被严格限制，失败时只降级为规则状态。

![工作旁白紧凑状态栏与右侧边栏历史面板示意](docs/preview.svg)

## 运行环境与兼容性

- 目标运行时：**DSH 0.3.0-rc.3**（`engines.dsh: ^0.3.0-rc.3`）。
- 开发时重新用 `cordis_inspect` 的 Host `Runtime.getVersion` 确认版本。
- 依赖：`zod@4.6.6`、`@deepseek-ai/schemastery@~3.20.1`。
- 不修改 DSH 安装目录、核心源码或其他插件；不替换 Timeline。
- 不读取、不注入其他插件的 DOM；不使用 `document.querySelector`、`innerHTML`、`MutationObserver` 或 `document.body` 追加。
- 不依赖本地文件系统路径；SSH 远程工作区无需在远端安装额外插件，只消费 Host 会话事件。

## 安装

### 在 DSH 的“添加插件”中输入仓库地址（推荐）

1. 在 DSH 中打开 **Plugins（插件）→ 添加插件**。
2. 在输入框中填写：

   ```text
   https://github.com/wxnlP/dsh-work-narrator
   ```

3. 点击 **安装**，按 DSH 的授权提示确认。
4. 安装完成后，在插件列表中启用 **工作旁白**。

DSH 会把这个地址识别为 Git 插件源，自动读取仓库中的 `package.json` 并安装依赖，不需要先下载 `.tgz`。

如果你的会话有 `plugin_manager` 工具，也可以使用同样的地址：

```json
{
  "action": "install_bundle",
  "target": "https://github.com/wxnlP/dsh-work-narrator"
}
```

> 这是 GitHub 上的非官方插件源；DSH 提供“更新”提示的范围以官方插件为准。仓库有新提交后，需要先移除再从该地址重新安装才能升级。

### 备用：从 GitHub Release 安装

- 仓库：<https://github.com/wxnlP/dsh-work-narrator>
- Release：<https://github.com/wxnlP/dsh-work-narrator/releases/latest>

下载安装包：

```bash
curl -L -o dsh-work-narrator-1.1.3.tgz \
  https://github.com/wxnlP/dsh-work-narrator/releases/download/v1.1.3/dsh-work-narrator-1.1.3.tgz
```

1. 在 DSH 中打开 **Plugins（插件）→ 添加插件**。
2. 在输入框中填写刚下载的 `dsh-work-narrator-1.1.3.tgz` 绝对路径。
3. 按 DSH 的授权提示确认安装；安装完成后在插件列表中启用 **工作旁白**。

如果你的会话有 `plugin_manager` 工具，也可以用本地绝对路径作为安装目标的参数：

```json
{
  "action": "install_bundle",
  "target": "/absolute/path/to/dsh-work-narrator-1.1.3.tgz"
}
```

### 从源码目录安装（开发）

选择本目录 `dsh-work-narrator/`。本地目录安装会链接源码而不是复制；Node 会从该目录解析 imports，因此如果 DSH 没有自动安装依赖，请先在本目录运行：

```bash
pnpm install --prod
```

从仓库克隆后还需安装依赖；Release 包声明了依赖，由 DSH 的包管理器安装。安装、启用和停用均遵循 DSH 的插件授权机制；本插件不会绕过插件管理器。

如果插件刚安装但页面没有出现状态栏，请刷新页面或重启 DSH；这遵循 DSH 的 Client 插件加载机制，不需要修改核心。当前本机桌面配置档案已安装并启用本插件。

`.tgz` 已在当前 profile 实测安装并激活；详细记录见测试报告。

详细安装、验证与卸载见 [安装与升级说明](docs/INSTALL.md)。

## 使用

### 状态栏

启用后，在输入框下方会出现一条紧凑的「工作旁白」状态栏，位置是 `conversation.composer.dock`（`order: 2`，与 `activity`、`usage` 并列，不覆盖它们）。

- 状态条显示状态点、「工作旁白」、最新一条重要进展、等待/本轮用时和右侧侧边栏图标；不在状态条中显示阶段文字，阶段、摘要和其它详情在右侧边栏中显示。
- 点击状态栏，在右侧边栏打开 **工作旁白** 标签页；详细面板不占据对话文档流，不影响输入框、发送按钮和 Timeline 入口。也可以从右侧边栏的标签指南打开它。
- 工作记录面板使用 DSH 原生右侧边栏标签（`sidebarRightTabs` 的 `work-narrator` 类型 + `sidebar.right.pane.tab` 内容），由 DSH 管理标签条、折叠、浮动和关闭。
- 每条记录带时间、来源标签（`模型`、`状态`、`提醒`）与内容。`模型` 记录只来自主模型的公开回复文本；推理块不会进入状态。
- `自动摘要` 只在右侧边栏面板显示，带「临时摘要，不写入会话」提示；它与规则状态、主模型汇报分开标识。
- 任务结束、取消或报错时，如果开启「任务结束后折叠右侧栏」且右侧边栏当前活动标签是工作旁白，DSH 右侧边栏会折叠；该开关默认关闭，避免任务结束时把正在查看的历史收起。普通简单问答（无工具活动且快速完成）不显示状态栏，也不插入进度消息。
- 工作记录面板会显示「暂无新公开进展」和自上次公开回复以来的等待时间；它不会声称模型已经得出结论或卡死。
- 等待授权使用官方 Client 待处理交互状态（`kind === 'approval'`）覆盖显示「等待授权」；底层规则状态仍是等待工具/调查等，不会伪造授权完成。

### 主动沟通指导

插件添加名为 `work-narrator:communication` 的系统提示词章节。要求模型：

- 复杂工作开始前说明需求理解和工作方向；
- 调查后汇报有依据的发现；
- 从调查转向修改、测试、构建时说明目的；
- 改变方向时说明原因；
- 遇到错误或阻塞时及时说明；
- 耗时操作前说明目的；
- 使用简短自然的公开消息，不展示内部推理；
- 简单问答不加无意义的进度播报；
- 不为了汇报而结束任务；
- 不把工具调用完成当成成功，不把测试命令返回当成通过。

在设置页可编辑提示词、关闭主动沟通，或恢复默认。提示词通过配置中的 `prompt` 字段实时生效；关闭或停用插件时系统提示词章节会退出。

### 提醒策略

默认「标准」模式在以下任一条件满足时，尝试在下一个允许的模型步骤注入一条提醒：

- 连续 5 次工具调用；
- 60 秒没有公开反馈；
- 连续 3 次工具失败（这一项不受普通冷却限制，但每个失败连击只提醒一次）。

提醒通过 `agent.inject()` 写入正式 inbox 事件，不会唤醒模型，不会新增普通用户输入或伪造助手消息，不会打断正在进行的请求。提醒消息以来源 `work-narrator` 的模型侧上下文进入官方 inbox；会话界面如何呈现由 DSH 决定。若下一轮到来前提醒没有被消费，它会在任务结束、取消、报错或插件停用时被移除，不会遗留到无关对话。

提醒有冷却和待发去重，避免重复注入和 Token 浪费。阈值与模式可以在设置中调整：

| 模式 | 连续工具调用 | 无公开反馈 | 提醒冷却 | 连续失败 | 说明 |
|---|---:|---:|---:|---:|---|
| 安静 | 12 | 180 秒 | 240 秒 | 4 | 只保留很少的提醒 |
| 标准（默认） | 5 | 60 秒 | 90 秒 | 3 | 满足需求中的默认 5 次/60 秒 |
| 积极 | 3 | 30 秒 | 45 秒 | 2 | 更频繁地请求简短汇报 |
| 自定义 | 可调 | 可调 | 可调 | 可调 | 修改任一阈值会自动切换到自定义 |

提醒文本本身只要求“简短、基于事实、使用用户当前语言、不要展示内部推理、不要为了汇报而结束任务”；它是一个模型侧上下文，不等于用户可见的助手回复。实际公开回复仍由主模型生成。

### 设置

打开 **Plugins（插件）→ 工作旁白** 的详情页，表单显示在插件介绍与行项目之间。可配置：

- 总开关：关闭后不加提示词、不发提醒、隐藏状态栏、停止摘要；
- 主动沟通开关；
- 工作状态栏开关；
- 提示词编辑器，支持恢复默认和字符计数；
- 安静 / 标准 / 积极 / 自定义模式；
- 无公开反馈提醒秒数、连续工具调用阈值、提醒冷却、连续失败阈值；
- 历史记录显示数量（1–20）；
- 任务结束后折叠右侧栏（默认关闭）；
- 独立摘要开关、模型提供方/模型、生成间隔、Token 预算、超时；
- 恢复默认设置（通过配置表单 `unset` 回退到默认层）。

设置写入当前 DSH 配置档案并实时生效，不需要重装插件。配置项说明见 [配置说明](docs/CONFIG.md)。

### 独立智能摘要（默认关闭）

默认 `summaryEnabled: false`，此时**不会产生任何额外模型请求**。开启后：

- 使用 `ctx.llm.prepareCall()` 在独立后台调用中所选的提供方/模型；不占用、不阻塞主模型；
- 只读取：本轮用户需求、主模型公开回复文本、工具类别与计数、最近失败的元数据、已有摘要（用于措辞连续性）；工具原始参数、文件内容、内部推理、完整工具输出不进入摘要请求；
- 文本会脱敏常见密钥模式并截断；不调用工具；超时或异常只降级为规则状态；
- 同一证据不会重复生成；相同会话有最小生成间隔；
- 摘要仅在右侧边栏工作记录面板以「自动摘要 / 临时」显示，不写入会话日志，也不追加自定义事件类型；
- 宿主重启、停用插件或切换会话后，摘要不会从日志恢复；状态仍由投影重建，摘要会按需重新生成。

模型可输入或从模型目录选择；目录通过身份认证的 Host RPC 只读取当前提供方和模型元数据。摘要默认关闭且提供方/模型留空时不会发生调用。

## 数据与安全

- 只注册一个客户端可见的会话投影 `workNarrator`，状态从已提交的官方事件增量计算：`turn/start`、`turn/end`、`step/start`、`assistant/message`、`tool/call`、`tool/result`、`agent/inbox/spliced` 等。不扫描完整会话记录。
- 不追加新的会话事件类型，也不写 `plugin:` 记录。
- 工具参数只用于保守分类（如已知命令名）；不保存原始参数、完整工具输出或内部推理。
- 状态、历史和提醒按会话隔离；切换会话不会串台。提醒只发给产生该事件的 Session/Agent。
- 插件停用时清理：提示词章节、投影注册、提醒计时器、待发 `agent.inject()` 消息、摘要 AbortController 与监听器。
- 存储：状态随会话投影/检查点重建；独立摘要为 Host 内存，不落盘、不写会话。
- 权限：摘要和模型目录 RPC 只接受 owner 主体；模型目录只读取提供方和模型名称/ID。

## 与 Timeline 共存

工作旁白的投影键 `workNarrator`、提示词章节名、槽位 ID、设置页键均与 Timeline 不同：

- 目标槽位：`conversation.composer.dock`，`id: work-narrator`，`order: 2`；
- 明细面板使用 `sidebarRightTabs` 的 `work-narrator` 类型、`sidebar.right.pane.tab` / `sidebar.right.pane.tab.title` 的 `dsh-work-narrator` key，以及右侧边栏 guide 条目；
- Timeline 使用 `conversation.input.dock`、自己的右侧边栏标签与投影/提示词；
- 本插件不替换 Todo，也不修改 Timeline 的任务、报告或界面代码。

本机运行时已确认：Timeline 保持启用，`conversation.composer.dock` 中 `activity`、`usage` 与 `work-narrator` 同时 active；`plugins.bundle.config` 中 Timeline 的页面与 `dsh-work-narrator` 页面同时存在。

## 已知限制

请看 [已知限制](docs/LIMITATIONS.md)。重点包括：

- 状态栏、右侧边栏工作记录和摘要展示需要 Web/桌面界面；本环境未提供浏览器自动化，因此视觉渲染、亮暗主题、右侧边栏标签交互和精确移动端布局只完成了代码级与主题令牌检查，没有截图级验证。
- 插件不会自动判定测试通过；工具成功只表示命令返回，失败只根据正式错误标记或错误元数据。
- 工具分类是保守映射；未知工具使用通用状态，SSH 命令仅在显式匹配常见测试/构建/读取命令时分类。
- 摘要临时且不写入会话；等待授权依赖 UI 的待处理交互；提醒只能在下一个允许的模型步骤被消费。
- 本地目录安装会链接源码，依赖必须能在该目录解析；发布包会声明依赖。

## 自动化测试

```bash
# 在本目录（依赖已安装时）
node --test test/*.test.mjs
```

测试覆盖纯状态机、提醒决策、独立摘要调用约束、客户端工厂与槽位/设置页注册，以及 Host 集成模拟（注入、清理、失败、摘要 RPC、多会话隔离）。真实安装、启用/停用、投影/提示词注册和一次真实 `agent.inject()` 提醒已在当前 DSH 运行时验证。完整记录见 [测试报告](docs/TEST-REPORT.md)。

## 文档

- [使用说明](docs/USAGE.md)
- [配置说明](docs/CONFIG.md)
- [安装与升级说明](docs/INSTALL.md)
- [测试报告](docs/TEST-REPORT.md)
- [已知限制](docs/LIMITATIONS.md)
- [插件详情页中文文档](docs/DETAIL.zh.md)（仅特性图，符合 DSH 详情页规范）

## 许可

MIT。运行时依赖的许可证信息见 [第三方依赖说明](docs/THIRD_PARTY.md)。图标与预览图为本插件原创，未使用第三方商标素材。
