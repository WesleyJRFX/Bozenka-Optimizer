import { expect, mock, test } from 'claude-code/testing'

import { bashBlock, parseIgnore, plain, readBlock, shrinkOutput, shrinkSearch } from './compress'
import { mascot } from './look'
import { sections } from './prompt'
import { nudgeFor } from './register'

test('long build output keeps head, tail and every error line', async () => {
  const lines = Array.from({ length: 400 }, (_, i) => `compiling module_${i}.rs ... ok`)
  lines[200] = 'error[E0308]: mismatched types at src/main.rs:12:5'
  const s = shrinkOutput(lines.join('\n'), '/tmp/x.txt')
  expect(s.saved > 5_000).toBe(true)
  expect(s.text.includes('error[E0308]')).toBe(true)
  expect(s.text.includes('module_0.rs')).toBe(true)
  expect(s.text.includes('module_399.rs')).toBe(true)
  expect(s.text.includes('/tmp/x.txt')).toBe(true)
})

test('short output is never touched', async () => {
  expect(shrinkOutput('hello\nworld', null)).toEqual({ text: 'hello\nworld', saved: 0 })
})

test('search hits fold to 3 per file', async () => {
  const raw = Array.from({ length: 60 }, (_, f) => Array.from({ length: 10 }, (_, l) => `src/file${f}.ts:${l + 1}: const value = somethingLong(${l})`).join('\n')).join('\n')
  const s = shrinkSearch(raw, null)
  expect(s.text.includes('src/file0.ts: … 7 more')).toBe(true)
  expect(s.text.includes('40 more files')).toBe(true)
})

test('guards stop the wasteful calls and let normal ones through', async () => {
  expect(readBlock('/p/package-lock.json', 10, false, [])).not.toBe(null)
  expect(readBlock('/p/node_modules/x/index.js', 10, false, [])).not.toBe(null)
  expect(readBlock('/p/big.ts', 900_000, false, [])).not.toBe(null)
  expect(readBlock('/p/big.ts', 900_000, true, [])).toBe(null)
  expect(readBlock('/p/src/app.ts', 2_000, false, [])).toBe(null)
  expect(readBlock('/p/secret/a.txt', 10, false, parseIgnore('secret/\n# c'))).not.toBe(null)
  expect(bashBlock('find / -name x')).not.toBe(null)
  expect(bashBlock('grep -rn foo .')).not.toBe(null)
  expect(bashBlock('grep -rn --exclude-dir=node_modules foo .')).toBe(null)
  expect(bashBlock('grep -rn foo 2>/dev/null')).not.toBe(null)
  expect(bashBlock('grep -rn foo src/')).toBe(null)
  expect(bashBlock('grep -rnE "foo|bar" --include=*.lua .')).toBe(null)
  expect(readBlock('C:\\p\\package-lock.json', 10, false, [])).not.toBe(null)
  expect(readBlock('C:\\p\\shot.png', 1_900_000, false, [])).toBe(null)
  expect(bashBlock('find ./src -name x')).toBe(null)
  expect(bashBlock('npm test')).toBe(null)
})

test('every pose draws a mascot under the Svg size limit', async () => {
  for (const p of ['idle', 'thinking', 'reading', 'browsing', 'knitting', 'sweeping', 'worried', 'angry', 'happy'] as const) {
    const svg = mascot(p)
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg.length < 131_072).toBe(true)
  }
})

test('the band draws Bożenka above the prompt on desktop', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  const ui = await $.ui.mount({ plugin: 'bozenka', surface: 'desktop', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, isCollapsed: false, maxRows: 10, bodyColumns: 120 } as never })
  expect(await ui.find({ type: 'Svg' })).not.toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'pt-full' })).not.toBeUndefined()
  await ui.unmount()
})

test('the ponytail switch changes the level and remembers it', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  const stored: Record<string, unknown> = {}
  on('store.set', (_, e) => {
    stored[e.key] = e.value
    return { value: undefined }
  })
  const ui = await $.ui.mount({ plugin: 'bozenka', surface: 'desktop', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, isCollapsed: false, maxRows: 10, bodyColumns: 160 } as never })
  await ui.press({ key: 'pt-ultra' })
  expect(stored.ponytailLevel).toBe('ultra')
  await ui.unmount()
})

test('the prompt stays under its token budget and ponytail off costs nothing', async () => {
  const size = (l: 'off' | 'lite' | 'full' | 'ultra') => sections(l).reduce((n, s) => n + s.text.length, 0)
  expect(size('full') < 4_200).toBe(true)
  expect(size('off') < size('full') - 1_000).toBe(true)
  expect(sections('off').some(s => s.id === 'bozenka:code')).toBe(false)
})

