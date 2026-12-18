import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../index.js'
import { createInitialState } from '../src/state.js'
import { DEFAULT_CONFIG } from '../src/defaults.js'

const PROJECTION_KEY = 'workNarrator'

function makeInput(values) {
  const input = {}
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    input[key] = { get: () => values[key] }
  }
  return input
}

function makeLlm() {
  const state = { prepareCalls: 0, streams: [] }
  return {
    state,
    async prepareCall(config, signal) {
      state.prepareCalls += 1
      const prepared = { ...config }
      return {
        config: prepared,
        async *stream(options) {
          state.streams.push(options)
          yield { type: 'text-delta', index: 0, text: '自动摘要：已运行测试，结果尚待确认。' }
          yield { type: 'finish', index: 1, reason: { kind: 'stop' } }
        },
      }
    },
    listProviders() {
      return [{ id: 'light', name: 'Light Models' }]
    },
    async listModels(provider) {
      return provider === 'light' ? [{ id: 'small', name: 'Small' }] : []
    },
  }
}

function makeHarness(configPatch = {}, llm = undefined) {
  const projection = {
    unit: undefined,
    states: new Map(),
    listeners: new Set(),
    publishing: false,
    register(definition) {
      this.unit = definition
      return Promise.resolve({
        stateOf: session => this.stateOf(session),
        dispose: async () => {},
      })
    },
    onChanged(listener) {
      this.listeners.add(listener)
      return () => { this.listeners.delete(listener) }
    },
    stateOf(session) {
      let state = this.states.get(session.id)
      if (state === undefined) {
        state = createInitialState()
        this.states.set(session.id, state)
      }
      return state
    },
    emit(session, event) {
      const before = this.stateOf(session)
      const after = this.unit.apply(before, event)
      this.states.set(session.id, after)
      if (after !== before) {
        const wasPublishing = this.publishing
        this.publishing = true
        try {
          for (const listener of this.listeners) {
            listener(session, PROJECTION_KEY, after, event.seq)
          }
        } finally {
          this.publishing = wasPublishing
        }
      }
    },
  }
  const values = { ...DEFAULT_CONFIG, ...configPatch }
  const input = makeInput(values)
  const disposers = []
  const listeners = new Map()
  const sections = []
  const rpcHandlers = new Map()
  const agents = new Map()
  const seq = { value: 0 }
  const time = { value: Date.now() }
  const warnings = []

  function event(type, data) {
    time.value += 1000
    seq.value += 1
    return { type, data, seq: seq.value, time: time.value }
  }

  function addAgent(id) {
    const session = { id }
    const agent = {
      id,
      session,
      status: 'running',
      inbox: {
        nextStep: [],
        nextTurn: [],
        remove(messageId) {
          if (projection.publishing) throw new Error('session append cannot reenter while another append is being published')
          const before = this.nextStep.length
          const index = this.nextStep.findIndex(message => message.id === messageId)
          if (index >= 0) this.nextStep.splice(index, 1)
          const turnIndex = this.nextTurn.findIndex(message => message.id === messageId)
          if (turnIndex >= 0) this.nextTurn.splice(turnIndex, 1)
          return this.nextStep.length !== before || turnIndex >= 0
        },
      },
      inject(message) {
        if (projection.publishing) throw new Error('session append cannot reenter while another append is being published')
        this.inbox.nextStep.push(message)
        projection.emit(session, event('agent/inbox/spliced', {
          target: 'next-step', start: this.inbox.nextStep.length - 1, inserted: [message],
        }))
      },
    }
    agents.set(id, agent)
    return agent
  }

  const ctx = {
    logger: { warn(...args) { warnings.push(args) } },
    sessionProjections: projection,
    systemPrompt: {
      section(definition) {
        sections.push(definition)
        return () => {
          const index = sections.indexOf(definition)
          if (index >= 0) sections.splice(index, 1)
        }
      },
    },
    agents: {
      get(id) { return agents.get(id) },
      list() { return [...agents.values()] },
    },
    get(name) {
      return name === 'llm' ? llm : undefined
    },
    on(name, listener) {
      const list = listeners.get(name) || []
      list.push(listener)
      listeners.set(name, list)
      return () => {
        const current = listeners.get(name) || []
        const index = current.indexOf(listener)
        if (index >= 0) current.splice(index, 1)
      }
    },
    effect(fn) {
      const disposer = fn()
      if (typeof disposer === 'function') disposers.push(disposer)
      return disposer
    },
    inject(services, callback) {
      const list = Array.isArray(services) ? services : [services]
      if (list.includes('connection') && list.includes('webServer')) {
        callback({
          connection: {
            rpc: {
              handle(channel, handler) {
                rpcHandlers.set(channel, handler)
                return () => { rpcHandlers.delete(channel) }
              },
            },
          },
        })
      }
    },
    settings: undefined,
    fiber: {},
  }

  return {
    ctx,
    projection,
    input,
    values,
    sections,
    rpcHandlers,
    listeners,
    disposers,
    agents,
    warnings,
    event,
    addAgent,
    emit(agent, type, data) {
      projection.emit(agent.session, event(type, data))
    },
    async install() {
      await apply(ctx, input)
    },
    async cleanup() {
      while (disposers.length > 0) {
        const disposer = disposers.pop()
        await disposer()
      }
    },
  }
}

