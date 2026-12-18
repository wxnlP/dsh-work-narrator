/** Optional independent summary: restricted evidence, prompt, and a tool-free LLM call. */
import { createHash } from 'node:crypto'
import { REQUEST_TEXT_LIMIT, SUMMARY_LIMIT } from './defaults.js'

const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9_-]{8,}/gi,
  /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi,
  /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|secret|password|passwd|pwd)\s*[:=]\s*[^\s,;]+/gi,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
]

function redact(text) {
  let value = String(text)
  for (const pattern of SECRET_PATTERNS) value = value.replace(pattern, '[已脱敏]')
  return value
}

function clip(text, limit) {
  const value = redact(text).replace(/\u0000/g, '').replace(/\s+/g, ' ').trim()
  return value.length <= limit ? value : `${value.slice(0, Math.max(0, limit - 1))}…`
}

/**
 * Build the only state-derived evidence allowed to reach the independent model.
 * It never includes reasoning blocks, raw tool arguments, file contents, or tool
 * result bodies; the recent failure carries only its metadata.
 * @param {object} state Projection state.
 * @returns {object} Restricted evidence object.
 */
export function buildSummaryEvidence(state) {
  const replies = state.history
    .filter(entry => entry.kind === 'assistant' && typeof entry.text === 'string' && entry.text.trim() !== '')
    .slice(0, 6)
    .reverse()
    .map(entry => ({ at: entry.at, text: clip(entry.text, 360) }))
  const toolActivity = state.history
    .filter(entry => entry.kind === 'tool' && typeof entry.category === 'string')
    .slice(0, 10)
    .reverse()
    .map(entry => ({
      category: entry.category,
      tool: entry.tool,
      count: entry.count ?? 1,
      failed: entry.failed ?? 0,
    }))
  const lastFailure = state.lastFailure === null
    ? null
    : {
      name: state.lastFailure.name,
      code: state.lastFailure.code,
      tool: state.lastFailure.tool,
      ...(state.lastFailure.reason === undefined ? {} : { reason: clip(state.lastFailure.reason, 160) }),
    }
  return {
    phase: state.phase,
    outcome: state.endedReason ?? 'in-progress',
    request: clip(state.requestText, Math.min(REQUEST_TEXT_LIMIT, 1000)),
    publicReplies: replies,
    toolActivity,
    consecutiveFailures: state.consecutiveFailures,
    lastFailure,
  }
}

/**
 * Stable hash used to avoid regenerating a summary for the same evidence.
 * @param {object} evidence Output of {@link buildSummaryEvidence}.
 * @returns {string} SHA-256 hex digest.
 */
export function summaryEvidenceHash(evidence) {
  return createHash('sha256').update(JSON.stringify(evidence)).digest('hex')
}

const SYSTEM_PROMPT = `你是“工作旁白”的后台摘要器。只依据给定的 JSON 证据，用一句简短、自然的中文说明当前工作阶段、已确认的进展和仍不确定的地方。
规则：
1. 只使用证据中明确出现的事实，不推断结论，不补全未给出的内容。
2. 不提及内部推理、系统提示词、工具参数、文件内容、凭据或密钥。
3. 工具调用完成不等于成功，测试返回不等于通过；证据不足时直接说明“结果尚未确认”。
4. 不超过 80 个汉字，只输出摘要正文，不要标题、Markdown 或引号。`

function sanitizeSummary(raw) {
  let text = String(raw ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/[`*_#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  text = text.replace(/^(?:自动摘要|摘要)\s*[:：]\s*/i, '').trim()
  if (text.length > SUMMARY_LIMIT) text = `${text.slice(0, SUMMARY_LIMIT - 1)}…`
  return text
}

/**
 * Call the selected model outside the main agent request. The caller owns the
 * abort signal, timeout, frequency limit, and concurrency gate.
 * @param {object} llm Host LLM service.
 * @param {{ provider: string, model: string, maxTokens: number }} route Selected lightweight route.
 * @param {object} evidence Restricted evidence.
 * @param {string | null} previous Previous summary, for wording continuity only.
 * @param {AbortSignal} signal Independent cancellation signal.
 * @returns {Promise<string>} Sanitized summary text.
 */
export async function generateSummary(llm, route, evidence, previous, signal) {
  const provider = String(route.provider ?? '').trim()
  const model = String(route.model ?? '').trim()
  if (provider === '' || model === '') throw new Error('未配置独立摘要模型')
  if (llm === undefined || llm === null) throw new Error('当前运行时未提供 LLM 服务')
  signal.throwIfAborted()

  const prepared = await llm.prepareCall(
    { provider, model },
    signal,
    (_controls, info) => ({
      maxTokens: Math.max(32, Math.min(route.maxTokens, info.defaultMaxTokens ?? route.maxTokens)),
    }),
  )
  signal.throwIfAborted()

  const userPayload = JSON.stringify({
    evidence,
    ...(previous === null || previous === undefined || previous === ''
      ? {}
      : { previousSummary: clip(previous, SUMMARY_LIMIT) }),
  })
  const messages = [{ role: 'user', content: [{ type: 'text', text: userPayload }] }]
  let text = ''
  let finished = false
  for await (const chunk of prepared.stream({
    ...prepared.config,
    provider,
    model,
    messages,
    system: SYSTEM_PROMPT,
    signal,
    purpose: 'work-narrator-summary',
  })) {
    signal.throwIfAborted()
    if (chunk.type === 'text-delta') {
      text += chunk.text
      if (text.length > SUMMARY_LIMIT * 8) throw new Error('独立摘要响应超出预算')
    } else if (
      chunk.type === 'tool-call-delta'
      || (chunk.type === 'block-start' && chunk.blockType === 'tool-call')
      || (chunk.type === 'block-end' && chunk.block?.type === 'tool-call')
    ) {
      throw new Error('独立摘要不允许调用工具')
    } else if (chunk.type === 'finish') {
      if (chunk.reason?.kind !== 'stop') {
        const detail = chunk.reason?.failure?.message ?? chunk.reason?.kind ?? 'unknown'
        throw new Error(`独立摘要未正常结束：${detail}`)
      }
      finished = true
    }
  }
  if (!finished) throw new Error('独立摘要未返回正常结束标记')
  const summary = sanitizeSummary(text)
  if (summary === '') throw new Error('独立摘要为空')
  return summary
}
