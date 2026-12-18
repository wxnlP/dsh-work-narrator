/** Pure reminder policy and the model-facing reminder text. */
import { MODE_LIMITS } from './defaults.js'

const TERMINAL_PHASES = new Set(['done', 'error', 'interrupted'])

/**
 * Resolve the thresholds honored by the running mode.
 * @param {object} config Plain config snapshot.
 * @returns {{ toolCalls: number, timeSeconds: number, cooldownSeconds: number, failures: number }} Effective thresholds.
 */
export function limitsFor(config) {
  if (config.mode === 'custom') {
    return {
      toolCalls: config.reminderToolCalls,
      timeSeconds: config.reminderTimeSeconds,
      cooldownSeconds: config.reminderCooldownSeconds,
      failures: config.failureReminderThreshold,
    }
  }
  return MODE_LIMITS[config.mode] ?? MODE_LIMITS.standard
}

/**
 * Whether a turn can still receive a reminder.
 * @param {object} state Projection state.
 * @returns {boolean} True for an open, non-terminal turn.
 */
export function isActiveTurn(state) {
  return state.turn !== null && state.turn.open === true && !TERMINAL_PHASES.has(state.phase)
}

function cooldownBase(state, runtime) {
  return Math.max(Number(state.lastReminderAt ?? 0), Number(runtime.lastInjectAt ?? 0))
}

function hasPriorReminder(state, runtime) {
  return state.lastReminderAt !== null || Number(runtime.lastInjectAt ?? 0) > 0
}

function publicBaseline(state) {
  return Math.max(Number(state.turnStartedAt ?? 0), Number(state.lastPublicAt ?? 0))
}

/**
 * A progress reminder is due after the configured number of new tool calls or
 * after the configured silence interval, once its cooldown has elapsed.
 * @param {object} input Current state, limits, runtime counters, and clock.
 * @returns {boolean} Whether the host should try to inject a progress reminder.
 */
export function progressReminderDue({ state, limits, runtime, now }) {
  if (!isActiveTurn(state)) return false
  if (hasPriorReminder(state, runtime)
    && now - cooldownBase(state, runtime) < limits.cooldownSeconds * 1000) return false
  const sinceReminder = Math.max(0, state.consecutiveTools - Number(runtime.toolsAtLastReminder ?? 0))
  const toolDue = state.consecutiveTools > 0 && sinceReminder >= limits.toolCalls
  const timeDue = now - publicBaseline(state) >= limits.timeSeconds * 1000
  return toolDue || timeDue
}

/**
 * A failure reminder is due once per consecutive-failure streak after reaching
 * the threshold. It deliberately bypasses the ordinary progress cooldown so a
 * fast run of failures is not hidden by a just-sent progress reminder.
 * @param {object} input Current state, limits, runtime counters.
 * @returns {boolean} Whether the host should try to inject a failure reminder.
 */
export function failureReminderDue({ state, limits, runtime }) {
  if (!isActiveTurn(state)) return false
  return state.consecutiveFailures >= limits.failures
    && Number(runtime.failureNotifiedFor ?? 0) === 0
}

/**
 * Earliest time at which the next progress evaluation can become due.
 * @param {object} input Current state, limits, runtime counters, and clock.
 * @returns {number | null} Epoch milliseconds, or null when no future check is needed.
 */
export function nextProgressCheckAt({ state, limits, runtime, now }) {
  if (!isActiveTurn(state)) return null
  const cooldownAt = hasPriorReminder(state, runtime)
    ? cooldownBase(state, runtime) + limits.cooldownSeconds * 1000
    : Number.NEGATIVE_INFINITY
  const timeAt = publicBaseline(state) + limits.timeSeconds * 1000
  const toolReady = state.consecutiveTools > 0
    && state.consecutiveTools - Number(runtime.toolsAtLastReminder ?? 0) >= limits.toolCalls
  if (cooldownAt <= now && timeAt <= now) return now
  if (toolReady && cooldownAt <= now) return now
  const candidates = []
  if (timeAt > now) candidates.push(timeAt)
  if (cooldownAt > now) candidates.push(cooldownAt)
  return candidates.length > 0 ? Math.min(...candidates) : null
}

/**
 * Build the model-facing progress reminder. It asks for a public, evidence-based
 * update without exposing reasoning and without ending the task.
 * @param {object} state Projection state at the time of injection.
 * @param {object} limits Effective thresholds.
 * @returns {string} Reminder text for `agent.inject()`.
 */
export function progressReminderText(state, limits) {
  return [
    '[工作旁白] 请在下一次自然回复中向用户做一次简短、基于事实的公开进展说明。',
    `你已连续调用工具约 ${state.consecutiveTools} 次，或距上次公开进展已超过 ${limits.timeSeconds} 秒。`,
    '请用一两句话说明：目前完成了什么、有哪些有依据的发现、下一步打算做什么。没有新证据时说明仍在核查，不要下结论。',
    '使用用户当前使用的语言，不要展示内部推理，不要为了汇报而结束任务；先继续完成必要工作。',
  ].join('\n')
}

/**
 * Build the model-facing failure reminder.
 * @param {object} state Projection state at the time of injection.
 * @param {object} limits Effective thresholds.
 * @returns {string} Reminder text for `agent.inject()`.
 */
export function failureReminderText(state, limits) {
  const failure = state.lastFailure
  const name = failure?.name ? `（${failure.name}）` : ''
  return [
    `[工作旁白] 最近连续 ${state.consecutiveFailures} 次工具调用失败${name}。`,
    '请先向用户简短说明失败现象、对当前任务的影响，以及下一步打算；如有必要，调整方案或请用户决定。',
    '不要把失败说成成功，也不要展示内部推理；继续完成可以推进的工作，不要为了汇报而结束任务。',
    `触发阈值：连续 ${limits.failures} 次失败。`,
  ].join('\n')
}

/**
 * Whether a text is a reminder this plugin injected.
 * @param {unknown} source Message source recorded in the event.
 * @returns {boolean} True for Work Narrator's injected context.
 */
export function isOurSource(source) {
  return source !== null && typeof source === 'object' && source.kind === 'work-narrator'
}
