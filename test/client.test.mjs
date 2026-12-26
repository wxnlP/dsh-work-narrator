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
  const tabs = []
  const openedTabs = []
  const hiddenTabs = []
  const activeTabs = []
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
      bind(namespace) {
        return (key, params) => translate(dictionaries[namespace]?.zh ?? {}, key, params)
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
    sidebarRightTabs: {
      register(definition) {
        tabs.push(definition)
        return () => {}
      },
    },
    sidebarRight: {
      openTab(kind) {
        openedTabs.push(kind)
        activeTabs.push({ id: `tab-${openedTabs.length}`, kind })
      },
      active() { return activeTabs[activeTabs.length - 1] },
      hide(id) {
        hiddenTabs.push(id)
        const index = activeTabs.findIndex(tab => tab.id === id)
        if (index >= 0) activeTabs.splice(index, 1)
      },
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
  return {
    ctx, registered, dictionaries, effects, tabs, openedTabs, hiddenTabs,
  }
}

function findClass(node, className) {
  if (node === null || node === undefined || typeof node !== 'object') return false
  if (Array.isArray(node)) return node.some(item => findClass(item, className))
  if (typeof node.type === 'function') return findClass(node.type(node.props), className)
  const props = node.props || {}
  if (typeof props.className === 'string' && props.className.split(/\s+/).includes(className)) return true
  return (node.children || []).some(child => findClass(child, className))
}

function findNodeByClass(node, className) {
  if (node === null || node === undefined || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findNodeByClass(item, className)
      if (found !== null) return found
    }
    return null
  }
  if (typeof node.type === 'function') return findNodeByClass(node.type(node.props), className)
  const props = node.props || {}
  if (typeof props.className === 'string' && props.className.split(/\s+/).includes(className)) return node
  for (const child of node.children || []) {
    const found = findNodeByClass(child, className)
    if (found !== null) return found
  }
  return null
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

function renderWithContext(reactImpl, state, config) {
  const module = capturedLoader.factory(name => {
    if (name === 'react') return reactImpl
    throw new Error(`Unexpected client require: ${name}`)
  })
  const {
    ctx, registered, dictionaries, tabs, openedTabs, hiddenTabs,
  } = makeContext()
  module.apply(ctx)
  return {
    ctx, registered, dictionaries, tabs, openedTabs, hiddenTabs,
  }
}

function renderDock(reactImpl, state, config) {
  const {
    registered, dictionaries, openedTabs, tabs, hiddenTabs,
  } = renderWithContext(reactImpl, state, config)
  const dock = registered.find(entry => entry.options.name === 'conversation.composer.dock')
  const injected = dock.options.inject('session-test')
  const tree = dock.component({
    sessionId: 'session-test',
    useProjection: () => state,
    useSession: selector => selector({ running: true }),
    useSettings: selector => selector({ value: config }),
    usePendingInteractions: selector => selector(new Map()),
    openSidebar: injected.openSidebar,
    collapseSidebarPanel: injected.collapseSidebarPanel,
    t: (key, params) => translate(dictionaries.workNarrator.zh, key, params),
  })
  return {
    tree, text: collectText(tree).join(' '), openedTabs, tabs, hiddenTabs, registered, dictionaries,
  }
}

function renderPanel(reactImpl, state, config, { visible = true } = {}) {
  const {
    registered, dictionaries, tabs, openedTabs,
  } = renderWithContext(reactImpl, state, config)
  const panel = registered.find(entry => entry.options.name === 'sidebar.right.pane.tab')
  const tree = panel.component({
    sessionId: 'session-test',
    useProjection: () => state,
    useSession: selector => selector({ running: true }),
    useSettings: selector => selector({ value: config }),
    useTabInfo: () => ({
      sidebar: { expanded: true, fullscreen: false },
      panel: { id: 'pane-test', isFloating: false },
      tab: { visible },
    }),
    t: (key, params) => translate(dictionaries.workNarrator.zh, key, params),
  })
  return {
    tree, text: collectText(tree).join(' '), tabs, openedTabs, registered, dictionaries,
  }
}

test('client bundle loads as one lazy factory and uses the expected inject surface', () => {
  assert.equal(capturedLoader.id, 'dsh-work-narrator')
  assert.equal(typeof clientModule.apply, 'function')
  assert.deepEqual(clientModule.inject, [
    'slots', 'locale', 'configForms', 'connection', 'uiSession',
    'sidebarRightTabs', 'sidebarRight',
  ])
})

test('client registers the compact dock, right-sidebar tab, guide entry, and bundle settings page', () => {
  const {
    ctx, registered, dictionaries, tabs, openedTabs, hiddenTabs,
  } = makeContext()
  clientModule.apply(ctx)
  assert.equal(registered.length, 4)
  const dock = registered.find(entry => entry.options.name === 'conversation.composer.dock')
  const settings = registered.find(entry => entry.options.name === 'plugins.bundle.config')
  const panel = registered.find(entry => entry.options.name === 'sidebar.right.pane.tab')
  const title = registered.find(entry => entry.options.name === 'sidebar.right.pane.tab.title')
  assert.ok(dock)
  assert.ok(settings)
  assert.ok(panel)
  assert.ok(title)
  assert.equal(dock.options.id, 'work-narrator')
  assert.equal(dock.options.order, 2)
  assert.equal(dock.options.locale, 'workNarrator')
  assert.equal(settings.options.key, 'dsh-work-narrator')
  assert.equal(settings.options.locale, 'workNarrator')
  assert.equal(panel.options.key, 'dsh-work-narrator')
  assert.equal(panel.options.locale, 'workNarrator')
  assert.equal(title.options.key, 'dsh-work-narrator')
  assert.equal(title.options.locale, 'workNarrator')
  assert.ok(dictionaries.workNarrator.zh)
  assert.ok(dictionaries.workNarrator.en)
  assert.equal(typeof dock.component, 'function')
  assert.equal(typeof settings.component, 'function')
  assert.equal(typeof panel.component, 'function')
  assert.equal(typeof title.component, 'function')
  const settingsInjected = settings.options.inject()
  assert.equal(typeof settingsInjected.save, 'function')
  assert.equal(typeof settingsInjected.reset, 'function')
  assert.equal(typeof settingsInjected.loadModels, 'function')
  assert.ok(settingsInjected.hooks.settings)
  const dockInjected = dock.options.inject('session-1')
  assert.ok(dockInjected.hooks.settings)
  assert.ok(dockInjected.hooks.pendingInteractions)
  assert.equal(typeof dockInjected.openSidebar, 'function')
  assert.equal(typeof dockInjected.collapseSidebarPanel, 'function')
  dockInjected.openSidebar()
  assert.deepEqual(openedTabs, ['work-narrator'])
  dockInjected.collapseSidebarPanel()
  assert.deepEqual(hiddenTabs, ['tab-1'])
  assert.equal(tabs.length, 1)
  assert.equal(tabs[0].id, 'dsh-work-narrator')
  assert.equal(tabs[0].kind, 'work-narrator')
  assert.equal(tabs[0].title(), '工作旁白')
  assert.equal(tabs[0].guide[0].title(), '工作旁白')
  assert.match(tabs[0].guide[0].description(), /工作状态摘要/)
  const titleTree = title.component({ t: key => dictionaries.workNarrator.zh[key] ?? key })
  assert.match(collectText(titleTree).join(''), /工作旁白/)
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

test('composer dock shows name, latest progress, and time without the phase label', () => {
  const now = Date.now()
  const state = activeState(now)
  const {
    tree, text, openedTabs,
  } = renderDock(makeReactWithState([now]), state, { ...DEFAULT_CONFIG })
  assert.ok(findClass(tree, 'wn-root'))
  assert.ok(findClass(tree, 'wn-bar'))
  assert.ok(findClass(tree, 'wn-dot'))
  assert.ok(findClass(tree, 'wn-name'))
  assert.ok(findClass(tree, 'wn-sep'))
  assert.ok(findClass(tree, 'wn-text'))
  assert.ok(findClass(tree, 'wn-time'))
  assert.ok(findClass(tree, 'wn-open-icon'))
  assert.equal(findClass(tree, 'wn-phase'), false)
  const bar = findNodeByClass(tree, 'wn-bar')
  assert.ok(bar)
  assert.equal(collectText(bar).join(''), '工作旁白·读取文件距上次进展 2:05')
  assert.equal(findClass(tree, 'wn-panel'), false)
  assert.equal(findClass(tree, 'wn-history'), false)
  assert.doesNotMatch(text, /自动摘要/)
  assert.match(bar.props['aria-label'], /右侧边栏/)
  bar.props.onClick()
  assert.deepEqual(openedTabs, ['work-narrator'])
})

test('compact dock keeps the latest tool action after an assistant reply', () => {
  const now = Date.now()
  let state = activeState(now)
  state = foldWorkNarrator(state, event('assistant/message', {
    turn: 1,
    step: 1,
    message: {
      role: 'assistant',
      id: 'a-final',
      content: [{ type: 'text', text: '这是一段很长的公开回复，不应出现在状态条中。' }],
      source: { kind: 'model', provider: 'test', model: 'test' },
    },
    stream: [],
  }, now - 1000, 4))
  const { tree } = renderDock(makeReactWithState([now]), state, { ...DEFAULT_CONFIG })
  const bar = findNodeByClass(tree, 'wn-bar')
  assert.ok(bar)
  const barText = collectText(bar).join('')
  assert.equal(barText, '工作旁白·读取文件距上次进展 0:01')
  assert.doesNotMatch(barText, /这是一段很长的公开回复/)
})

test('bundle settings page still renders its full form', () => {
  const { ctx, registered } = makeContext()
  clientModule.apply(ctx)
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
  assert.match(source, /ctx\.slots\.inject\('sidebar\.right\.pane\.tab'/)
  assert.match(source, /ctx\.sidebarRightTabs\.register|sidebarRightTabs\.register/)
  assert.match(source, /sidebarRight\.openTab\(SIDEBAR_KIND\)/)
  assert.match(source, /ctx\.slots\.inject\('plugins\.bundle\.config'/)
})

test('two-minute silence shows a compact dock plus a detailed sidebar panel', () => {
  const now = Date.now()
  const state = activeState(now)
  const dock = renderDock(makeReactWithState([now]), state, { ...DEFAULT_CONFIG })
  const dockBar = findNodeByClass(dock.tree, 'wn-bar')
  assert.ok(dockBar)
  assert.equal(collectText(dockBar).join(''), '工作旁白·读取文件距上次进展 2:05')
  assert.doesNotMatch(collectText(dockBar).join(''), /分析/)
  assert.equal(findClass(dock.tree, 'wn-panel'), false)

  const panel = renderPanel(makeReactWithState([now, null]), state, { ...DEFAULT_CONFIG })
  assert.ok(findClass(panel.tree, 'wn-sidebar'))
  assert.ok(findClass(panel.tree, 'wn-panel'))
  assert.ok(findClass(panel.tree, 'wn-history'))
  assert.match(panel.text, /暂无新公开进展/)
  assert.match(panel.text, /距上次公开回复 2:05/)
  assert.match(panel.text, /读取文件/)
  assert.match(panel.text, /设置入口/)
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
  const render = (config, summary) => renderPanel(makeReactWithState([now, summary]), state, config)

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
