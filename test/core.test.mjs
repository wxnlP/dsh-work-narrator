import test from 'node:test'
import assert from 'node:assert/strict'
import { createInitialState, foldWorkNarrator, workNarratorProjection } from '../src/state.js'
import { classifyTool, phaseForCategory } from '../src/tools.js'
import {
  failureReminderDue,
  failureReminderText,
  isActiveTurn,
  limitsFor,
  progressReminderDue,
  progressReminderText,
} from '../src/reminders.js'
import {
  buildSummaryEvidence,
  generateSummary,
  summaryEvidenceHash,
} from '../src/summary.js'
import { DEFAULT_CONFIG, DEFAULT_PROMPT, MODE_LIMITS } from '../src/defaults.js'
import { Config } from '../src/config.js'

let seq = 0
function event(type, data, time) {
  return { type, data, seq: seq++, time }
}

function config(patch = {}) {
  return { ...DEFAULT_CONFIG, ...patch }
}

function runtime(patch = {}) {
  return {
    lastInjectAt: 0,
    toolsAtLastReminder: 0,
    failureNotifiedFor: 0,
    pending: null,
    ...patch,
  }
}

function startTurn(time = 1000, turn = 1) {
  return foldWorkNarrator(createInitialState(), event('turn/start', { turn }, time))
}

function userMessage(state, text, time = 1100, source = { kind: 'user' }) {
  return foldWorkNarrator(state, event('user/message', {
    role: 'user',
    id: `u-${time}`,
    content: [{ type: 'text', text }],
    source,
  }, time))
}

function assistantMessage(state, time, text, extra = {}) {
  return foldWorkNarrator(state, event('assistant/message', {
    turn: 1,
    step: 1,
    message: {
      role: 'assistant',
      id: `a-${time}`,
      content: [
        { type: 'reasoning', text: 'SECRET INTERNAL REASONING' },
        ...(text === undefined ? [] : [{ type: 'text', text }]),
      ],
      source: { kind: 'model', provider: 'test', model: 'test' },
      ...extra,
    },
    stream: [],
  }, time))
}

function toolCall(state, time, name, args = '{}', callId = `c-${time}`) {
  return foldWorkNarrator(state, event('tool/call', {
    turn: 1, step: 1, callId, name, arguments: args,
  }, time))
}

function toolResult(state, time, callId, error) {
  return foldWorkNarrator(state, event('tool/result', {
    turn: 1,
    step: 1,
    message: {
      role: 'tool',
      id: `r-${time}`,
      content: [{ type: 'text', text: 'SECRET TOOL OUTPUT' }],
      source: { kind: 'tool', callId },
      toolCallId: callId,
      ...(error === undefined ? {} : { isError: true }),
    },
    ...(error === undefined ? {} : { error }),
  }, time))
}

test('simple question completes without tool activity or residual reminder', () => {
  let state = startTurn(1000)
  state = userMessage(state, '2 + 2 等于几？', 1100)
  state = assistantMessage(state, 1500, '4。')
  state = foldWorkNarrator(state, event('turn/end', { turn: 1, reason: { kind: 'completed' } }, 1600))
  assert.equal(state.phase, 'done')
  assert.equal(state.turn.open, false)
  assert.equal(state.consecutiveTools, 0)
  assert.equal(state.turnToolCalls, 0)
  assert.equal(state.activeTools.length, 0)
  assert.equal(isActiveTurn(state), false)
  assert.equal(progressReminderDue({
    state, limits: limitsFor(config()), runtime: runtime(), now: 100000,
  }), false)
  assert.equal(state.history.some(entry => entry.kind === 'tool'), false)
  assert.deepEqual(state.history[0].kind, 'turn-end')
})

test('repeated reads aggregate as investigation and never claim a diagnosis', () => {
  let state = startTurn(1000)
  state = userMessage(state, '检查项目里为什么测试失败', 1100)
  for (let index = 0; index < 3; index += 1) {
    const time = 2000 + index * 100
    state = toolCall(state, time, 'read', JSON.stringify({ file_path: `/tmp/file-${index}.js` }), `read-${index}`)
    assert.equal(state.phase, 'waiting-tool')
    assert.equal(state.activeTools.length, 1)
    state = toolResult(state, time + 50, `read-${index}`)
  }
  assert.equal(state.phase, 'investigating')
  assert.equal(state.activeTools.length, 0)
  assert.equal(state.consecutiveTools, 3)
  assert.equal(state.turnToolCalls, 3)
  const entry = state.history.find(item => item.kind === 'tool' && item.category === 'read')
  assert.equal(entry.count, 3)
  assert.deepEqual(entry.tools, ['read'])
  assert.equal(state.lastPublicAt, null)
  assert.equal(entry.failed, 0)
  assert.equal(JSON.stringify(state).includes('已定位'), false)
})

