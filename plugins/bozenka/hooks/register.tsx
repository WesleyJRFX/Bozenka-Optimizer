import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Activity, Limit, PonytailLevel, Pose, Stats, Usage } from '../types'
import { READ_CHARS, bashBlock, fmtTok, parseIgnore, readBlock, shrinkOutput, shrinkSearch, tok } from './compress'
import { TONE, mascot, ring, toneFor } from './look'
import { INSTRUCTION_BUDGET, INSTRUCTION_FILES, MAP_MIN_BYTES, MAP_MIN_LINES, addedComments, addedLines, isCode, isPureCheck, isSleepPoll, isTemp, outline, placeholderIn, slopIn, testFilter } from './guards'
import { trimInstructions } from './instructions'
import { levelNote, sections } from './prompt'
import { RARELY_USED, groupTools, isPinnedByUser, trimSkills } from './start'

type Dollar = EngineInterface

const ZERO: Stats = { savedChars: 0, compressed: 0, readsDeduped: 0, blocked: 0, loops: 0, nudges: 0, slop: 0, mapped: 0 }
const NO_USAGE: Usage = { contextPct: null, cacheExpiresAt: null, isCacheKnown: false, cacheTtlMs: 300_000, limits: [] }
const IDLE: Activity = { pose: 'idle', label: 'Wszystko gra.', until: 0 }
const stats = atom({ plugin: 'bozenka', key: 'stats' } as const, ZERO)
const usage = atom({ plugin: 'bozenka', key: 'usage' } as const, NO_USAGE)
const lifetimeChars = atom({ plugin: 'bozenka', key: 'lifetimeChars' } as const, 0)
const activity = atom({ plugin: 'bozenka', key: 'activity' } as const, IDLE)
const ponytail = atom({ plugin: 'bozenka', key: 'ponytail' } as const, 'full' as PonytailLevel)
const LEVELS: PonytailLevel[] = ['off', 'lite', 'full', 'ultra']
const compactAt = atom({ plugin: 'bozenka', key: 'compactAt' } as const, null as number | null)



const MISS: Record<string, string> = {
  ttl_expired_5m: 'minęło 5 min przerwy',
  ttl_expired_1h: 'minęła godzina przerwy',
  system_prompt_changed: 'zmienił się prompt systemowy',
  tools_changed: 'zmieniły się narzędzia',
  model_changed: 'zmiana modelu',
  effort_changed: 'zmiana effort',
  fast_mode_changed: 'przełączenie fast mode',
  thinking_mode_changed: 'zmiana trybu myślenia',
  messages_rewritten: 'przepisana historia rozmowy',
  likely_server_side: 'po stronie serwera',
}

const PAUSE_FILE = '/tmp/bozenka-pause'
const TOOL_POSE_MS = 2500
const BIG_WRITE = 2_000
const REPEAT_WITHIN = 20
const BIG_CONTEXT = 200_000
const HUGE_CONTEXT = 400_000

type Live = { busy: boolean; warnedFor: number; lastMiss: string; bigStep: number }

const COMPACT = `Bożenka compaction rules: PRESERVE verbatim every decision made, file paths touched, commands that worked, open errors and their exact text, and the user's latest instructions. DROP raw tool output, file contents (they can be re-read) and superseded attempts.`

// Tools whose text results are safe to fold. Read/Edit/Write stay whole: code must not be cut.
const FOLD = /^(Bash|BashOutput|PowerShell|Grep|Glob|mcp__.+)$/
const WORK_POSES: Pose[] = ['thinking', 'reading', 'browsing', 'knitting']

/**
 * Lean-output nudge (token-optimizer): the note attached to the next prompt as context fills,
 * or null for none. `percent` is the context window fill after the last turn, 0-100.
 */
export function nudgeFor(percent: number): string | null {
  const pct = Math.round(percent)
  if (pct >= 90) return `Bożenka: context ${pct}% full. Finish the current step, then tell the user to run /compact or start a new conversation before more work.`
  if (pct >= 75) return `Bożenka: context ${pct}% full. Answer tersely, read only line ranges, skip re-reads and repeated checks, and suggest /compact at the next natural break.`
  if (pct >= 50) return `Bożenka: context ${pct}% full. Keep replies and tool output lean: ranged reads, filtered output, nothing restated from above.`
  return null
}