test('the lean nudge starts at half the context and grows with it', async () => {
  expect(nudgeFor(49)).toBe(null)
  expect(nudgeFor(55)?.includes('lean')).toBe(true)
  expect(nudgeFor(80)?.includes('/compact at the next natural break')).toBe(true)
  expect(nudgeFor(95)?.includes('new conversation')).toBe(true)
})

test('a tool pose stays on the band after a fast tool, then she goes back to thinking', async ($, on) => {
  const clock = mock.clock(on, { now: 1_700_000_000_000 })
  on('tool.run', () => ({ result: 'ok' }) as never)
  const ui = await $.ui.mount({ plugin: 'bozenka', surface: 'desktop', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: true, isCollapsed: false, maxRows: 10, bodyColumns: 160 } as never })
  const shown = async () => String((await ui.find({ type: 'Svg' }))?.props.alt)
  await $.tool.call({ tool: 'mcp__plugin_bozenka_playwright__browser_snapshot' })
  expect(await shown()).toBe('Bożenka: Przegląda internet…')
  await clock.advance(1_000)
  expect(await shown()).toBe('Bożenka: Przegląda internet…')
  await clock.advance(2_000)
  expect(await shown()).toBe('Bożenka: Myśli…')
  await ui.unmount()
})

test('Windows line endings and paths work like Unix ones', async () => {
  const lines = Array.from({ length: 400 }, (_, i) => `compiling module_${i}.rs ... ok`)
  expect(shrinkOutput(lines.join('\r\n'), '/tmp/x.txt').text).toBe(shrinkOutput(lines.join('\n'), '/tmp/x.txt').text)
  expect(plain('10%\r55%\rdone\r\nnext\r')).toBe('done\nnext')
  const hits = Array.from({ length: 60 }, (_, f) => Array.from({ length: 10 }, (_, l) => `C:\\p\\file${f}.ts:${l + 1}: const value = somethingLong(${l})`).join('\r\n')).join('\r\n')
  expect(shrinkSearch(hits, null).text.includes('40 more files')).toBe(true)
  expect(readBlock('C:\\p\\node_modules\\x\\index.js', 10, false, [])).not.toBe(null)
  expect(readBlock('C:\\p\\dist\\bundle.js', 10, false, [])).not.toBe(null)
  expect(readBlock('C:\\p\\src\\app.ts', 10, false, [])).toBe(null)
})

test('whole-disk walks are stopped in both shells, project ones are not', async () => {
  for (const cmd of ['find /c -name x', 'find C:/ -name x', 'find "C:\\" -name x', 'Get-ChildItem C:\\ -Recurse -Filter x', 'gci -Recurse ~', 'dir C:\\ /s', 'cmd /c "dir /s /b C:\\*.log"', 'cmd //c dir C:\\\\ //s', 'Get-Content node_modules\\x\\index.js']) expect(bashBlock(cmd)).not.toBe(null)
  for (const cmd of ['find /c/p -name x', 'find C:/p -name x', 'Get-ChildItem C:\\p -Recurse', 'dir C:\\p /s', 'dir C:\\', 'dir /s /b', 'dir C:\\p\\src /b', 'Get-ChildItem C:\\', 'ls -lr ~', 'Get-Content src\\a.ts']) expect(bashBlock(cmd)).toBe(null)
})

test('a project-wide grep is stopped after other commands too', async () => {
  for (const cmd of ['cd app && grep -rn foo .', 'cd /p; grep -rn "a;b"', 'cd /p\ngrep -rn foo . | head', 'ls || grep -rn foo . 2>&1']) expect(bashBlock(cmd)).not.toBe(null)
  for (const cmd of ['cd app && grep -rn foo src/', 'cd app && grep -rn --include=*.ts foo .', 'ls && echo "x && grep -rn foo ."', "cat > a.md <<'EOF'\nrun; grep -rn foo .\nEOF\nls"]) expect(bashBlock(cmd)).toBe(null)
})

test('text inside heredocs, quotes and find filters is not taken for a command', async () => {
  for (const cmd of [
    "find . -type f -not -path '*/node_modules/*' | head",
    "cat > t.js <<'EOF'\nconst a = require(\"/tmp/node_modules/x\"); Get-ChildItem C:\\ -Recurse\nEOF\nnode t.js",
    "@'\nfind / -name x; cat node_modules/a.js\n'@ | Set-Content a.txt",
    'git commit -m "fix; find / -name x"',
    'echo "dir C:\\ /s"',
  ]) expect(bashBlock(cmd)).toBe(null)
  for (const cmd of ['cd /p\nfind / -name x', 'powershell -Command "Get-ChildItem C:\\ -Recurse"', 'cd p && cat node_modules/x/index.js', 'bash -c "cat node_modules/x/index.js"']) expect(bashBlock(cmd)).not.toBe(null)
  expect(readBlock('C:\\p\\out\\render.png', 10, false, [])).toBe(null)
  expect(readBlock('C:\\p\\out\\bundle.js', 10, false, [])).not.toBe(null)
})