test('five consecutive tool calls become due for the default progress reminder', () => {
  let state = startTurn(1000, 1)
  for (let index = 0; index < 5; index += 1) {
    state = toolCall(state, 2000 + index, 'read', '{}', `c-${index}`)
  }
  const limits = limitsFor(config())
  assert.deepEqual(limits, MODE_LIMITS.standard)
  assert.equal(progressReminderDue({ state, limits, runtime: runtime(), now: 2100 }), true)
  assert.equal(progressReminderDue({
    state, limits, runtime: runtime({ toolsAtLastReminder: 5, lastInjectAt: 2100 }), now: 2200,
  }), false)
  const text = progressReminderText(state, limits)
  assert.match(text, /连续调用工具约 5 次/)
  assert.match(text, /不要展示内部推理/)
  assert.match(text, /不要为了汇报而结束任务/)
})

test('silence is measured from the last public reply or turn start', () => {
  let state = startTurn(1000)
  state = userMessage(state, '分析这个仓库', 1100)
  const limits = limitsFor(config({ reminderTimeSeconds: 60 }))
  assert.equal(progressReminderDue({ state, limits, runtime: runtime(), now: 60999 }), false)
  assert.equal(progressReminderDue({ state, limits, runtime: runtime(), now: 61000 }), true)
  state = assistantMessage(state, 20000, '我先查看目录结构。')
  assert.equal(progressReminderDue({ state, limits, runtime: runtime(), now: 61000 }), false)
  assert.equal(progressReminderDue({ state, limits, runtime: runtime(), now: 80000 }), true)
})

test('a long test command is waiting, then testing, without asserting success', () => {
  let state = startTurn(1000)
  state = userMessage(state, '运行测试并修复失败', 1100)
  state = toolCall(state, 2000, 'bash', JSON.stringify({ command: 'npm test -- --runInBand' }), 'test-1')
  assert.equal(state.phase, 'waiting-tool')
  assert.equal(state.history[0].category, 'test')
  state = toolResult(state, 3000, 'test-1')
  assert.equal(state.phase, 'testing')
  assert.equal(state.consecutiveFailures, 0)
  assert.equal(state.lastFailure, null)
  assert.equal(state.history[0].failed, 0)
  assert.doesNotMatch(JSON.stringify(state), /测试通过/)
})

test('a failed test is difficulty, never pass, and three failures trigger a reminder', () => {
  let state = startTurn(1000)
  for (let index = 0; index < 3; index += 1) {
    const call = `t-${index}`
    state = toolCall(state, 2000 + index * 100, 'bash', JSON.stringify({ command: 'pytest -q' }), call)
    state = toolResult(state, 2050 + index * 100, call, {
      name: 'CommandError', code: 'EXIT_1', reason: 'test suite failed',
    })
  }
  assert.equal(state.phase, 'difficulty')
  assert.equal(state.consecutiveFailures, 3)
  assert.equal(state.lastFailure.code, 'EXIT_1')
  const limits = limitsFor(config())
  assert.equal(failureReminderDue({ state, limits, runtime: runtime() }), true)
  assert.equal(failureReminderDue({ state, limits, runtime: runtime({ failureNotifiedFor: 3 }) }), false)
  const text = failureReminderText(state, limits)
  assert.match(text, /连续 3 次工具调用失败/)
  assert.match(text, /不要把失败说成成功/)
  state = toolCall(state, 3000, 'bash', JSON.stringify({ command: 'pytest -q' }), 't-ok')
  state = toolResult(state, 3050, 't-ok')
  assert.equal(state.consecutiveFailures, 0)
  assert.equal(state.phase, 'testing')
})

test('cancellation and error end the active timer window', () => {
  let state = startTurn(1000)
  state = toolCall(state, 2000, 'read', '{}', 'c1')
  state = foldWorkNarrator(state, event('turn/end', {
    turn: 1,
    reason: { kind: 'aborted', reason: { kind: 'user' } },
  }, 3000))
  assert.equal(state.phase, 'interrupted')
  assert.equal(state.endedReason, 'aborted')
  assert.equal(state.turn.open, false)
  assert.equal(isActiveTurn(state), false)
  assert.equal(state.activeTools.length, 0)
  assert.equal(progressReminderDue({
    state, limits: limitsFor(config()), runtime: runtime(), now: 600000,
  }), false)

  let errored = startTurn(5000, 2)
  errored = foldWorkNarrator(errored, event('turn/end', {
    turn: 2,
    reason: { kind: 'error', error: { message: 'provider down', code: 'TRANSPORT' } },
  }, 5500))
  assert.equal(errored.phase, 'error')
  assert.equal(errored.endedReason, 'error')
  assert.match(errored.history[0].reason, /provider down/)
})

