import type { Shrunk } from './compress'

const LISTING_MIN = 5_000
const DESCRIPTION_CHARS = 120
const PART_MIN = 30
const GROUP_MIN = 3

const LISTED = /^- (.+?): (.*)$/
const LIMIT = /\b(?:\w+n['’]t|not|cannot|never|must|only|unless|except|avoid|skip|requires?|nie|nigdy|tylko|wyłącznie)\b/i
const SENTENCE_END = /(?<=[.!?])(?<!\b(?:e\.g|i\.e|etc|vs|St|np|m\.in|\d+)\.) /i
const TOOL_LINE = /^(mcp__.+?__)(\S+)$/
const HINTS: Record<string, string> = {
  mcp__Claude_Browser__preview_start: 'Use this, not Bash, to start a dev server or to open a page for the user.',
  mcp__terminal__read_terminal: 'Shows what the user ran or sees in the Terminal panel.',
}

export const RARELY_USED = /^(Artifact\w*|ListAgents|MarkChapter|PowerShell|ReportFindings|ScheduleWakeup|SearchPlugins|SendFeedback|SuggestPluginInstall|SuggestSkills|Workflow|mcp__(?!ccd_turn__).+)$/

export function isPinnedByUser(tool: string, serverType: string | undefined): boolean {
  return tool.startsWith('mcp__') && !tool.startsWith('mcp__claude-artifacts__') && serverType !== 'sdk' && serverType !== 'claudeai-proxy'
}

function cutAt(text: string, max: number): string {
  if (text.length <= max * 1.2) return text
  const space = text.lastIndexOf(' ', max)
  return `${text.slice(0, space > max / 2 ? space : max).replace(/[\uD800-\uDBFF]$/, '')}…`
}

function shorten(name: string, body: string): string {
  if (body.length <= DESCRIPTION_CHARS * 1.2) return `- ${name}: ${body}`
  let room = DESCRIPTION_CHARS
  const kept = body.split(SENTENCE_END).map(sentence => {
    const left = room
    room -= sentence.length
    if (LIMIT.test(sentence)) return sentence
    return left < PART_MIN ? '…' : cutAt(sentence, left)
  })
  const out = kept.join(' ').replace(/(?: ?…)+/g, '…')
  return `- ${name}: ${out}${/^".*"$/.test(body) && !out.endsWith('"') ? '"' : ''}`
}

export function trimSkills(text: string): Shrunk {
  if (text.length < LISTING_MIN) return { text, saved: 0 }
  const out = text.split('\n\n').map(block => {
    const lines = block.split('\n')
    const starts = lines.flatMap((line, i) => (line.startsWith('- ') ? [i] : []))
    if (!starts.length) return block
    const items = starts.map((at, i) => {
      const item = lines.slice(at, starts[i + 1] ?? at + 1)
      const [, name, body] = LISTED.exec(item.join(' ')) ?? []
      return name && body ? shorten(name, body) : item.join('\n')
    })
    return [...lines.slice(0, starts[0]), ...items, ...lines.slice(starts.at(-1)! + 1)].join('\n')
  }).join('\n\n')
  return { text: out, saved: text.length - out.length }
}

export function groupTools(text: string): Shrunk {
  let note = '(MCP tools are grouped by prefix: "mcp__x__: a b" lists mcp__x__a and mcp__x__b.)\n'
  const hinted = text.split('\n\n').map(section => (section.includes('no longer available') ? section : section.split('\n').map(line => (HINTS[line] ? `${line}: ${HINTS[line]}` : line)).join('\n'))).join('\n\n')
  const grouped = hinted.split('\n\n').map(section => {
    const lines = section.split('\n')
    const groups = new Map<string, string[]>()
    for (const line of lines) {
      const m = TOOL_LINE.exec(line)
      if (m) groups.set(m[1]!, [...(groups.get(m[1]!) ?? []), m[2]!])
    }
    const done = new Set<string>()
    return lines.flatMap(line => {
      const prefix = TOOL_LINE.exec(line)?.[1] ?? ''
      const names = groups.get(prefix) ?? []
      if (names.length < GROUP_MIN) return [line]
      if (done.has(prefix)) return []
      done.add(prefix)
      const group = `${note}${prefix}: ${names.join(' ')}`
      note = ''
      return [group]
    }).join('\n')
  }).join('\n\n')
  const out = grouped.length < hinted.length ? grouped : hinted
  return { text: out, saved: text.length - out.length }
}
