/** Incremental, pure projection of committed session events into public work status. */
import { z } from 'zod'
import {
  HISTORY_LIMIT,
  PROJECTION_KEY,
  PUBLIC_TEXT_LIMIT,
  REQUEST_TEXT_LIMIT,
} from './defaults.js'
import { classifyTool, phaseForCategory } from './tools.js'
import { isOurSource } from './reminders.js'

export const PHASES = Object.freeze([
  'idle',
  'analyzing',
  'investigating',
  'researching',
  'editing',
  'testing',
  'building',
  'waiting-tool',
  'difficulty',
  'done',
  'error',
  'interrupted',
])

const TERMINAL_PHASES = new Set(['done', 'error', 'interrupted'])

const entrySchema = z.object({
  id: z.string(),
  at: z.number(),
  kind: z.string(),
  source: z.enum(['system', 'model']),
  phase: z.string(),
  turn: z.number().optional(),
  category: z.string().optional(),
  tool: z.string().optional(),
  tools: z.array(z.string()).optional(),
  count: z.number().optional(),
  failed: z.number().optional(),
  text: z.string().optional(),
  code: z.string().optional(),
  reason: z.string().optional(),
}).passthrough()

const activeToolSchema = z.object({
  callId: z.string(),
  name: z.string(),
  category: z.string(),
  entryId: z.string(),
  startedAt: z.number(),
}).passthrough()

const failureSchema = z.object({
  at: z.number(),
  name: z.string(),
  code: z.string(),
  reason: z.string().optional(),
  tool: z.string().nullable(),
}).passthrough()

const stateSchema = z.object({
  version: z.number(),
  phase: z.enum(PHASES),
  health: z.enum(['ok', 'failing']),
  turn: z.object({ number: z.number(), open: z.boolean() }).passthrough().nullable(),
  step: z.number(),
  activeTools: z.array(activeToolSchema),
  turnStartedAt: z.number().nullable(),
  turnEndedAt: z.number().nullable(),
  lastPublicAt: z.number().nullable(),
  lastToolAt: z.number().nullable(),
  lastStatusAt: z.number().nullable(),
  lastReminderAt: z.number().nullable(),
  consecutiveTools: z.number(),
  consecutiveFailures: z.number(),
  totalToolCalls: z.number(),
  turnToolCalls: z.number(),
  reminderCount: z.number(),
  history: z.array(entrySchema),
  requestText: z.string(),
  endedReason: z.string().nullable(),
  lastFailure: failureSchema.nullable(),
  lastEventSeq: z.number(),
  lastEventType: z.string(),
  lastEventAt: z.number(),
  updatedAt: z.number(),
}).passthrough()

/**
 * Initial state for a Session log.
 * @returns {object} Empty public work state.
 */
export function createInitialState() {
  return {
    version: 1,
    phase: 'idle',
    health: 'ok',
    turn: null,
    step: 0,
    activeTools: [],
    turnStartedAt: null,
    turnEndedAt: null,
    lastPublicAt: null,
    lastToolAt: null,
    lastStatusAt: null,
    lastReminderAt: null,
    consecutiveTools: 0,
    consecutiveFailures: 0,
    totalToolCalls: 0,
    turnToolCalls: 0,
    reminderCount: 0,
    history: [],
    requestText: '',
    endedReason: null,
    lastFailure: null,
    lastEventSeq: -1,
    lastEventType: '',
    lastEventAt: 0,
    updatedAt: 0,
  }
}

function truncate(value, limit) {
  const text = typeof value === 'string' ? value.replace(/\u0000/g, '').trim() : ''
  return text.length <= limit ? text : `${text.slice(0, Math.max(0, limit - 1))}…`
}

/** Only visible text blocks; reasoning blocks are never read. */
function publicTextOf(message) {
  if (message === null || typeof message !== 'object' || !Array.isArray(message.content)) return ''
  const parts = []
  for (const block of message.content) {
    if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text)
    }
  }
  return parts.join('\n')
}

function uniqueTools(existing, name) {
  const tools = Array.isArray(existing) ? existing : []
  if (tools.includes(name)) return tools
  return [...tools, name].slice(-8)
}

function pushHistory(history, entry) {
  const next = [entry, ...history]
  return next.length > HISTORY_LIMIT ? next.slice(0, HISTORY_LIMIT) : next
}

function timestamps(state, event) {
  return {
    lastEventSeq: event.seq,
    lastEventType: event.type,
    lastEventAt: event.time,
    updatedAt: event.time,
  }
}

function toolEntryId(turn, event) {
  return `tool:${turn}:${event.seq}`
}