test('parallel sessions have independent folds', () => {
  let a = startTurn(1000, 1)
  let b = startTurn(1000, 1)
  a = toolCall(a, 2000, 'read', '{}', 'a1')
  b = userMessage(b, '写一个脚本', 2100)
  assert.equal(a.consecutiveTools, 1)
  assert.equal(b.consecutiveTools, 0)
  assert.equal(a.phase, 'waiting-tool')
  assert.notEqual(a.phase, b.phase)
  assert.equal(a.activeTools.length, 1)
  assert.equal(b.activeTools.length, 0)
  assert.notEqual(a.history[0].id, b.history[0].id)
})

test('reasoning content is ignored completely', () => {
  let state = startTurn(1000)
  state = assistantMessage(state, 2000, undefined)
  assert.equal(state.lastPublicAt, null)
  assert.equal(state.history.some(entry => entry.kind === 'assistant'), false)
  assert.equal(JSON.stringify(state).includes('SECRET'), false)
  state = assistantMessage(state, 3000, '公开进展')
  assert.equal(state.lastPublicAt, 3000)
  assert.equal(state.history[0].text, '公开进展')
  assert.equal(JSON.stringify(state).includes('SECRET'), false)
})

test('an injected reminder is tracked as an official inbox event and resets the reminder clock', () => {
  let state = startTurn(1000)
  state = toolCall(state, 2000, 'read', '{}', 'c1')
  const message = {
    id: 'wn-1',
    role: 'user',
    content: [{ type: 'text', text: '请汇报' }],
    source: { kind: 'work-narrator', form: 'notice', summary: '提醒', reminder: 'progress' },
  }
  state = foldWorkNarrator(state, event('agent/inbox/spliced', {
    target: 'next-step', start: 0, inserted: [message],
  }, 2500))
  assert.equal(state.lastReminderAt, 2500)
  assert.equal(state.reminderCount, 1)
  assert.equal(state.history[0].kind, 'reminder')
  const next = foldWorkNarrator(state, event('request/header', {}, 2600))
  assert.equal(next, state)
})

test('unknown tools use the generic category and SSH tools are supported without guessing', () => {
  assert.deepEqual(classifyTool('mystery_tool', '{}'), { category: 'generic', phase: 'analyzing' })
  assert.equal(classifyTool('web_search', '{}').category, 'research')
  assert.equal(classifyTool('timeline_tasks', '{}').category, 'plan')
  assert.equal(classifyTool('bash', JSON.stringify({ command: 'npm run build' })).category, 'build')
  assert.equal(classifyTool('bash', JSON.stringify({ command: 'echo hello' })).category, 'generic')
  assert.equal(classifyTool('ssh_workspace_exec', JSON.stringify({ command: 'pytest -q' })).category, 'test')
  assert.equal(classifyTool('ssh_workspace_exec', JSON.stringify({ command: 'ls -la' })).category, 'read')
  assert.equal(classifyTool('ssh_workspace_exec', JSON.stringify({ command: 'echo hello' })).category, 'ssh')
  assert.equal(classifyTool('ssh_workspace_transfer', '{}').category, 'ssh')
  assert.equal(classifyTool('ssh_workspace_shell', JSON.stringify({ command: 'rg TODO src' })).category, 'read')
  assert.equal(phaseForCategory('test'), 'testing')
})

test('summary evidence only uses allowed public and structural fields', () => {
  let state = startTurn(1000)
  state = userMessage(state, '请检查 token=sk-1234567890abcdef 的用途', 1100)
  state = toolCall(state, 2000, 'bash', JSON.stringify({ command: 'cat secrets.txt' }), 'c1')
  state = toolResult(state, 2100, 'c1')
  state = assistantMessage(state, 2200, '已查看一个文件，接下来核对测试。')
  const evidence = buildSummaryEvidence(state)
  assert.deepEqual(Object.keys(evidence).sort(), [
    'consecutiveFailures',
    'lastFailure',
    'outcome',
    'phase',
    'publicReplies',
    'request',
    'toolActivity',
  ])
  assert.match(evidence.request, /已脱敏/)
  assert.equal(JSON.stringify(evidence).includes('sk-1234567890abcdef'), false)
  assert.equal(JSON.stringify(evidence).includes('SECRET'), false)
  assert.equal(JSON.stringify(evidence).includes('cat secrets.txt'), false)
  assert.equal(JSON.stringify(evidence).includes('SECRET TOOL OUTPUT'), false)
  assert.deepEqual(evidence.toolActivity[0], {
    category: 'read', tool: 'bash', count: 1, failed: 0,
  })
  assert.equal(evidence.publicReplies[0].text, '已查看一个文件，接下来核对测试。')
  assert.equal(summaryEvidenceHash(evidence), summaryEvidenceHash(buildSummaryEvidence(state)))
})