/** What Bożenka does while a tool runs, and what the band says about it. */
function poseForTool(tool: string): [Pose, string] {
  if (tool === 'Read') return ['reading', 'Czyta plik…']
  if (tool === 'Grep' || tool === 'Glob') return ['reading', 'Szuka w plikach…']
  if (/playwright|Claude_Browser|claude-in-chrome|^WebFetch$|^WebSearch$/.test(tool)) return ['browsing', 'Przegląda internet…']
  if (tool === 'Bash' || tool === 'BashOutput' || tool === 'PowerShell') return ['knitting', 'Dzierga komendę…']
  if (tool === 'Edit' || tool === 'Write' || tool === 'NotebookEdit') return ['knitting', 'Poprawia kod…']
  if (tool === 'Agent' || tool === 'Task') return ['thinking', 'Woła pomocnika…']
  return ['thinking', 'Myśli…']
}

/** 0-100 health of the session: context fill, fail loops and a cold cache cost points. Not drawn; it moves Bożenka's mood. */
function quality(u: Usage, s: Stats, now: number): number {
  const ctx = u.contextPct ?? 0
  const cold = u.cacheExpiresAt !== null && u.cacheExpiresAt < now && ctx > 20
  return Math.max(0, Math.min(100, Math.round(100 - Math.max(0, ctx - 30) * 0.7 - s.loops * 6 - (cold ? 4 : 0))))
}

function bump($: Dollar, patch: Partial<Stats>) {
  return update($, stats, s => {
    const n = { ...s }
    for (const k of Object.keys(patch) as (keyof Stats)[]) n[k] = (n[k] ?? 0) + (patch[k] ?? 0)
    return n
  })
}

/** A short pose (`ms` > 0) wins over tool poses until it ends; a tool pose (`ms` 0) yields to a live short one. */
async function paused($: Dollar): Promise<boolean> {
  try {
    await $.fs.stat(PAUSE_FILE)
    return true
  } catch {
    return false
  }
}

async function isInRepo($: Dollar, path: string): Promise<boolean> {
  const parts = path.split(/[\\/]/)
  while (parts.length > 1) {
    parts.pop()
    const found = await $.fs.stat(`${parts.join('/')}/.git`).then(() => true, () => false)
    if (found) return true
  }
  return false
}

function cellText(notebook: string): string {
  const { cells } = JSON.parse(notebook) as { cells: { source: string | string[] }[] }
  return cells.map(c => [c.source].flat().join('')).join('\n')
}

async function pose($: Dollar, p: Pose, label: string, ms = 0) {
  const now = await $.clock.now()
  const cur = await read($, activity)
  if (!ms && cur.until > now) return
  const until = ms ? now + ms : 0
  await update($, activity, () => ({ pose: p, label, until }))
  // when it ends, write once more so the band redraws and she goes back to work or rest
  if (ms) $.clock.after(ms + 50, () => void update($, activity, a => (a.until === until ? { pose: 'thinking' as Pose, label: 'Myśli…', until: 0 } : a)))
}

async function refreshUsage($: Dollar, withWindow = false): Promise<{ causes: string[]; tokens: number }> {
  try {
    const u = await $.session.usage(withWindow ? { breakdown: 'summary' } : undefined)
    const b = u.context.breakdown
    if (b) await update($, compactAt, () => (b.isAutoCompactEnabled ? b.rawMaxTokens : null))
    const pct = u.context.percent ?? (u.context.tokens ? (100 * u.context.tokens) / u.context.window : null)
    const pc = u.promptCache
    await update($, usage, () => ({
      contextPct: pct === null ? null : Math.round(pct),
      cacheExpiresAt: pc?.isWarm && pc.expiresAt ? pc.expiresAt : null,
      isCacheKnown: pc !== undefined,
      cacheTtlMs: pc?.ttl === '1h' ? 3_600_000 : 300_000,
      limits: u.rateLimits.map(r => ({ kind: r.kind, pct: r.percentUsed, resetsAt: r.resetsAt ? Date.parse(r.resetsAt) : null })),
    }))
    return { causes: [...(pc?.lastMissCauses ?? [])], tokens: u.context.tokens ?? 0 }
  } catch {
    return { causes: [], tokens: 0 }
  }
}

