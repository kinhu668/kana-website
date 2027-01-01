import { KANA, kanaByChar, kanaById, wordsUsing, type Kana, type Word } from './content'
import { dayOf, isDue, recall, type Log, type Mode, type Progress, type Skill } from './srs'

export const REVIEW_CAP = 40
export interface Settings { newPerDay: number; answer: 'choice' | 'type' }
export const DEFAULTS: Settings = { newPerDay: 5, answer: 'choice' }
export type Step =
  | { type: 'intro'; kana: Kana }
  | { type: 'ask'; phase: Phase; kana: Kana; skill: Skill; mode: Mode; retry?: boolean }
  | { type: 'word'; phase: Phase; word: Word; retry?: boolean }
export type Phase = 'review' | 'new' | 'quiz'
type Cards = Map<string, Progress>
type Rng = () => number

export const shuffle = <T,>(a: T[], rng: Rng = Math.random): T[] => {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]] }
  return r
}

export interface Plan { reviews: Progress[]; later: number; fresh: Kana[] }
/** 今天要做什麼。積得太多時，先做最容易忘的，其餘留到之後幾天，也先不加新字。 */
export function planToday(cards: Cards, s: Settings, now: number): Plan {
  const due = [...cards.values()].filter((p) => kanaById.has(p.item) && isDue(p, now)).sort((a, b) => recall(a, now) - recall(b, now))
  const reviews = due.slice(0, REVIEW_CAP), later = due.length - reviews.length
  const learned = (k: Kana) => cards.has(`${k.id}:read`) || cards.has(`${k.id}:listen`)
  const today = KANA.filter((k) => ['read', 'listen'].some((x) => { const p = cards.get(`${k.id}:${x}`); return p && dayOf(p.created) === dayOf(now) })).length
  const fresh = later > 0 ? [] : KANA.filter((k) => !learned(k)).slice(0, Math.max(0, s.newPerDay - today))
  return { reviews, later, fresh }
}
/** 粗略估計分鐘數：每題約 7 秒，新字介紹約 15 秒。 */
export const minutes = (p: Plan) => Math.max(1, Math.round((p.reviews.length * 7 + p.fresh.length * 15 + (p.fresh.length * 3 + 6) * 7) / 60))

const readMode = (p: Progress | undefined, s: Settings): Mode => {
  if (s.answer === 'type') return 'type'
  return !p || (p.stability < 14 && p.reps % 2 === 1) ? 'choice' : 'flash'
}

export function buildSession(plan: Plan, cards: Cards, logs: Log[], s: Settings, rng: Rng = Math.random): Step[] {
  const out: Step[] = []
  for (const p of shuffle(plan.reviews, rng))
    out.push({ type: 'ask', phase: 'review', kana: kanaById.get(p.item)!, skill: p.skill, mode: p.skill === 'listen' ? 'listen' : readMode(p, s) })
  const ask = (kana: Kana, skill: Skill): Step => ({ type: 'ask', phase: 'new', kana, skill, mode: skill === 'listen' ? 'listen' : readMode(undefined, s) })
  // 每次認識兩個，馬上考，再考前一組，不會一口氣塞五個
  for (let i = 0; i < plan.fresh.length; i += 2) {
    const pair = plan.fresh.slice(i, i + 2), before = plan.fresh.slice(Math.max(0, i - 2), i)
    out.push(...pair.map((kana): Step => ({ type: 'intro', kana })))
    out.push(...[...pair].reverse().map((k) => ask(k, 'read')), ...shuffle([...pair.map((k) => ask(k, 'listen')), ...before.map((k) => ask(k, 'read'))], rng))
  }
  out.push(...quickTest(cards, logs, plan.fresh, s, rng))
  return out
}

/** 結尾的快速測驗：今天的新字、最弱的舊字，加上幾個真詞。 */
export function quickTest(cards: Cards, logs: Log[], fresh: Kana[], s: Settings, rng: Rng = Math.random, size = 10): Step[] {
  const known = KANA.filter((k) => cards.has(`${k.id}:read`) || fresh.includes(k))
  if (!known.length) return []
  const words = wordsUsing(new Set(known.map((k) => k.kana)))
  const touches = (w: Word) => (fresh.length ? fresh : weakest(cards, logs, 5)).some((k) => w.kana.includes(k.kana))
  const pick = shuffle(words, rng).sort((a, b) => Number(touches(b)) - Number(touches(a))).slice(0, 4)
  const pool = [...shuffle(fresh, rng), ...weakest(cards, logs, size)].filter((k, i, a) => a.indexOf(k) === i).slice(0, size - pick.length)
  return shuffle<Step>([
    ...pool.map((kana, i): Step => {
      const skill: Skill = i % 2 ? 'listen' : 'read'
      return { type: 'ask', phase: 'quiz', kana, skill, mode: skill === 'listen' ? 'listen' : s.answer === 'type' ? 'type' : 'flash' }
    }),
    ...pick.map((word): Step => ({ type: 'word', phase: 'quiz', word })),
  ], rng)
}

/** 最近常答錯、或記憶最不穩的字排在前面。 */
export function weakest(cards: Cards, logs: Log[], n: number): Kana[] {
  const miss = new Map<string, number>()
  logs.slice(-300).forEach((l) => { if (!l.ok) miss.set(l.item, (miss.get(l.item) ?? 0) + 1) })
  const score = (k: Kana) => Math.min(cards.get(`${k.id}:read`)?.stability ?? 0, cards.get(`${k.id}:listen`)?.stability ?? 0) / (1 + (miss.get(k.id) ?? 0))
  return KANA.filter((k) => cards.has(`${k.id}:read`)).sort((a, b) => score(a) - score(b)).slice(0, n)
}

/** 答錯的題隔三題再出現；剩下不到三題就放最後。 */
export function requeue(rest: Step[], step: Step): Step[] {
  if (step.type === 'intro') return rest
  const again = { ...step, retry: true } as Step
  return [...rest.slice(0, 3), again, ...rest.slice(3)]
}

/** 選項：優先放你以前真的選錯過的、長得像的，再放其他認識的字。 */
export function options(k: Kana, introduced: Set<string>, logs: Log[], rng: Rng = Math.random, n = 4): Kana[] {
  const mixed = logs.filter((l) => l.item === k.id && !l.ok && l.picked).map((l) => kanaById.get(l.picked!))
  const alike = k.similar.map((x) => kanaByChar.get(x.kana))
  const known = shuffle(KANA.filter((x) => introduced.has(x.id)), rng)
  const rest = shuffle(KANA.filter((x) => x.lesson === k.lesson), rng)
  const seen = new Set<Kana>([k])
  for (const c of [...shuffle([...mixed.slice(-4), ...alike], rng), ...known, ...rest]) { if (seen.size >= n) break; if (c) seen.add(c) }
  return shuffle([...seen], rng)
}