test('independent summary uses a tool-free prepared call and only returns sanitized text', async () => {
  let captured
  const llm = {
    async prepareCall(config, signal, configure) {
      captured = { config, signal, configure }
      return {
        config: { ...config },
        async *stream(options) {
          captured.stream = options
          yield { type: 'text-delta', index: 0, text: ' 摘要：' }
          yield { type: 'text-delta', index: 0, text: '已查看一个文件，结果尚未确认。 ' }
          yield { type: 'finish', index: 1, reason: { kind: 'stop' } }
        },
      }
    },
  }
  let state = startTurn(1000)
  state = assistantMessage(state, 2000, '已查看一个文件，结果尚未确认。')
  const evidence = buildSummaryEvidence(state)
  const text = await generateSummary(
    llm,
    { provider: 'light', model: 'small', maxTokens: 128 },
    evidence,
    null,
    new AbortController().signal,
  )
  assert.equal(text, '已查看一个文件，结果尚未确认。')
  assert.equal(captured.config.provider, 'light')
  assert.equal(captured.config.model, 'small')
  assert.equal(captured.stream.purpose, 'work-narrator-summary')
  assert.equal(captured.stream.tools, undefined)
  assert.equal(JSON.stringify(captured.stream).includes('SECRET'), false)
  assert.equal(captured.stream.system.includes('不推断结论'), true)
})

test('independent summary rejects tool calls and malformed finishes', async () => {
  const toolCalling = {
    async prepareCall(config) {
      return {
        config: { ...config },
        async *stream() {
          yield { type: 'block-start', index: 0, blockType: 'tool-call' }
        },
      }
    },
  }
  await assert.rejects(
    generateSummary(
      toolCalling,
      { provider: 'light', model: 'small', maxTokens: 128 },
      { phase: 'analyzing' },
      null,
      new AbortController().signal,
    ),
    /不允许调用工具/,
  )
  const truncated = {
    async prepareCall(config) {
      return {
        config: { ...config },
        async *stream() {
          yield { type: 'text-delta', index: 0, text: '部分摘要' }
          yield { type: 'finish', index: 1, reason: { kind: 'max-tokens' } }
        },
      }
    },
  }
  await assert.rejects(
    generateSummary(
      truncated,
      { provider: 'light', model: 'small', maxTokens: 128 },
      { phase: 'analyzing' },
      null,
      new AbortController().signal,
    ),
    /未正常结束/,
  )
})

test('defaults keep independent summary off and include the required public guidance', () => {
  assert.equal(DEFAULT_CONFIG.summaryEnabled, false)
  assert.equal(DEFAULT_CONFIG.enabled, true)
  assert.equal(DEFAULT_CONFIG.promptEnabled, true)
  assert.equal(DEFAULT_CONFIG.autoCollapse, false)
  assert.match(DEFAULT_PROMPT, /不要展示隐藏思考/)
  assert.match(DEFAULT_PROMPT, /没有新证据时不要假装有结论/)
  assert.match(DEFAULT_PROMPT, /不要为了汇报而中断或提前结束任务/)
  assert.match(DEFAULT_PROMPT, /测试命令返回也不等于通过/)
  assert.equal(workNarratorProjection.key, 'workNarrator')
  assert.equal(workNarratorProjection.stateVersion, 1)
  assert.equal(workNarratorProjection.wire.viewSchema.parse(createInitialState()).phase, 'idle')
})

test('configuration accepts an empty prompt for disabled guidance and rejects out-of-range numbers', () => {
  const parsed = Config({ ...DEFAULT_CONFIG, prompt: '', promptEnabled: false, reminderTimeSeconds: 10 })
  assert.equal(parsed.prompt.get(), '')
  assert.equal(parsed.promptEnabled.get(), false)
  assert.throws(() => Config({ ...DEFAULT_CONFIG, reminderTimeSeconds: 0 }))
  assert.throws(() => Config({ ...DEFAULT_CONFIG, historyLimit: 21 }))
  assert.throws(() => Config({ ...DEFAULT_CONFIG, summaryEnabled: true, summaryIntervalSeconds: 14 }))
})
