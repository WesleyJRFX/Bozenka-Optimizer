import { plain, shellCode } from './compress'

const ext = (path: string) => {
  const name = path.split(/[\\/]/).pop() ?? ''
  if (/^(Dockerfile|Makefile|Gemfile|Rakefile|Procfile)$/.test(name)) return name.toLowerCase()
  const i = name.lastIndexOf('.')
  return i < 0 ? '' : name.slice(i + 1).toLowerCase()
}

const SLASH = new Set(['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'mts', 'cts', 'c', 'h', 'cc', 'cpp', 'hpp', 'cxx', 'java', 'kt', 'kts', 'go', 'rs', 'swift', 'cs', 'php', 'scala', 'dart', 'css', 'scss', 'less', 'vue', 'svelte', 'astro', 'groovy', 'gradle', 'zig', 'm', 'mm', 'proto', 'jsonc'])
const HASH = new Set(['py', 'pyi', 'rb', 'sh', 'bash', 'zsh', 'fish', 'yaml', 'yml', 'toml', 'r', 'pl', 'pm', 'ps1', 'dockerfile', 'makefile', 'gemfile', 'rakefile', 'procfile', 'cfg', 'conf', 'ini', 'tf', 'hcl', 'nix', 'ex', 'exs', 'jl', 'cmake', 'ipynb'])
const DASH = new Set(['sql', 'lua', 'hs', 'elm', 'ada'])
const MARKUP = new Set(['html', 'htm', 'xml', 'svg', 'vue', 'svelte', 'astro', 'jsx', 'tsx', 'md', 'mdx'])
const CODE = new Set([...SLASH, ...HASH, ...DASH, 'html', 'htm', 'xml'])

export const isCode = (path: string) => CODE.has(ext(path))
export const isTemp = (path: string) => /[\\/](te?mp|scratchpad)[\\/]/i.test(path)

const DIRECTIVE = /eslint-|@ts-(expect-error|ignore|nocheck|check)|prettier-ignore|biome-ignore|noqa|type:\s*ignore|pyright:|mypy:|pylint:|nolint|go:(build|generate|embed)|\+build|istanbul|c8 |#region|#endregion|@flow|@jsx|<reference|^#!|-\*-\s*coding|frozen_string_literal|SPDX-License|@license|swiftlint:|rubocop:|clang-format|NOLINT|@vite-ignore|webpackChunkName|@preserve/

const evenQuotes = (s: string) => (s.match(/"/g)?.length ?? 0) % 2 === 0 && (s.match(/'/g)?.length ?? 0) % 2 === 0 && (s.match(/`/g)?.length ?? 0) % 2 === 0

function isComment(line: string, x: string): boolean {
  const t = line.trim()
  if (!t || DIRECTIVE.test(t)) return false
  if (MARKUP.has(x) && /<!--/.test(t) && !/^<!--\s*(prettier|eslint)/.test(t)) return true
  if (SLASH.has(x)) {
    if (/^(\/\/|\/\*|\*\/|\{\s*\/\*)/.test(t)) return true
    if (/^\*(\s|$)/.test(t)) return true
    const i = t.search(/\s\/\/\s|\s\/\*.*\*\/\s*$/)
    if (i > 0 && evenQuotes(t.slice(0, i)) && !/:$/.test(t.slice(0, i).trimEnd())) return true
  }
  if (HASH.has(x)) {
    if (/^#(?!!)/.test(t) && !/^#\s*(include|define|if|ifdef|ifndef|endif|pragma|import)\b/.test(t)) return true
    if (x === 'py' || x === 'pyi' || x === 'ipynb') if (/^("""|''')/.test(t)) return true
    const i = t.search(/\s#\s/)
    if (i > 0 && evenQuotes(t.slice(0, i))) return true
  }
  if (DASH.has(x)) {
    if (/^--(?!-)/.test(t)) return true
    const i = t.search(/\s--\s/)
    if (i > 0 && evenQuotes(t.slice(0, i))) return true
  }
  return false
}

export function addedLines(before: string | null, after: string): string[] {
  const pool = new Map<string, number>()
  for (const l of (before ?? '').split('\n')) pool.set(l.trim(), (pool.get(l.trim()) ?? 0) + 1)
  const out: string[] = []
  for (const l of after.split('\n')) {
    const k = l.trim()
    const n = pool.get(k) ?? 0
    if (n > 0) pool.set(k, n - 1)
    else out.push(l)
  }
  return out
}

export function addedComments(path: string, added: string[]): string[] {
  const x = ext(path)
  if (!CODE.has(x)) return []
  let inText = false
  const hits = added.filter(l => {
    if (!PY.has(x)) return isComment(l, x)
    const isOdd = (l.match(/"""|'''/g)?.length ?? 0) % 2 === 1
    if (inText) {
      if (isOdd) inText = false
      return false
    }
    if (isOdd && !/^\s*("""|''')/.test(l)) {
      inText = true
      return false
    }
    return isComment(l, x)
  })
  return hits.map(l => l.trim())
}

const PLACEHOLDER = /(\.\.\.|…)\s*(the\s+)?(rest|existing|remaining|other|previous|same)\b[^\n]{0,40}\b(code|implementation|logic|methods?|functions?|unchanged|here|as before)|\bin a real (implementation|app|application|project|system|world)\b|\bfor (production|a real app),? (you|we) (would|should|might)\b|\b(TODO|FIXME)\b:?\s*(implement|add|fill|handle|finish)|throw new Error\(\s*['"`]not implemented|raise NotImplementedError\(\s*\)|unimplemented!\(\)|todo!\(\)|\bplaceholder (implementation|logic)\b|\bsimplified (version|implementation)\b/i

export function placeholderIn(path: string, added: string[]): string | null {
  if (!isCode(path)) return null
  const hit = added.find(l => PLACEHOLDER.test(l))
  return hit ? hit.trim().slice(0, 140) : null
}

type Rule = { test: RegExp; issue: string; fix: string; only?: Set<string> }
const JS = new Set(['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'mts', 'cts', 'vue', 'svelte', 'astro'])
const APP_JS = new Set([...JS].filter(x => x !== 'mjs' && x !== 'cjs'))
const TS = new Set(['ts', 'tsx', 'mts', 'cts', 'vue', 'svelte', 'astro'])
const PY = new Set(['py', 'pyi'])

const RULES: Rule[] = [
  { test: /catch\s*(\([^)]*\))?\s*\{\s*\}/, issue: 'empty catch swallows the error', fix: 'handle it, rethrow, or let it propagate; catch only where a failure is real (I/O, parsing, network)' },
  { test: /catch\s*(\([^)]*\))?\s*\{[^}]*return\s*(\{\s*)?(success|ok)\s*:\s*true/, issue: 'catch reports success after a failure', fix: 'return or throw the failure' },
  { test: /^\s*except(\s+\w+(\s+as\s+\w+)?)?\s*:\s*(pass|\.\.\.)\s*$/, issue: 'bare except: pass hides failures', fix: 'catch the specific exception and handle it, or let it raise', only: PY },
  { test: /^\s*except\s*:/, issue: 'bare except catches everything, KeyboardInterrupt included', fix: 'name the exception type', only: PY },
  { test: /\bas\s+unknown\s+as\b/, issue: 'double type assertion bypasses the type checker', fix: 'validate or narrow the value so the types line up', only: TS },
  { test: /(:\s*any\b|\bas\s+any\b|<any>|any\[\])/, issue: '`any` turns off type checking', fix: 'use the real type, `unknown` plus a narrowing check, or a generic', only: TS },
  { test: /@ts-(ignore|nocheck)|eslint-disable(?!-next-line\s+\S)|#\s*type:\s*ignore\s*$|#\s*noqa\s*$/, issue: 'blanket suppression', fix: 'fix the underlying error; if a suppression is unavoidable, scope it to one rule on one line' },
  { test: /\bconsole\.(log|debug)\(|\bdebugger\b/, issue: 'debug output left in', fix: 'remove it or use the project logger', only: APP_JS },
  { test: /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2705}\u{274C}]/u, issue: 'emoji in code or log text', fix: 'use plain words' },
  { test: /class\s+\w*(Manager|Helper|Util|Utils|Factory|Wrapper)\b/, issue: 'generic Manager/Helper/Factory name, a common over-abstraction', fix: 'name it for what it does; inline it if it has one caller' },
  { test: /\bnew Promise\(\s*(async|\(?\s*resolve\s*\)?\s*=>\s*\{?\s*resolve\()/, issue: 'needless Promise wrapper', fix: 'return the value or the existing promise directly', only: JS },
  { test: /\.then\([^)]*\)\s*\.catch\(\s*\(?\s*\w*\s*\)?\s*=>\s*(\{\s*\}|null|undefined)\s*\)/, issue: 'promise error swallowed', fix: 'handle or propagate the rejection', only: JS },
  { test: /\bif\s*\(\s*\w+\s*(===?|!==?)\s*(true|false)\s*\)/, issue: 'comparison to a boolean literal', fix: 'use the boolean directly', only: JS },
  { test: /\bString\(\s*['"`]|\bNumber\(\s*\d/, issue: 'redundant cast of a value that already has that type', fix: 'drop the cast', only: JS },
  { test: /\blist\(\s*\[|\bstr\(\s*['"]/, issue: 'redundant cast of a value that already has that type', fix: 'drop the cast', only: PY },
]

export type Finding = { line: string; issue: string; fix: string }

export function slopIn(path: string, added: string[]): Finding[] {
  const x = ext(path)
  if (!CODE.has(x)) return []
  const out: Finding[] = []
  for (const l of added) {
    for (const r of RULES) {
      if (r.only && !r.only.has(x)) continue
      if (r.test.test(l)) out.push({ line: l.trim().slice(0, 120), issue: r.issue, fix: r.fix })
    }
  }
  return out.slice(0, 8)
}

const OUTLINE = /^\s*(export\s+)?(default\s+)?(declare\s+)?(abstract\s+)?(async\s+)?(local\s+)?(function\*?\s+\w|add(Event|Command)Handler\(|class\s+\w|interface\s+\w|type\s+\w+\s*[=<]|enum\s+\w|const\s+\w+\s*[:=]\s*(async\s*)?(\(|function|\w+\s*=>)|def\s+\w|fn\s+\w|pub(\(\w+\))?\s+(fn|struct|enum|trait|mod|const|type)\b|impl\b|trait\s+\w|struct\s+\w|mod\s+\w|func\s+|module\s+\w|(public|private|protected|internal|static|override)\s+[\w<>\[\], ]+\s+\w+\s*\(|@(app|router)\.\w+|describe\(|it\(|test\()/

export function outline(text: string): { lines: number; map: string } {
  const all = text.split('\n')
  const hits: string[] = []
  all.forEach((l, i) => {
    if (OUTLINE.test(l)) hits.push(`L${i + 1}: ${l.trim().slice(0, 110)}`)
  })
  const rest = hits.length > MAP_LINES ? [`… ${hits.length - MAP_LINES} more definitions below; Grep the file for a name`] : []
  return { lines: all.length, map: [...hits.slice(0, MAP_LINES), ...rest].join('\n') }
}

const MAP_LINES = 150
export const MAP_MIN_LINES = 600
export const MAP_MIN_BYTES = 60_000

const CHECK = /\b(npm|pnpm|yarn|bun)\s+(run\s+)?(test|build|lint|typecheck|type-check|check|tsc|verify|ci)\b|\b(npx\s+)?(jest|vitest|mocha|ava|playwright\s+test|pytest|py\.test|tox|nox|tsc|eslint|biome|oxlint|ruff|mypy|pyright|flake8|rspec|phpunit|ctest|xcodebuild|swiftlint)\b|\bcargo\s+(test|build|check|clippy|nextest)\b|\bgo\s+(test|build|vet)\b|\bswift\s+(build|test)\b|\b(\.\/)?gradlew?\s+\S*(test|build|check)|\bmvn\s+\S*(test|verify|package)|\bmake(\s+\w+)?\b|\bdotnet\s+(test|build)\b|\bdeno\s+(test|check|lint)\b|\bpython3?\s+-m\s+(pytest|unittest|mypy)\b|\bnode\s+--test\b/

export const isCheck = (cmd: string) => CHECK.test(cmd)

const QUOTED = /'[^']*'|"(?:\\.|[^"\\])*"/g
const PIPE_FILTER = /^(tail|head|grep|egrep|rg|tee|sort|uniq|wc|cut|Select-Object|Select-String|Out-String)\b/i

export function isPureCheck(cmd: string): boolean {
  const segments = cmd.replace(QUOTED, '""').split(/;|&&|\|\||\n/).map(s => s.trim()).filter(Boolean)
  let sawCheck = false
  for (const segment of segments) {
    if (/^cd\s/.test(segment)) continue
    const [first = '', ...rest] = segment.split('|').map(s => s.trim())
    if (!isCheck(first) || !rest.every(s => PIPE_FILTER.test(s))) return false
    sawCheck = true
  }
  return sawCheck
}

const SUMMARY = /(\b\d+\s+(passed|failed|failing|passing|skipped|pending|errors?|warnings?|tests?|suites?|examples?|failures?)\b|^\s*(Tests?|Test Suites|Snapshots|Time|Duration)\s*:|test result:|^ok\s+\S|^FAIL\b|^---\s*FAIL|^Ran \d+ tests?|^(OK|FAILED)\b|BUILD (SUCCEEDED|FAILED)|\*\* (BUILD|TEST) (SUCCEEDED|FAILED)|Found \d+ errors?|\d+ problems?\s*\(|^error: could not compile|Compiled successfully|Finished\s+`?\w+)/i
const FAILKEY = /(\bFAIL(ED)?\b|✗|✕|×|●|\berror\b|\bError\b|panicked|assert|Expected|Received|expected|Traceback|Exception|^\s+at\s|^\s*-->\s|:\d+:\d+|^E\s{2,}|^>\s|warning:)/

export function testFilter(raw: string, failed: boolean, archivePath: string | null): { text: string; saved: number } {
  const lines = plain(raw).split('\n').filter(l => l.trim())
  if (lines.length < 25) return { text: raw, saved: 0 }
  const summary = lines.filter(l => SUMMARY.test(l)).slice(-8)
  const keep = new Set<number>()
  if (failed || lines.some(l => FAILKEY.test(l) && /\b(FAIL|error|Error|panicked|Traceback)\b/.test(l))) {
    lines.forEach((l, i) => {
      if (FAILKEY.test(l)) for (let j = Math.max(0, i - 1); j <= Math.min(lines.length - 1, i + 3); j++) keep.add(j)
    })
  }
  const body = [...keep].sort((a, b) => a - b).slice(0, 160).map(i => lines[i] ?? '')
  const tail = summary.length ? summary : lines.slice(-3)
  const note = `[Bożenka: ${lines.length} lines filtered to failures + summary${archivePath ? `; full output: ${archivePath}` : ''}]`
  const text = (body.length ? [...body, '…', ...tail, note] : [...tail.slice(-2), note]).join('\n')
  const saved = raw.length - text.length
  return saved > 300 ? { text, saved } : { text: raw, saved: 0 }
}

const SLEEP = /(?:^|[;&|\n]\s*)(?:Start-Sleep|sleep)\s+(-\w+\s+)?(\d+(?:\.\d+)?)([mh]?)/gi
const LOOPED_SLEEP = /\b(for|foreach|while|until)\b[\s\S]*(\bdo\b|\{)[\s\S]*\bsleep\b/i
const MIN_POLL_SECONDS = 10

export function isSleepPoll(cmd: string): boolean {
  const code = shellCode(cmd)
  if (LOOPED_SLEEP.test(code)) return false
  return [...code.matchAll(SLEEP)].some(([, flag = '', n, unit = '']) => !/^-m/i.test(flag) && Number(n) * ({ m: 60, h: 3600 }[unit.toLowerCase()] ?? 1) >= MIN_POLL_SECONDS)
}

export const INSTRUCTION_FILES = ['CLAUDE.md', 'AGENTS.md', '.claude/CLAUDE.md', 'CLAUDE.local.md']
export const INSTRUCTION_BUDGET = 12_000
