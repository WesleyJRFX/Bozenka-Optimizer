<p align="center"><img src="assets/banner.svg" width="100%" alt="Bożenka Optimizer"></p>

<p align="center"><b>English</b> · <a href="README.pl.md">Polski</a></p>

**An always-on Claude Code plugin that saves tokens.** It sends shorter prompts, keeps big tool output out of the context, refuses wasteful reads and keeps the code Claude writes clean. Bożenka, an animated pixel babcia, sits in a status band above the prompt and shows you what is going on.

## Why

A long Claude Code session wastes tokens in the same places every time: wordy replies, full test logs, whole files read again, `node_modules` searched, the same failing command run over and over. Bożenka cuts each of these where it happens, in hooks, so you don't have to remember to.

## The status band

<p align="center"><img src="assets/band.svg" width="100%" alt="Bożenka's status band: context, cache, limits, tokens saved, code-rules level"></p>

At a glance you see:

- context fill
- how long the prompt cache has left
- your 5-hour and weekly limits
- tokens saved so far
- the code-rules level (`off`, `lite`, `full`, `ultra`): one click switches it, and your choice is kept across sessions

The band's labels are in Polish, like Bożenka herself.

Her pose follows what Claude is doing:

<table>
  <tr>
    <td align="center"><img src="assets/poses/idle.svg" width="156" alt="idle"><br><sub>idle</sub></td>
    <td align="center"><img src="assets/poses/thinking.svg" width="156" alt="thinking"><br><sub>thinking</sub></td>
    <td align="center"><img src="assets/poses/reading.svg" width="156" alt="reading files"><br><sub>reading files</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="assets/poses/browsing.svg" width="156" alt="browsing the web"><br><sub>browsing the web</sub></td>
    <td align="center"><img src="assets/poses/knitting.svg" width="156" alt="knitting: shell and edits"><br><sub>knitting: shell and edits</sub></td>
    <td align="center"><img src="assets/poses/sweeping.svg" width="156" alt="sweeping: output compressed"><br><sub>sweeping: output compressed</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="assets/poses/worried.svg" width="156" alt="worried: context nearly full"><br><sub>worried: context nearly full</sub></td>
    <td align="center"><img src="assets/poses/angry.svg" width="156" alt="angry: waste blocked, fail loop"><br><sub>angry: waste blocked, fail loop</sub></td>
    <td align="center"><img src="assets/poses/happy.svg" width="156" alt="happy: turn done"><br><sub>happy: turn done</sub></td>
  </tr>
</table>

## What it does

### Shorter prompts
- **Caveman reply style** and **ponytail code rules**, condensed. All of Bożenka's prompt text costs about **1,300 tokens per request**, against about 3,300 for the original rule sets. With ponytail set to `off`, none of its rules are sent.

### A smaller start of every request
- Tools that are rarely needed wait behind ToolSearch, and Claude loads them when it needs them: Workflow, Artifact and similar built-ins, PowerShell where Bash is available, and the tools of servers that the desktop app or claude.ai connects. Servers you configured yourself stay as you set them.
- The list of waiting tools is grouped by server, so each name costs less.
- Subagents get a shorter skill list: every name stays, a description is cut to about 120 characters, and its rules ("do not use for…", "only when…") are kept. The main conversation keeps the full list.
- The gain grows with the number of tools: about 25,000 tokens off every request in a desktop session with many servers, about 5,000 in a bare terminal, and about 4,000 more in both with the PowerShell tool on. Loading a waiting tool costs Claude one extra step.

### Less tool output in the context
- Long Bash, PowerShell, Grep, Glob and MCP output is folded. The full text goes to `/tmp/bozenka-*.txt` (`C:/tmp` on Windows), so Claude can still read it when needed.
- Test, build and lint output is cut to the failures plus a summary.
- Code files over 60 KB and 600 lines return an outline first. Claude then reads only the range it needs.
- A `CLAUDE.md` in a subfolder over 24,000 characters reaches Claude as its start plus a map of the rest with line numbers. The file on disk is never changed.
- An unchanged file is not read twice.