function onTurnStart(state, event) {
  const turn = Number.isSafeInteger(event.data?.turn) ? event.data.turn : (state.turn?.number ?? 0) + 1
  const entry = {
    id: `start:${turn}:${event.seq}`,
    at: event.time,
    kind: 'turn-start',
    source: 'system',
    phase: 'analyzing',
    turn,
  }
  return {
    ...state,
    ...timestamps(state, event),
    phase: 'analyzing',
    health: 'ok',
    turn: { number: turn, open: true },
    step: 0,
    activeTools: [],
    turnStartedAt: event.time,
    turnEndedAt: null,
    lastPublicAt: null,
    lastToolAt: null,
    lastStatusAt: event.time,
    lastReminderAt: null,
    consecutiveTools: 0,
    consecutiveFailures: 0,
    turnToolCalls: 0,
    endedReason: null,
    lastFailure: null,
    requestText: '',
    history: pushHistory(state.history, entry),
  }
}

function onUserMessage(state, event) {
  if (event.data?.source?.kind !== 'user') return state
  const text = truncate(publicTextOf(event.data), REQUEST_TEXT_LIMIT)
  if (text === '') return state
  if (text === state.requestText) return state
  return { ...state, ...timestamps(state, event), requestText: text }
}

function onAssistantMessage(state, event) {
  const text = truncate(publicTextOf(event.data?.message), PUBLIC_TEXT_LIMIT)
  if (text === '') return state
  const turn = state.turn?.number ?? 0
  const entry = {
    id: `assistant:${event.seq}`,
    at: event.time,
    kind: 'assistant',
    source: 'model',
    phase: 'analyzing',
    turn,
    text,
  }
  return {
    ...state,
    ...timestamps(state, event),
    phase: 'analyzing',
    lastPublicAt: event.time,
    lastStatusAt: event.time,
    consecutiveTools: 0,
    history: pushHistory(state.history, entry),
  }
}

function onStepStart(state, event) {
  const turn = state.turn
  if (turn === null || !turn.open) return state
  const step = Number.isSafeInteger(event.data?.step) ? event.data.step : state.step
  const keep = state.phase === 'difficulty' || TERMINAL_PHASES.has(state.phase)
  const phase = state.activeTools.length > 0 || keep ? state.phase : 'analyzing'
  return {
    ...state,
    ...timestamps(state, event),
    step,
    phase,
    lastStatusAt: phase === state.phase ? state.lastStatusAt : event.time,
  }
}

function onToolCall(state, event) {
  const name = typeof event.data?.name === 'string' && event.data.name !== '' ? event.data.name : 'unknown'
  const { category } = classifyTool(name, event.data?.arguments)
  const turn = state.turn?.number ?? 0
  const head = state.history[0]
  let history = state.history
  let entryId
  if (head !== undefined && head.kind === 'tool' && head.category === category && head.turn === turn) {
    entryId = head.id
    history = [
      {
        ...head,
        at: event.time,
        tool: name,
        tools: uniqueTools(head.tools, name),
        count: (head.count ?? 0) + 1,
      },
      ...state.history.slice(1),
    ]
  } else {
    entryId = toolEntryId(turn, event)
    history = pushHistory(state.history, {
      id: entryId,
      at: event.time,
      kind: 'tool',
      source: 'system',
      phase: 'waiting-tool',
      turn,
      category,
      tool: name,
      tools: [name],
      count: 1,
      failed: 0,
    })
  }
  const call = {
    callId: typeof event.data?.callId === 'string' && event.data.callId !== '' ? event.data.callId : `call-${event.seq}`,
    name,
    category,
    entryId,
    startedAt: event.time,
  }
  const activeTools = [...state.activeTools.filter(item => item.callId !== call.callId), call].slice(-24)
  return {
    ...state,
    ...timestamps(state, event),
    phase: 'waiting-tool',
    activeTools,
    consecutiveTools: state.consecutiveTools + 1,
    turnToolCalls: state.turnToolCalls + 1,
    totalToolCalls: state.totalToolCalls + 1,
    lastToolAt: event.time,
    lastStatusAt: event.time,
    history,
  }
}

function failureOf(event) {
  const data = event.data
  const message = data?.message
  const failed = data?.error !== undefined && data?.error !== null
    ? true
    : message?.isError === true
  if (!failed) return undefined
  const error = data?.error ?? {}
  const name = typeof error.name === 'string' && error.name !== '' ? error.name : 'ToolError'
  const code = typeof error.code === 'string' && error.code !== '' ? error.code : 'TOOL_ERROR'
  const reason = typeof error.reason === 'string' ? truncate(error.reason, 180) : undefined
  return { name, code, ...(reason === undefined ? {} : { reason }) }
}

