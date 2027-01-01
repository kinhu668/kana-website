import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from 'ts-fsrs'

export type Skill = 'read' | 'listen' | 'write'
export type Mode = 'flash' | 'choice' | 'type' | 'listen' | 'word' | 'write' | 'match' | 'fast' | 'fall'
export interface Progress {
  /** 例如 ka:read。以後的詞彙、漢字也用同樣的格式。 */
  id: string; item: string; skill: Skill
  due: number; stability: number; difficulty: number; scheduledDays: number
  reps: number; lapses: number; state: number; last: number
  created: number; updated: number
  /** 跳級測試通過的字，不算進每天的新字。 */
  skipped?: boolean
}
export interface Log { id: string; item: string; skill: Skill; mode: Mode; ok: boolean; rt: number; at: number; picked?: string; rating?: number }

// 每天只練一次，所以關掉「幾分鐘後再來」；當次答錯的字由練習流程重新出題
const engine = fsrs(generatorParameters({ enable_short_term: false, enable_fuzz: true, request_retention: 0.9, maximum_interval: 180 }))
const DAY = 86400000

/** 以凌晨四點為一天的分界，半夜練習還算前一天。 */
export const dayOf = (t: number) => { const d = new Date(t - 4 * 3600000); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY) }
export const isDue = (p: Progress, now: number) => dayOf(p.due) <= dayOf(now)

const DEFAULT_RT: Record<Mode, number> = { flash: 2500, choice: 2800, type: 4000, listen: 3500, word: 4000, write: 9000, match: 6000, fast: 2200, fall: 3000 }
/** 你自己平常的速度：同一種題最近 30 次答對的中位數。次數太少時用預設值。 */
export function usualTime(logs: Log[], mode: Mode): number {
  const t = logs.filter((l) => l.mode === mode && l.ok).slice(-30).map((l) => l.rt).sort((a, b) => a - b)
  return t.length < 8 ? DEFAULT_RT[mode] : Math.min(6000, Math.max(1200, t[t.length >> 1]))
}

/** 按答對與否和反應時間評分。剛學的字最多給「良好」，避免隔太久才複習。 */
export function grade(ok: boolean, rt: number, usual: number, isNew: boolean): Grade {
  if (!ok) return Rating.Again
  if (rt > usual * 2) return Rating.Hard
  if (!isNew && rt < usual * 0.6) return Rating.Easy
  return Rating.Good
}

export function schedule(prev: Progress | undefined, item: string, skill: Skill, rating: Grade, now: number): Progress {
  // 手機時間調錯過的話，上次練習可能在「未來」：當成剛剛練過，不能出錯
  if (prev) now = Math.max(now, prev.last)
  const base: Card = prev
    ? {
      ...createEmptyCard(new Date(prev.created)), due: new Date(prev.due), stability: prev.stability, difficulty: prev.difficulty,
      scheduled_days: prev.scheduledDays, reps: prev.reps, lapses: prev.lapses, state: prev.state as Card['state'], last_review: new Date(prev.last),
    }
    : createEmptyCard(new Date(now))
  const c = engine.next(base, new Date(now), rating).card
  return {
    id: `${item}:${skill}`, item, skill, due: c.due.getTime(), stability: c.stability ?? 0, difficulty: c.difficulty ?? 0, scheduledDays: c.scheduled_days,
    reps: c.reps, lapses: c.lapses, state: c.state, last: now, created: prev?.created ?? now, updated: now,
    ...(prev?.skipped && { skipped: true }),
  }
}

/** 越可能忘記的越小。 */
export const recall = (p: Progress, now: number) => Math.pow(0.9, Math.max(0, now - p.last) / DAY / Math.max(0.1, p.stability))

/** 寫字看字形和筆順，不看快慢：筆順或方向不同算「困難」，會早一點再考。 */
export const gradeWrite = (ok: boolean, clean: boolean): Grade => (!ok ? Rating.Again : clean ? Rating.Good : Rating.Hard)

export const LEVELS = ['還沒學', '剛認識', '漸漸熟', '很熟'] as const
/** 0 到 3。認讀和聽辨都要熟，才算熟。 */
export function level(read?: Progress, listen?: Progress): 0 | 1 | 2 | 3 {
  if (!read && !listen) return 0
  const s = Math.min(read?.stability ?? 0, listen?.stability ?? 0)
  return s >= 21 ? 3 : s >= 5 ? 2 : 1
}
/** 單一能力的熟練度。 */
export const levelOf = (p?: Progress): 0 | 1 | 2 | 3 => (!p ? 0 : p.stability >= 21 ? 3 : p.stability >= 5 ? 2 : 1)
/** 認讀穩定之後就不再顯示羅馬音。 */
export const showRomaji = (read?: Progress) => (read?.stability ?? 0) < 14
