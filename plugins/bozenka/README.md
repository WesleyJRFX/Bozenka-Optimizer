# Bożenka Optimizer

One always-on Claude Code plugin that saves tokens, with Bożenka, an animated pixel babcia, in a status band above the prompt.

Bożenka shows quality, context fill, prompt-cache time left, the 5-hour and weekly limits, and the tokens saved. Her pose follows what Claude is doing: reading, knitting (shell and edits), browsing, sweeping (compression), worried (full context), angry (blocked waste or a fail loop), happy (turn done).

## What runs, always
- **caveman** (JuliusBrussee/caveman, Apache-2.0) and **ponytail** (DietrichGebert/ponytail, MIT) rules, condensed: about 1,300 tokens per request for all of Bożenka's prompt text instead of ~3,300 for the originals. Ponytail off sends none of its rules.
- **token-optimizer** ideas (alexgreensh/token-optimizer), reimplemented: folding long Bash/Grep/Glob/MCP output with archives in /tmp, unchanged re-read dedupe, fail-loop detection, compaction rules, a context-aware lean nudge.
- **claude-token-optimizer** guards (nadimtuhin/claude-token-optimizer, MIT): no lock files, binaries, node_modules/dist, huge unranged reads, `find /` or bare `grep -r`; `.claudeignore` honoured.
- **Elephant-Goldfish Model** (google/elephant-goldfish-model, Apache-2.0), original skills, agents and resources: `/bozenka:egm-brainstorm`, `/bozenka:egm-draft`, `/bozenka:egm-review`. Only change: the agent namespace `egm:` became `bozenka:`.
- **unslop** (heydamir/unslop, CC BY 4.0, by Damir Sokolovsky), the original skill: `bozenka:unslop`.
- **Code rules, enforced:** edits that add code comments or placeholders ("... rest of code", "not implemented") are refused; slop (empty catch, `any`, double assertions, blanket suppressions, debug logs, emoji, Manager/Helper wrappers, redundant casts) comes back as a note with the fix; a turn that changed code without tests or a typecheck gets a reminder.
- **More token savers:** test/build/lint output cut to failures + summary, an outline instead of whole files over 600 lines, sleep-poll detection, Haiku for Explore subagents, duplicate skill loads refused, CLAUDE.md/AGENTS.md size watch, cache-expiry and cache-miss toasts.
- **A smaller start of every request:** rarely needed tools wait behind ToolSearch, their list is grouped by server, and subagents get a shorter skill list. Servers you configured yourself stay as you set them.
- **caveman skills** (Apache-2.0): `bozenka:surgical-patch`, `bozenka:safe-refactor`, `bozenka:verify-and-stop`, `bozenka:investigate-first`, `bozenka:caveman-commit`.
- **Playwright** MCP server (needs Node.js: `brew install node`). The filesystem server is left out on purpose: in Claude Code it duplicates the built-in Read, Write and Glob and would bypass Bożenka's guards.

Licenses of the bundled work are in `licenses/`.
