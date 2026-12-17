// SVG pieces for the band: Bożenka (pixel babcia in a polka-dot headscarf), animated per pose
// with SMIL (<animate>/<animateTransform>), which the desktop's Svg element plays; and the metric rings.

import type { Pose } from '../types'

const PIX: Record<string, string> = {
  R: '#c8423b', // chustka
  W: '#fbeee6', // groszki, szkła
  S: '#f2c7a5', // twarz
  K: '#2b2b2b', // okulary
  P: '#e98b8b', // rumieńce
  M: '#9c3b35', // usta
  G: '#3f7d4e', // sukienka
  Y: '#e7c65a', // fartuszek
}
const PX = 4
const OX = 12 // character offset inside the 88 × 64 canvas
const OY = 8

// 16 × 14, one char per pixel: the parts no pose changes.
const BODY = [
  '.....RRRRRR.....',
  '...RRRWRRRWRR...',
  '..RRWRRRRRRRWR..',
  '..RRRSSSSSSRRR..',
  '..RRSSSSSSSSRR..',
  '..RSSSSSSSSSSR..',
  '..RSSSSSSSSSSR..',
  '..RSSSSSSSSSSR..',
  '...SSSSSSSSSS...',
  '....SSSSSSSS....',
  '....RRRSSRRR....',
  '...GGGRRRRGGG...',
  '..GGGYYYYYYGGG..',
  '..GGGYYYYYYGGG..',
]
const GLASSES = ['....KKK..KKK....', '....KWKKKKWK....', '.....KK..KK.....']
const MOUTH: Record<'neutral' | 'happy' | 'flat' | 'frown' | 'open', string[]> = {
  neutral: ['.......MM.......', '................'],
  happy: ['......MMMM......', '.......MM.......'],
  flat: ['......KKKK......', '................'],
  frown: ['.......KK.......', '......K..K......'],
  open: ['.......MM.......', '.......MM.......'],
}

function grid(rows: string[], top: number): string {
  let out = ''
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c !== '.') out += `<rect x="${OX + x * PX}" y="${OY + (top + y) * PX}" width="${PX}" height="${PX}" fill="${PIX[c]}"/>`
    }),
  )
  return out
}
const at = (col: number, row: number) => [OX + col * PX, OY + row * PX] as const

const loop = (attr: string, values: string, dur: number, extra = '') =>
  `<animate attributeName="${attr}" values="${values}" dur="${dur}s" repeatCount="indefinite"${extra}/>`
const move = (values: string, dur: number, type = 'translate', extra = '') =>
  `<animateTransform attributeName="transform" type="${type}" values="${values}" dur="${dur}s" repeatCount="indefinite" additive="sum"${extra}/>`

/** Lenses go dark for a blink. */
function blink(every: number): string {
  const [x1, y] = at(5, 6)
  const [x2] = at(10, 6)
  const v = `values="0;0;1;0" keyTimes="0;0.92;0.95;1"`
  return `<g opacity="0"><animate attributeName="opacity" ${v} dur="${every}s" repeatCount="indefinite"/><rect x="${x1}" y="${y}" width="4" height="4" fill="${PIX.K}"/><rect x="${x2}" y="${y}" width="4" height="4" fill="${PIX.K}"/></g>`
}

function cheeks(pulse: boolean): string {
  const [x1, y] = at(4, 7)
  const [x2] = at(11, 7)
  const a = pulse ? loop('fill', `${PIX.P};#e0443b;${PIX.P}`, 0.8) : ''
  return `<rect x="${x1}" y="${y}" width="4" height="4" fill="${PIX.P}">${a}</rect><rect x="${x2}" y="${y}" width="4" height="4" fill="${PIX.P}">${a}</rect>`
}

// ---- props, one per pose ----

const dots = () =>
  [0, 1, 2]
    .map(i => `<circle cx="${66 + i * 7}" cy="${10 - i * 3}" r="2.4" fill="#8a8579" opacity="0">${loop('opacity', '0;1;1;0', 1.5, ` begin="${i * 0.3}s"`)}</circle>`)
    .join('')

const book = () =>
  `<g><rect x="26" y="50" width="36" height="13" rx="1" fill="#4a6fa5"/><rect x="43" y="50" width="2" height="13" fill="#2f4c78"/>` +
  `<rect x="29" y="53" width="11" height="1.5" fill="#dfe8f5"/><rect x="29" y="57" width="9" height="1.5" fill="#dfe8f5"/><rect x="48" y="53" width="11" height="1.5" fill="#dfe8f5"/><rect x="48" y="57" width="8" height="1.5" fill="#dfe8f5"/></g>`

const knitting = () =>
  `<g>${move('-12 44 56;12 44 56;-12 44 56', 0.6, 'rotate')}<line x1="26" y1="62" x2="46" y2="46" stroke="#b08850" stroke-width="2.4" stroke-linecap="round"/></g>` +
  `<g>${move('12 44 56;-12 44 56;12 44 56', 0.6, 'rotate')}<line x1="62" y1="62" x2="42" y2="46" stroke="#b08850" stroke-width="2.4" stroke-linecap="round"/></g>` +
  `<path d="M44 52 Q60 62 76 56" fill="none" stroke="#d96b9b" stroke-width="1.4"/>` +
  `<circle cx="79" cy="56" r="6" fill="#d96b9b">${move('0 79 56;360 79 56', 1.2, 'rotate')}</circle><path d="M74 54 Q79 50 84 56 M74 58 Q79 54 84 60" stroke="#b44f7d" stroke-width="1" fill="none"/>`