function startTurn(harness, agent, turn = 1) {
  harness.emit(agent, 'turn/start', { turn })
}

function assistant(harness, agent, text) {
  harness.emit(agent, 'assistant/message', {
    turn: 1, step: 1,
    message: {
      role: 'assistant', id: `a-${Math.random()}`, content: [{ type: 'text', text }],
      source: { kind: 'model', provider: 'test', model: 'test' },
    },
    stream: [],
  })
}

function toolCall(harness, agent, name, args = '{}', callId = `c-${Math.random()}`) {
  harness.emit(agent, 'tool/call', { turn: 1, step: 1, callId, name, arguments: args })
  return callId
}

function toolResult(harness, agent, callId, error) {
  harness.emit(agent, 'tool/result', {
    turn: 1, step: 1,
    message: {
      role: 'tool', id: `r-${Math.random()}`, content: [{ type: 'text', text: 'raw tool output' }],
      source: { kind: 'tool', callId }, toolCallId: callId,
      ...(error === undefined ? {} : { isError: true }),
    },
    ...(error === undefined ? {} : { error }),
  })
}

function endTurn(harness, agent, reason = { kind: 'completed' }) {
  harness.emit(agent, 'turn/end', { turn: 1, reason })
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0))

test('Host installs the prompt section and the per-session projection', async () => {
  const harness = makeHarness()
  const agent = harness.addAgent('s1')
  await harness.install()
  harness.emit(agent, 'turn/start', { turn: 1 })
  assert.ok(harness.projection.unit)
  assert.equal(harness.projection.unit.key, PROJECTION_KEY)
  assert.equal(harness.projection.unit.stateVersion, 1)
  assert.equal(harness.sections.length, 1)
  const section = harness.sections[0]
  assert.equal(section.name, 'work-narrator:communication')
  assert.equal(section.order, 3050)
  assert.equal(section.interpolate, false)
  assert.match(section.text(), /不要展示隐藏思考/)
  harness.values.promptEnabled = false
  assert.equal(section.text(), '')
  await harness.cleanup()
})

