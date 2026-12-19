import type { Shrunk } from './compress'

const MIN_TRIM = 24_000
const HEAD_CHARS = 6_000
const MAP_CHARS = 9_000
const MIN_WIDTH = 60
const MAX_WIDTH = 120

type Entry = { line: string; n: number }

const isHeading = (e: Entry) => /^#{1,4} /.test(e.line)
const isItem = (e: Entry) => isHeading(e) || /^([-*] |\d+\. |\*\*)/.test(e.line)

function pick(rest: Entry[]): Entry[] {
  const items = rest.filter(isItem)
  const max = Math.floor(MAP_CHARS / (MIN_WIDTH + 7))
  if (items.length <= max) return items
  const headings = items.filter(isHeading).slice(0, max)
  const others = items.filter(e => !isHeading(e))
  const room = max - headings.length
  const every = others.length / Math.max(1, room)
  const sampled = Array.from({ length: Math.min(room, others.length) }, (_, i) => others[Math.floor(i * every)]!)
  return [...headings, ...sampled].sort((a, b) => a.n - b.n)
}

export function trimInstructions(text: string): Shrunk {
  const frame = /Contents of ([^\n]+?\.md)\b[^\n]*\n\n/.exec(text)
  if (text.length < MIN_TRIM || !frame) return { text, saved: 0 }
  const start = frame.index + frame[0].length
  const lines = text.slice(start).split('\n').map((line, i) => ({ line, n: i + 1 }))
  let cut = 0
  let used = 0
  while (cut < lines.length && used + lines[cut]!.line.length < HEAD_CHARS) used += lines[cut++]!.line.length + 1
  const entries = pick(lines.slice(cut))
  const width = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.floor(MAP_CHARS / Math.max(1, entries.length)) - 7))
  const note = `[Bożenka: lines ${cut + 1}-${lines.length} of this file are only mapped below, to save context. They are project rules and still apply. Before you change anything they may cover, Grep ${frame[1]} for the topic or Read the matching lines with offset/limit. Do not Read the whole file.]`
  const out = [text.slice(0, start) + lines.slice(0, cut).map(e => e.line).join('\n'), note, ...entries.map(e => `L${e.n}: ${e.line.slice(0, width)}`)].join('\n')
  return { text: out, saved: text.length - out.length }
}
