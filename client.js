window.__ModuleLoader__.load({
  id: 'dsh-work-narrator',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const PACKAGE = 'dsh-work-narrator'
    const CONFIG_ID = 'work-narrator'
    const PROJECTION_KEY = 'workNarrator'
    const RPC_CHANNEL = '/work-narrator'
    const PROMPT_LIMIT = 8000
    const SIDEBAR_KIND = 'work-narrator'

    const ALL_KEYS = [
      'enabled', 'promptEnabled', 'statusBarEnabled', 'prompt', 'mode',
      'reminderTimeSeconds', 'reminderToolCalls', 'reminderCooldownSeconds',
      'failureReminderThreshold', 'historyLimit', 'autoCollapse',
      'summaryEnabled', 'summaryProvider', 'summaryModel', 'summaryIntervalSeconds',
      'summaryMaxTokens', 'summaryTimeoutSeconds',
    ]

    const CLIENT_DEFAULTS = {
      enabled: true,
      promptEnabled: true,
      statusBarEnabled: true,
      historyLimit: 5,
      autoCollapse: false,
      summaryEnabled: false,
      mode: 'standard',
      reminderTimeSeconds: 60,
      reminderToolCalls: 5,
      reminderCooldownSeconds: 90,
      failureReminderThreshold: 3,
    }

    const MODE_LIMITS = {
      quiet: { toolCalls: 12, timeSeconds: 180, cooldownSeconds: 240, failures: 4 },
      standard: { toolCalls: 5, timeSeconds: 60, cooldownSeconds: 90, failures: 3 },
      proactive: { toolCalls: 3, timeSeconds: 30, cooldownSeconds: 45, failures: 2 },
    }

    const NUMBER_SPECS = {
      reminderTimeSeconds: { min: 10, max: 3600, threshold: true },
      reminderToolCalls: { min: 1, max: 200, threshold: true },
      reminderCooldownSeconds: { min: 10, max: 3600, threshold: true },
      failureReminderThreshold: { min: 1, max: 50, threshold: true },
      historyLimit: { min: 1, max: 20 },
      summaryIntervalSeconds: { min: 15, max: 3600 },
      summaryMaxTokens: { min: 32, max: 2048 },
      summaryTimeoutSeconds: { min: 5, max: 120 },
    }

    const phaseZh = {
      idle: '空闲',
      analyzing: '分析',
      investigating: '调查',
      researching: '查阅资料',
      editing: '修改',
      testing: '测试',
      building: '构建',
      'waiting-tool': '等待工具',
      'waiting-approval': '等待授权',
      difficulty: '遇到困难',
      done: '结束',
      error: '错误',
      interrupted: '中断',
    }
    const phaseEn = {
      idle: 'Idle',
      analyzing: 'Planning',
      investigating: 'Investigating',
      researching: 'Researching',
      editing: 'Editing',
      testing: 'Testing',
      building: 'Building',
      'waiting-tool': 'Waiting for tool',
      'waiting-approval': 'Waiting for approval',
      difficulty: 'Blocked',
      done: 'Done',
      error: 'Error',
      interrupted: 'Interrupted',
    }
    const toolZh = {
      read: '读取文件',
      research: '查阅资料',
      edit: '修改',
      test: '运行测试',
      build: '构建',
      plan: '整理任务',
      generic: '执行工具',
      ssh: 'SSH 工作区操作',
    }
    const toolEn = {
      read: 'Read files',
      research: 'Research',
      edit: 'Edit files',
      test: 'Run tests',
      build: 'Build',
      plan: 'Plan tasks',
      generic: 'Run tool',
      ssh: 'SSH workspace operation',
    }
    const endZh = {
      completed: '任务已完成',
      aborted: '任务已中断',
      error: '任务出错',
      blocked: '任务受阻',
      'max-tokens': '输出达到上限',
      interrupted: '任务已中断',
      forked: '会话已分叉',
      unknown: '本轮已结束',
    }
    const endEn = {
      completed: 'Task complete',
      aborted: 'Task interrupted',
      error: 'Task failed',
      blocked: 'Task blocked',
      'max-tokens': 'Output limit reached',
      interrupted: 'Task interrupted',
      forked: 'Conversation forked',
      unknown: 'Turn ended',
    }
    const strip = (source, prefix) => {
      const out = {}
      for (const [key, value] of Object.entries(source)) out[`${prefix}.${key}`] = value
      return out
    }

    const zh = {
      'status.title': '工作旁白',
      'status.loading': '正在读取工作状态…',
      'status.history': '工作记录',
      'status.noHistory': '还没有可显示的工作记录',
      'status.noDetail': '暂无工作记录',
      'status.noProgress': '暂无新公开进展',
      'status.waitShort': '距上次进展 {duration}',
      'status.elapsedShort': '用时 {duration}',
      'status.turnElapsed': '本轮已进行 {duration}',
      'status.sincePublic': '距上次公开回复 {duration}',
      'status.summary': '自动摘要',
      'status.summaryTemp': '临时摘要，不写入会话',
      'status.summaryLoading': '正在生成自动摘要…',
      'status.summaryLoadingStatus': '正在读取自动摘要…',
      'status.summaryNoModel': '尚未选择摘要模型，不会发起请求。',
      'status.summaryIdle': '等待可汇报的新进展。',
      'status.summaryFailed': '摘要暂不可用，仍显示规则状态。',
      'status.pendingTools': '进行中的工具调用：{count}',
      'status.barAriaOpen': '工作旁白，最新进展：{text}，{phase}。点击在右侧边栏查看工作记录。',
      'status.settingsHint': '设置入口：插件 → 工作旁白',
      'status.summaryBadge': '摘要',
      'sidebar.guideHint': '查看当前会话的工作状态摘要、计时与历史记录。',
      'sidebar.disabled': '工作旁白当前已关闭，可在插件设置中重新启用。',
      'settings.title': '工作旁白设置',
      'settings.loading': '正在加载设置…',
      'settings.unavailable': '无法读取设置，请确认插件仍处于启用状态。',
      'settings.upToDate': '已保存',
      'settings.unsaved': '有未保存的更改',
      'settings.saved': '设置已保存',
      'settings.saveFailed': '保存失败，请重试',
      'settings.saving': '正在保存…',
      'settings.save': '保存',
      'settings.discard': '放弃更改',
      'settings.restore': '恢复默认设置',
      'settings.restored': '已恢复默认设置',
      'settings.restoreFailed': '恢复默认设置失败',
      'settings.writableHint': '配置会写入当前配置档案并立即生效。',
      'settings.notWritable': '当前配置档案不可写入。',
      'settings.general': '总开关',
      'settings.generalHint': '关闭后停止提示词与提醒，隐藏状态栏，并停止独立摘要。',
      'settings.enabled': '启用工作旁白',
      'settings.promptEnabled': '主动沟通',
      'settings.promptEnabledHint': '要求模型在复杂工作中用简短公开消息说明方向、发现、困难和下一步；不会要求展示内部推理。',
      'settings.statusBarEnabled': '工作状态栏',
      'settings.statusBarEnabledHint': '在输入框下方显示紧凑进展和等待时间；点击后在右侧边栏查看带时间的历史。',
      'settings.mode': '提醒模式',
      'settings.modeHint': '安静、标准和积极使用固定阈值；自定义可分别调整阈值。',
      'settings.modeHintValue': '当前阈值：{calls} 次工具调用 / {time} 秒无公开反馈 / 连续 {failures} 次失败；冷却 {cooldown} 秒。',
      'settings.mode.quiet': '安静',
      'settings.mode.standard': '标准',
      'settings.mode.proactive': '积极',
      'settings.mode.custom': '自定义',
      'settings.time': '无公开反馈提醒（秒）',
      'settings.calls': '连续工具调用提醒',
      'settings.cooldown': '提醒冷却（秒）',
      'settings.failures': '连续失败提醒阈值',
      'settings.thresholdsHint': '修改任一阈值会自动切换为自定义模式。',
      'settings.history': '历史记录显示数量',
      'settings.historyHint': '仅影响右侧边栏中显示多少条记录，不会修改会话日志。',
      'settings.autoCollapse': '任务结束后折叠右侧栏',
      'settings.autoCollapseHint': '默认关闭。开启后，任务结束、出错或中断时，如果右侧边栏当前显示工作旁白，会自动折叠侧边栏；历史仍在，点击状态栏可重新打开。',
      'settings.prompt': '主动沟通提示词',
      'settings.promptHint': '作为全局系统提示词章节在每一步生效。可关闭、编辑或恢复默认。',
      'settings.promptReset': '恢复默认提示词',
      'settings.promptCount': '{count} / {limit} 字符',
      'settings.promptRequired': '提示词不能为空。',
      'settings.promptTooLong': '提示词不能超过 {limit} 个字符。',
      'settings.summary': '独立智能摘要',
      'settings.summaryGoal': '摘要使用单独模型调用，只根据本轮需求、主模型公开回复和工具类别/计数生成一句状态；不会读取内部推理、完整文件或工具原文。',
      'settings.summaryEnabled': '启用独立摘要',
      'settings.summaryEnabledHint': '默认关闭。关闭时不会产生任何额外模型请求。',
      'settings.summaryProvider': '摘要模型提供方',
      'settings.summaryModel': '摘要模型',
      'settings.summaryProviderHint': '填写或选择轻量模型提供方。',
      'settings.summaryModelHint': '填写或选择轻量模型 ID。',
      'settings.providerPlaceholder': '例如 deepseek',
      'settings.modelPlaceholder': '例如 deepseek-chat',
      'settings.summaryModelsLoad': '加载可用模型',
      'settings.summaryModelsLoading': '正在加载模型目录…',
      'settings.summaryModelsFailed': '读取模型目录失败，可直接填写提供方和模型 ID。',
      'settings.summaryModelsReady': '已加载 {count} 个提供方。',
      'settings.summaryModelsNone': '当前没有可选择的模型目录，可直接填写。',
      'settings.summaryInterval': '摘要生成间隔（秒）',
      'settings.summaryIntervalHint': '相同会话至少间隔这么久才会再次尝试生成。',
      'settings.summaryMaxTokens': 'Token 预算',
      'settings.summaryMaxTokensHint': '一次摘要响应允许的最大输出 Token。',
      'settings.summaryTimeout': '摘要超时（秒）',
      'settings.summaryTimeoutHint': '超时或失败只降级为规则状态，不阻塞主模型。',
      'settings.summaryMissingModel': '已启用摘要但尚未选择提供方和模型，因此不会发起额外请求。',
      'settings.summaryModelNotListed': '模型目录中未找到该模型；仍会按填写的 ID 尝试。',
      'settings.summaryNoReuse': '相同证据不会重复生成；摘要为临时显示，不写入会话记录。',
      'settings.summaryDisabledFields': '启用独立摘要后才能配置模型与预算。',
      'settings.summaryView': '工作状态栏、主动沟通提示和可选独立摘要。',
      'settings.numberPending': '请先离开当前数字输入框，确认数值后再保存。',
      'settings.cancel': '取消',
      'settings.restoreConfirm': '确认恢复默认',
      'settings.switch': '开关',
      'settings.summaryOff': '关闭',
      'settings.summaryOn': '开启',
      'settings.promptOff': '提示词已关闭，不会添加任何指导。',
      'settings.summaryReset': '恢复默认',
      'entry.turnStart': '开始分析本轮需求',
      'entry.turnError': '任务出错：{reason}',
      'entry.assistant': '主模型公开回复',
      'entry.reminder.progress': '已请求模型补充公开进展',
      'entry.reminder.failure': '已请求模型说明失败与下一步',
      'entry.reminder.generic': '已提醒模型汇报',
      'tool.count': '{label} ×{count}',
      'tool.failed': '{label} ×{count}（{failed} 个失败）',
      'tool.activeSuffix': '（进行中）',
      'source.model': '模型',
      'source.system': '状态',
      'source.reminder': '提醒',
      'source.summary': '摘要',
      ...strip(phaseZh, 'phase'),
      ...strip(toolZh, 'tool'),
      ...strip(endZh, 'entry.turnEnd'),
    }

    const en = {
      'status.title': 'Work Narrator',
      'status.loading': 'Reading work status…',
      'status.history': 'Work log',
      'status.noHistory': 'No work log yet',
      'status.noDetail': 'No work record yet',
      'status.noProgress': 'No new public progress yet',
      'status.waitShort': '{duration} since last progress',
      'status.elapsedShort': 'Took {duration}',
      'status.turnElapsed': 'Turn running for {duration}',
      'status.sincePublic': '{duration} since the last public reply',
      'status.summary': 'Automatic summary',
      'status.summaryTemp': 'Temporary summary, not written to the session',
      'status.summaryLoading': 'Generating a summary…',
      'status.summaryLoadingStatus': 'Reading the automatic summary…',
      'status.summaryNoModel': 'No summary model is selected, so no request will be made.',
      'status.summaryIdle': 'Waiting for new evidence to summarize.',
      'status.summaryFailed': 'Summary is unavailable; rule-based status stays visible.',
      'status.pendingTools': 'Tools in progress: {count}',
      'status.barAriaOpen': 'Work Narrator. Latest progress: {text}. {phase}. Open the work log in the right sidebar.',
      'status.settingsHint': 'Settings: Plugins → Work Narrator',
      'status.summaryBadge': 'Summary',
      'sidebar.guideHint': 'Review the current session’s status summary, timing, and work history.',
      'sidebar.disabled': 'Work Narrator is disabled. Re-enable it in the plugin settings.',
      'settings.title': 'Work Narrator settings',
      'settings.loading': 'Loading settings…',
      'settings.unavailable': 'Settings are unavailable. Check that the plugin is still enabled.',
      'settings.upToDate': 'Saved',
      'settings.unsaved': 'Unsaved changes',
      'settings.saved': 'Settings saved',
      'settings.saveFailed': 'Save failed. Try again.',
      'settings.saving': 'Saving…',
      'settings.save': 'Save',
      'settings.discard': 'Discard changes',
      'settings.restore': 'Restore defaults',
      'settings.restored': 'Defaults restored',
      'settings.restoreFailed': 'Could not restore defaults',
      'settings.writableHint': 'Changes are written to the active profile and take effect immediately.',
      'settings.notWritable': 'The active profile does not accept writes.',
      'settings.general': 'General',
      'settings.generalHint': 'Turning this off stops guidance and reminders, hides the status bar, and stops automatic summaries.',
      'settings.enabled': 'Enable Work Narrator',
      'settings.promptEnabled': 'Proactive communication',
      'settings.promptEnabledHint': 'Asks the model for brief public updates about direction, findings, blockers, and next steps. It never asks for hidden reasoning.',
      'settings.statusBarEnabled': 'Work status bar',
      'settings.statusBarEnabledHint': 'Shows compact progress and wait time below the composer. Click it to open timestamped history in the right sidebar.',
      'settings.mode': 'Reminder mode',
      'settings.modeHint': 'Quiet, standard, and proactive use fixed thresholds; custom lets you tune each one.',
      'settings.modeHintValue': 'Current thresholds: {calls} tool calls / {time}s without public progress / {failures} consecutive failures; cooldown {cooldown}s.',
      'settings.mode.quiet': 'Quiet',
      'settings.mode.standard': 'Standard',
      'settings.mode.proactive': 'Proactive',
      'settings.mode.custom': 'Custom',
      'settings.time': 'Silence reminder (seconds)',
      'settings.calls': 'Tool-call reminder threshold',
      'settings.cooldown': 'Reminder cooldown (seconds)',
      'settings.failures': 'Consecutive-failure reminder threshold',
      'settings.thresholdsHint': 'Changing any threshold switches the mode to Custom.',
      'settings.history': 'Records shown in the sidebar',
      'settings.historyHint': 'Only affects how many records the right-sidebar panel shows; the session log is unchanged.',
      'settings.autoCollapse': 'Collapse the sidebar after the turn ends',
      'settings.autoCollapseHint': 'Off by default. When enabled, if the Work Narrator tab is showing in the right sidebar when the turn ends, errors, or is cancelled, the sidebar collapses; the history remains and clicking the status bar reopens it.',
      'settings.prompt': 'Proactive communication guidance',
      'settings.promptHint': 'Added as a global system-prompt section at every step. You can disable, edit, or reset it.',
      'settings.promptReset': 'Reset prompt',
      'settings.promptCount': '{count} / {limit} characters',
      'settings.promptRequired': 'The prompt cannot be empty.',
      'settings.promptTooLong': 'The prompt cannot exceed {limit} characters.',
      'settings.summary': 'Independent smart summary',
      'settings.summaryGoal': 'A separate model call uses only the current request, public assistant replies, and tool categories/counts to write one status sentence. It never reads hidden reasoning, files, or raw tool output.',
      'settings.summaryEnabled': 'Enable independent summary',
      'settings.summaryEnabledHint': 'Off by default. When off, no additional model requests are made.',
      'settings.summaryProvider': 'Summary provider',
      'settings.summaryModel': 'Summary model',
      'settings.summaryProviderHint': 'Enter or select a lightweight provider.',
      'settings.summaryModelHint': 'Enter or select a lightweight model id.',
      'settings.providerPlaceholder': 'for example deepseek',
      'settings.modelPlaceholder': 'for example deepseek-chat',
      'settings.summaryModelsLoad': 'Load model catalog',
      'settings.summaryModelsLoading': 'Loading model catalog…',
      'settings.summaryModelsFailed': 'Could not read the catalog. Enter the provider and model id manually.',
      'settings.summaryModelsReady': 'Loaded {count} providers.',
      'settings.summaryModelsNone': 'No selectable catalog is available. Enter the provider and model id manually.',
      'settings.summaryInterval': 'Summary interval (seconds)',
      'settings.summaryIntervalHint': 'Minimum gap before trying again for the same session.',
      'settings.summaryMaxTokens': 'Token budget',
      'settings.summaryMaxTokensHint': 'Maximum output tokens for one summary response.',
      'settings.summaryTimeout': 'Summary timeout (seconds)',
      'settings.summaryTimeoutHint': 'Timeouts and errors fall back to the rule-based status without blocking the main model.',
      'settings.summaryMissingModel': 'Summary is enabled but no provider and model are selected, so no extra request will be made.',
      'settings.summaryModelNotListed': 'This model is not in the catalog; the plugin will still try the entered id.',
      'settings.summaryNoReuse': 'Identical evidence is not summarized twice. Summaries are temporary and are not written to the session log.',
      'settings.summaryDisabledFields': 'Enable independent summary to configure the model and budget.',
      'settings.summaryView': 'Work status bar, proactive communication guidance, and an optional independent summary.',
      'settings.numberPending': 'Leave the number field first so its value can be checked before saving.',
      'settings.cancel': 'Cancel',
      'settings.restoreConfirm': 'Confirm restore',
      'settings.switch': 'Switch',
      'settings.summaryOff': 'Off',
      'settings.summaryOn': 'On',
      'settings.promptOff': 'The guidance prompt is off and adds no instructions.',
      'settings.summaryReset': 'Reset',
      'entry.turnStart': 'Started analyzing this request',
      'entry.turnError': 'Task failed: {reason}',
      'entry.assistant': 'Public assistant reply',
      'entry.reminder.progress': 'Asked the model for a public progress update',
      'entry.reminder.failure': 'Asked the model to explain the failure and next step',
      'entry.reminder.generic': 'Reminded the model to report progress',
      'tool.count': '{label} ×{count}',
      'tool.failed': '{label} ×{count} ({failed} failed)',
      'tool.activeSuffix': ' (in progress)',
      'source.model': 'Model',
      'source.system': 'Status',
      'source.reminder': 'Reminder',
      'source.summary': 'Summary',
      ...strip(phaseEn, 'phase'),
      ...strip(toolEn, 'tool'),
      ...strip(endEn, 'entry.turnEnd'),
    }

    function formatClock(ms) {
      const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
      const seconds = total % 60
      const minutes = Math.floor(total / 60) % 60
      const hours = Math.floor(total / 3600)
      const pad = value => String(value).padStart(2, '0')
      return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`
    }

    function formatTime(epoch) {
      if (!Number.isFinite(epoch)) return ''
      try {
        return new Date(epoch).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      } catch {
        return ''
      }
    }

    function limitsFor(config) {
      if (config.mode === 'custom') {
        return {
          toolCalls: Number(config.reminderToolCalls) || 5,
          timeSeconds: Number(config.reminderTimeSeconds) || 60,
          cooldownSeconds: Number(config.reminderCooldownSeconds) || 90,
          failures: Number(config.failureReminderThreshold) || 3,
        }
      }
      return MODE_LIMITS[config.mode] || MODE_LIMITS.standard
    }

    function categoryLabel(category, t) {
      return t(`tool.${category}`) || t('tool.generic')
    }

    function phaseLabel(phase, t) {
      return t(`phase.${phase}`) || t('phase.idle')
    }

    function toolEntryText(entry, state, t) {
      const label = categoryLabel(entry.category || 'generic', t)
      const count = Number(entry.count) || 1
      const failed = Number(entry.failed) || 0
      let text = failed > 0
        ? t('tool.failed', { label, count, failed })
        : count > 1
          ? t('tool.count', { label, count })
          : label
      const active = Array.isArray(state.activeTools)
        && state.activeTools.some(call => call.entryId === entry.id)
      if (active) text += t('tool.activeSuffix')
      return text
    }

    function entryText(entry, state, t) {
      if (!entry) return t('status.noDetail')
      switch (entry.kind) {
        case 'turn-start':
          return t('entry.turnStart')
        case 'assistant':
          return entry.text || t('entry.assistant')
        case 'tool':
          return toolEntryText(entry, state, t)
        case 'reminder':
          {
            const key = `entry.reminder.${entry.code || 'generic'}`
            const translated = t(key)
            return translated === key ? t('entry.reminder.generic') : translated
          }
        case 'turn-end': {
          if (entry.code === 'error' && entry.reason) return t('entry.turnError', { reason: entry.reason })
          const key = `entry.turnEnd.${entry.code || 'unknown'}`
          const translated = t(key)
          return translated === key ? t('entry.turnEnd.unknown') : translated
        }
        default:
          return t('status.noDetail')
      }
    }

    function sourceLabel(entry, t) {
      if (entry.source === 'model') return t('source.model')
      if (entry.kind === 'reminder') return t('source.reminder')
      return t('source.system')
    }

    function compactEntryOf(state) {
      const history = Array.isArray(state.history) ? state.history : []
      const turn = state.turn && Number.isFinite(state.turn.number) ? state.turn.number : undefined
      const current = turn === undefined
        ? history
        : history.filter(entry => entry.turn === undefined || entry.turn === turn)
      const end = current.find(entry => entry.kind === 'turn-end')
      if (end && state.turn && !state.turn.open && (end.phase === 'error' || end.phase === 'interrupted' || end.phase === 'difficulty')) {
        return end
      }
      return current.find(entry => entry.kind === 'assistant' || entry.kind === 'tool')
        || current[0]
        || null
    }

    function phaseTone(phase) {
      switch (phase) {
        case 'done': return 'success'
        case 'error':
        case 'difficulty': return 'error'
        case 'waiting-tool':
        case 'waiting-approval': return 'warn'
        case 'interrupted':
        case 'idle': return 'idle'
        default: return 'brand'
      }
    }

    async function rpcValue(connection, method, payload, signal) {
      if (!connection || !connection.rpc) throw new Error('RPC unavailable')
      const result = await connection.rpc.call(RPC_CHANNEL, method, payload, signal)
      if (!result || result.ok !== true) {
        throw new Error(result?.error?.message || 'RPC failed')
      }
      return result.value
    }

    const STATUS_CSS = `
      .wn-root {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        max-width: 100%;
        min-width: 0;
        font: inherit;
        color: var(--dsw-alias-label-primary);
      }
      .wn-bar {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: 100%;
        min-width: 0;
        padding: 1px 8px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 12px;
        line-height: 20px;
        cursor: pointer;
        box-sizing: border-box;
        font-variant-numeric: tabular-nums;
      }
      .wn-bar:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
      .wn-bar:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .wn-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--dsw-alias-state-idle-primary); }
      .wn-dot.wn-brand { background: var(--dsw-alias-brand-primary); }
      .wn-dot.wn-success { background: var(--dsw-alias-state-success-primary); }
      .wn-dot.wn-warn { background: var(--dsw-alias-state-warn-primary); }
      .wn-dot.wn-error { background: var(--dsw-alias-state-error-primary); }
      .wn-brand-mark { display: inline-flex; align-items: center; gap: 6px; flex: none; }
      .wn-name { color: var(--dsw-alias-brand-primary); font-weight: 600; }
      .wn-phase { flex: none; color: var(--dsw-alias-label-primary); font-weight: 600; }
      .wn-sep { flex: none; color: var(--dsw-alias-label-secondary); opacity: 0.55; }
      .wn-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wn-time { flex: none; color: var(--dsw-alias-label-secondary); }
      .wn-open-icon { flex: none; width: 14px; height: 14px; }
      .wn-tab-title { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
      .wn-glyph { flex: none; }
      .wn-panel {
        width: 100%;
        box-sizing: border-box;
        padding: 10px 12px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 14px;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 18px;
        text-align: left;
      }
      .wn-summary {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 0 0 9px 9px;
        margin-bottom: 8px;
        border-left: 2px solid var(--dsw-alias-brand-primary);
      }
      .wn-summary-title { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; color: var(--dsw-alias-label-primary); font-weight: 600; }
      .wn-badge {
        display: inline-flex;
        align-items: center;
        padding: 0 6px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-secondary);
        font-size: 10px;
        line-height: 16px;
        font-weight: 500;
        white-space: nowrap;
      }
      .wn-badge.wn-model { color: var(--dsw-alias-brand-primary); }
      .wn-badge.wn-summary-badge { color: var(--dsw-alias-label-primary); }
      .wn-summary-text { color: var(--dsw-alias-label-primary); line-height: 19px; }
      .wn-muted { color: var(--dsw-alias-label-secondary); }
      .wn-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-bottom: 8px; }
      .wn-no-progress { margin-bottom: 6px; color: var(--dsw-alias-state-warn-primary); }
      .wn-history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 7px; max-height: min(260px, 35vh); overflow-y: auto; }
      .wn-history-item { display: grid; grid-template-columns: auto auto minmax(0, 1fr); gap: 6px; align-items: baseline; }
      .wn-history-time { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .wn-history-text { color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
      .wn-panel-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 8px; }
      .wn-sidebar {
        height: 100%;
        min-height: 0;
        box-sizing: border-box;
        overflow-y: auto;
        padding: 14px 16px 22px;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 12px;
        line-height: 18px;
        text-align: left;
      }
      .wn-sidebar .wn-panel {
        width: 100%;
        max-width: none;
        padding: 0;
        border: 0;
        border-radius: 0;
        background: transparent;
      }
      .wn-sidebar .wn-history { max-height: none; overflow: visible; }
      .wn-sidebar .wn-summary { margin-bottom: 12px; }
      .wn-sidebar .wn-panel-foot {
        justify-content: flex-start;
        margin-top: 14px;
        padding-top: 10px;
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .wn-sidebar-empty { padding-top: 8px; color: var(--dsw-alias-label-secondary); }
      @media (max-width: 520px) {
        .wn-bar { max-width: min(100%, 100vw - 28px); }
        .wn-brand-mark { display: none; }
      }
      @media (pointer: coarse) {
        .wn-bar { min-height: 32px; padding: 4px 10px; }
      }
    `

    const SETTINGS_CSS = `
      .wn-settings {
        display: flex;
        flex-direction: column;
        gap: 14px;
        width: 100%;
        max-width: 760px;
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        line-height: 20px;
        box-sizing: border-box;
      }
      .wn-settings * { box-sizing: border-box; }
      .wn-settings-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px; }
      .wn-settings-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 650; }
      .wn-settings-sub { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .wn-settings-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .wn-settings-status { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .wn-settings-status.wn-error { color: var(--dsw-alias-state-error-primary); }
      .wn-settings-card {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 14px 16px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 14px;
        background: var(--dsw-alias-bg-layer-1);
      }
      .wn-settings-card-title { margin: 0; font-size: 13px; line-height: 20px; font-weight: 650; color: var(--dsw-alias-label-primary); }
      .wn-setting-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; }
      .wn-setting-copy { min-width: 0; flex: 1 1 auto; }
      .wn-setting-label { font-weight: 550; color: var(--dsw-alias-label-primary); }
      .wn-setting-hint { margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
      .wn-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      .wn-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .wn-field-label { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .wn-input, .wn-select, .wn-textarea {
        width: 100%;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 9px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        padding: 6px 8px;
        outline: none;
      }
      .wn-input:focus, .wn-select:focus, .wn-textarea:focus { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 1px var(--dsw-alias-brand-primary); }
      .wn-input:disabled, .wn-select:disabled, .wn-textarea:disabled { opacity: 0.55; cursor: default; }
      .wn-textarea { min-height: 180px; resize: vertical; line-height: 1.6; }
      .wn-input[readonly] { opacity: 0.75; }
      .wn-switch {
        position: relative;
        flex: 0 0 auto;
        width: 36px;
        height: 20px;
        margin-top: 1px;
        padding: 2px;
        border: 0;
        border-radius: 999px;
        background: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
        cursor: pointer;
      }
      .wn-switch[aria-checked='true'] { background: var(--dsw-alias-brand-primary); }
      .wn-switch:disabled { opacity: 0.5; cursor: default; }
      .wn-switch:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .wn-thumb { display: block; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-switch-thumb, var(--dsw-alias-bg-base)); transition: transform 120ms ease; }
      .wn-switch[aria-checked='true'] .wn-thumb { background: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base)); transform: translateX(16px); }
      .wn-button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        min-height: 30px;
        padding: 4px 11px;
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 9px;
        background: transparent;
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .wn-button:hover { background: var(--dsw-alias-bg-layer-2); }
      .wn-button:disabled { opacity: 0.5; cursor: default; }
      .wn-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .wn-button-primary { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base)); }
      .wn-button-primary:hover { background: var(--dsw-alias-brand-primary); opacity: 0.9; }
      .wn-footer { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; padding-top: 2px; }
      .wn-settings-summary { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .wn-warning { color: var(--dsw-alias-state-warn-primary); font-size: 12px; }
      .wn-muted { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .wn-settings-prompt-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
      .wn-models-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      @media (max-width: 640px) {
        .wn-grid { grid-template-columns: 1fr; }
        .wn-setting-row { gap: 12px; }
        .wn-settings-card { padding: 12px; }
      }
      @media (pointer: coarse) {
        .wn-switch { width: 44px; height: 24px; padding: 2px; }
        .wn-thumb { width: 20px; height: 20px; }
        .wn-switch[aria-checked='true'] .wn-thumb { transform: translateX(20px); }
        .wn-button { min-height: 36px; }
      }
    `

    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        title: label,
        disabled,
        className: 'wn-switch',
        onClick: () => { onChange(!checked) },
      }, h('span', { className: 'wn-thumb', 'aria-hidden': 'true' }))
    }

    function WorkNarratorGlyph({ size = 16, className }) {
      return h('svg', {
        className,
        xmlns: 'http://www.w3.org/2000/svg',
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
      },
      h('path', {
        d: 'M5 4.5h14A2.5 2.5 0 0 1 21.5 7v8a2.5 2.5 0 0 1-2.5 2.5h-5.2L9 20.8a.75.75 0 0 1-1.2-.6v-3.7H5A2.5 2.5 0 0 1 2.5 14V7A2.5 2.5 0 0 1 5 4.5Z',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M7.5 9.2v2.2M11 7.6v5.4M14.5 8.5v3.6M18 9.2v2.2',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
      }))
    }

    function WorkNarratorTabTitle({ t }) {
      return h('span', { className: 'wn-tab-title' },
        h(WorkNarratorGlyph, { size: 14, className: 'wn-glyph' }),
        h('span', { className: 'wn-tab-label' }, t('status.title')),
      )
    }

    function workView(state, running, now) {
      const terminal = Boolean(state && (state.phase === 'done' || state.phase === 'error' || state.phase === 'interrupted'))
      const active = Boolean(state && state.turn && state.turn.open && running && !terminal)
      const waitBaseline = Math.max(
        Number(state && state.turnStartedAt || 0),
        Number(state && state.lastPublicAt || 0),
      )
      const waitingMs = active ? Math.max(0, now - waitBaseline) : 0
      const turnElapsedMs = !state || state.turnStartedAt == null
        ? 0
        : (active
          ? Math.max(0, now - state.turnStartedAt)
          : Math.max(0, Number(state.turnEndedAt || state.lastStatusAt || now) - state.turnStartedAt))
      return {
        active,
        waitingMs,
        turnElapsedMs,
        showNoProgress: active && waitingMs >= 10000,
      }
    }

    function WorkNarratorDock(props) {
      const {
        sessionId, useProjection, useSession, useSettings, usePendingInteractions,
        openSidebar, collapseSidebarPanel, t,
      } = props
      const state = useProjection(PROJECTION_KEY)
      const running = useSession(value => value.running)
      const settings = useSettings(value => value.value) || CLIENT_DEFAULTS
      const pending = usePendingInteractions(map => map.get(sessionId))
      const [now, setNow] = useState(() => Date.now())
      const wasActive = useRef(false)
      const config = {
        ...CLIENT_DEFAULTS,
        ...(settings || {}),
      }
      const view = workView(state, running, now)
      const { active } = view
      const approvalPending = pending && pending.kind === 'approval'
      const phase = approvalPending ? 'waiting-approval' : (state ? state.phase : 'idle')
      const visible = Boolean(state && config.enabled && config.statusBarEnabled
        && (active
          ? (state.turnToolCalls > 0
            || (state.turnStartedAt != null && now - state.turnStartedAt >= 2000))
          : (state.turnToolCalls > 0 || state.phase === 'error' || state.phase === 'interrupted' || state.phase === 'difficulty')))

      useEffect(() => {
        if (!active) return
        setNow(Date.now())
        const timer = setInterval(() => { setNow(Date.now()) }, 1000)
        return () => { clearInterval(timer) }
      }, [active, sessionId])

      useEffect(() => {
        if (wasActive.current && !active && config.enabled && config.autoCollapse
          && typeof collapseSidebarPanel === 'function') {
          collapseSidebarPanel()
        }
        wasActive.current = active
      }, [active, config.autoCollapse, config.enabled, collapseSidebarPanel])

      if (!visible) return null

      const entry = compactEntryOf(state)
      const compact = entry && entry.kind === 'turn-start'
        ? t('status.noProgress')
        : entryText(entry, state, t)
      const phaseText = phaseLabel(phase, t)
      const aria = t('status.barAriaOpen', { text: compact, phase: phaseText })

      return h(React.Fragment, null,
        h('style', null, STATUS_CSS),
        h('div', { className: 'wn-root' },
          h('button', {
            type: 'button',
            className: 'wn-bar',
            'aria-label': aria,
            title: aria,
            onClick: () => {
              if (typeof openSidebar === 'function') openSidebar()
            },
          },
          h('span', { className: `wn-dot wn-${phaseTone(phase)}`, 'aria-hidden': 'true' }),
          h('span', { className: 'wn-brand-mark' },
            h('span', { className: 'wn-name' }, t('status.title')),
            h('span', { className: 'wn-sep', 'aria-hidden': 'true' }, '·'),
          ),
          h('span', { className: 'wn-phase' }, phaseText),
          h('span', { className: 'wn-sep', 'aria-hidden': 'true' }, '·'),
          h('span', { className: 'wn-text' }, compact),
          h('span', { className: 'wn-time' }, active
            ? t('status.waitShort', { duration: formatClock(view.waitingMs) })
            : t('status.elapsedShort', { duration: formatClock(view.turnElapsedMs) })),
          h('svg', {
            className: 'wn-open-icon',
            viewBox: '0 0 16 16',
            'aria-hidden': 'true',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          },
          h('rect', { x: 2.2, y: 3, width: 11.6, height: 10, rx: 2 }),
          h('path', { d: 'M9.7 3.4v9.2M6.2 6.4 7.8 8l-1.6 1.6' }),
          ),
          ),
        ),
      )
    }

    function WorkNarratorSidebarPanel(props) {
      const {
        sessionId, useProjection, useSession, useSettings, useTabInfo, t,
      } = props
      const state = useProjection(PROJECTION_KEY)
      const running = useSession(value => value.running)
      const settings = useSettings(value => value.value) || CLIENT_DEFAULTS
      const tabInfo = useTabInfo()
      const onScreen = !tabInfo || (tabInfo.tab && tabInfo.tab.visible !== false)
      const [now, setNow] = useState(() => Date.now())
      const [summary, setSummary] = useState(null)
      const config = {
        ...CLIENT_DEFAULTS,
        ...(settings || {}),
      }
      const summaryConfigured = Boolean(config.summaryEnabled
        && String(config.summaryProvider || '').trim() !== ''
        && String(config.summaryModel || '').trim() !== '')
      const view = workView(state, running, now)
      const { active } = view

      useEffect(() => {
        if (!onScreen || !config.enabled || !active) return
        setNow(Date.now())
        const timer = setInterval(() => { setNow(Date.now()) }, 1000)
        return () => { clearInterval(timer) }
      }, [onScreen, config.enabled, active, sessionId])

      useEffect(() => {
        if (!onScreen || !config.enabled || !config.summaryEnabled || !summaryConfigured
          || !sessionId || !connection) {
          setSummary(null)
          return
        }
        setSummary(null)
        const controller = new AbortController()
        let stopped = false
        let timer
        const pull = async () => {
          try {
            const value = await rpcValue(connection, 'summary', { sessionId }, controller.signal)
            if (!stopped) {
              setSummary(value && typeof value === 'object'
                ? value
                : { status: 'idle', text: null })
            }
          } catch {
            if (!stopped) setSummary({ status: 'failed', text: null })
          }
          if (!stopped) timer = setTimeout(pull, 8000)
        }
        pull()
        return () => {
          stopped = true
          if (timer) clearTimeout(timer)
          controller.abort()
        }
      }, [onScreen, config.enabled, config.summaryEnabled, summaryConfigured, sessionId])

      if (!config.enabled) {
        return h(React.Fragment, null,
          h('style', null, STATUS_CSS),
          h('div', { className: 'wn-sidebar', 'data-work-narrator-panel': '' },
            h('div', { className: 'wn-sidebar-empty', role: 'status' }, t('sidebar.disabled')),
          ),
        )
      }

      const history = state && Array.isArray(state.history) ? state.history : []
      const historyLimit = Math.max(1, Math.min(20, Number(config.historyLimit) || 5))
      const shownHistory = history.slice(0, historyLimit)
      const hasSummary = summary && typeof summary.text === 'string' && summary.text.trim() !== ''
      const summaryEnabled = Boolean(config.summaryEnabled)
      const summaryStatus = summary && typeof summary === 'object' ? summary.status : undefined
      const summaryTime = summary && summary.generatedAt ? formatTime(summary.generatedAt) : ''
      let summaryBody = null
      if (summaryEnabled) {
        if (hasSummary) {
          summaryBody = h('div', { className: 'wn-summary-text' }, summary.text)
        } else if (!summaryConfigured) {
          summaryBody = h('div', { className: 'wn-muted' }, t('status.summaryNoModel'))
        } else if (summary === null) {
          summaryBody = h('div', { className: 'wn-muted' }, t('status.summaryLoadingStatus'))
        } else if (summaryStatus === 'running') {
          summaryBody = h('div', { className: 'wn-muted' }, t('status.summaryLoading'))
        } else if (summaryStatus === 'failed') {
          summaryBody = h('div', { className: 'wn-warning' }, t('status.summaryFailed'))
        } else {
          summaryBody = h('div', { className: 'wn-muted' }, t('status.summaryIdle'))
        }
      }

      return h(React.Fragment, null,
        h('style', null, STATUS_CSS),
        h('div', { className: 'wn-sidebar', 'data-work-narrator-panel': '' },
          h('div', { className: 'wn-panel', role: 'region', 'aria-label': t('status.history') },
            summaryEnabled
              ? h('div', { className: 'wn-summary' },
                h('div', { className: 'wn-summary-title' },
                  h('span', { className: 'wn-badge wn-summary-badge' }, t('source.summary')),
                  h('span', null, t('status.summary')),
                  hasSummary && summaryTime ? h('span', { className: 'wn-badge' }, summaryTime) : null,
                  h('span', { className: 'wn-muted' }, t('status.summaryTemp')),
                ),
                summaryBody,
              )
              : null,
            view.showNoProgress ? h('div', { className: 'wn-no-progress' }, t('status.noProgress')) : null,
            h('div', { className: 'wn-meta' },
              h('span', null, t('status.turnElapsed', { duration: formatClock(view.turnElapsedMs) })),
              active ? h('span', null, t('status.sincePublic', { duration: formatClock(view.waitingMs) })) : null,
              state && state.activeTools && state.activeTools.length > 0
                ? h('span', null, t('status.pendingTools', { count: state.activeTools.length }))
                : null,
            ),
            shownHistory.length === 0
              ? h('div', { className: 'wn-muted' }, t('status.noHistory'))
              : h('ol', { className: 'wn-history' }, shownHistory.map((item, index) => h('li', {
                key: item.id || `${item.at}-${index}`,
                className: 'wn-history-item',
              },
              h('span', { className: 'wn-history-time' }, formatTime(item.at)),
              h('span', { className: `wn-badge${item.source === 'model' ? ' wn-model' : ''}` }, sourceLabel(item, t)),
              h('span', { className: 'wn-history-text' }, entryText(item, state, t)),
              ))),
            h('div', { className: 'wn-panel-foot' },
              h('span', { className: 'wn-muted' }, t('status.settingsHint')),
            ),
          ),
        ),
      )
    }

    function SettingsPanel(props) {
      const {
        view, useSettings, save, reset, loadModels, t,
      } = props
      const source = useSettings(snapshot => snapshot)
      const [draft, setDraft] = useState(null)
      const [saving, setSaving] = useState(false)
      const [message, setMessage] = useState(null)
      const [messageIsError, setMessageIsError] = useState(false)
      const [models, setModels] = useState({ status: 'idle', providers: [] })
      const [numericDrafts, setNumericDrafts] = useState({})
      const [confirmReset, setConfirmReset] = useState(false)
      const modelControllerRef = useRef(null)
      const value = draft || source.value
      const sourceReady = source.status === 'ready' && value !== undefined
      const writable = source.writable !== false
      const basePrompt = source.base && typeof source.base.prompt === 'string' ? source.base.prompt : undefined
      const limits = value ? limitsFor(value) : MODE_LIMITS.standard
      const providerEntry = value ? models.providers.find(provider => provider.id === value.summaryProvider) : undefined
      const summaryModels = providerEntry ? (providerEntry.models ?? []) : []

      const loadModelCatalog = useCallback(async () => {
        if (!loadModels) return
        modelControllerRef.current?.abort?.()
        setModels({ status: 'loading', providers: [] })
        const controller = new AbortController()
        modelControllerRef.current = controller
        try {
          const providers = await loadModels(controller.signal)
          if (controller.signal.aborted) return
          setModels({ status: 'ready', providers: Array.isArray(providers) ? providers : [] })
        } catch {
          if (controller.signal.aborted) return
          setModels({ status: 'failed', providers: [] })
        } finally {
          if (modelControllerRef.current === controller) modelControllerRef.current = null
        }
      }, [loadModels])

      useEffect(() => {
        if (value && value.summaryEnabled && models.status === 'idle') void loadModelCatalog()
      }, [value && value.summaryEnabled, models.status, loadModelCatalog])

      useEffect(() => () => {
        modelControllerRef.current?.abort?.()
      }, [])

      const edit = useCallback((nextValue, patch) => {
        setDraft({ ...nextValue, ...patch, ...(nextValue.summaryEnabled === undefined ? { summaryEnabled: false } : {}) })
        setMessage(null)
        setConfirmReset(false)
      }, [])

      const editLimit = useCallback((field, number) => {
        if (!value) return
        const current = limitsFor(value)
        if (!Number.isFinite(number) || number < 0) return
        edit(value, {
          mode: 'custom',
          reminderToolCalls: current.toolCalls,
          reminderTimeSeconds: current.timeSeconds,
          reminderCooldownSeconds: current.cooldownSeconds,
          failureReminderThreshold: current.failures,
          [field]: number,
        })
      }, [edit, value])

      const changeMode = useCallback((mode) => {
        if (!value) return
        if (mode === 'custom') {
          const current = limitsFor(value)
          edit(value, {
            mode,
            reminderToolCalls: current.toolCalls,
            reminderTimeSeconds: current.timeSeconds,
            reminderCooldownSeconds: current.cooldownSeconds,
            failureReminderThreshold: current.failures,
          })
          return
        }
        const preset = MODE_LIMITS[mode]
        if (!preset) return
        edit(value, {
          mode,
          reminderToolCalls: preset.toolCalls,
          reminderTimeSeconds: preset.timeSeconds,
          reminderCooldownSeconds: preset.cooldownSeconds,
          failureReminderThreshold: preset.failures,
        })
      }, [edit, value])

      const normalize = useCallback((next) => {
        if (next.mode === 'custom') return next
        const preset = MODE_LIMITS[next.mode] || MODE_LIMITS.standard
        return {
          ...next,
          reminderToolCalls: preset.toolCalls,
          reminderTimeSeconds: preset.timeSeconds,
          reminderCooldownSeconds: preset.cooldownSeconds,
          failureReminderThreshold: preset.failures,
        }
      }, [])

      const applyNumber = useCallback((field, number) => {
        if (!value) return
        const spec = NUMBER_SPECS[field]
        if (!spec) return
        const clamped = Math.min(spec.max, Math.max(spec.min, Math.round(number)))
        const current = normalize(value)
        if (current[field] === clamped) return
        if (spec.threshold) {
          editLimit(field, clamped)
        } else {
          edit(value, { [field]: clamped })
        }
      }, [edit, editLimit, normalize, value])

      const changeNumber = useCallback((field, raw) => {
        setNumericDrafts(previous => ({ ...previous, [field]: raw }))
        const spec = NUMBER_SPECS[field]
        if (!spec || raw.trim() === '') return
        const parsed = Number(raw)
        if (!Number.isInteger(parsed) || parsed < spec.min || parsed > spec.max) return
        applyNumber(field, parsed)
      }, [applyNumber])

      const commitNumber = useCallback((field) => {
        const raw = numericDrafts[field]
        if (raw === undefined) return
        setNumericDrafts(previous => {
          const next = { ...previous }
          delete next[field]
          return next
        })
        const spec = NUMBER_SPECS[field]
        if (!spec || raw.trim() === '') return
        const parsed = Number(raw)
        if (!Number.isFinite(parsed)) return
        applyNumber(field, Math.min(spec.max, Math.max(spec.min, Math.round(parsed))))
      }, [applyNumber, numericDrafts])

      const changeProvider = useCallback((nextProvider) => {
        if (!value) return
        let nextModel = value.summaryModel ?? ''
        if (nextProvider !== value.summaryProvider && models.status === 'ready') {
          const provider = models.providers.find(item => item.id === nextProvider)
          if (provider && provider.models.length > 0 && nextModel !== ''
            && !provider.models.some(model => model.id === nextModel)) {
            nextModel = ''
          }
        }
        edit(value, {
          summaryProvider: nextProvider,
          ...(nextModel === value.summaryModel ? {} : { summaryModel: nextModel }),
        })
      }, [edit, models, value])

      const submit = useCallback(async () => {
        if (!draft || saving) return
        setSaving(true)
        setMessage(null)
        setMessageIsError(false)
        setConfirmReset(false)
        try {
          let nextDraft = draft
          for (const [field, raw] of Object.entries(numericDrafts)) {
            const spec = NUMBER_SPECS[field]
            if (!spec || typeof raw !== 'string' || raw.trim() === '') continue
            const parsed = Number(raw)
            if (!Number.isFinite(parsed)) continue
            const clamped = Math.min(spec.max, Math.max(spec.min, Math.round(parsed)))
            if (normalize(nextDraft)[field] === clamped) continue
            if (spec.threshold) {
              if (nextDraft.mode === 'custom') {
                nextDraft = { ...nextDraft, [field]: clamped }
              } else {
                const current = limitsFor(nextDraft)
                nextDraft = {
                  ...nextDraft,
                  mode: 'custom',
                  reminderToolCalls: current.toolCalls,
                  reminderTimeSeconds: current.timeSeconds,
                  reminderCooldownSeconds: current.cooldownSeconds,
                  failureReminderThreshold: current.failures,
                  [field]: clamped,
                }
              }
            } else {
              nextDraft = { ...nextDraft, [field]: clamped }
            }
          }
          setDraft(nextDraft)
          setNumericDrafts({})
          const normalized = normalize(nextDraft)
          const base = normalize(source.value)
          const ops = ALL_KEYS
            .filter(key => normalized[key] !== base[key])
            .map(key => ({ op: 'set', path: [key], value: normalized[key] }))
          if (ops.length === 0) {
            setDraft(null)
            setMessage(t('settings.upToDate'))
            return
          }
          const accepted = await save(ops, source.revision)
          if (accepted) {
            setDraft(null)
            setMessage(t('settings.saved'))
          } else {
            setMessage(t('settings.saveFailed'))
            setMessageIsError(true)
          }
        } catch {
          setMessage(t('settings.saveFailed'))
          setMessageIsError(true)
        } finally {
          setSaving(false)
        }
      }, [draft, normalize, numericDrafts, save, saving, source.revision, source.value, t])

      const discard = useCallback(() => {
        setDraft(null)
        setMessage(null)
        setMessageIsError(false)
        setNumericDrafts({})
        setConfirmReset(false)
      }, [])

      const restoreDefaults = useCallback(async () => {
        if (saving) return
        setConfirmReset(false)
        setNumericDrafts({})
        setSaving(true)
        setMessage(null)
        setMessageIsError(false)
        try {
          const accepted = await reset(source.revision)
          if (accepted) {
            setDraft(null)
            setMessage(t('settings.restored'))
          } else {
            setMessage(t('settings.restoreFailed'))
            setMessageIsError(true)
          }
        } catch {
          setMessage(t('settings.restoreFailed'))
          setMessageIsError(true)
        } finally {
          setSaving(false)
        }
      }, [reset, saving, source.revision, t])

      const resetPrompt = useCallback(() => {
        if (!value || basePrompt === undefined) return
        edit(value, { prompt: basePrompt })
      }, [basePrompt, edit, value])

      if (view === 'summary') {
        return h('span', { className: 'wn-settings-summary' }, t('settings.summaryView'))
      }

      if (!sourceReady) {
        return h('div', { className: 'wn-settings' },
          h('style', null, SETTINGS_CSS),
          h('p', { className: 'wn-muted', role: 'status' },
            source.status === 'unavailable' ? t('settings.unavailable') : t('settings.loading')),
        )
      }

      const disabled = saving || !writable
      const current = normalize(value)
      const effective = limitsFor(current)
      const promptValue = value.prompt ?? ''
      const promptEmpty = promptValue.trim() === ''
      const promptTooLong = promptValue.length > PROMPT_LIMIT
      const promptInvalid = promptTooLong || (Boolean(value.promptEnabled) && promptEmpty)
      const promptError = promptTooLong
        ? t('settings.promptTooLong', { limit: PROMPT_LIMIT })
        : promptInvalid ? t('settings.promptRequired') : null
      const missingSummaryModel = value.summaryEnabled
        && (String(value.summaryProvider || '').trim() === '' || String(value.summaryModel || '').trim() === '')
      const modelNotListed = Boolean(value.summaryEnabled)
        && String(value.summaryModel || '').trim() !== ''
        && summaryModels.length > 0
        && !summaryModels.some(model => model.id === value.summaryModel)
      const statusText = message || (!writable
        ? t('settings.notWritable')
        : draft !== null ? t('settings.unsaved') : t('settings.upToDate'))
      const summaryLocked = !value.summaryEnabled
      const numberText = field => numericDrafts[field] !== undefined
        ? numericDrafts[field]
        : String(current[field] ?? '')

      return h('div', { className: 'wn-settings' },
        h('style', null, SETTINGS_CSS),
        h('div', { className: 'wn-settings-head' },
          h('div', null,
            h('h2', { className: 'wn-settings-title' }, t('settings.title')),
            h('p', { className: 'wn-settings-sub' }, writable ? t('settings.writableHint') : t('settings.notWritable')),
          ),
          h('div', { className: 'wn-settings-actions' },
            h('span', {
              className: `wn-settings-status${messageIsError ? ' wn-error' : ''}`,
              role: 'status',
            }, statusText),
            draft !== null ? h('button', {
              type: 'button', className: 'wn-button', disabled,
              onClick: discard,
            }, t('settings.discard')) : null,
            h('button', {
              type: 'button', className: 'wn-button wn-button-primary',
              disabled: disabled || draft === null || promptInvalid,
              onClick: submit,
            }, t(saving ? 'settings.saving' : 'settings.save')),
          ),
        ),
        !writable ? h('div', { className: 'wn-warning' }, t('settings.notWritable')) : null,

        h('section', { className: 'wn-settings-card' },
          h('h3', { className: 'wn-settings-card-title' }, t('settings.general')),
          h('p', { className: 'wn-setting-hint' }, t('settings.generalHint')),
          h('div', { className: 'wn-setting-row' },
            h('div', { className: 'wn-setting-copy' },
              h('div', { className: 'wn-setting-label' }, t('settings.enabled')),
            ),
            h(Switch, {
              checked: Boolean(value.enabled), label: t('settings.enabled'), disabled,
              onChange: next => edit(value, { enabled: next }),
            }),
          ),
          h('div', { className: 'wn-setting-row' },
            h('div', { className: 'wn-setting-copy' },
              h('div', { className: 'wn-setting-label' }, t('settings.promptEnabled')),
              h('div', { className: 'wn-setting-hint' }, t('settings.promptEnabledHint')),
            ),
            h(Switch, {
              checked: Boolean(value.promptEnabled), label: t('settings.promptEnabled'), disabled,
              onChange: next => edit(value, { promptEnabled: next }),
            }),
          ),
          h('div', { className: 'wn-setting-row' },
            h('div', { className: 'wn-setting-copy' },
              h('div', { className: 'wn-setting-label' }, t('settings.statusBarEnabled')),
              h('div', { className: 'wn-setting-hint' }, t('settings.statusBarEnabledHint')),
            ),
            h(Switch, {
              checked: Boolean(value.statusBarEnabled), label: t('settings.statusBarEnabled'), disabled,
              onChange: next => edit(value, { statusBarEnabled: next }),
            }),
          ),
        ),

        h('section', { className: 'wn-settings-card' },
          h('h3', { className: 'wn-settings-card-title' }, t('settings.prompt')),
          h('p', { className: 'wn-setting-hint' }, t('settings.promptHint')),
          h('div', { className: 'wn-field' },
            h('label', { htmlFor: 'wn-prompt', className: 'wn-field-label' }, t('settings.prompt')),
            h('textarea', {
              id: 'wn-prompt', className: 'wn-textarea', maxLength: PROMPT_LIMIT,
              rows: 10, value: promptValue, disabled,
              onChange: event => edit(value, { prompt: event.currentTarget.value }),
              'aria-invalid': promptInvalid,
            }),
            h('div', { className: 'wn-settings-prompt-foot' },
              h('span', {
                className: promptInvalid ? 'wn-warning' : 'wn-muted',
              }, promptError ?? t('settings.promptCount', {
                count: promptValue.length, limit: PROMPT_LIMIT,
              })),
              h('button', {
                type: 'button', className: 'wn-button', disabled: disabled || basePrompt === undefined,
                onClick: resetPrompt,
              }, t('settings.promptReset')),
            ),
            !value.promptEnabled ? h('div', { className: 'wn-muted' }, t('settings.promptOff')) : null,
          ),
        ),

        h('section', { className: 'wn-settings-card' },
          h('h3', { className: 'wn-settings-card-title' }, t('settings.mode')),
          h('p', { className: 'wn-setting-hint' }, t('settings.modeHint')),
          h('div', { className: 'wn-grid' },
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-mode', className: 'wn-field-label' }, t('settings.mode')),
              h('select', {
                id: 'wn-mode', className: 'wn-select', value: value.mode, disabled,
                onChange: event => changeMode(event.currentTarget.value),
              },
              h('option', { value: 'quiet' }, t('settings.mode.quiet')),
              h('option', { value: 'standard' }, t('settings.mode.standard')),
              h('option', { value: 'proactive' }, t('settings.mode.proactive')),
              h('option', { value: 'custom' }, t('settings.mode.custom')),
              ),
              h('div', { className: 'wn-setting-hint' }, t('settings.modeHintValue', {
                calls: effective.toolCalls,
                time: effective.timeSeconds,
                failures: effective.failures,
                cooldown: effective.cooldownSeconds,
              })),
            ),
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-history', className: 'wn-field-label' }, t('settings.history')),
              h('input', {
                id: 'wn-history', className: 'wn-input', type: 'number', min: 1, max: 20, step: 1,
                value: numberText('historyLimit'), disabled,
                onChange: event => changeNumber('historyLimit', event.currentTarget.value),
                onBlur: () => commitNumber('historyLimit'),
              }),
              h('div', { className: 'wn-setting-hint' }, t('settings.historyHint')),
            ),
          ),
          h('div', { className: 'wn-grid' },
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-time', className: 'wn-field-label' }, t('settings.time')),
              h('input', {
                id: 'wn-time', className: 'wn-input', type: 'number', min: 10, max: 3600, step: 1,
                value: numberText('reminderTimeSeconds'), disabled,
                onChange: event => changeNumber('reminderTimeSeconds', event.currentTarget.value),
                onBlur: () => commitNumber('reminderTimeSeconds'),
              }),
            ),
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-calls', className: 'wn-field-label' }, t('settings.calls')),
              h('input', {
                id: 'wn-calls', className: 'wn-input', type: 'number', min: 1, max: 200, step: 1,
                value: numberText('reminderToolCalls'), disabled,
                onChange: event => changeNumber('reminderToolCalls', event.currentTarget.value),
                onBlur: () => commitNumber('reminderToolCalls'),
              }),
            ),
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-cooldown', className: 'wn-field-label' }, t('settings.cooldown')),
              h('input', {
                id: 'wn-cooldown', className: 'wn-input', type: 'number', min: 10, max: 3600, step: 1,
                value: numberText('reminderCooldownSeconds'), disabled,
                onChange: event => changeNumber('reminderCooldownSeconds', event.currentTarget.value),
                onBlur: () => commitNumber('reminderCooldownSeconds'),
              }),
            ),
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-failures', className: 'wn-field-label' }, t('settings.failures')),
              h('input', {
                id: 'wn-failures', className: 'wn-input', type: 'number', min: 1, max: 50, step: 1,
                value: numberText('failureReminderThreshold'), disabled,
                onChange: event => changeNumber('failureReminderThreshold', event.currentTarget.value),
                onBlur: () => commitNumber('failureReminderThreshold'),
              }),
            ),
          ),
          h('div', { className: 'wn-setting-row' },
            h('div', { className: 'wn-setting-copy' },
              h('div', { className: 'wn-setting-label' }, t('settings.autoCollapse')),
              h('div', { className: 'wn-setting-hint' }, t('settings.autoCollapseHint')),
            ),
            h(Switch, {
              checked: Boolean(value.autoCollapse), label: t('settings.autoCollapse'), disabled,
              onChange: next => edit(value, { autoCollapse: next }),
            }),
          ),
          h('div', { className: 'wn-setting-hint' }, t('settings.thresholdsHint')),
        ),

        h('section', { className: 'wn-settings-card' },
          h('h3', { className: 'wn-settings-card-title' }, t('settings.summary')),
          h('p', { className: 'wn-setting-hint' }, t('settings.summaryGoal')),
          h('div', { className: 'wn-setting-row' },
            h('div', { className: 'wn-setting-copy' },
              h('div', { className: 'wn-setting-label' }, t('settings.summaryEnabled')),
              h('div', { className: 'wn-setting-hint' }, t('settings.summaryEnabledHint')),
            ),
            h(Switch, {
              checked: Boolean(value.summaryEnabled), label: t('settings.summaryEnabled'), disabled,
              onChange: next => edit(value, { summaryEnabled: next }),
            }),
          ),
          missingSummaryModel ? h('div', { className: 'wn-warning' }, t('settings.summaryMissingModel')) : null,
          modelNotListed ? h('div', { className: 'wn-warning' }, t('settings.summaryModelNotListed')) : null,
          h('div', { className: 'wn-grid' },
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-provider', className: 'wn-field-label' }, t('settings.summaryProvider')),
              h('input', {
                id: 'wn-provider', className: 'wn-input', type: 'text',
                list: 'wn-provider-list', value: value.summaryProvider ?? '',
                maxLength: 160,
                placeholder: t('settings.providerPlaceholder'),
                disabled: disabled || summaryLocked,
                onChange: event => changeProvider(event.currentTarget.value),
              }),
              h('datalist', { id: 'wn-provider-list' }, models.providers.map(provider =>
                h('option', { key: provider.id, value: provider.id }, provider.name))),
              h('div', { className: 'wn-setting-hint' }, t('settings.summaryProviderHint')),
            ),
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-model', className: 'wn-field-label' }, t('settings.summaryModel')),
              h('input', {
                id: 'wn-model', className: 'wn-input', type: 'text',
                list: 'wn-model-list', value: value.summaryModel ?? '',
                maxLength: 240,
                placeholder: t('settings.modelPlaceholder'),
                disabled: disabled || summaryLocked,
                onChange: event => edit(value, { summaryModel: event.currentTarget.value }),
              }),
              h('datalist', { id: 'wn-model-list' }, summaryModels.map(model =>
                h('option', { key: model.id, value: model.id }, model.name))),
              h('div', { className: 'wn-setting-hint' }, t('settings.summaryModelHint')),
            ),
          ),
          h('div', { className: 'wn-models-row' },
            h('button', {
              type: 'button', className: 'wn-button',
              disabled: disabled || summaryLocked || models.status === 'loading',
              onClick: () => { void loadModelCatalog() },
            }, t('settings.summaryModelsLoad')),
            h('span', { className: 'wn-muted' },
              models.status === 'loading'
                ? t('settings.summaryModelsLoading')
                : models.status === 'failed'
                  ? t('settings.summaryModelsFailed')
                  : models.status === 'ready'
                    ? models.providers.length > 0
                      ? t('settings.summaryModelsReady', { count: models.providers.length })
                      : t('settings.summaryModelsNone')
                    : ''),
          ),
          h('div', { className: 'wn-grid' },
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-interval', className: 'wn-field-label' }, t('settings.summaryInterval')),
              h('input', {
                id: 'wn-interval', className: 'wn-input', type: 'number', min: 15, max: 3600, step: 1,
                value: numberText('summaryIntervalSeconds'), disabled: disabled || summaryLocked,
                onChange: event => changeNumber('summaryIntervalSeconds', event.currentTarget.value),
                onBlur: () => commitNumber('summaryIntervalSeconds'),
              }),
              h('div', { className: 'wn-setting-hint' }, t('settings.summaryIntervalHint')),
            ),
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-tokens', className: 'wn-field-label' }, t('settings.summaryMaxTokens')),
              h('input', {
                id: 'wn-tokens', className: 'wn-input', type: 'number', min: 32, max: 2048, step: 1,
                value: numberText('summaryMaxTokens'), disabled: disabled || summaryLocked,
                onChange: event => changeNumber('summaryMaxTokens', event.currentTarget.value),
                onBlur: () => commitNumber('summaryMaxTokens'),
              }),
              h('div', { className: 'wn-setting-hint' }, t('settings.summaryMaxTokensHint')),
            ),
            h('div', { className: 'wn-field' },
              h('label', { htmlFor: 'wn-timeout', className: 'wn-field-label' }, t('settings.summaryTimeout')),
              h('input', {
                id: 'wn-timeout', className: 'wn-input', type: 'number', min: 5, max: 120, step: 1,
                value: numberText('summaryTimeoutSeconds'), disabled: disabled || summaryLocked,
                onChange: event => changeNumber('summaryTimeoutSeconds', event.currentTarget.value),
                onBlur: () => commitNumber('summaryTimeoutSeconds'),
              }),
              h('div', { className: 'wn-setting-hint' }, t('settings.summaryTimeoutHint')),
            ),
          ),
          summaryLocked ? h('div', { className: 'wn-muted' }, t('settings.summaryDisabledFields')) : null,
          h('div', { className: 'wn-muted' }, t('settings.summaryNoReuse')),
        ),

        h('div', { className: 'wn-footer' },
          confirmReset
            ? h(React.Fragment, null,
              h('button', {
                type: 'button', className: 'wn-button',
                disabled: saving,
                onClick: () => { setConfirmReset(false) },
              }, t('settings.cancel')),
              h('button', {
                type: 'button', className: 'wn-button wn-button-primary',
                disabled,
                onClick: () => { void restoreDefaults() },
              }, t('settings.restoreConfirm')),
            )
            : h('button', {
              type: 'button', className: 'wn-button',
              disabled,
              onClick: () => { setConfirmReset(true) },
            }, t('settings.restore')),
          h('span', { className: 'wn-muted' }, writable ? t('settings.writableHint') : t('settings.notWritable')),
        ),
      )
    }

    let connection = null

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register('workNarrator', { zh, en }), 'work-narrator: labels')
      connection = ctx.get('connection') || null
      const settings = ctx.configForms.get(CONFIG_ID)
      const pendingInteractions = ctx.uiSession
        ? ctx.uiSession.pendingInteractions
        : {
            getSnapshot: () => new Map(),
            subscribe: () => () => {},
          }
      const sidebarRight = ctx.sidebarRight
      const sidebarRightTabs = ctx.sidebarRightTabs
      if (!sidebarRight || !sidebarRightTabs) return
      const t = ctx.locale.bind('workNarrator')

      ctx.effect(() => sidebarRightTabs.register({
        id: PACKAGE,
        kind: SIDEBAR_KIND,
        title: () => t('status.title'),
        guide: [{
          id: PACKAGE,
          order: 30,
          title: () => t('status.title'),
          description: () => t('sidebar.guideHint'),
          icon: WorkNarratorGlyph,
        }],
      }), 'work-narrator: sidebar tab type')

      ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: PACKAGE,
        locale: 'workNarrator',
        inject: () => ({
          hooks: { settings },
        }),
      }, WorkNarratorSidebarPanel))

      ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab.title',
        key: PACKAGE,
        locale: 'workNarrator',
      }, WorkNarratorTabTitle))

      ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
        name: 'conversation.composer.dock',
        id: 'work-narrator',
        order: 2,
        locale: 'workNarrator',
        inject: () => ({
          hooks: {
            settings,
            pendingInteractions,
          },
          openSidebar: () => { sidebarRight.openTab(SIDEBAR_KIND) },
          collapseSidebarPanel: () => {
            const current = sidebarRight.active()
            if (current && current.kind === SIDEBAR_KIND) sidebarRight.hide(current.id)
          },
        }),
      }, WorkNarratorDock))

      if (!settings) return

      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: PACKAGE,
        locale: 'workNarrator',
        inject: () => ({
          hooks: { settings },
          save: (ops, revision) => settings.mutate(ops, revision),
          reset: revision => settings.mutate(ALL_KEYS.map(key => ({ op: 'unset', path: [key] })), revision),
          loadModels: async (signal) => {
            const value = await rpcValue(connection, 'models', {}, signal)
            return Array.isArray(value?.providers) ? value.providers : []
          },
        }),
      }, SettingsPanel))
    }

    return {
      inject: [
        'slots', 'locale', 'configForms', 'connection', 'uiSession',
        'sidebarRightTabs', 'sidebarRight',
      ],
      apply,
    }
  },
})