test('long PowerShell output is folded', async ($, on) => {
  mock.clock(on, { now: 1_700_000_000_000 })
  on('fs.stat', () => { throw new Error('ENOENT') })
  on('fs.write', () => ({ value: undefined }) as never)
  let stored = ''
  on('session.append', (_, e, next) => {
    stored = JSON.stringify(e.message.content)
    return next(e)
  })
  const text = Array.from({ length: 400 }, (_, i) => `row ${i} of a long listing`).join('\r\n')
  await $.session.append({ door: 'tool-result', origin: { kind: 'tool', tool: 'PowerShell' }, uuid: 'u1', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: text }] } } as never)
  expect(stored.includes('lines folded')).toBe(true)
  expect(stored.includes('row 399 of')).toBe(true)
  expect(stored.includes('row 200 of')).toBe(false)
})

const band = { plugin: 'bozenka', surface: 'desktop', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, isCollapsed: false, maxRows: 10, bodyColumns: 160 } } as never

test('the cache reads as unknown without engine data and as cold only when the engine says so', async ($, on) => {
  mock.clock(on, { now: 1_700_000_000_000 })
  let promptCache: unknown
  on('session.usage', () => ({ value: { context: { tokens: 10, window: 1_000_000, percent: 0 }, rateLimits: [], promptCache } }) as never)
  on('command.run', { command: 'autocompact' }, () => ({ text: 'set' }))
  on('ui.toast', () => ({ value: undefined }) as never)
  const ui = await $.ui.mount(band)
  const shown: string[] = []
  for (const value of [undefined, { isWarm: false, ttl: '5m' }, { isWarm: true, ttl: '5m', expiresAt: 1_700_000_240_000 }]) {
    promptCache = value
    await ui.press({ key: 'compact-at' })
    shown.push((await ui.find({ key: 'cache' }))?.text ?? '')
  }
  expect(shown.map(s => s.replace('cache', '').trim())).toEqual(['–', 'zimny', '4m'])
  await ui.unmount()
})

test('the compaction button switches the engine window between 300k and auto and shows what the engine answers', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  on('ui.toast', () => ({ value: undefined }) as never)
  let window = 400_000
  const asked: string[] = []
  on('session.usage', () => ({ value: { context: { tokens: 10, window: 1_000_000, percent: 0, breakdown: { isAutoCompactEnabled: true, rawMaxTokens: window } }, rateLimits: [] } }) as never)
  on('command.run', { command: 'autocompact' }, (_, e) => {
    asked.push(e.args)
    window = e.args === 'auto' ? 400_000 : Number.parseInt(e.args) * 1000
    return { text: 'set' }
  })
  const ui = await $.ui.mount(band)
  const shown: string[] = []
  for (let i = 0; i < 3; i++) {
    await ui.press({ key: 'compact-at' })
    shown.push(String((await ui.find({ key: 'compact-at' }))?.props.label))
  }
  expect(asked).toEqual(['300k', 'auto', '300k'])
  expect(shown).toEqual(['kompakt 300k', 'kompakt 400k', 'kompakt 300k'])
  await ui.unmount()
})

test('a long conversation is announced once per 100k tokens, with /compact only from 400k', async ($, on) => {
  mock.clock(on, { now: 1_700_000_000_000 })
  let tokens = 0
  on('session.usage', () => ({ value: { context: { tokens, window: 1_000_000, percent: 0 }, rateLimits: [] } }) as never)
  on('session.info', () => ({ value: { transcriptPath: 'a.jsonl' } }) as never)
  on('store.get', () => ({ value: undefined }) as never)
  on('store.set', () => ({ value: undefined }) as never)
  const said: string[] = []
  on('ui.toast', (_, e) => {
    said.push(e.text)
    return { value: undefined } as never
  })
  on('turn.complete', () => ({ text: 'ok' }) as never)
  for (tokens of [190_000, 210_000, 290_000, 390_000, 410_000]) await $.turn.complete({ answer: 'ok' } as never)
  expect(said.map(s => s.includes('/compact'))).toEqual([false, false, true])
})