### Blocked waste
- No reads of lock files, binaries, `node_modules`, `dist` or `build`.
- No huge text reads without a line range (images and PDFs pass), no `find /`, no bare `grep -r`.
- `.claudeignore` is honoured.
- Sleep-polling and fail loops (the same failing call again and again) are caught.
- A skill that is already loaded is not loaded again.
- Explore subagents run on Haiku.

### Cache and context
- Toasts when the prompt cache is about to expire or was missed.
- Compaction rules: keep decisions, paths, working commands, open errors and your latest instructions; drop raw output and superseded attempts.
- A warning when `CLAUDE.md` or `AGENTS.md` grows large.
- A toast from 200k tokens of conversation, then every 100k: each step re-reads all of it, so a new topic is cheaper in a new conversation. From 400k it also suggests `/compact`. It costs no tokens.
- A lean nudge as the context fills: from 50% Claude keeps replies and output short, from 75% it suggests `/compact`, from 90% it wraps up the current step.
- A `kompakt` button on the band sets how large a conversation may grow before Claude Code compacts it: `300k` or `auto`. There is no lower step on purpose: after a compaction Claude reads its files again, so in a session with many tools a 200k limit costs more, not less. The button runs `/autocompact`, so the choice is saved by Claude Code for the current model and stays after the plugin is removed; `/autocompact auto` undoes it. Compaction starts about 30k tokens before the limit.

### Code rules, enforced
- Edits that add code comments or placeholders (`... rest of code`, `not implemented`, `TODO: implement`) are refused. A new file over 2,000 characters with comments is kept and Claude gets a list of the lines to remove, so it does not send the whole file twice. Temp and scratch files outside a git repository are exempt.
- Slop comes back as a note with the fix: empty `catch`, `any`, double assertions, blanket suppressions, leftover debug logs, emoji in code, `Manager`/`Helper` wrappers, redundant casts.

## Skills and agents

| Command | What it is for |
| --- | --- |
| `/bozenka:egm-brainstorm`, `/bozenka:egm-draft`, `/bozenka:egm-review` | Design docs with the Elephant-Goldfish Model: brainstorm, draft, then review by a panel of reviewer agents |
| `bozenka:unslop` | Turns AI-looking UI into a designed interface |
| `bozenka:surgical-patch` | Fixes a bug at the narrowest layer, with regression proof |
| `bozenka:safe-refactor` | Restructures code without changing behaviour |
| `bozenka:verify-and-stop` | Proves finished work meets its conditions, no scope creep |
| `bozenka:investigate-first` | Diagnoses unclear failures before any edit |
| `bozenka:caveman-commit` | Short Conventional Commits messages |

It also ships the **Playwright** MCP server for browser work. The filesystem MCP server is left out on purpose: in Claude Code it duplicates the built-in Read, Write and Glob and would bypass Bożenka's guards.

## Install

Requirements:
- Claude Code with plugin support; 2.1.335 or newer for the cache timer (older versions show `–`)
- Node.js, for the Playwright server (`brew install node` on macOS)

In Claude Code:

```
/plugin marketplace add WesleyJRFX/Bozenka-Optimizer
/plugin install bozenka@bozenka-optimizer
```

Restart Claude Code. Bożenka appears above the prompt.

> [!NOTE]
> The bundled `.mcp.json` starts Playwright with `npx`, so Node.js must be installed and on the `PATH`.

## Usage

Nothing to set up. Bożenka works on every request.

**Code-rules level.** Click `off`, `lite`, `full` or `ultra` in the band, or type `Ponytail level: lite` in a message.

| Level | What Claude does |
| --- | --- |
| `lite` | Builds what was asked and names a smaller option |
| `full` | Follows the full rules |
| `ultra` | Also pushes back on parts the need does not justify |
| `off` | No code rules are sent |

**Pause everything** (rules, guards, compression):

```bash
touch /tmp/bozenka-pause
```

Resume:

```bash
rm /tmp/bozenka-pause
```

On Windows the file is `C:\tmp\bozenka-pause`; in PowerShell:

```powershell
New-Item -Force C:\tmp\bozenka-pause
Remove-Item C:\tmp\bozenka-pause
```

**Keep paths out of reach.** List them in a `.claudeignore` file at the project root, with gitignore-style patterns (`*`, `**`, trailing `/`).
