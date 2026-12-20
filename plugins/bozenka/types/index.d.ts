export type Stats = {
  /** Characters kept out of the model's context by compression, dedupe and guards. */
  savedChars: number
  /** Tool results shrunk (Bash, Grep, Glob, MCP). */
  compressed: number
  /** Unchanged re-reads answered without sending the file again. */
  readsDeduped: number
  /** Wasteful calls stopped before they ran (lock files, node_modules, find /, grep -r). */
  blocked: number
  /** Fail loops caught (same command failing 3x). */
  loops: number
  /** Lean-output nudges attached to prompts. */
  nudges: number
  /** Slop findings reported after edits. */
  slop: number
  /** Large files answered with an outline instead of the whole text. */
  mapped: number
}

/** What the band shows from $.session.usage(), refreshed each turn and each minute. */
export type Usage = {
  /** Context window fill, 0-100, or null before the first turn. */
  contextPct: number | null
  /** When the prompt cache goes cold (epoch ms), or null when it is cold or unknown. */
  cacheExpiresAt: number | null
  isCacheKnown: boolean
  /** The cache's TTL in ms (5 min or 1 h). */
  cacheTtlMs: number
  /** Every rate-limit window the account reports (five_hour, seven_day, seven_day_opus, …). */
  limits: Limit[]
}

/** One rate-limit window: how much is used and when it resets. */
export type Limit = { kind: string; pct: number; resetsAt: number | null }

/** Ponytail's levels; off drops its rules. */
export type PonytailLevel = 'off' | 'lite' | 'full' | 'ultra'

/** What Bożenka is doing, which picks her animation. */
export type Pose = 'idle' | 'thinking' | 'reading' | 'browsing' | 'knitting' | 'sweeping' | 'worried' | 'angry' | 'happy'

/** The pose and the status line beside the title. `until`: epoch ms a short-lived pose ends at, or 0. */
export type Activity = { pose: Pose; label: string; until: number }

declare module 'claude-code' {
  interface PluginState {
    bozenka: {
      stats: Stats
      usage: Usage
      /** Lifetime saved chars across sessions, mirrored from $.store. */
      lifetimeChars: number
      activity: Activity
      /** Ponytail level, mirrored from $.store so it lasts across sessions. */
      ponytail: PonytailLevel
      compactAt: number | null
    }
  }
}
