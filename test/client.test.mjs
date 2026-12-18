import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createInitialState, foldWorkNarrator } from '../src/state.js'
import { DEFAULT_CONFIG } from '../src/defaults.js'

function event(type, data, time, seq) {
  return { type, data, time, seq }
}

const fakeReact = {
  Fragment: 'Fragment',
  createElement(type, props, ...children) {
    return { type, props: props || {}, children }
  },
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, () => {}]
  },
  useEffect() {},
  useRef(initial) {
    return { current: initial }
  },
  useMemo(factory) {
    return factory()
  },
  useCallback(fn) {
    return fn
  },
}

let capturedLoader
let capturedModule
const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      capturedLoader = definition
    },
  },
}
await import('../client.js')
const React = fakeReact
const clientModule = capturedLoader.factory((name) => {
  if (name === 'react') return React
  throw new Error(`Unexpected client require: ${name}`)
})
capturedModule = clientModule

function makeContext() {
  const registered = []
  const dictionaries = {}
  const effects = []
  const ctx = {
    effect(fn) {
      const result = fn()
      effects.push(result)
      return result
    },
    get(name) {
      if (name === 'connection') {
        return { rpc: { call: async () => ({ ok: true, value: null }) } }
      }
      return undefined
    },
    locale: {
      register(namespace, value) {
        dictionaries[namespace] = value
        return () => {}
      },
    },
    configForms: {
      get() {
        return {
          getSnapshot() {
            return {
              status: 'ready',
              value: { ...DEFAULT_CONFIG },
              revision: 0,
              writable: true,
              base: { prompt: DEFAULT_CONFIG.prompt },
            }
          },
          subscribe() { return () => {} },
          mutate: async () => true,
        }
      },
    },
    uiSession: {
      pendingInteractions: { getSnapshot: () => new Map(), subscribe: () => () => {} },
    },
    slots: {
      inject(name, callback) {
        callback()
        return () => {}
      },
      register(options, component) {
        registered.push({ options, component })
        return () => {}
      },
    },
  }
  return { ctx, registered, dictionaries, effects }
}

function findClass(node, className) {
  if (node === null || node === undefined || typeof node !== 'object') return false
  if (Array.isArray(node)) return node.some(item => findClass(item, className))
  if (typeof node.type === 'function') return findClass(node.type(node.props), className)
  const props = node.props || {}
  if (typeof props.className === 'string' && props.className.split(/\s+/).includes(className)) return true
  return (node.children || []).some(child => findClass(child, className))
}

function interpolate(key, params) {
  let value = key
  if (params) {
    for (const [name, replacement] of Object.entries(params)) value = value.replaceAll(`{${name}}`, String(replacement))
  }
  return value
}

function translate(dict, key, params) {
  return interpolate(dict[key] ?? key, params)
}