async function cacheTick($: Dollar, live: Live) {
  await refreshUsage($)
  const u = await read($, usage)
  const now = await $.clock.now()
  const left = u.cacheExpiresAt === null ? 0 : u.cacheExpiresAt - now
  if (!live.busy && u.cacheExpiresAt !== null && left > 0 && left <= 90_000 && live.warnedFor !== u.cacheExpiresAt) {
    live.warnedFor = u.cacheExpiresAt
    $.ui.toast('Bożenka: cache wygasa za ~1 min. Napisz teraz, inaczej następna wiadomość przeczyta całą rozmowę od nowa.', { timeoutMs: 8000 })
  }
}

async function instructionWatch($: Dollar) {
  const cwd = await $.session.cwd()
  const root = (await $.session.info()).configRoot
  const paths = [...INSTRUCTION_FILES.map(f => `${cwd}/${f}`), ...(root ? [`${root}/CLAUDE.md`] : [])]
  let total = 0
  const big: string[] = []
  for (const path of paths) {
    try {
      const st = await $.fs.stat(path)
      if (st.kind !== 'file') continue
      total += st.size
      if (st.size > 4_000) big.push(`${path.split('/').pop()} ~${fmtTok(tok(st.size))}`)
    } catch {}
  }
  if (total > INSTRUCTION_BUDGET) {
    await pose($, 'worried', `Pliki instrukcji ważą ~${fmtTok(tok(total))} tok w każdym zapytaniu`, 8000)
    $.ui.toast(`Bożenka: CLAUDE.md/AGENTS.md ładują ~${fmtTok(tok(total))} tok przy każdym zapytaniu (${big.join(', ')}). Przenieś szczegóły do docs/ czytanych na żądanie.`, { timeoutMs: 10000 })
  }
}

/** Switch ponytail from the band; it lasts across sessions and reaches the model with the next prompt. */
async function setLevel($: Dollar, level: PonytailLevel) {
  await update($, ponytail, () => level)
  await $.store.set('ponytailLevel', level)
}

async function cycleCompactAt($: Dollar) {
  const current = await read($, compactAt)
  const args = current === 300_000 ? 'auto' : '300k'
  await pose($, 'sweeping', `Ustawia kompaktowanie: ${args}`, 3000)
  try {
    await $.command.run({ command: 'autocompact', args })
  } catch (err) {
    $.ui.toast(`Bożenka: nie udało się ustawić progu (${err instanceof Error ? err.message : String(err)}). Wpisz /autocompact ${args}.`, { timeoutMs: 8000 })
    return
  }
  await refreshUsage($, true)
  $.ui.toast(`Bożenka: rozmowa będzie kompaktowana, gdy zbliży się do ${compactText(await read($, compactAt))} tok (ustawienie tego modelu).`, { timeoutMs: 6000 })
}

const compactText = (at: number | null) => (at === null ? 'off' : `${Math.round(at / 1000)}k`)

/** Short names for the rate-limit windows the band shows. */
function limitName(kind: string): string {
  if (kind === 'five_hour') return '5h'
  if (kind === 'seven_day') return 'tydzień'
  const m = /^seven_day_(\w+)$/.exec(kind)
  if (m) return `tydz. ${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)}`
  if (kind === 'spend_limit') return 'budżet'
  return kind
}