function onToolResult(state, event) {
  const message = event.data?.message
  const callId = typeof message?.toolCallId === 'string'
    ? message.toolCallId
    : typeof message?.source?.callId === 'string'
      ? message.source.callId
      : ''
  const active = state.activeTools.find(item => item.callId === callId)
  const activeAfter = active === undefined
    ? state.activeTools
    : state.activeTools.filter(item => item.callId !== callId)
  const category = active?.category ?? (state.history[0]?.kind === 'tool' ? state.history[0].category ?? 'generic' : 'generic')
  const failure = failureOf(event)
  const failed = failure !== undefined
  const consecutiveFailures = failed ? state.consecutiveFailures + 1 : 0
  const phase = failed
    ? (activeAfter.length > 0 ? 'waiting-tool' : 'difficulty')
    : (activeAfter.length > 0 ? 'waiting-tool' : phaseForCategory(category))
  let history = state.history
  if (failed && active !== undefined) {
    history = history.map(entry =>
      entry.id === active.entryId ? { ...entry, failed: (entry.failed ?? 0) + 1 } : entry)
  }
  return {
    ...state,
    ...timestamps(state, event),
    phase,
    health: consecutiveFailures > 0 ? 'failing' : 'ok',
    activeTools: activeAfter,
    consecutiveFailures,
    lastFailure: failed
      ? { at: event.time, ...failure, tool: active?.name ?? null }
      : null,
    lastToolAt: event.time,
    lastStatusAt: event.time,
    history,
  }
}

function endPhase(reason) {
  const kind = typeof reason?.kind === 'string' ? reason.kind : 'unknown'
  switch (kind) {
    case 'completed': return { phase: 'done', ended: 'completed' }
    case 'aborted': return { phase: 'interrupted', ended: 'aborted' }
    case 'error': return { phase: 'error', ended: 'error' }
    case 'blocked': return { phase: 'difficulty', ended: 'blocked' }
    case 'max-tokens': return { phase: 'error', ended: 'max-tokens' }
    case 'interrupted': return { phase: 'interrupted', ended: 'interrupted' }
    case 'forked': return { phase: 'done', ended: 'forked' }
    default: return { phase: 'done', ended: kind }
  }
}

function onTurnEnd(state, event) {
  const reason = event.data?.reason
  const { phase, ended } = endPhase(reason)
  const turn = state.turn?.number ?? (Number.isSafeInteger(event.data?.turn) ? event.data.turn : 0)
  const error = reason?.kind === 'error' && typeof reason.error?.message === 'string'
    ? truncate(reason.error.message, 220)
    : undefined
  const entry = {
    id: `end:${turn}:${event.seq}`,
    at: event.time,
    kind: 'turn-end',
    source: 'system',
    phase,
    turn,
    code: ended,
    ...(error === undefined ? {} : { reason: error }),
  }
  return {
    ...state,
    ...timestamps(state, event),
    phase,
    health: phase === 'error' || phase === 'difficulty' || state.consecutiveFailures > 0 ? 'failing' : 'ok',
    turn: state.turn === null ? { number: turn, open: false } : { ...state.turn, open: false },
    activeTools: [],
    turnEndedAt: event.time,
    lastStatusAt: event.time,
    endedReason: ended,
    history: pushHistory(state.history, entry),
  }
}

function onInboxSpliced(state, event) {
  const inserted = Array.isArray(event.data?.inserted) ? event.data.inserted : []
  const reminders = inserted.filter(message => message !== null && typeof message === 'object' && isOurSource(message.source))
  if (reminders.length === 0) return state
  const last = reminders[reminders.length - 1]
  const code = typeof last.source?.reminder === 'string' ? last.source.reminder : 'progress'
  const entry = {
    id: `reminder:${event.seq}`,
    at: event.time,
    kind: 'reminder',
    source: 'system',
    phase: state.phase,
    turn: state.turn?.number ?? 0,
    code,
  }
  return {
    ...state,
    ...timestamps(state, event),
    lastReminderAt: event.time,
    reminderCount: state.reminderCount + reminders.length,
    lastStatusAt: event.time,
    history: pushHistory(state.history, entry),
  }
}

/**
 * Fold one committed Session event into public status.
 * @param {object} state Current state.
 * @param {object} event Committed Session event.
 * @returns {object} The next state, or the same reference when the event is irrelevant.
 */
export function foldWorkNarrator(state, event) {
  if (event === null || typeof event !== 'object' || typeof event.type !== 'string') return state
  switch (event.type) {
    case 'turn/start': return onTurnStart(state, event)
    case 'user/message': return onUserMessage(state, event)
    case 'assistant/message': return onAssistantMessage(state, event)
    case 'step/start': return onStepStart(state, event)
    case 'tool/call': return onToolCall(state, event)
    case 'tool/result': return onToolResult(state, event)
    case 'turn/end': return onTurnEnd(state, event)
    case 'agent/inbox/spliced': return onInboxSpliced(state, event)
    default: return state
  }
}

/** Projection definition consumed by `ctx.sessionProjections.register()`. */
export const workNarratorProjection = {
  key: PROJECTION_KEY,
  stateSchema,
  stateVersion: 1,
  init: () => createInitialState(),
  apply: foldWorkNarrator,
  wire: {
    viewSchema: stateSchema,
    view: state => state,
  },
}

export { stateSchema }
