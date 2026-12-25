# 配置说明

## 配置入口

- 插件包：`dsh-work-narrator`
- 配置档案行 ID：`work-narrator`（位于 `cordis.patch.yml`）
- 会话投影键：`workNarrator`
- 设置页槽位键：`dsh-work-narrator`（`plugins.bundle.config`）
- 私有 RPC 通道：`/work-narrator`（只接受 owner 主体）
- 会话事件：不新增事件类型；仅使用官方 `sessionProjections`、`systemPrompt.section()`、`agent.inject()` 和订阅。

所有字段都是 **volatile（热更新）** 字段，修改后不需要重启或重新挂载插件。推荐在 **Plugins → 工作旁白** 设置页修改；设置页通过 DSH 的配置表单与配置编辑器写入当前配置档案。不要在插件源码目录里改 `cordis.patch.yml`，也无需编辑 DSH 核心配置。

## 字段表

| 字段 | 类型 | 默认值 | 作用 |
|---|---|---:|---|
| `enabled` | boolean | `true` | 总开关。关闭后不加提示词、不发提醒、隐藏状态栏、停止摘要。 |
| `promptEnabled` | boolean | `true` | 主动沟通开关。关闭后提示词章节为空，且不注入提醒。状态投影仍然计算，但状态栏是否显示由总开关/状态栏开关决定。 |
| `statusBarEnabled` | boolean | `true` | 是否在 Web/桌面输入框下方显示状态栏。 |
| `prompt` | string（编辑区） | 内置中文规范，约 500 字 | 全局系统提示词章节 `work-narrator:communication`。长度 0–8000；为空时不会产生可读引导；不会做模板变量插值（`interpolate: false`）。 |
| `mode` | `quiet` \| `standard` \| `proactive` \| `custom` | `standard` | 提醒阈值预设。预设模式下 Host 使用固定阈值；修改任一阈值会自动切换为 `custom`。 |
| `reminderTimeSeconds` | number | `60` | 自定义模式下，距本轮开始或上次公开回复多少秒后尝试提醒。范围 10–3600。 |
| `reminderToolCalls` | number | `5` | 自定义模式下，连续工具调用达到多少次后尝试提醒。范围 1–200。 |
| `reminderCooldownSeconds` | number | `90` | 自定义模式下，两次普通提醒之间的最短间隔。范围 10–3600。失败提醒不使用普通冷却，但每个失败连击只发一次。 |
| `failureReminderThreshold` | number | `3` | 自定义模式下，连续工具失败多少次后触发一次失败提醒。范围 1–50。 |
| `historyLimit` | number | `5` | 右侧边栏工作记录面板最多显示多少条历史记录（仅显示层；投影最多保留 24 条）。范围 1–20。 |
| `autoCollapse` | boolean | `false` | 默认关闭。开启后，任务结束、取消或报错时，如果右侧边栏当前活动标签是工作旁白，则折叠右侧边栏；历史仍保留在标签中。 |
| `summaryEnabled` | boolean | `false` | 是否启用独立摘要。默认关闭，不产生额外模型请求。 |
| `summaryProvider` | string | `""` | 独立摘要使用的模型提供方。留空时不调用。 |
| `summaryModel` | string | `""` | 独立摘要使用的轻量模型 ID。留空时不调用。 |
| `summaryIntervalSeconds` | number | `120` | 同一会话两次摘要尝试之间的最小间隔。范围 15–3600。 |
| `summaryMaxTokens` | number | `256` | 单次摘要响应的输出 Token 预算。范围 32–2048；Host 还会受模型默认上限限制。 |
| `summaryTimeoutSeconds` | number | `20` | 单次摘要请求超时时间。范围 5–120。超时只降级为规则状态。 |

`Config` 导出为 `@deepseek-ai/schemastery` Schema；所有字段带 `.volatile()`。字段值由 Host 校验。`summaryProvider`/`summaryModel` 实际是字符串，但设置页提供模型目录下拉输入（datalist），目录读取通过 `/work-narrator` 的 `models` 方法完成。

## 模式阈值

定义在 `src/defaults.js`：

| 模式 | 工具调用 | 无公开反馈 | 冷却 | 连续失败 |
|---|---:|---:|---:|---:|
| `quiet` 安静 | 12 | 180 秒 | 240 秒 | 4 |
| `standard` 标准 | 5 | 60 秒 | 90 秒 | 3 |
| `proactive` 积极 | 3 | 30 秒 | 45 秒 | 2 |