test('progress reminder appears only after the tool threshold and is removed at turn end', async () => {
  const harness = makeHarness()
  const agent = harness.addAgent('s1')
  await harness.install()
  startTurn(harness, agent)
  for (let index = 0; index < 4; index += 1) {
    toolCall(harness, agent, 'read', '{}', `read-${index}`)
    assert.equal(agent.inbox.nextStep.length, 0)
  }
  toolCall(harness, agent, 'read', '{}', 'read-4')
  await tick()
  assert.equal(agent.inbox.nextStep.length, 1)
  assert.equal(harness.warnings.length, 0)
  const reminder = agent.inbox.nextStep[0]
  assert.equal(reminder.source.kind, 'work-narrator')
  assert.equal(reminder.source.reminder, 'progress')
  assert.match(reminder.content[0].text, /工作旁白/)
  assert.match(reminder.content[0].text, /不要为了汇报而结束任务/)
  endTurn(harness, agent, { kind: 'aborted', reason: { kind: 'user' } })
  await tick()
  assert.equal(agent.inbox.nextStep.length, 0)
  await harness.cleanup()
})

test('a simple question produces no reminder or extra model call', async () => {
  const llm = makeLlm()
  const harness = makeHarness({}, llm)
  const agent = harness.addAgent('s1')
  await harness.install()
  startTurn(harness, agent)
  harness.emit(agent, 'user/message', {
    role: 'user', id: 'u1', content: [{ type: 'text', text: '2 + 2？' }], source: { kind: 'user' },
  })
  assistant(harness, agent, '4。')
  endTurn(harness, agent)
  assert.equal(agent.inbox.nextStep.length, 0)
  assert.equal(llm.state.prepareCalls, 0)
  await harness.cleanup()
})

test('three consecutive failures trigger one failure reminder for that streak', async () => {
  const harness = makeHarness()
  const agent = harness.addAgent('s1')
  await harness.install()
  startTurn(harness, agent)
  for (let index = 0; index < 3; index += 1) {
    const callId = toolCall(harness, agent, 'bash', JSON.stringify({ command: 'pytest -q' }), `fail-${index}`)
    toolResult(harness, agent, callId, {
      name: 'CommandError', code: 'EXIT_1', reason: 'tests failed',
    })
  }
  await tick()
  assert.equal(agent.inbox.nextStep.length, 1)
  const reminder = agent.inbox.nextStep[0]
  assert.equal(reminder.source.kind, 'work-narrator')
  assert.equal(reminder.source.reminder, 'failure')
  assert.match(reminder.content[0].text, /连续 3 次工具调用失败/)
  endTurn(harness, agent, { kind: 'error', error: { message: 'stop', code: 'TEST' } })
  await tick()
  assert.equal(agent.inbox.nextStep.length, 0)
  await harness.cleanup()
})

test('summary is disabled by default: no independent model request happens', async () => {
  const llm = makeLlm()
  const harness = makeHarness({ summaryEnabled: false }, llm)
  const agent = harness.addAgent('s1')
  await harness.install()
  startTurn(harness, agent)
  const callId = toolCall(harness, agent, 'read', '{}', 'r1')
  toolResult(harness, agent, callId)
  assistant(harness, agent, '已经读完一个文件，正在核对。')
  endTurn(harness, agent)
  await tick()
  assert.equal(llm.state.prepareCalls, 0)
  assert.equal(llm.state.streams.length, 0)
  await harness.cleanup()
})

test('enabled summary uses the independent tool-free call, serves RPC, and has a model catalog', async () => {
  const llm = makeLlm()
  const harness = makeHarness({
    summaryEnabled: true,
    summaryProvider: 'light',
    summaryModel: 'small',
    summaryIntervalSeconds: 15,
  }, llm)
  const agent = harness.addAgent('s1')
  await harness.install()
  startTurn(harness, agent)
  const callId = toolCall(harness, agent, 'read', '{}', 'r1')
  toolResult(harness, agent, callId)
  assistant(harness, agent, '已经读完一个文件，正在核对。')
  endTurn(harness, agent)
  for (let index = 0; index < 20 && llm.state.streams.length === 0; index += 1) await tick()
  for (let index = 0; index < 5; index += 1) await tick()
  assert.equal(llm.state.prepareCalls, 1)
  assert.equal(llm.state.streams[0].purpose, 'work-narrator-summary')
  assert.equal(llm.state.streams[0].tools, undefined)
  assert.equal(JSON.stringify(llm.state.streams[0]).includes('SECRET'), false)

  const handler = harness.rpcHandlers.get('/work-narrator')
  assert.equal(typeof handler, 'function')
  const owner = { principal: { kind: 'owner' } }
  const signal = new AbortController().signal
  const summary = await handler('summary', { sessionId: 's1' }, signal, owner)
  assert.equal(summary.ok, true)
  assert.match(summary.value.text, /已运行测试/)
  assert.equal(summary.value.status, 'ready')

  const models = await handler('models', {}, signal, owner)
  assert.equal(models.ok, true)
  assert.deepEqual(models.value.providers, [
    { id: 'light', name: 'Light Models', models: [{ id: 'small', name: 'Small' }] },
  ])
  const denied = await handler('summary', { sessionId: 's1' }, signal, { principal: { kind: 'user' } })
  assert.equal(denied.ok, false)
  assert.equal(denied.error.code, 'work-narrator/forbidden')
  await harness.cleanup()
})

