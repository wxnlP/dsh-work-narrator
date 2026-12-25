/** Loader-owned configuration and a live view for Work Narrator. */
import Schema from '@deepseek-ai/schemastery'
import {
  DEFAULT_CONFIG,
  DEFAULT_PROMPT,
  MODE_IDS,
  PROMPT_LIMIT,
} from './defaults.js'

/**
 * Every field is volatile so editing settings updates the running behavior
 * without remounting the plugin. The settings page reads live values through
 * the references passed to `apply()`.
 */
export const Config = Schema.object({
  enabled: Schema.boolean()
    .default(DEFAULT_CONFIG.enabled)
    .description('总开关：关闭后不添加提示词、不提醒、不显示状态栏、不生成摘要。')
    .volatile(),
  promptEnabled: Schema.boolean()
    .default(DEFAULT_CONFIG.promptEnabled)
    .description('主动沟通开关：添加系统提示词，并按阈值提醒模型公开汇报。')
    .volatile(),
  statusBarEnabled: Schema.boolean()
    .default(DEFAULT_CONFIG.statusBarEnabled)
    .description('在输入框下方显示工作旁白状态栏。')
    .volatile(),
  prompt: Schema.string()
    .max(PROMPT_LIMIT)
    .role('textarea')
    .default(DEFAULT_PROMPT)
    .description('在工作步骤中展示给模型的主动沟通规范；可编辑、可关闭、可恢复默认。')
    .volatile(),
  mode: Schema.union(MODE_IDS)
    .default(DEFAULT_CONFIG.mode)
    .description('提醒频率预设：安静、标准、积极，或使用各项阈值自定义。')
    .volatile(),
  reminderTimeSeconds: Schema.number()
    .min(10)
    .max(3600)
    .step(1)
    .default(DEFAULT_CONFIG.reminderTimeSeconds)
    .description('没有公开反馈达到多少秒后尝试提醒模型汇报（自定义模式）。')
    .volatile(),
  reminderToolCalls: Schema.number()
    .min(1)
    .max(200)
    .step(1)
    .default(DEFAULT_CONFIG.reminderToolCalls)
    .description('连续多少次工具调用后尝试提醒模型汇报（自定义模式）。')
    .volatile(),
  reminderCooldownSeconds: Schema.number()
    .min(10)
    .max(3600)
    .step(1)
    .default(DEFAULT_CONFIG.reminderCooldownSeconds)
    .description('两次汇报提醒之间的最短间隔秒数（自定义模式）。')
    .volatile(),
  failureReminderThreshold: Schema.number()
    .min(1)
    .max(50)
    .step(1)
    .default(DEFAULT_CONFIG.failureReminderThreshold)
    .description('连续多少次工具失败后提醒模型向用户说明困难（自定义模式）。')
    .volatile(),
  historyLimit: Schema.number()
    .min(1)
    .max(20)
    .step(1)
    .default(DEFAULT_CONFIG.historyLimit)
    .description('右侧边栏工作记录面板最多显示多少条记录。')
    .volatile(),
  autoCollapse: Schema.boolean()
    .default(DEFAULT_CONFIG.autoCollapse)
    .description('默认关闭。开启后，任务结束、出错或中断时，如果右侧边栏当前显示工作旁白，则折叠侧边栏。')
    .volatile(),
  summaryEnabled: Schema.boolean()
    .default(DEFAULT_CONFIG.summaryEnabled)
    .description('启用后使用独立模型调用生成临时工作摘要；默认关闭，不产生额外模型请求。')
    .volatile(),
  summaryProvider: Schema.string()
    .max(160)
    .default(DEFAULT_CONFIG.summaryProvider)
    .description('独立摘要使用的模型提供方；留空时不发起摘要调用。')
    .volatile(),
  summaryModel: Schema.string()
    .max(240)
    .default(DEFAULT_CONFIG.summaryModel)
    .description('独立摘要使用的轻量模型 ID；留空时不发起摘要调用。')
    .volatile(),
  summaryIntervalSeconds: Schema.number()
    .min(15)
    .max(3600)
    .step(1)
    .default(DEFAULT_CONFIG.summaryIntervalSeconds)
    .description('相同会话两次摘要生成尝试之间的最短秒数。')
    .volatile(),
  summaryMaxTokens: Schema.number()
    .min(32)
    .max(2048)
    .step(1)
    .default(DEFAULT_CONFIG.summaryMaxTokens)
    .description('一次独立摘要响应允许的最大输出 Token。')
    .volatile(),
  summaryTimeoutSeconds: Schema.number()
    .min(5)
    .max(120)
    .step(1)
    .default(DEFAULT_CONFIG.summaryTimeoutSeconds)
    .description('一次独立摘要请求的超时秒数；失败时不阻塞主模型。')
    .volatile(),
})

/**
 * Read every live field as a plain value.
 * @param {object} input Loader-owned config references.
 * @returns {object} A snapshot safe to use during one operation.
 */
export function snapshotConfig(input) {
  return {
    enabled: input.enabled.get(),
    promptEnabled: input.promptEnabled.get(),
    statusBarEnabled: input.statusBarEnabled.get(),
    prompt: input.prompt.get(),
    mode: input.mode.get(),
    reminderTimeSeconds: input.reminderTimeSeconds.get(),
    reminderToolCalls: input.reminderToolCalls.get(),
    reminderCooldownSeconds: input.reminderCooldownSeconds.get(),
    failureReminderThreshold: input.failureReminderThreshold.get(),
    historyLimit: input.historyLimit.get(),
    autoCollapse: input.autoCollapse.get(),
    summaryEnabled: input.summaryEnabled.get(),
    summaryProvider: input.summaryProvider.get().trim(),
    summaryModel: input.summaryModel.get().trim(),
    summaryIntervalSeconds: input.summaryIntervalSeconds.get(),
    summaryMaxTokens: input.summaryMaxTokens.get(),
    summaryTimeoutSeconds: input.summaryTimeoutSeconds.get(),
  }
}
