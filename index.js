/** Host half of Work Narrator: public guidance, session status, reminders, and optional summaries. */
import { randomUUID } from 'node:crypto'
import { Config, snapshotConfig } from './src/config.js'
import {
  CONFIG_ID,
  RPC_CHANNEL,
} from './src/defaults.js'
import {
  failureReminderDue,
  failureReminderText,
  limitsFor,
  nextProgressCheckAt,
  progressReminderDue,
  progressReminderText,
  isActiveTurn,
} from './src/reminders.js'
import { workNarratorProjection } from './src/state.js'
import { buildSummaryEvidence, generateSummary, summaryEvidenceHash } from './src/summary.js'

export { Config }
export const name = 'work-narrator'
export const inject = ['agents', 'sessionProjections', 'systemPrompt']

const MAX_SUMMARY_ACTIVE = 2

function clip(value, limit) {
  const text = typeof value === 'string' ? value.replace(/\u0000/g, '').trim() : ''
  return text.length <= limit ? text : `${text.slice(0, Math.max(0, limit - 1))}…`
}

/**
 * Install Work Narrator in the current profile.
 * @param {object} ctx Cordis plugin context.
 * @param {object} input Loader-owned volatile config references.
 */
export async function apply(ctx, input) {
  const read = () => snapshotConfig(input)
  const handle = await ctx.sessionProjections.register(workNarratorProjection)
  let disposed = false
  let summaryActive = 0
  const runtimes = new Map()
  const summaryPromises = new Set()

  const warn = (...args) => {
    try { ctx.logger?.warn(...args) } catch { /* logging must never break status tracking */ }
  }

  function newRuntime(agent) {
    return {
      agent,
      timer: null,
      injectQueued: false,
      pending: null,
      lastInjectAt: 0,
      toolsAtLastReminder: 0,
      failureNotifiedFor: 0,
      lastState: undefined,
      summary: {
        lastAttemptAt: 0,
        lastAttemptHash: '',
        lastSuccessHash: '',
        text: null,
        generatedAt: null,
        basedOnSeq: null,
        status: 'idle',
        error: null,
        inFlight: false,
        controller: null,
        attempt: 0,
      },
    }
  }

  function ensureRuntime(agent) {
    const id = agent.session?.id ?? agent.id
    let runtime = runtimes.get(id)
    if (runtime === undefined) {
      runtime = newRuntime(agent)
      runtimes.set(id, runtime)
    } else {
      runtime.agent = agent
    }
    return runtime
  }

  function currentState(agent) {
    try {
      return handle.stateOf(agent.session)
    } catch (error) {
      warn('work-narrator: could not read session status', error)
      return undefined
    }
  }

  function clearTimer(runtime) {
    if (runtime.timer !== null) {
      clearTimeout(runtime.timer)
      runtime.timer = null
    }
  }

  function stillQueued(agent, id) {
    try {
      return agent.inbox.nextStep.some(message => message.id === id)
        || agent.inbox.nextTurn.some(message => message.id === id)
    } catch {
      return false
    }
  }

  function removePending(runtime, agent, defer = true) {
    if (runtime.pending === null) return
    const id = runtime.pending.id
    runtime.pending = null
    const remove = () => {
      try {
        if (stillQueued(agent, id)) agent.inbox.remove(id)
      } catch (error) {
        warn(
          'work-narrator: could not clear a pending reminder',
          error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        )
      }
    }
    if (defer) {
      queueMicrotask(remove)
    } else {
      remove()
    }
  }

  function abortSummary(runtime, reason = 'work-narrator summary cancelled') {
    const controller = runtime.summary.controller
    if (controller !== null) controller.abort(new Error(reason))
  }

  function clearSummary(runtime) {
    abortSummary(runtime)
    runtime.summary.attempt += 1
    runtime.summary.inFlight = false
    runtime.summary.controller = null
    runtime.summary.text = null
    runtime.summary.generatedAt = null
    runtime.summary.basedOnSeq = null
    runtime.summary.error = null
    runtime.summary.status = 'idle'
  }

  function injectReminder(agent, state, kind, limits) {
    const runtime = ensureRuntime(agent)
    if (runtime.pending !== null) return
    const id = `work-narrator-${randomUUID()}`
    const text = kind === 'failure'
      ? failureReminderText(state, limits)
      : progressReminderText(state, limits)
    const message = {
      id,
      role: 'user',
      content: [{ type: 'text', text }],
      source: {
        kind: 'work-narrator',
        form: 'notice',
        summary: kind === 'failure' ? '提醒模型说明失败与下一步' : '提醒模型补充公开进展',
        reminder: kind,
      },
    }
    const now = Date.now()
    runtime.pending = { id, kind, at: now }
    runtime.lastInjectAt = now
    runtime.toolsAtLastReminder = state.consecutiveTools
    if (kind === 'failure') runtime.failureNotifiedFor = Math.max(1, state.consecutiveFailures)
    try {
      // `inject()` queues model-facing context for the next admitted step; it
      // does not wake the agent and never creates a public assistant message.
      agent.inject(message)
    } catch (error) {
      runtime.pending = null
      if (kind === 'failure') runtime.failureNotifiedFor = 0
      warn(
        'work-narrator: could not queue a reminder',
        error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      )
    }
  }

  function queueInjection(agent) {
    const runtime = ensureRuntime(agent)
    if (runtime.injectQueued) return
    runtime.injectQueued = true
    queueMicrotask(() => {
      runtime.injectQueued = false
      if (disposed) return
      const current = currentState(agent)
      if (current === undefined) return
      evaluate(agent, current, true)
    })
  }

  function schedule(agent, state) {
    const runtime = ensureRuntime(agent)
    clearTimer(runtime)
    if (disposed) return
    const cfg = read()
    if (!cfg.enabled || !cfg.promptEnabled || !isActiveTurn(state)) return
    if (agent.status !== 'running' || runtime.pending !== null) return
    const limits = limitsFor(cfg)
    const at = nextProgressCheckAt({ state, limits, runtime, now: Date.now() })
    if (at === null) return
    const delay = Math.max(0, at - Date.now())
    runtime.timer = setTimeout(() => {
      runtime.timer = null
      if (disposed) return
      const current = currentState(agent)
      if (current === undefined) return
      evaluate(agent, current, true)
    }, delay)
    runtime.timer.unref?.()
  }

  function evaluate(agent, state, allowInject = false) {
    if (disposed) return
    const cfg = read()
    const runtime = ensureRuntime(agent)
    runtime.lastState = state

    if (runtime.pending !== null && !stillQueued(agent, runtime.pending.id)) runtime.pending = null
    if (state.consecutiveTools < runtime.toolsAtLastReminder) runtime.toolsAtLastReminder = 0
    if (state.consecutiveFailures === 0) runtime.failureNotifiedFor = 0

    if (!cfg.enabled || !cfg.promptEnabled) {
      clearTimer(runtime)
      removePending(runtime, agent)
      return
    }
    if (!isActiveTurn(state)) {
      clearTimer(runtime)
      removePending(runtime, agent)
      return
    }
    if (agent.status !== 'running') {
      clearTimer(runtime)
      return
    }
    if (runtime.pending !== null) return

    const limits = limitsFor(cfg)
    const failureDue = failureReminderDue({ state, limits, runtime })
    const progressDue = progressReminderDue({ state, limits, runtime, now: Date.now() })
    if (failureDue || progressDue) {
      if (!allowInject) {
        // Projection changes arrive inside the Session's event publication.
        // An inbox append there would reenter the Session and be refused; a
        // microtask runs only after that publication stack has unwound.
        clearTimer(runtime)
        queueInjection(agent)
        return
      }
      injectReminder(agent, state, failureDue ? 'failure' : 'progress', limits)
      return
    }
    schedule(agent, state)
  }

  function maybeSummarize(agent, state, now = Date.now()) {
    if (disposed) return
    const cfg = read()
    if (!cfg.enabled || !cfg.summaryEnabled) return
    if (cfg.summaryProvider === '' || cfg.summaryModel === '') return
    const llm = ctx.get('llm')
    if (llm === undefined || llm === null) return
    const runtime = ensureRuntime(agent)
    if (runtime.summary.inFlight || summaryActive >= MAX_SUMMARY_ACTIVE) return
    if (now - runtime.summary.lastAttemptAt < cfg.summaryIntervalSeconds * 1000) return

    const evidence = buildSummaryEvidence(state)
    const meaningful = evidence.publicReplies.length > 0 || evidence.toolActivity.length > 0
    if (!meaningful) return
    const hash = summaryEvidenceHash(evidence)
    if (runtime.summary.lastSuccessHash === hash && runtime.summary.text !== null) return

    const controller = new AbortController()
    const attempt = runtime.summary.attempt + 1
    runtime.summary.attempt = attempt
    runtime.summary.inFlight = true
    runtime.summary.status = 'running'
    runtime.summary.error = null
    runtime.summary.lastAttemptAt = now
    runtime.summary.lastAttemptHash = hash
    runtime.summary.controller = controller
    summaryActive += 1
    const timedOut = setTimeout(() => {
      controller.abort(new Error('独立摘要请求超时'))
    }, cfg.summaryTimeoutSeconds * 1000)
    timedOut.unref?.()

    const promise = generateSummary(
      llm,
      { provider: cfg.summaryProvider, model: cfg.summaryModel, maxTokens: cfg.summaryMaxTokens },
      evidence,
      runtime.summary.text,
      controller.signal,
    )
      .then((text) => {
        if (disposed || runtime.summary.attempt !== attempt || controller.signal.aborted) return
        runtime.summary.text = text
        runtime.summary.generatedAt = Date.now()
        runtime.summary.basedOnSeq = state.lastEventSeq
        runtime.summary.status = 'ready'
        runtime.summary.error = null
        runtime.summary.lastSuccessHash = hash
      })
      .catch((error) => {
        if (disposed || runtime.summary.attempt !== attempt) return
        runtime.summary.text = null
        runtime.summary.status = 'failed'
        runtime.summary.error = controller.signal.aborted
          ? '独立摘要请求超时或已取消'
          : clip(error instanceof Error ? error.message : String(error), 220)
      })
      .finally(() => {
        clearTimeout(timedOut)
        if (runtime.summary.attempt === attempt) {
          runtime.summary.inFlight = false
          runtime.summary.controller = null
        }
        summaryActive = Math.max(0, summaryActive - 1)
        summaryPromises.delete(promise)
      })
    summaryPromises.add(promise)
  }

  function onStateChanged(session, view) {
    const agent = ctx.agents.get(session.id)
    if (agent === undefined) return
    const runtime = ensureRuntime(agent)
    runtime.lastState = view
    const newTurn = view.lastEventType === 'turn/start'
    if (newTurn) {
      if (runtime.pending !== null) removePending(runtime, agent)
      clearSummary(runtime)
      runtime.lastInjectAt = 0
    }
    if (view.consecutiveTools < runtime.toolsAtLastReminder) runtime.toolsAtLastReminder = 0
    if (view.consecutiveFailures === 0) runtime.failureNotifiedFor = 0
    if (!newTurn) maybeSummarize(agent, view)
    evaluate(agent, view)
  }

  function onSettingsChanged(ns) {
    if (ns !== CONFIG_ID) return
    const cfg = read()
    for (const [id, runtime] of runtimes) {
      const agent = ctx.agents.get(id) ?? runtime.agent
      if (agent === undefined) continue
      const state = runtime.lastState ?? currentState(agent)
      if (state !== undefined) runtime.lastState = state
      if (!cfg.enabled || !cfg.promptEnabled) {
        clearTimer(runtime)
        removePending(runtime, agent)
      } else if (state !== undefined) {
        evaluate(agent, state)
      }
      if (!cfg.summaryEnabled) {
        clearSummary(runtime)
      } else if (state !== undefined) {
        maybeSummarize(agent, state)
      }
    }
  }

  function seedAgent(agent) {
    const state = currentState(agent)
    if (state === undefined) return
    const runtime = ensureRuntime(agent)
    runtime.lastState = state
    if (state.consecutiveTools < runtime.toolsAtLastReminder) runtime.toolsAtLastReminder = 0
    if (state.consecutiveFailures === 0) runtime.failureNotifiedFor = 0
    maybeSummarize(agent, state)
    evaluate(agent, state)
  }

  ctx.sessionProjections.onChanged((session, key, value) => {
    if (key === workNarratorProjection.key) onStateChanged(session, value)
  })

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'work-narrator:communication',
    order: 3050,
    interpolate: false,
    text: () => {
      const cfg = read()
      return cfg.enabled && cfg.promptEnabled && cfg.prompt.trim() !== '' ? cfg.prompt : ''
    },
    retirement: '工作旁白已关闭：不再需要主动插入工作进度消息。',
  }), 'work-narrator: public progress guidance')

  ctx.on('agent/created', ({ agent }) => { seedAgent(agent) }, { global: true })
  ctx.on('agent/disposed', ({ agent }) => {
    const id = agent.session?.id ?? agent.id
    const runtime = runtimes.get(id)
    if (runtime === undefined) return
    clearTimer(runtime)
    abortSummary(runtime, 'work-narrator agent disposed')
    runtime.pending = null
    runtimes.delete(id)
  }, { global: true })
  ctx.on('agent/status', ({ agent }) => {
    const runtime = runtimes.get(agent.id)
    if (runtime?.lastState !== undefined) evaluate(agent, runtime.lastState)
  }, { global: true })
  ctx.on('settings/document-updated', onSettingsChanged)
  ctx.on('loader/volatile-update', () => onSettingsChanged(CONFIG_ID))

  ctx.inject(['settings'], (scope) => {
    scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber), 'work-narrator: custom settings page')
  })

  ctx.inject(['connection', 'webServer'], (scope) => {
    scope.connection.rpc.handle(RPC_CHANNEL, async (method, payload, signal, peer) => {
      if (peer?.principal?.kind !== 'owner') {
        return {
          ok: false,
          error: { code: 'work-narrator/forbidden', message: 'Work Narrator requests require owner access.', details: {} },
        }
      }
      try {
        signal.throwIfAborted()
        if (method === 'summary') {
          const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : ''
          if (sessionId === '') {
            return { ok: false, error: { code: 'work-narrator/bad-request', message: 'sessionId is required.', details: {} } }
          }
          const cfg = read()
          if (!cfg.enabled || !cfg.summaryEnabled) return { ok: true, value: null }
          const runtime = runtimes.get(sessionId)
          const summary = runtime?.summary
          if (summary === undefined || summary.text === null) {
            return { ok: true, value: { text: null, status: summary?.status ?? 'idle', error: summary?.error ?? null } }
          }
          return {
            ok: true,
            value: {
              text: summary.text,
              status: summary.status,
              error: summary.error,
              generatedAt: summary.generatedAt,
              basedOnSeq: summary.basedOnSeq,
            },
          }
        }
        if (method === 'models') {
          const llm = ctx.get('llm')
          if (llm === undefined || llm === null) return { ok: true, value: { providers: [] } }
          const providers = await llm.listProviders()
          const out = []
          for (const provider of providers.slice(0, 24)) {
            signal.throwIfAborted()
            let models = []
            try {
              const list = await llm.listModels(provider.id)
              models = list.slice(0, 200).map(model => ({ id: model.id, name: model.name }))
            } catch { /* an unavailable catalog must not hide other providers */ }
            out.push({ id: provider.id, name: provider.name, models })
          }
          return { ok: true, value: { providers: out } }
        }
        return { ok: false, error: { code: 'work-narrator/bad-request', message: 'Unknown method.', details: {} } }
      } catch (error) {
        if (signal.aborted) throw error
        return {
          ok: false,
          error: {
            code: 'work-narrator/request-failed',
            message: error instanceof Error ? error.message : 'Work Narrator request failed.',
            details: {},
          },
        }
      }
    })
  })

  ctx.effect(() => async () => {
    disposed = true
    for (const runtime of runtimes.values()) {
      clearTimer(runtime)
      abortSummary(runtime, 'work-narrator unloaded')
      if (runtime.pending !== null) {
        removePending(runtime, runtime.agent, false)
      }
      runtime.pending = null
    }
    await Promise.allSettled([...summaryPromises])
    runtimes.clear()
  }, 'work-narrator: reminder timers, inject queue cleanup and summaries')

  for (const agent of ctx.agents.list()) seedAgent(agent)
}