/** "2d 4h" / "3h" / "12m" until a reset. */
function untilText(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000))
  if (m >= 1440) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`
  if (m >= 60) return `${Math.floor(m / 60)}h`
  return `${m}m`
}

export const register: Register = on => {
  // ---- session-local memory (resets on reload; the atoms survive) ----
  let ignored: RegExp[] = []
  const seen = new Map<string, { print: string; chars: number }>()
  const refused = new Map<string, number>()
  let failCmd = ''
  let failStreak = 0
  let lastNudged = -1
  let ticker: { cancel(): void } | null = null
  const bashCmd = new Map<string, string>()
  const mapped = new Set<string>()
  const skills = new Set<string>()
  const trimmed = new Set<string>()
  let isPlacing = false
  let sleeps = 0
  let toolSeq = 0
  let archiveDir = '/tmp'
  const live: Live = { busy: false, warnedFor: 0, lastMiss: '', bigStep: 0 }
  let codeInPrompt = true
  let sentLevel: PonytailLevel | null = null

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    try {
      ignored = parseIgnore(await $.fs.read(`${await $.session.cwd()}/.claudeignore`))
    } catch {
      ignored = []
    }
    archiveDir = `${/^[A-Za-z]:/.exec(await $.session.cwd())?.[0] ?? ''}/tmp`
    const life = Number((await $.store.get('lifetimeChars')) ?? 0)
    await update($, lifetimeChars, () => life)
    const stored = (await $.store.get('ponytailLevel')) as PonytailLevel | undefined
    if (stored && LEVELS.includes(stored)) await update($, ponytail, () => stored)
    await refreshUsage($, true)
    ticker?.cancel()
    ticker = $.clock.every(30_000, () => void cacheTick($, live))
    await instructionWatch($)
    return r
  })

  // ---- caveman + ponytail + plugin rules, every request ----
  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    if (await paused($)) return r
    const level = sentLevel ?? (await read($, ponytail))
    sentLevel = level
    codeInPrompt = level !== 'off'
    return { sections: [...r.sections, ...sections(level)] }
  })

  // ---- guards, read dedupe, fail-loop detection, and the pose while a tool runs ----
  on('tool.call', async ($, e, next) => {
    if (await paused($)) return next(e)
    const agent = e.agentId ?? ''
    const [p, label] = poseForTool(e.tool)
    const seq = ++toolSeq
    const refuseOnce = (key: string) => {
      const at = refused.get(key)
      refused.delete(key)
      if (at !== undefined && seq - at <= REPEAT_WITHIN) return false
      refused.set(key, seq)
      return true
    }
    await pose($, p, label)
    const done = async <R,>(r: R) => {
      $.clock.after(TOOL_POSE_MS, () => {
        if (seq === toolSeq) void update($, activity, a => (a.until === 0 && a.pose === p && a.label === label ? { pose: 'thinking' as Pose, label: 'Myśli…', until: 0 } : a))
      })
      return r
    }

    if (e.tool === 'Read') {
      const path = e.file_path
      const hasRange = e.offset !== undefined || e.limit !== undefined || e.allow_large === true
      let print: string | null = null
      let size: number | null = null
      try {
        const st = await $.fs.stat(path)
        size = st.size
        print = `${st.mtimeMs}|${st.size}`
      } catch {}
      const why = readBlock(path, size, hasRange, ignored)
      if (why) {
        await bump($, { blocked: 1, savedChars: Math.min(size ?? 0, READ_CHARS) })
        await pose($, 'angry', 'Nie pozwoliła czytać śmieci', 4000)
        return { deny: `Bożenka: not read, ${why}.` }
      }
      const key = `${path}|${e.offset ?? ''}|${e.limit ?? ''}|${e.pages ?? ''}|${agent}`
      const earlier = seen.get(key)
      if (earlier && earlier.print === print && refuseOnce(key)) {
        await bump($, { readsDeduped: 1, savedChars: earlier.chars })
        await pose($, 'sweeping', `Ten plik już był: −${fmtTok(tok(earlier.chars))} tok`, 3000)
        return { deny: 'Bożenka: file unchanged since you read it earlier in this conversation; that content is still current, use it. If it was compacted away, repeat this exact Read once.' }
      }
      if (!hasRange && size && size >= MAP_MIN_BYTES && isCode(path) && !mapped.has(`${path}|${agent}`)) {
        try {
          const o = outline(await $.fs.read(path))
          if (o.lines >= MAP_MIN_LINES && o.map) {
            mapped.add(`${path}|${agent}`)
            await bump($, { mapped: 1, savedChars: Math.max(0, Math.min(size, READ_CHARS) - o.map.length) })
            await pose($, 'sweeping', `Mapa zamiast ${o.lines} linii`, 3000)
            return { deny: `Bożenka: ${path} has ${o.lines} lines. Outline below; Read only the range you need with offset/limit. Repeat this exact whole-file Read once if you truly need all of it.\n${o.map}` }
          }
        } catch {}
      }
      const r = await next(e)
      if (print && !r.deny && !r.isError) seen.set(key, { print, chars: r.text?.length ?? 0 })
      return done(r)
    }

    if (e.tool === 'Edit' || e.tool === 'Write' || e.tool === 'NotebookEdit') {
      const path = 'file_path' in e ? e.file_path : e.notebook_path
      for (const k of [...seen.keys()]) if (k.startsWith(`${path}|`)) seen.delete(k)
      for (const k of [...mapped]) if (k.startsWith(`${path}|`)) mapped.delete(k)
      if (isTemp(path) && !(await isInRepo($, path))) return done(await next(e))
      let before: string | null = null
      let after = ''
      let checked = path
      if (e.tool === 'Edit') {
        before = e.old_string
        after = e.new_string
      } else if (e.tool === 'Write') {
        try { before = await $.fs.read(path) } catch { before = null }
        after = e.content
      } else {
        try { before = cellText(await $.fs.read(path)) } catch { before = null }
        after = e.edit_mode === 'delete' || e.cell_type === 'markdown' ? '' : e.new_source
        checked = 'cell.py'
      }
      const added = addedLines(before, after)
      const ph = placeholderIn(checked, added)
      if (ph) {
        await bump($, { blocked: 1 })
        await pose($, 'angry', 'Placeholder zamiast kodu — odrzucone', 5000)
        return { deny: `Bożenka: placeholder instead of real code ("${ph}"). Write the complete change, or tell the user in the reply what is missing.` }
      }
      const comments = addedComments(checked, added)
      const isLate = e.tool === 'Write' && e.content.length > BIG_WRITE
      if (comments.length && !isLate) {
        await bump($, { blocked: 1 })
        await pose($, 'angry', 'Komentarz w kodzie — odrzucone', 5000)
        return { deny: `Bożenka: the user forbids adding comments to code. Remove these added comment lines and send the edit again; explain in your reply instead:\n${comments.slice(0, 10).map(c => `- ${c}`).join('\n')}` }
      }
      const r = await next(e)
      if (r.deny !== undefined || r.isError || !isCode(checked)) return done(r)
      const found = slopIn(checked, added)
      const issues = found.length + comments.length
      if (!issues) return done(r)
      await bump($, { slop: issues })
      await pose($, 'angry', `Slop w kodzie: ${issues}`, 5000)
      const notes: string[] = []
      if (comments.length) notes.push(`Bożenka: ${path} was written, but the user forbids adding comments to code. Remove these lines with small edits; do not resend the file:\n${comments.slice(0, 40).map(c => `- ${c.slice(0, 120)}`).join('\n')}${comments.length > 40 ? `\n… ${comments.length - 40} more` : ''}`)
      if (found.length) notes.push(`Bożenka slop check on ${path}. Fix the cause in a follow-up edit:\n${found.map(f => `- \`${f.line}\`: ${f.issue} → ${f.fix}`).join('\n')}`)
      return { ...r, context: [...(r.context ?? []), ...notes] }
    }

    if (e.tool === 'Agent' && e.subagent_type === 'Explore' && !e.model) {
      return done(await next({ ...e, model: 'haiku' }))
    }

    if (e.tool === 'Skill') {
      const key = `${e.skill}|${e.args ?? ''}|${agent}`
      if (skills.has(key) && refuseOnce(`skill:${key}`)) {
        await bump($, { readsDeduped: 1 })
        return { deny: `Bożenka: skill ${e.skill} is already loaded above in this conversation; follow that copy. Call it again once only if it was compacted away.` }
      }
      const r = await next(e)
      if (!r.deny && !r.isError) skills.add(key)
      return done(r)
    }

    if (e.tool === 'Bash' || e.tool === 'PowerShell') {
      const why = bashBlock(e.command)
      if (why) {
        await bump($, { blocked: 1 })
        await pose($, 'angry', 'Zablokowała marnotrawną komendę', 4000)
        return { deny: `Bożenka: not run, ${why}.` }
      }
      if (e.tool_use_id) bashCmd.set(e.tool_use_id, e.command)
      const poll = isSleepPoll(e.command)
      if (poll) sleeps++
      const r = await next(e)
      if (poll && sleeps === 3 && r.deny === undefined) {
        await pose($, 'worried', 'Pętla sleep — szkoda tokenów', 4000)
        return done({ ...r, context: [...(r.context ?? []), 'Bożenka: third sleep/poll this turn. Each poll re-reads the whole conversation. Use one waiting command (gh run watch, gh pr checks --watch, a --wait flag) or run it in the background and wait for its notification.'] })
      }
      if (r.isError) {
        failStreak = e.command === failCmd ? failStreak + 1 : 1
        failCmd = e.command
        if (failStreak >= 3) {
          failStreak = 0
          await bump($, { loops: 1 })
          await pose($, 'angry', 'Ta sama komenda padła 3× — czas zmienić podejście', 6000)
          return { ...r, context: [...(r.context ?? []), 'Bożenka: this exact command failed 3 times in a row. Stop re-running it: read the error, change the approach, or ask the user.'] }
        }
      } else if (e.command === failCmd) {
        failStreak = 0
      }
      return done(r)
    }

    return done(await next(e))
  })

  // ---- fold long tool results before they are stored and sent ----
  on('session.append', async ($, e, next) => {
    if (e.door === 'tool-result' && (await paused($))) return next(e)
    if (e.door !== 'tool-result' || e.origin.kind !== 'tool' || !FOLD.test(e.origin.tool)) return next(e)
    const tool = e.origin.tool
    let filtered = false
    let saved = 0
    let n = 0
    const content = []
    for (const block of e.message.content) {
      if (block.type !== 'tool_result') { content.push(block); continue }
      type Part = { type: string; text?: string }
      const parts: Part[] = typeof block.content === 'string' ? [{ type: 'text', text: block.content }] : ((block.content ?? []) as Part[])
      const out: Part[] = []
      const cmd = tool === 'Bash' || tool === 'PowerShell' ? bashCmd.get(String(block.tool_use_id)) : undefined
      const check = cmd !== undefined && isPureCheck(cmd)
      if (cmd !== undefined) bashCmd.delete(String(block.tool_use_id))
      for (const p of parts) {
        if (p.type !== 'text' || p.text === undefined || p.text.length < (check ? 1_500 : 6_000)) { out.push(p); continue }
        const archive = `${archiveDir}/bozenka-${e.uuid}-${n}.txt`
        let path: string | null = archive
        try { await $.fs.write(archive, p.text) } catch { path = null }
        const s = check ? testFilter(p.text, !!block.is_error, path) : tool === 'Grep' ? shrinkSearch(p.text, path) : shrinkOutput(p.text, path)
        if (check && s.saved) filtered = true
        saved += s.saved
        if (s.saved) n++
        out.push({ ...p, text: s.text })
      }
      content.push(typeof block.content === 'string' ? { ...block, content: out.map(p => p.text ?? '').join('') } : ({ ...block, content: out } as typeof block))
    }
    if (!saved) return next(e)
    await bump($, { compressed: n, savedChars: saved })
    await pose($, 'sweeping', filtered ? `Test przefiltrowany: −${fmtTok(tok(saved))}` : `Sprząta tokeny: −${fmtTok(tok(saved))}`, 3500)
    return next({ ...e, message: { ...e.message, content } })
  })

  // ---- token-optimizer: context-aware lean nudge ----
  on('prompt.submit', async ($, e, next) => {
    if (await paused($)) return next(e)
    await pose($, 'thinking', 'Myśli…')
    live.busy = true
    sleeps = 0
    const notes: string[] = []
    const level = await read($, ponytail)
    if (sentLevel !== null && level !== sentLevel && !e.command) {
      notes.push(levelNote(level, codeInPrompt))
      sentLevel = level
    }
    const pct = (await read($, usage)).contextPct
    const nudge = pct === null ? null : nudgeFor(pct)
    if (pct !== null && nudge && !e.command && Math.floor(pct / 10) !== lastNudged) {
      lastNudged = Math.floor(pct / 10)
      await bump($, { nudges: 1 })
      notes.push(nudge)
    }
    return notes.length ? next({ ...e, context: [...(e.context ?? []), ...notes] }) : next(e)
  })

  on('prompt.attachment', { type: 'nested_memory' }, async ($, e, next) => {
    if (await paused($)) return next(e)
    const s = trimInstructions(e.text)
    if (!s.saved) return next(e)
    const key = `${e.agentId ?? ''}|${s.text.slice(0, 300)}`
    if (!trimmed.has(key)) {
      trimmed.add(key)
      await bump($, { compressed: 1, savedChars: s.saved })
      await pose($, 'sweeping', `Skróciła CLAUDE.md: −${fmtTok(tok(s.saved))} tok`, 3500)
    }
    return next({ ...e, text: s.text })
  })

  on('tool.offer', { tool: RARELY_USED }, async ($, e, next) => {
    if (e.for === 'list' && !isPlacing) {
      isPlacing = true
      await refreshUsage($, true)
      isPlacing = false
    }
    return next(e)
  })

  on('tool.describe', { tool: RARELY_USED }, async ($, e, next) => {
    const r = await next(e)
    if (r.isDeferred !== undefined) return r
    const names = (await $.tool.list()).map(t => t.name)
    const stays = isPinnedByUser(e.tool, e.mcpServer?.type) || !names.includes('ToolSearch') || (e.tool === 'PowerShell' && !names.includes('Bash')) || (await paused($))
    return stays ? r : { ...r, isDeferred: true }
  })

  on('prompt.attachment', { type: 'skill_listing' }, async ($, e, next) => {
    if (!e.agentId || (await paused($))) return next(e)
    const s = trimSkills(e.text)
    await bump($, { savedChars: s.saved })
    return next({ ...e, text: s.text })
  })

  on('prompt.attachment', { type: 'deferred_tools_delta' }, async ($, e, next) => {
    if (e.text.includes('ready to use:') || (await paused($))) return next(e)
    const s = groupTools(e.text)
    await bump($, { savedChars: s.saved })
    return next({ ...e, text: s.text })
  })

  on('session.compact', async ($, e, next) => {
    seen.clear()
    refused.clear()
    mapped.clear()
    skills.clear()
    trimmed.clear()
    lastNudged = -1
    live.bigStep = 0
    await pose($, 'sweeping', 'Kompaktuje rozmowę…', 5000)
    return next({ ...e, instructions: e.instructions ? `${e.instructions}\n\n${COMPACT}` : COMPACT })
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId) return r
    live.busy = false
    const { causes, tokens } = await refreshUsage($, true)
    const step = Math.floor(tokens / 100_000)
    if (tokens >= BIG_CONTEXT && step > live.bigStep) {
      live.bigStep = step
      const compact = tokens >= HUGE_CONTEXT ? ' W tym samym zrób /compact albo ustaw próg 300k przyciskiem „kompakt”.' : ''
      $.ui.toast(`Bożenka: rozmowa ma ~${fmtTok(tokens)} tok i każdy krok czyta ją od nowa. Nowy temat zacznij w nowej rozmowie.${compact}`, { timeoutMs: 10000 })
    }
    const miss = causes.filter(c => c !== 'unknown').join(',')
    if (miss && miss !== live.lastMiss) {
      live.lastMiss = miss
      $.ui.toast(`Bożenka: cache chybiony (${causes.map(c => MISS[c] ?? c).join(', ')}), ta tura przeczytała rozmowę od nowa.`, { timeoutMs: 6000 })
    }
    const s = await read($, stats)
    const base = Number((await $.store.get('lifetimeBase')) ?? 0)
    const sid = String((await $.store.get('lifetimeSession')) ?? '')
    const me = (await $.session.info()).transcriptPath
    // lifetime = sum of earlier sessions + this one; a new session folds the previous total into the base
    const before = sid === me ? base : Number((await $.store.get('lifetimeChars')) ?? 0)
    if (sid !== me) {
      await $.store.set('lifetimeBase', before)
      await $.store.set('lifetimeSession', me)
    }
    await $.store.set('lifetimeChars', before + s.savedChars)
    await update($, lifetimeChars, () => before + s.savedChars)
    await update($, activity, () => IDLE) // clear any live short pose so "Gotowe!" always shows
    await pose($, 'happy', 'Gotowe!', 5000)
    return r
  })

  // ---- the band above the prompt: one compact line ----
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const s = await read($, stats)
    const u = await read($, usage)
    const life = await read($, lifetimeChars)
    const a = await read($, activity)
    const level = await read($, ponytail)
    const compactLabel = `kompakt ${compactText(await read($, compactAt))}`
    const now = await $.clock.now()
    const limits: Limit[] = (u.limits ?? []).filter(l => typeof l.pct === 'number') // older stored state had none

    // what she is doing right now
    let p: Pose
    let label: string
    if (a.until > now) [p, label] = [a.pose, a.label]
    else if (e.props.isWorking) [p, label] = WORK_POSES.includes(a.pose) ? [a.pose, a.label] : ['thinking', 'Myśli…']
    else if ((u.contextPct ?? 0) >= 75) [p, label] = ['worried', 'Kontekst się zapełnia — czas na /compact']
    else if (quality(u, s, now) < 60) [p, label] = ['worried', 'Sesja traci jakość — rozważ /compact albo nową rozmowę']
    else [p, label] = ['idle', 'Wszystko gra.']

    const cacheMin = u.cacheExpiresAt === null ? null : Math.max(0, Math.round((u.cacheExpiresAt - now) / 60_000))
    const cacheText = !u.isCacheKnown ? '–' : cacheMin === null ? 'zimny' : `${cacheMin}m`
    const cachePct = u.cacheExpiresAt === null ? null : Math.max(0, Math.min(100, (100 * (u.cacheExpiresAt - now)) / u.cacheTtlMs))
    const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v)}%`)
    const saved = `−${fmtTok(tok(s.savedChars))} tok`
    const reset = (l: Limit) => (l.resetsAt && l.kind !== 'five_hour' ? ` ${untilText(l.resetsAt - now).split(' ')[0]}` : '')

    if (e.surface === 'terminal') {
      const { Box, Button, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="row" columnGap={2}>
          <Text bold>Bożenka</Text>
          <Text>ctx {pct(u.contextPct)}</Text>
          <Text>cache {cacheText}</Text>
          {limits.map(l => <Text key={l.kind}>{limitName(l.kind)} {pct(l.pct)}{reset(l)}</Text>)}
          <Text color="green">{saved}</Text>
          {LEVELS.map(l => <Button key={`pt-${l}`} plain label={l} onPress={() => setLevel($, l)}><Text bold={l === level} dimColor={l !== level}>{l}</Text></Button>)}
          <Button key="compact-at" plain label={compactLabel} onPress={() => cycleCompactAt($)}><Text dimColor>{compactLabel}</Text></Button>
        </Box>
      )
    }

    const { Box, Button, Svg, Text } = $.ui.resolve(e)
    // one row always: in a narrow window the dim names truncate first, then the row clips at its edge
    const metric = (key: string, svg: string, value: string, name: string) => (
      <Box key={key} flexDirection="row" alignItems="center" columnGap={1} flexShrink={1} minWidth={0}>
        <Box flexShrink={0}>
          <Svg source={svg} alt={`${value} ${name}`} width={14} height={14} />
        </Box>
        <Text bold wrap="clip">{value}</Text>
        <Text dimColor wrap="truncate-end">{name}</Text>
      </Box>
    )

    return (
      <Box flexDirection="column">
        <Box flexDirection="row" alignItems="center" columnGap={2}>
          <Box flexShrink={0}>
            <Svg source={mascot(p)} alt={`Bożenka: ${label}`} width={48} height={36} />
          </Box>
          <Box flexDirection="row" flexWrap="nowrap" overflow="hidden" alignItems="center" columnGap={2} flexShrink={1} minWidth={0}>
            {metric('ctx', ring(u.contextPct, toneFor(u.contextPct)), pct(u.contextPct), 'kontekst')}
            {metric('cache', ring(cachePct, cachePct === null ? TONE.cold : cachePct < 20 ? TONE.caution : TONE.good), cacheText, 'cache')}
            {limits.map(l => metric(`lim-${l.kind}`, ring(l.pct, toneFor(l.pct, 60, 85)), `${pct(l.pct)}${reset(l)}`, limitName(l.kind)))}
            <Box key="saved" flexShrink={0}>
              <Text bold color={TONE.good} wrap="clip">{saved}</Text>
            </Box>
            <Box key="levels" flexDirection="row" alignItems="center" columnGap={1} flexShrink={0}>
              {LEVELS.map(l => (
                <Button key={`pt-${l}`} plain label={`ponytail ${l}`} onPress={() => setLevel($, l)}>
                  <Text bold={l === level} color={l === level ? TONE.good : undefined} dimColor={l !== level} wrap="clip">{l}</Text>
                </Button>
              ))}
            </Box>
            <Box key="compact" flexShrink={0}>
              <Button key="compact-at" plain label={compactLabel} onPress={() => cycleCompactAt($)}>
                <Text dimColor wrap="clip">{compactLabel}</Text>
              </Button>
            </Box>
          </Box>
        </Box>
      </Box>
    )
  })
}
