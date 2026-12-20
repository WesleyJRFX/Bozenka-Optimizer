import { expect, test } from 'claude-code/testing'

import { trimInstructions } from './instructions'
import { addedComments, addedLines, isCheck, isCode, isPureCheck, isSleepPoll, outline, placeholderIn, slopIn, testFilter } from './guards'

test('new comments are found, existing ones and directives are not', async () => {
  const before = 'const a = 1\n// old note\n'
  const after = 'const a = 1\n// old note\n// new note\nconst b = 2 // trailing\nconst url = "http://x.y"\n// eslint-disable-next-line no-console\n'
  expect(addedComments('/p/a.ts', addedLines(before, after))).toEqual(['// new note', 'const b = 2 // trailing'])
  expect(addedComments('/p/a.py', addedLines(null, '#!/usr/bin/env python3\nx = 1  # why\n"""doc"""\ns = "a # b"\n'))).toEqual(['x = 1  # why', '"""doc"""'])
  expect(addedComments('/p/README.md', ['# Heading'])).toEqual([])
  expect(addedComments('/p/q.sql', ['-- note', 'select 1'])).toEqual(['-- note'])
  expect(addedComments('/p/a.html', ['<!-- note -->', '<p>x</p>'])).toEqual(['<!-- note -->'])
})

test('placeholders are caught', async () => {
  expect(placeholderIn('/p/a.ts', ['  // ... rest of the code unchanged'])).not.toBe(null)
  expect(placeholderIn('/p/a.ts', ['throw new Error("Not implemented")'])).not.toBe(null)
  expect(placeholderIn('/p/a.py', ['    raise NotImplementedError()'])).not.toBe(null)
  expect(placeholderIn('/p/a.ts', ['const rest = items.slice(1)'])).toBe(null)
})

test('slop findings name a fix', async () => {
  const f = slopIn('/p/a.ts', ['try { run() } catch (e) {}', 'const x = y as unknown as Z', 'console.log(x)', 'const ok = 1'])
  expect(f.length).toBe(3)
  expect(f.every(x => x.fix.length > 0)).toBe(true)
  expect(slopIn('/p/a.py', ['except: pass']).length > 0).toBe(true)
  expect(slopIn('/p/a.md', ['console.log(x)']).length).toBe(0)
})

test('test output keeps failures and the summary', async () => {
  const lines = Array.from({ length: 200 }, (_, i) => `  ✓ case ${i} works (3 ms)`)
  lines.splice(120, 0, '  ✕ adds numbers (5 ms)', '    Expected: 3', '    Received: 4', '      at sum.test.ts:12:5')
  lines.push('Tests:       1 failed, 200 passed, 201 total')
  const s = testFilter(lines.join('\n'), true, '/tmp/t.txt')
  expect(s.text.includes('Expected: 3')).toBe(true)
  expect(s.text.includes('Tests:       1 failed')).toBe(true)
  expect(s.text.includes('case 5 works')).toBe(false)
  const green = testFilter(Array.from({ length: 100 }, (_, i) => `ok ${i}`).concat('Tests: 100 passed, 100 total').join('\n'), false, null)
  expect(green.text.split('\n').length <= 3).toBe(true)
})

test('outline lists definitions with line numbers', async () => {
  const src = Array.from({ length: 450 }, (_, i) => (i % 50 === 0 ? `export function f${i}() {` : '  x++'))
  const o = outline(src.join('\n'))
  expect(o.lines).toBe(450)
  expect(o.map.startsWith('L1: export function f0')).toBe(true)
})

test('checks and polls are recognised', async () => {
  expect(isCheck('npm test')).toBe(true)
  expect(isCheck('npx vitest run')).toBe(true)
  expect(isCheck('cargo test --all')).toBe(true)
  expect(isCheck('git status')).toBe(false)
  expect(isPureCheck('cd /p && npm test 2>&1 | tail -40')).toBe(true)
  expect(isPureCheck('npm test | grep -E "fail|pass"')).toBe(true)
  expect(isPureCheck('cd /p && cat src/a.js; npm test')).toBe(false)
  expect(isPureCheck('npm test > out.txt; grep -n foo src/a.js')).toBe(false)
  expect(isPureCheck('cd /p')).toBe(false)
  expect(isSleepPoll('sleep 30 && gh run view')).toBe(true)
  expect(isSleepPoll('echo hi')).toBe(false)
})

test('an Edit that adds a comment is refused before it runs', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  let ran = false
  on('tool.run', () => {
    ran = true
    return { result: {} } as never
  })
  const r = await $.tool.call({ tool: 'Edit', file_path: '/p/src/a.ts', old_string: 'const a = 1', new_string: '// set a\nconst a = 1' })
  expect(typeof r.deny).toBe('string')
  expect(String(r.deny).includes('// set a')).toBe(true)
  expect(ran).toBe(false)
})

