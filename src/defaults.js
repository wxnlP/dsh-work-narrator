/** Shared constants and defaults for Work Narrator. */

export const PACKAGE_NAME = 'dsh-work-narrator'
/** Loader row id in cordis.patch.yml; the settings form uses this id. */
export const CONFIG_ID = 'work-narrator'
/** Session projection key. Keep in sync with client.js. */
export const PROJECTION_KEY = 'workNarrator'
/** Authenticated owner RPC channel for ephemeral summaries and model catalog. */
export const RPC_CHANNEL = '/work-narrator'
/** Maximum entries retained by the projection. */
export const HISTORY_LIMIT = 24
/** Maximum public reply text retained in a history entry. */
export const PUBLIC_TEXT_LIMIT = 320
/** Maximum direct user request text kept for the optional summary. */
export const REQUEST_TEXT_LIMIT = 1200
/** Maximum length of one editable guidance prompt. */
export const PROMPT_LIMIT = 8000
/** Maximum length of one independently generated summary. */
export const SUMMARY_LIMIT = 280

export const DEFAULT_PROMPT = `## 工作旁白

在复杂任务中，用简短、自然的公开消息让用户知道工作进展；这些消息直接发给用户，不是内部推理。不要展示隐藏思考、逐步自述或内部推理链。系统状态栏会显示当前阶段和等待时间，不必重复播报它们。

- 复杂工作开始前，用一两句话说明你理解的需求和工作方向。
- 一组调查结束后，主动汇报有依据的发现；没有新证据时不要假装有结论。
- 从调查转向修改、测试或构建时，先说明下一步的目的。
- 改变排查方向时，简短说明为什么调整。
- 遇到错误、阻塞或需要用户决定时，及时说明现状、影响和需要用户做的选择。
- 耗时操作开始前说明目的；不必逐个播报普通命令。
- 简单问答、单步操作和无新信息的等待，不插入多余的进度消息。
- 不要为了汇报而中断或提前结束任务；先继续完成必要工作。
- 工具调用完成不等于成功，测试命令返回也不等于通过；只按已确认的证据表述。`

export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  promptEnabled: true,
  statusBarEnabled: true,
  prompt: DEFAULT_PROMPT,
  mode: 'standard',
  reminderTimeSeconds: 60,
  reminderToolCalls: 5,
  reminderCooldownSeconds: 90,
  failureReminderThreshold: 3,
  historyLimit: 5,
  autoCollapse: false,
  summaryEnabled: false,
  summaryProvider: '',
  summaryModel: '',
  summaryIntervalSeconds: 120,
  summaryMaxTokens: 256,
  summaryTimeoutSeconds: 20,
})

export const CONFIG_KEYS = Object.freeze(Object.keys(DEFAULT_CONFIG))

export const MODE_IDS = Object.freeze(['quiet', 'standard', 'proactive', 'custom'])

/** Fixed thresholds for the three named modes. `custom` reads the per-field values. */
export const MODE_LIMITS = Object.freeze({
  quiet: Object.freeze({ toolCalls: 12, timeSeconds: 180, cooldownSeconds: 240, failures: 4 }),
  standard: Object.freeze({ toolCalls: 5, timeSeconds: 60, cooldownSeconds: 90, failures: 3 }),
  proactive: Object.freeze({ toolCalls: 3, timeSeconds: 30, cooldownSeconds: 45, failures: 2 }),
})

/** Display labels used by tests and settings documentation. */
export const MODE_LABELS = Object.freeze({
  quiet: '安静',
  standard: '标准',
  proactive: '积极',
  custom: '自定义',
})