function collectText(node) {
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  if (node === null || node === undefined || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(collectText)
  if (typeof node.type === 'function') return collectText(node.type(node.props))
  return (node.children || []).flatMap(collectText)
}

function activeState(now, { noProgressSince = 125000 } = {}) {
  let state = createInitialState()
  state = foldWorkNarrator(state, event('turn/start', { turn: 1 }, now - noProgressSince, 1))
  state = foldWorkNarrator(state, event('tool/call', {
    turn: 1, step: 1, callId: 'slow', name: 'read', arguments: '{}',
  }, now - Math.max(0, noProgressSince - 5000), 2))
  state = foldWorkNarrator(state, event('tool/result', {
    turn: 1, step: 1,
    message: {
      role: 'tool', id: 'slow-r', content: [{ type: 'text', text: 'ok' }],
      source: { kind: 'tool', callId: 'slow' }, toolCallId: 'slow',
    },
  }, now - 60000, 3))
  return state
}

function makeReactWithState(states) {
  let index = 0
  return {
    ...fakeReact,
    useState(initial) {
      const value = index < states.length
        ? states[index]
        : (typeof initial === 'function' ? initial() : initial)
      index += 1
      return [value, () => {}]
    },
  }
}

function renderDock(reactImpl, state, config) {
  const module = capturedLoader.factory(name => {
    if (name === 'react') return reactImpl
    throw new Error(`Unexpected client require: ${name}`)
  })
  const { ctx, registered, dictionaries } = makeContext()
  module.apply(ctx)
  const dock = registered.find(entry => entry.options.name === 'conversation.composer.dock')
  const tree = dock.component({
    sessionId: 'session-test',
    useProjection: () => state,
    useSession: selector => selector({ running: true }),
    useSettings: selector => selector({ value: config }),
    usePendingInteractions: selector => selector(new Map()),
    t: (key, params) => translate(dictionaries.workNarrator.zh, key, params),
  })
  return { tree, text: collectText(tree).join(' ') }
}

test('client bundle loads as one lazy factory and uses the expected inject surface', () => {
  assert.equal(capturedLoader.id, 'dsh-work-narrator')
  assert.equal(typeof clientModule.apply, 'function')
  assert.deepEqual(clientModule.inject, ['slots', 'locale', 'configForms', 'connection', 'uiSession'])
})

test('client registers a native composer dock entry and a bundle settings page', () => {
  const { ctx, registered, dictionaries } = makeContext()
  clientModule.apply(ctx)
  assert.equal(registered.length, 2)
  const dock = registered.find(entry => entry.options.name === 'conversation.composer.dock')
  const settings = registered.find(entry => entry.options.name === 'plugins.bundle.config')
  assert.ok(dock)
  assert.ok(settings)
  assert.equal(dock.options.id, 'work-narrator')
  assert.equal(dock.options.order, 2)
  assert.equal(dock.options.locale, 'workNarrator')
  assert.equal(settings.options.key, 'dsh-work-narrator')
  assert.equal(settings.options.locale, 'workNarrator')
  assert.ok(dictionaries.workNarrator.zh)
  assert.ok(dictionaries.workNarrator.en)
  assert.equal(typeof dock.component, 'function')
  assert.equal(typeof settings.component, 'function')
  const settingsInjected = settings.options.inject()
  assert.equal(typeof settingsInjected.save, 'function')
  assert.equal(typeof settingsInjected.reset, 'function')
  assert.equal(typeof settingsInjected.loadModels, 'function')
  assert.ok(settingsInjected.hooks.settings)
  const dockInjected = dock.options.inject('session-1')
  assert.ok(dockInjected.hooks.settings)
  assert.ok(dockInjected.hooks.pendingInteractions)
})

test('every literal UI label exists in both Chinese and English dictionaries', () => {
  const { ctx, dictionaries } = makeContext()
  clientModule.apply(ctx)
  const { zh, en } = dictionaries.workNarrator
  const literalKeys = [...source.matchAll(/\bt\('([^']+)'/g)].map(match => match[1])
  const missingZh = [...new Set(literalKeys.filter(key => !(key in zh)))]
  const missingEn = [...new Set(literalKeys.filter(key => !(key in en)))]
  assert.deepEqual(missingZh, [])
  assert.deepEqual(missingEn, [])
  const requiredFamilies = [
    ['phase', ['idle', 'analyzing', 'investigating', 'researching', 'editing', 'testing', 'building', 'waiting-tool', 'waiting-approval', 'difficulty', 'done', 'error', 'interrupted']],
    ['tool', ['read', 'research', 'edit', 'test', 'build', 'plan', 'generic', 'ssh']],
    ['entry.turnEnd', ['completed', 'aborted', 'error', 'blocked', 'max-tokens', 'interrupted', 'forked', 'unknown']],
    ['entry.reminder', ['progress', 'failure', 'generic']],
  ]
  for (const dict of [zh, en]) {
    for (const [family, values] of requiredFamilies) {
      for (const value of values) assert.ok(`${family}.${value}` in dict, `${family}.${value}`)
    }
  }
})

test('composer dock renders a compact status and an expandable history panel', () => {
  let state = foldWorkNarrator(createInitialState(), event('turn/start', { turn: 1 }, 1000, 1))
  state = foldWorkNarrator(state, event('tool/call', {
    turn: 1, step: 1, callId: 'c1', name: 'read', arguments: '{}',
  }, 2000, 2))
  state = foldWorkNarrator(state, event('tool/result', {
    turn: 1, step: 1,
    message: {
      role: 'tool', id: 'r1', content: [{ type: 'text', text: 'ok' }],
      source: { kind: 'tool', callId: 'c1' }, toolCallId: 'c1',
    },
  }, 2500, 3))
  const { ctx, registered } = makeContext()
  clientModule.apply(ctx)
  const dock = registered.find(entry => entry.options.name === 'conversation.composer.dock')
  const tree = dock.component({
    sessionId: 'session-1',
    useProjection: () => state,
    useSession: selector => selector({ running: true }),
    useSettings: selector => selector({ value: { ...DEFAULT_CONFIG } }),
    usePendingInteractions: selector => selector(new Map()),
    t: interpolate,
  })
  assert.ok(findClass(tree, 'wn-root'))
  assert.ok(findClass(tree, 'wn-bar'))
  assert.ok(findClass(tree, 'wn-phase'))
  assert.ok(findClass(tree, 'wn-text'))
  assert.ok(findClass(tree, 'wn-time'))
  const settings = registered.find(entry => entry.options.name === 'plugins.bundle.config')
  const settingsTree = settings.component({
    view: 'page',
    useSettings: selector => selector({
      status: 'ready',
      value: { ...DEFAULT_CONFIG },
      revision: 0,
      writable: true,
      base: { prompt: DEFAULT_CONFIG.prompt },
    }),
    t: interpolate,
    save: async () => true,
    reset: async () => true,
    loadModels: async () => [],
  })
  assert.ok(findClass(settingsTree, 'wn-settings'))
  assert.ok(findClass(settingsTree, 'wn-settings-card'))
  assert.ok(findClass(settingsTree, 'wn-switch'))
  assert.ok(findClass(settingsTree, 'wn-button-primary'))
})

test('client UI uses theme tokens and does not touch other plugins or the DOM directly', () => {
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(source), false)
  assert.equal(/\brgba?\(/.test(source), false)
  assert.equal(/document\.(querySelector|getElementById|body|head)/.test(source), false)
  assert.equal(/innerHTML|appendChild|insertAdjacentHTML|MutationObserver/.test(source), false)
  assert.match(source, /--dsw-alias-brand-primary/)
  assert.match(source, /--dsw-alias-state-error-primary/)
  assert.match(source, /--dsw-alias-bg-layer-1/)
  assert.match(source, /--dsw-alias-label-secondary/)
  assert.match(source, /useProjection\(/)
  assert.match(source, /ctx\.slots\.inject\('conversation\.composer\.dock'/)
  assert.match(source, /ctx\.slots\.inject\('plugins\.bundle\.config'/)
})

test('a two-minute silence still shows the last work, a truthfully empty public-progress line, and wait time', () => {
  const now = Date.now()
  const state = activeState(now)
  const { tree, text } = renderDock(makeReactWithState([true, now, null]), state, { ...DEFAULT_CONFIG })
  assert.ok(findClass(tree, 'wn-panel'))
  assert.match(text, /暂无新公开进展/)
  assert.match(text, /距上次进展 2:05/)
  assert.match(text, /读取文件/)
})

test('summary panel reports real states instead of claiming the summary is off', () => {
  const now = Date.now()
  const state = activeState(now)
  const enabled = {
    ...DEFAULT_CONFIG,
    summaryEnabled: true,
    summaryProvider: 'light',
    summaryModel: 'small',
  }
  const render = (config, summary) => renderDock(makeReactWithState([true, now, summary]), state, config)

  const disabled = render({ ...DEFAULT_CONFIG, summaryEnabled: false }, null)
  assert.doesNotMatch(disabled.text, /自动摘要/)

  const missing = render({ ...enabled, summaryProvider: '', summaryModel: '' }, null)
  assert.match(missing.text, /尚未选择摘要模型/)

  const loading = render(enabled, null)
  assert.match(loading.text, /正在读取自动摘要/)

  const running = render(enabled, { status: 'running', text: null })
  assert.match(running.text, /正在生成自动摘要/)

  const failed = render(enabled, { status: 'failed', text: null })
  assert.match(failed.text, /摘要暂不可用，仍显示规则状态/)
  assert.doesNotMatch(failed.text, /独立摘要已关闭/)

  const idle = render(enabled, { status: 'idle', text: null })
  assert.match(idle.text, /等待可汇报的新进展/)

  const ready = render(enabled, { status: 'ready', text: '摘要正文' })
  assert.match(ready.text, /摘要正文/)
})
