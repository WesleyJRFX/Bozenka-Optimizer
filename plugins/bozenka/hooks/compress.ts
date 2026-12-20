// Pure text shrinkers, after alexgreensh/token-optimizer's Bash/Search compression and
// nadimtuhin/claude-token-optimizer's guards. No `$` here, so the test can call them directly.

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g
const PROGRESS = /^\s*(\d{1,3}%|[#=>.\-\s]{10,}\]?)$/

export const plain = (raw: string) => raw.replace(ANSI, '').replace(/\r+(?=\n|$)/g, '').replace(/[^\n]*\r/g, '')

// Lines that must survive any cut: errors, failures, summaries, exit codes.
const KEY = /\b(error|errors|err!|fail(ed|ure|ing)?|fatal|panic|exception|traceback|warn(ing)?|denied|not found|cannot|can't|unable|undefined|segfault|assert|expected|exit (code|status)|\d+ (passed|failed|tests?|errors?|warnings?))\b|^\s*at .+:\d+|^\S+:\d+:\d+/i

export const MIN_COMPRESS = 6_000 // chars; below this nothing is touched
const HEAD = 30
const TAIL = 40
const KEY_CAP = 80

export type Shrunk = { text: string; saved: number }

/** Collapse runs of identical lines into one line plus a count. */
function dedupeRuns(lines: string[]): string[] {
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    let j = i
    while (j + 1 < lines.length && lines[j + 1] === lines[i]) j++
    const line = lines[i]!
    const n = j - i + 1
    out.push(n > 2 ? `${line}  [×${n}]` : line)
    if (n === 2) out.push(line)
    i = j + 1
  }
  return out
}

/** CLI / tool output: strip colour codes and progress bars, fold repeats, then head + key lines + tail. */
export function shrinkOutput(raw: string, archivePath: string | null): Shrunk {
  if (raw.length < MIN_COMPRESS) return { text: raw, saved: 0 }
  let lines = plain(raw).split('\n').filter(l => !PROGRESS.test(l) || KEY.test(l))
  lines = dedupeRuns(lines)
  let text = lines.join('\n')
  if (lines.length > HEAD + TAIL + 10) {
    const middle = lines.slice(HEAD, -TAIL)
    const keys = middle.filter(l => KEY.test(l)).slice(0, KEY_CAP)
    const dropped = middle.length - keys.length
    text = [
      ...lines.slice(0, HEAD),
      `… [bozenka: ${dropped} lines folded${keys.length ? `, ${keys.length} error/warning lines kept below` : ''}${archivePath ? `; full output: ${archivePath}` : ''}] …`,
      ...keys,
      ...(keys.length ? ['…'] : []),
      ...lines.slice(-TAIL),
    ].join('\n')
  }
  const saved = raw.length - text.length
  return saved > 500 ? { text, saved } : { text: raw, saved: 0 }
}

/** Grep-style `path:line:text` output: at most 3 hits per file for the first 20 files, plus counts. */
export function shrinkSearch(raw: string, archivePath: string | null): Shrunk {
  if (raw.length < MIN_COMPRESS) return { text: raw, saved: 0 }
  const byFile = new Map<string, string[]>()
  const loose: string[] = []
  for (const l of plain(raw).split('\n')) {
    const m = /^((?:[A-Za-z]:)?[^:\n]+):\d+[:-]/.exec(l)
    if (!m) { loose.push(l); continue }
    const file = m[1]!
    const hits = byFile.get(file) ?? []
    hits.push(l)
    byFile.set(file, hits)
  }
  if (byFile.size < 3) return shrinkOutput(raw, archivePath)
  const files = [...byFile.entries()]
  const out: string[] = []
  for (const [file, hits] of files.slice(0, 20)) {
    out.push(...hits.slice(0, 3))
    if (hits.length > 3) out.push(`${file}: … ${hits.length - 3} more`)
  }
  const restHits = files.slice(20).reduce((n, [, h]) => n + h.length, 0)
  if (files.length > 20) out.push(`… [bozenka: ${files.length - 20} more files, ${restHits} hits${archivePath ? `; full list: ${archivePath}` : ''}]`)
  const text = [...loose.filter(l => l.trim()).slice(0, 5), ...out].join('\n')
  const saved = raw.length - text.length
  return saved > 500 ? { text, saved } : { text: raw, saved: 0 }
}

// ---- nadimtuhin guards ----

const LOCKFILES = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|Pipfile\.lock|composer\.lock|Gemfile\.lock|go\.sum|uv\.lock)$/
const BINARY = /\.(zip|gz|tgz|bz2|xz|7z|rar|jar|war|class|o|a|so|dylib|dll|exe|bin|wasm|pyc|sqlite3?|db|mp4|mov|mp3|wav|woff2?|ttf|otf|ico|DS_Store)$/i
const VISUAL = /\.(png|jpe?g|gif|webp|bmp|pdf)$/i
const WHOLE_DISK_FIND = /(^|[;&|\n]\s*)find\s+["']?(\/|~\/?|\/[a-z]\/?|[a-z]:[\\/]*)["']?(\s|$)/i
const WHOLE_DISK_LIST = /\b(Get-ChildItem|gci|dir|ls)\b(?=[^|;\n]*\s-rec)[^|;\n]*\s["']?([a-z]:[\\/]*|~[\\/]?|\$HOME|\$env:USERPROFILE)["']?(\s|$)/i
const WHOLE_DISK_DIR = /(^|[;&|"'(\s])dir\s(?=[^|;&\n]*(?<=\s)\/{1,2}s\b)([^|;&\n]*\s)?["']?([a-z]:[\\/]*|[\\/]|~[\\/]?|%USERPROFILE%)(\*[^\\/\s"']*)?["']?(\s|$)/i
const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2(?=\s|$)/g
const IN_MODULES = /(^|[;&|({"'\n]\s*)(cat|less|more|head|tail|type|gc|Get-Content)\s+[^|;&\n]*node_modules[\\/]/i
const PS_HERE = /@(['"])\r?\n[\s\S]*?\n\1@/g
const QUOTED_TEXT = /(?<!(?:\s-c|\s\/{1,2}c|-Command)\s+)('[^']*'|"(?:\\.|[^"\\])*")/gi
const QUOTED = /'[^']*'|"(?:\\.|[^"\\])*"/g
const GENERATED = /(^|\/)(node_modules|\.git|dist|build|\.next|\.nuxt|out|coverage|\.venv|venv|__pycache__|\.turbo|\.cache|target\/(debug|release))\/|\.min\.(js|css)$|\.map$/
export const MAX_READ_BYTES = 256 * 1024
export const READ_CHARS = 100_000

/** Why a Read of this path should not happen, or null. `ignored` holds .claudeignore patterns. */
export function readBlock(path: string, size: number | null, hasRange: boolean, ignored: RegExp[]): string | null {
  const unix = path.replace(/\\/g, '/')
  if (LOCKFILES.test(unix)) return 'lock files are machine-written and huge; read package.json / the manifest instead, or Grep the lock file for one package'
  if (BINARY.test(path)) return 'binary file; Read would only return noise'
  if (GENERATED.test(unix) && !VISUAL.test(path)) return 'generated or vendored path (node_modules, dist, build, .git, minified, source map); read the source instead'
  if (ignored.some(r => r.test(unix))) return 'path matches .claudeignore'
  if (size !== null && size > MAX_READ_BYTES && !hasRange && !VISUAL.test(path)) return `file is ${Math.round(size / 1024)} KB; Grep for what you need, or Read with offset and limit`
  return null
}

function isProjectGrep(command: string): boolean {
  const args = /\bgrep\s+(-\w*[rR]\w*.*)$/.exec((command.split(/[|&]/)[0] ?? '').trimEnd())?.[1]
  if (!args || /--(exclude-dir|include)/.test(args)) return false
  const paths = args.split(/\s+/).filter(w => w && !/^(-|\d?>)/.test(w)).slice(1)
  return !paths.length || paths.some(w => /^(\.\/?|\*|~\/?|\/)$/.test(w))
}

export function shellCode(cmd: string): string {
  return cmd.replace(HEREDOC, '').replace(PS_HERE, '""').replace(QUOTED_TEXT, q => (/[\s;&|]/.test(q) ? '""' : q)).trim()
}

/** Why this shell command should not run as written, or null. */
export function bashBlock(cmd: string): string | null {
  const c = shellCode(cmd)
  if (WHOLE_DISK_FIND.test(c) || WHOLE_DISK_LIST.test(c) || WHOLE_DISK_DIR.test(c)) return 'a search over the whole disk or home folder floods context; give it the project folder'
  if (IN_MODULES.test(c)) return 'reading inside node_modules floods context; read the package docs or Grep for the symbol'
  const commands = c.replace(QUOTED, '""').split(/;|&&|\|\||\n/)
  if (commands.some(isProjectGrep)) return 'bare `grep -r` scans node_modules/.git; use the Grep tool (ripgrep, respects .gitignore) or add --exclude-dir'
  return null
}

/** .claudeignore lines -> regexes (gitignore-ish: `*`, `**`, trailing `/`). */
export function parseIgnore(text: string): RegExp[] {
  return text
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#') && !l.startsWith('!'))
    .map(p => {
      const dir = p.endsWith('/')
      const core = p.replace(/^\//, '').replace(/\/$/, '')
      const rx = core
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*/g, '\u0000')
        .replace(/\*/g, '[^/]*')
        .replace(/\?/g, '[^/]')
        .replace(/\u0000/g, '.*')
      return new RegExp(`(^|/)${rx}${dir ? '/' : '(/|$)'}`)
    })
}

/** chars -> tokens, the usual ~4 chars/token estimate for English and code. */
export const tok = (chars: number) => Math.round(chars / 4)
export const fmtTok = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`)
