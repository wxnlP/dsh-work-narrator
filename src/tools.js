/**
 * Conservative tool classification for the public work status.
 *
 * The projection only records categories and never stores tool arguments or
 * tool result content. Command heuristics inspect explicit, well-known command
 * names for local and SSH shells; everything ambiguous falls back to the
 * generic category instead of guessing what a tool did.
 */

/** Tool name groups with an unambiguous built-in meaning. */
const TOOL_CATEGORIES = new Map([
  // Files and local inspection.
  ['read', 'read'],
  ['read_image', 'read'],
  ['read_files', 'read'],
  ['inspect_local_file', 'read'],
  ['glob', 'read'],
  ['grep', 'read'],
  ['list_files', 'read'],
  // File mutations.
  ['write', 'edit'],
  ['edit', 'edit'],
  ['apply_patch', 'edit'],
  // Documentation and lookup tools.
  ['web_search', 'research'],
  ['web_fetch', 'research'],
  ['read_page', 'research'],
  ['x_search', 'research'],
  ['modlens_read_image', 'research'],
  ['skill', 'research'],
  ['cordis_inspect', 'research'],
  ['cordis_inspect_list', 'research'],
  ['cordis_inspect_query', 'research'],
  ['cordis_inspect_self', 'research'],
  // Planning/tracking helpers. They do not change project files.
  ['timeline_tree', 'plan'],
  ['timeline_tasks', 'plan'],
  ['timeline_pull', 'plan'],
  ['timeline_read', 'plan'],
  ['timeline_reply', 'plan'],
  ['todo_write', 'plan'],
  ['create_goal', 'plan'],
  ['update_goal', 'plan'],
])

/** Shell tools whose command text can be classified conservatively. */
const SHELL_TOOLS = new Set(['bash', 'pwsh', 'powershell', 'shell', 'terminal_exec', 'run_shell'])

/** SSH workspace shell tools. Other ssh_workspace_* tools stay in the generic SSH bucket. */
const SSH_SHELL_TOOLS = new Set(['ssh_workspace_exec', 'ssh_workspace_shell'])

const TEST_COMMAND = /(?:^|[\s;&|(])(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test|(?:npx|pnpm|yarn|bunx)?\s*(?:vitest|jest|mocha|pytest|phpunit|rspec)|python\s+-m\s+pytest|go\s+test|cargo\s+test|node\s+--test|deno\s+test|playwright\s+test|mvn\s+test|gradle\s+test)\b/i

const BUILD_COMMAND = /(?:^|[\s;&|(])(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?build|(?:npx|pnpm|yarn|bunx)?\s*(?:tsc|vite\s+build|webpack|esbuild|rollup)|make|cargo\s+build|go\s+build|docker\s+build|mvn\s+package|gradle\s+build)\b/i

const READ_COMMAND = /(?:^|[\s;&|(])(?:cat|less|more|head|tail|sed\s+-n|grep|rg|ripgrep|find|fd|ls|tree|stat|file|wc|pwd|git\s+(?:status|log|diff|show|branch)|ssh\s+[^ ]+\s+ls)\b/i

const EDIT_COMMAND = /(?:^|[\s;&|(])(?:sed\s+-i|perl\s+-pi|apply_patch|git\s+apply|mkdir|touch|mv|cp|rm|tee)\b/i

function normalizeName(name) {
  return typeof name === 'string' ? name.trim().toLowerCase() : ''
}

function parseArguments(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return undefined
  try {
    const parsed = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function commandOf(args) {
  if (args === undefined) return undefined
  for (const key of ['command', 'cmd', 'commandLine']) {
    const value = args[key]
    if (typeof value === 'string' && value.trim() !== '') return value
  }
  return undefined
}

function shellCategory(command) {
  if (typeof command !== 'string' || command.trim() === '') return undefined
  if (TEST_COMMAND.test(command)) return 'test'
  if (BUILD_COMMAND.test(command)) return 'build'
  if (EDIT_COMMAND.test(command)) return 'edit'
  if (READ_COMMAND.test(command)) return 'read'
  return undefined
}

/**
 * Classify one tool call from its name and raw JSON arguments.
 * @param {string} name Tool name recorded on `tool/call`.
 * @param {string | undefined} argumentsJson Raw arguments string, if present.
 * @returns {{ category: string, phase: string }} Category and the phase after a successful return.
 */
export function classifyTool(name, argumentsJson) {
  const lowered = normalizeName(name)
  const known = TOOL_CATEGORIES.get(lowered)
  if (known !== undefined) return { category: known, phase: phaseForCategory(known) }

  const args = parseArguments(argumentsJson)
  if (SHELL_TOOLS.has(lowered)) {
    const category = shellCategory(commandOf(args))
    return category === undefined
      ? { category: 'generic', phase: 'analyzing' }
      : { category, phase: phaseForCategory(category) }
  }

  if (SSH_SHELL_TOOLS.has(lowered)) {
    const category = shellCategory(commandOf(args))
    return category === undefined
      ? { category: 'ssh', phase: 'analyzing' }
      : { category, phase: phaseForCategory(category) }
  }

  if (lowered.startsWith('ssh_workspace_')) return { category: 'ssh', phase: 'analyzing' }
  if (/(?:^|[_-])tests?(?:$|[_-])/.test(lowered)) return { category: 'test', phase: 'testing' }
  if (/(?:^|[_-])build(?:ing|er)?(?:$|[_-])/.test(lowered)) return { category: 'build', phase: 'building' }
  return { category: 'generic', phase: 'analyzing' }
}

/**
 * The public phase after a tool category returns successfully.
 * @param {string} category Category from {@link classifyTool}.
 * @returns {string} Phase id.
 */
export function phaseForCategory(category) {
  switch (category) {
    case 'read': return 'investigating'
    case 'research': return 'researching'
    case 'edit': return 'editing'
    case 'test': return 'testing'
    case 'build': return 'building'
    case 'plan': return 'analyzing'
    default: return 'analyzing'
  }
}

/**
 * Category of a completed tool call, falling back to the stored category.
 * @param {string | undefined} category Previously classified category.
 * @returns {string} A known category.
 */
export function categoryOr(category, fallback = 'generic') {
  return typeof category === 'string' && category !== '' ? category : fallback
}