Host 的 `limitsFor()` 在 `custom` 模式下读取四个独立字段，其他模式直接使用上表。设置页在保存预设模式时也会把四个字段归一化为该预设值，所以手工读取 YAML 时不会出现“模式是标准但字段是旧自定义值”的歧义。`自定义` 模式只使用独立字段；切换模式到自定义时，设置页会把当前预设的实际值填入四个字段。

## 提示词编辑

- 默认提示词位于 `src/defaults.js` 的 `DEFAULT_PROMPT`。
- 设置页在“主动沟通”开启时阻止保存空提示词；关闭“主动沟通”后允许清空并保存，以免出现无法修复的空状态。想要停用请关闭 `promptEnabled`，而不是只清空文本。
- 设置页的“恢复默认提示词”读取配置表单的 `base.prompt`（默认层）并填回草稿；“恢复默认设置”则对所有字段发出 `unset` 路径操作，由 DSH 配置编辑器回退到默认层。
- 提示词文本以 `interpolate: false` 注册，不解析 `{{变量}}`，避免用户文本中的花括号导致提示词组装失败。
- 关闭 `promptEnabled` 或停用插件时，系统提示词章节会以空文本/退出章节的形式在后续组装中生效；不会修改历史会话消息。

## 独立摘要

- 默认关闭；关闭时 Host 的 `maybeSummarize` 在读取 `llm` 或发起准备调用前直接返回。
- 开启条件：`enabled && summaryEnabled` 且 `summaryProvider`、`summaryModel` 非空。
- 频率：每会话至少间隔 `summaryIntervalSeconds`；全局最多同时 2 个摘要调用；相同证据哈希不重复成功生成。
- 预算：`summaryMaxTokens` 传给 `llm.prepareCall` 的 `configure` 回调，并与模型的 `defaultMaxTokens` 取较小值；响应文本上限 280 字符，超长响应会被拒绝。
- 超时：`summaryTimeoutSeconds` 由独立 `AbortController` 控制；超时/失败只记录临时失败状态并隐藏摘要，不影响规则状态。
- 摘要证据只包含：本轮直接用户需求（脱敏截断）、公开助手文本（最多 6 条，脱敏截断）、工具类别/计数/失败计数、最近失败元数据、已有摘要（仅用于措辞）。不包含推理块、工具参数、文件正文和工具输出正文。
- 摘要不在 Session 日志中持久化；投影重建不依赖摘要。
- 模型提供方目录通过 `/work-narrator` `models` 方法读取 `llm.listProviders()` 和 `llm.listModels(provider)`，只返回 ID 与显示名称。

## 配置示例

推荐使用设置页。若必须在 profile patch 中预先声明，请把完整字段放在同一个 `config` 中（DSH 匹配行时以完整覆盖为准）；常见做法是保留空 `config: {}` 使用默认值，用户在界面中修改：

```yaml
- insert:
    - id: work-narrator
      name: dsh-work-narrator
      config: {}
```

示例：自定义阈值并关闭摘要。

```yaml
config:
  enabled: true
  promptEnabled: true
  statusBarEnabled: true
  mode: custom
  reminderTimeSeconds: 45
  reminderToolCalls: 4
  reminderCooldownSeconds: 60
  failureReminderThreshold: 3
  historyLimit: 8
  autoCollapse: false
  summaryEnabled: false
  summaryProvider: ""
  summaryModel: ""
  summaryIntervalSeconds: 120
  summaryMaxTokens: 256
  summaryTimeoutSeconds: 20
  prompt: |
    ## 工作旁白
    （此处填写完整提示词；不要只写一部分，因为覆盖层会替换整个 config。）
```

## 停用和重置

- **停用插件**：由 DSH 插件管理器卸载 Host/Client；提示词章节退出，投影注销，计时器、待发提醒和摘要中止，状态栏槽位消失。
- **重新启用**：投影从会话日志重建；没有持久化摘要，需要时再生成。
- **恢复默认设置**：设置页按钮对全部配置字段执行 `unset`。如果某字段由更高层配置覆盖，`unset` 只能删除当前层的写入，不能删除更高层；这是 DSH 配置编辑器的约束。
- **只读配置档案**：设置页读取 `ConfigFormSnapshot.writable`，为 false 时禁用保存和恢复按钮。