test('a huge nested CLAUDE.md becomes its start plus a map with true line numbers', async () => {
  const body = Array.from({ length: 900 }, (_, i) => (i % 30 === 0 ? `## Section ${i}` : `- rule ${i} ${'x'.repeat(60)}`))
  const frame = 'Contents of C:\\p\\[models]\\CLAUDE.md:\n\n'
  const s = trimInstructions(frame + body.join('\n'))
  expect(s.text.length < 17_000).toBe(true)
  expect(s.text.startsWith(`${frame}## Section 0`)).toBe(true)
  const refs = [...s.text.matchAll(/^L(\d+): (.*)$/gm)]
  expect(refs.length > 50).toBe(true)
  expect(refs.every(m => body[Number(m[1]) - 1]!.startsWith(m[2]!))).toBe(true)
  expect(refs.some(m => m[2] === '## Section 870')).toBe(true)
  expect(trimInstructions(`${frame}short`).saved).toBe(0)
  expect(trimInstructions('y'.repeat(50_000)).saved).toBe(0)
})

test('python text blocks are not comments, docstrings still are', async () => {
  expect(addedComments('/p/a.py', ['SQL = """', '# not a comment', '"""', 'x = 1'])).toEqual([])
  expect(addedComments('/p/a.py', ['"""Docs."""'])).toEqual(['"""Docs."""'])
})

const noted = '// why\nconst a = 1\n'
const write = (file_path: string, content: string) => ({ tool: 'Write', file_path, content }) as const

test('comment rule: small project write refused, big one noted, scratch file free, scratch worktree not', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  on('fs.stat', (_, e) => {
    if (!/scratchpad.wt..git$/.test(e.path)) throw new Error('ENOENT')
    return { value: { kind: 'file', size: 1, mtimeMs: 1 } } as never
  })
  on('fs.read', () => { throw new Error('ENOENT') })
  on('tool.run', () => ({ result: {} }) as never)
  expect(typeof (await $.tool.call(write('/p/a.ts', noted))).deny).toBe('string')
  const big = await $.tool.call(write('/p/a.ts', noted + 'const b = 2\n'.repeat(300)))
  expect(big.deny).toBeUndefined()
  expect(String(big.context)).toContain('do not resend the file')
  const temp = await $.tool.call(write('C:\\Temp\\s\\scratchpad\\a.ts', noted))
  expect(temp.deny).toBeUndefined()
  expect(temp.context ?? []).toEqual([])
  expect(typeof (await $.tool.call(write('C:\\Temp\\s\\scratchpad\\wt\\src\\a.ts', noted))).deny).toBe('string')
})

test('a subagent may read a file the main conversation already read', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  on('fs.stat', (_, e) => {
    if (e.path.endsWith('bozenka-pause')) throw new Error('ENOENT')
    return { value: { kind: 'file', size: 10, mtimeMs: 1 } } as never
  })
  on('tool.run', () => ({ result: {} }) as never)
  const read = { tool: 'Read', file_path: '/p/a.ts' } as const
  expect((await $.tool.call(read)).deny).toBeUndefined()
  expect((await $.tool.call({ ...read, agentId: 'a1' })).deny).toBeUndefined()
  expect(typeof (await $.tool.call(read)).deny).toBe('string')
})

test('the attachment hook trims a huge nested CLAUDE.md and leaves a small one alone', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  on('fs.stat', () => { throw new Error('ENOENT') })
  on('prompt.attachment', (_, e) => ({ text: e.text }) as never)
  const send = (text: string) => $.prompt.attachment({ type: 'nested_memory', text, origin: { kind: 'engine' } } as never)
  const frame = 'Contents of /p/sub/CLAUDE.md:\n\n'
  const big = await send(frame + '- one rule about the project\n'.repeat(2_000))
  expect(String(big.text)).toContain('only mapped below')
  expect(String(big.text).length < 17_000).toBe(true)
  expect((await send(`${frame}- one rule`)).text).toBe(`${frame}- one rule`)
})

test('Windows test output is filtered and PowerShell checks are recognised', async () => {
  const lines = Array.from({ length: 200 }, (_, i) => `  ✓ case ${i} works (3 ms)`).concat('  ✕ adds numbers (5 ms)', '    Expected: 3', 'Tests:       1 failed, 200 passed, 201 total')
  const s = testFilter(lines.join('\r\n'), true, null)
  expect(s.text).toBe(testFilter(lines.join('\n'), true, null).text)
  expect(s.text.includes('case 5 works')).toBe(false)
  expect(isCode('C:\\p.x\\Dockerfile')).toBe(true)
  expect(isPureCheck('npm test | Select-Object -Last 40')).toBe(true)
})