test('unloading removes a pending reminder and disposes the prompt section', async () => {
  const harness = makeHarness()
  const agent = harness.addAgent('s1')
  await harness.install()
  startTurn(harness, agent)
  for (let index = 0; index < 5; index += 1) {
    toolCall(harness, agent, 'read', '{}', `read-${index}`)
  }
  await tick()
  assert.equal(agent.inbox.nextStep.length, 1)
  assert.equal(harness.sections.length, 1)
  await harness.cleanup()
  assert.equal(agent.inbox.nextStep.length, 0)
  assert.equal(harness.sections.length, 0)
})

test('disabling through settings removes a queued reminder without waiting for the turn to end', async () => {
  const harness = makeHarness()
  const agent = harness.addAgent('s1')
  await harness.install()
  startTurn(harness, agent)
  for (let index = 0; index < 5; index += 1) {
    toolCall(harness, agent, 'read', '{}', `read-${index}`)
  }
  await tick()
  assert.equal(agent.inbox.nextStep.length, 1)
  harness.values.enabled = false
  for (const name of ['loader/volatile-update', 'settings/document-updated']) {
    for (const listener of harness.listeners.get(name) || []) {
      listener('work-narrator')
    }
  }
  await tick()
  assert.equal(agent.inbox.nextStep.length, 0)
  await harness.cleanup()
})

test('parallel sessions keep their timers, counters, and reminders apart', async () => {
  const harness = makeHarness()
  const first = harness.addAgent('parallel-a')
  const second = harness.addAgent('parallel-b')
  await harness.install()
  startTurn(harness, first)
  startTurn(harness, second)
  for (let index = 0; index < 5; index += 1) {
    toolCall(harness, first, 'read', '{}', `a-${index}`)
  }
  await tick()
  assert.equal(first.inbox.nextStep.length, 1)
  assert.equal(second.inbox.nextStep.length, 0)
  for (let index = 0; index < 5; index += 1) {
    toolCall(harness, second, 'read', '{}', `b-${index}`)
  }
  await tick()
  assert.equal(first.inbox.nextStep.length, 1)
  assert.equal(second.inbox.nextStep.length, 1)
  assert.notEqual(first.inbox.nextStep[0].id, second.inbox.nextStep[0].id)
  endTurn(harness, first)
  await tick()
  assert.equal(first.inbox.nextStep.length, 0)
  assert.equal(second.inbox.nextStep.length, 1)
  await harness.cleanup()
})

test('a pending reminder from one turn is removed before an unrelated new turn', async () => {
  const harness = makeHarness()
  const agent = harness.addAgent('turns')
  await harness.install()
  startTurn(harness, agent, 1)
  for (let index = 0; index < 5; index += 1) {
    toolCall(harness, agent, 'read', '{}', `old-${index}`)
  }
  await tick()
  assert.equal(agent.inbox.nextStep.length, 1)
  harness.emit(agent, 'turn/start', { turn: 2 })
  await tick()
  assert.equal(agent.inbox.nextStep.length, 0)
  await harness.cleanup()
})