const broom = () =>
  `<g>${move('-18 78 18;14 78 18;-18 78 18', 0.7, 'rotate')}<line x1="78" y1="18" x2="68" y2="54" stroke="#8a5a2b" stroke-width="2.6" stroke-linecap="round"/>` +
  `<path d="M62 52 L74 56 L71 64 L57 60 Z" fill="#e3b04b"/></g>` +
  [0, 1, 2]
    .map(i => `<circle cx="${30 + i * 8}" cy="61" r="2" fill="#bfb6a3" opacity="0">${loop('opacity', '0;0.9;0', 0.9, ` begin="${i * 0.25}s"`)}${move(`0 0;${-6 - i * 2} -6`, 0.9, 'translate', ` begin="${i * 0.25}s"`)}</circle>`)
    .join('')

const sweat = () =>
  `<path d="M64 14 Q67 19 64 21 Q61 19 64 14 Z" fill="#7cc4f0" opacity="0.9">${move('0 0;0 10', 1.1)}${loop('opacity', '0.9;0.9;0', 1.1)}</path>`

const steam = () =>
  [0, 1]
    .map(i => `<circle cx="${30 + i * 26}" cy="8" r="4" fill="#c9c4b8" opacity="0">${loop('opacity', '0;0.9;0', 1, ` begin="${i * 0.5}s"`)}${move('0 0;0 -8', 1, 'translate', ` begin="${i * 0.5}s"`)}</circle>`)
    .join('')

const hearts = () =>
  [0, 1]
    .map(i => {
      const x = 70 + i * 8
      return `<path d="M${x} 30 c-3 -3 -6 0 -3 3 l3 3 l3 -3 c3 -3 0 -6 -3 -3 Z" fill="#e05a7a" opacity="0">${loop('opacity', '0;1;0', 1.6, ` begin="${i * 0.8}s"`)}${move('0 0;0 -22', 1.6, 'translate', ` begin="${i * 0.8}s"`)}</path>`
    })
    .join('')

// ---- poses ----

type Spec = { mouth: keyof typeof MOUTH; eyes: string; bob: number; prop: () => string; angry?: boolean; blinkEvery?: number }

const POSES: Record<Pose, Spec> = {
  idle: { mouth: 'neutral', eyes: '', bob: 3, prop: () => '', blinkEvery: 4 },
  thinking: { mouth: 'neutral', eyes: move('0 0;0 -3;0 -3;0 0', 2.4), bob: 2.2, prop: dots, blinkEvery: 5 },
  reading: { mouth: 'neutral', eyes: move('-3 1;3 1;-3 1', 1.4), bob: 3, prop: book },
  browsing: { mouth: 'open', eyes: move('-3 0;3 0;3 2;-3 2;-3 0', 2), bob: 3, prop: book },
  knitting: { mouth: 'neutral', eyes: move('0 2;0 2', 1), bob: 0.6, prop: knitting, blinkEvery: 3 },
  sweeping: { mouth: 'happy', eyes: '', bob: 0.7, prop: broom },
  worried: { mouth: 'flat', eyes: move('-1 0;1 0;-1 0', 0.4), bob: 1.6, prop: sweat, blinkEvery: 2 },
  angry: { mouth: 'frown', eyes: '', bob: 0.3, prop: steam, angry: true },
  happy: { mouth: 'happy', eyes: '', bob: 0.9, prop: hearts, blinkEvery: 3 },
}

/** The whole animated mascot for a pose; `animate: false` gives the still frame. */
export function mascot(pose: Pose): string {
  const p = POSES[pose]
  const bob = move('0 0;0 1.5;0 0', p.bob)
  const eyes = `<g>${p.eyes}${grid(GLASSES, 5)}</g>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="66" viewBox="0 0 88 66" shape-rendering="crispEdges" role="img" aria-label="Bożenka">` +
    `<g>${bob}${grid(BODY, 0)}${cheeks(!!p.angry)}${eyes}${p.blinkEvery ? blink(p.blinkEvery) : ''}${grid(MOUTH[p.mouth], 8)}</g>` +
    `<g shape-rendering="geometricPrecision">${p.prop()}</g></svg>`
  )
}

// ---- metrics ----

const DARK = '<style>@media (prefers-color-scheme: dark){.t{stroke:#4b4a46}}</style>'

/** A progress ring, 0-100; null draws a dashed empty ring. */
export function ring(pct: number | null, color: string): string {
  const c = 2 * Math.PI * 7
  const p = Math.max(0, Math.min(100, pct ?? 0))
  const track = pct === null ? `stroke="${color}" stroke-dasharray="2.2 2.2"` : 'class="t" stroke="#d9d6cd"'
  const arc = p > 0 ? `<circle cx="10" cy="10" r="7" fill="none" stroke-width="3.2" stroke="${color}" stroke-linecap="round" stroke-dasharray="${((c * p) / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 10 10)"/>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">${DARK}<circle cx="10" cy="10" r="7" fill="none" stroke-width="3.2" ${track}/>${arc}</svg>`
}

/** A rounded square badge with a letter, like a grade. */
export function badge(letter: string, color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><rect x="1" y="1" width="18" height="18" rx="5" fill="${color}"/><text x="10" y="14.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#fff">${letter}</text></svg>`
}

export function check(color: string, isOk: boolean): string {
  const mark = isOk ? '<path d="M5 8.2l2 2 4-4.2"' : '<path d="M8 4.5v4.2M8 11v.3"'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="none" stroke="${color}" stroke-width="1.4"/>${mark} fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
}

export const TONE = { good: '#2f9e55', caution: '#c98a1b', bad: '#c8423b', cold: '#7d8ca3' }
export const toneFor = (pct: number | null, warnAt = 50, badAt = 75) =>
  pct === null ? TONE.cold : pct >= badAt ? TONE.bad : pct >= warnAt ? TONE.caution : TONE.good