test('only long bare sleeps count as polling', async () => {
  for (const cmd of ['sleep 30; gh run view 1', 'cd /p && sleep 2m', 'Start-Sleep -Seconds 45; Get-Content a.log', 'echo a\nsleep 10']) expect(isSleepPoll(cmd)).toBe(true)
  for (const cmd of ['(node s.mjs &) ; sleep 3; curl localhost', 'Start-Sleep -Milliseconds 2200', 'until curl -s x; do sleep 30; done', 'while ($true) { Start-Sleep -Seconds 15 }', "cat > w.sh <<'E'\nsleep 60\nE\nls"]) expect(isSleepPoll(cmd)).toBe(false)
})

test('the outline shows Lua locals and handlers and says what it left out', async () => {
  const lua = ['local function open(id)', '  local x = 1', 'end', 'function close()', 'end', 'addEventHandler("onClientRender", root, draw)'].join('\n')
  expect(outline(lua).map.split('\n').map(l => l.split(':')[0])).toEqual(['L1', 'L4', 'L6'])
  expect(outline(Array.from({ length: 200 }, (_, i) => `def f${i}():`).join('\n')).map.includes('50 more definitions')).toBe(true)
})

test('a custom str() in JavaScript is not a redundant cast', async () => {
  expect(slopIn('/p/a.mjs', ['parts.push(str(""))']).length).toBe(0)
  expect(slopIn('/p/a.py', ['x = str("a")']).length).toBe(1)
})

test('a comment already in a notebook cell may stay, a new one may not', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  on('fs.stat', () => { throw new Error('ENOENT') })
  on('fs.read', () => ({ value: JSON.stringify({ cells: [{ source: ['# old note\n', 'x = 1'] }] }) }) as never)
  on('tool.call', { tool: 'NotebookEdit' }, () => ({ result: {}, text: 'ok' }) as never)
  const edit = (new_source: string) => $.tool.call({ tool: 'NotebookEdit', notebook_path: '/p/n.ipynb', cell_id: 'c1', new_source } as never)
  expect((await edit('# old note\nx = 2')).deny).toBeUndefined()
  expect(typeof (await edit('# new note\nx = 2')).deny).toBe('string')
})

test('two reads refused together can both be repeated once', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  on('fs.stat', (_, e) => {
    if (e.path.endsWith('bozenka-pause')) throw new Error('ENOENT')
    return { value: { kind: 'file', size: 10, mtimeMs: 1 } } as never
  })
  on('tool.call', { tool: 'Read' }, () => ({ result: {}, text: 'x' }) as never)
  const round = async () => {
    const out: boolean[] = []
    for (const file_path of ['/p/a.txt', '/p/b.txt']) out.push((await $.tool.call({ tool: 'Read', file_path })).deny !== undefined)
    return out
  }
  expect([await round(), await round(), await round(), await round()]).toEqual([[false, false], [true, true], [false, false], [true, true]])
})

test('another PDF page range is not a repeated read and allow_large is honoured', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  on('fs.stat', (_, e) => {
    if (e.path.endsWith('bozenka-pause')) throw new Error('ENOENT')
    return { value: { kind: 'file', size: 900_000, mtimeMs: 1 } } as never
  })
  on('tool.call', { tool: 'Read' }, () => ({ result: {}, text: 'x' }) as never)
  const read = async (extra: object) => (await $.tool.call({ tool: 'Read', ...extra } as never)).deny
  expect(await read({ file_path: '/p/a.pdf', pages: '1-5' })).toBeUndefined()
  expect(await read({ file_path: '/p/a.pdf', pages: '6-10' })).toBeUndefined()
  expect(typeof (await read({ file_path: '/p/a.pdf', pages: '6-10' }))).toBe('string')
  expect(typeof (await read({ file_path: '/p/a.log' }))).toBe('string')
  expect(await read({ file_path: '/p/a.log', allow_large: true })).toBeUndefined()
})

test('a repeated ranged read counts only what that read returned', async ($, on) => {
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  on('fs.stat', (_, e) => {
    if (e.path.endsWith('bozenka-pause')) throw new Error('ENOENT')
    return { value: { kind: 'file', size: 240_000, mtimeMs: 1 } } as never
  })
  on('tool.call', { tool: 'Read' }, () => ({ result: {}, text: 'x'.repeat(800) }) as never)
  const read = { tool: 'Read', file_path: '/p/a.txt', offset: 1, limit: 20 } as const
  await $.tool.call(read)
  expect(typeof (await $.tool.call(read)).deny).toBe('string')
  const ui = await $.ui.mount({ plugin: 'bozenka', surface: 'desktop', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, isCollapsed: false, maxRows: 10, bodyColumns: 160 } as never })
  expect(await ui.find({ type: 'Text', text: '−200 tok' })).not.toBeUndefined()
  await ui.unmount()
})
