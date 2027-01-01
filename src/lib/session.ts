import type { Theme } from './theme'
import { gives, has, KANA, kanaByChar, kanaById, sound, wordsUsing, type Kana, type Lesson, type Word } from './content'
import { dayOf, isDue, recall, type Log, type Mode, type Progress, type Skill } from './srs'

export const REVIEW_CAP = 40
/** 每天最多學寫幾個字；複習已經很多的那天不加。 */
export const WRITE_NEW = 3, WRITE_ROOM = 25
export interface Settings { newPerDay: number; answer: 'choice' | 'type'; write: boolean; theme: Theme }
export const DEFAULTS: Settings = { newPerDay: 5, answer: 'choice', write: true, theme: 'auto' }
export type Step =
  | { type: 'intro'; kana: Kana }
  | { type: 'ask'; phase: Phase; kana: Kana; skill: Skill; mode: Mode; retry?: boolean; among?: Kana[] }
  | { type: 'write'; phase: Phase; kana: Kana; trace: boolean; retry?: boolean }
  | { type: 'word'; phase: Phase; word: Word; retry?: boolean }
  | { type: 'game'; phase: 'game'; fresh: Kana[] }
export type Phase = 'review' | 'write' | 'new' | 'quiz' | 'drill' | 'skip' | 'game'
type Cards = Map<string, Progress>
type Rng = () => number

export const shuffle = <T,>(a: T[], rng: Rng = Math.random): T[] => {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]] }
  return r
}

export interface Plan { reviews: Progress[]; later: number; fresh: Kana[]; writes: Kana[] }
/** 今天要做什麼。積得太多時，先做最容易忘的，其餘留到之後幾天，也先不加新字。 */
export function planToday(cards: Cards, s: Settings, now: number): Plan {
  const due = [...cards.values()].filter((p) => kanaById.has(p.item) && isDue(p, now) && (s.write || p.skill !== 'write')).sort((a, b) => recall(a, now) - recall(b, now))
  const reviews = due.slice(0, REVIEW_CAP), later = due.length - reviews.length
  const learned = (k: Kana) => cards.has(`${k.id}:read`) || cards.has(`${k.id}:listen`)
  const today = KANA.filter((k) => ['read', 'listen'].some((x) => { const p = cards.get(`${k.id}:${x}`); return p && !p.skipped && dayOf(p.created) === dayOf(now) })).length
  const fresh = later > 0 ? [] : KANA.filter((k) => !learned(k)).slice(0, Math.max(0, s.newPerDay - today))
  // 先會讀，隔天再學寫。只學寫清音：濁音和拗音都是同樣的字形
  const wrote = [...cards.values()].filter((p) => p.skill === 'write' && dayOf(p.created) === dayOf(now)).length
  const room = s.write && later === 0 && reviews.length <= WRITE_ROOM ? Math.max(0, WRITE_NEW - wrote) : 0
  const writes = KANA.filter((k) => {
    const p = cards.get(`${k.id}:read`)
    return k.kind === 'seion' && p && !cards.has(`${k.id}:write`) && dayOf(p.created) < dayOf(now)
  }).slice(0, room)
  return { reviews, later, fresh, writes }
}
/** 粗略估計分鐘數：每題約 7 秒，寫字複習 12 秒，新字介紹 15 秒，學寫一個字 30 秒，最後的小遊戲一分鐘。 */
export const minutes = (p: Plan) => Math.max(1, Math.round((p.reviews.reduce((n, r) => n + (r.skill === 'write' ? 12 : 7), 0) + p.writes.length * 30 + p.fresh.length * 15 + (p.fresh.length * 3 + 6) * 7 + 60) / 60))

const readMode = (p: Progress | undefined, s: Settings): Mode => {
  if (s.answer === 'type') return 'type'
  return !p || (p.stability < 14 && p.reps % 2 === 1) ? 'choice' : 'flash'
}

/** 促音、長音一對詞輪流考，不然答案永遠是長的那個。 */
const variant = (k: Kana, rng: Rng) => (k.pair && rng() < 0.5 ? kanaById.get(`${k.id}-x`)! : k)
/** 進度記在原本那個字上。 */
export const itemOf = (k: Kana) => k.id.replace(/-x$/, '')

export function buildSession(plan: Plan, cards: Cards, logs: Log[], s: Settings, rng: Rng = Math.random): Step[] {
  const out: Step[] = []
  for (const p of shuffle(plan.reviews.filter((x) => x.skill !== 'write'), rng))
    out.push({ type: 'ask', phase: 'review', kana: variant(kanaById.get(p.item)!, rng), skill: p.skill, mode: p.skill === 'listen' ? 'listen' : readMode(p, s) })
  for (const p of shuffle(plan.reviews.filter((x) => x.skill === 'write'), rng)) out.push({ type: 'write', phase: 'write', kana: kanaById.get(p.item)!, trace: false })
  for (const kana of plan.writes) out.push({ type: 'write', phase: 'write', kana, trace: true })
  const ask = (kana: Kana, skill: Skill): Step => ({ type: 'ask', phase: 'new', kana: variant(kana, rng), skill, mode: skill === 'listen' ? 'listen' : readMode(undefined, s) })
  // 每次認識兩個，馬上考，再考前一組，不會一口氣塞五個
  for (let i = 0; i < plan.fresh.length; i += 2) {
    const pair = plan.fresh.slice(i, i + 2), before = plan.fresh.slice(Math.max(0, i - 2), i)
    out.push(...pair.map((kana): Step => ({ type: 'intro', kana })))
    out.push(...[...pair].reverse().map((k) => ask(k, 'read')), ...shuffle([...pair.map((k) => ask(k, 'listen')), ...before.map((k) => ask(k, 'read'))], rng))
  }
  out.push(...quickTest(cards, logs, plan.fresh, s, rng, 6))
  // 學過四個字以上，最後玩一個小遊戲
  if (KANA.filter((k) => !k.pair && (cards.has(`${k.id}:read`) || plan.fresh.includes(k))).length >= 4) out.push({ type: 'game', phase: 'game', fresh: plan.fresh })
  return out
}

/** 遊戲前的快速測驗：今天的新字、最弱的舊字，加上幾個真詞。 */
export function quickTest(cards: Cards, logs: Log[], fresh: Kana[], s: Settings, rng: Rng = Math.random, size = 10): Step[] {
  const known = KANA.filter((k) => cards.has(`${k.id}:read`) || fresh.includes(k))
  if (!known.length) return []
  const words = wordsUsing(new Set(known.map(gives)))
  const touches = (w: Word) => (fresh.length ? fresh : weakest(cards, logs, 5)).some((k) => has(w, k))
  const pick = shuffle(words, rng).sort((a, b) => Number(touches(b)) - Number(touches(a))).slice(0, Math.min(4, size / 2))
  const pool = [...shuffle(fresh, rng), ...weakest(cards, logs, size)].filter((k, i, a) => a.indexOf(k) === i).slice(0, size - pick.length)
  return shuffle<Step>([
    ...pool.map((kana, i): Step => {
      const skill: Skill = i % 2 ? 'listen' : 'read'
      return { type: 'ask', phase: 'quiz', kana: variant(kana, rng), skill, mode: skill === 'listen' ? 'listen' : s.answer === 'type' ? 'type' : 'flash' }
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
  if (step.type === 'intro' || step.type === 'game') return rest
  const again = { ...step, retry: true, ...(step.type === 'write' && { trace: true }) } as Step
  return [...rest.slice(0, 3), again, ...rest.slice(3)]
}

/** 單個假名、拗音、成對的詞，各自和同類的放在一起。 */
const shape = (k: Kana) => (k.kind === 'yoon' ? 'yoon' : k.kind === 'sokuon' || k.kind === 'long' ? 'pair' : 'one')

/** 選項只放同一種假名（平假名或片假名）：優先放你以前真的選錯過的、長得像的，再放其他認識的字。讀音相同的不會同時出現。 */
export function options(k: Kana, introduced: Set<string>, logs: Log[], rng: Rng = Math.random, n = 4, among?: Kana[]): Kana[] {
  if (among) return shuffle(among, rng)
  if (shape(k) === 'pair') return shuffle([kanaById.get(itemOf(k))!, kanaById.get(`${itemOf(k)}-x`)!], rng)
  const mixed = logs.filter((l) => l.item === k.id && !l.ok && l.picked).map((l) => kanaById.get(l.picked!))
  const alike = k.similar.map((x) => kanaByChar.get(x.kana))
  const known = shuffle(KANA.filter((x) => introduced.has(x.id) && x.script === k.script), rng)
  const near = shuffle(KANA.filter((x) => Math.abs(x.lesson - k.lesson) <= 1), rng).sort((a, b) => Math.abs(a.lesson - k.lesson) - Math.abs(b.lesson - k.lesson))
  const out = [k], used = new Set([sound(k)])
  for (const c of [...shuffle([...mixed.slice(-4), ...alike], rng), ...known, ...near]) {
    if (out.length >= n) break
    if (c && c.kind !== 'historic' && shape(c) === shape(k) && c.script === k.script && !used.has(sound(c))) { out.push(c); used.add(sound(c)) }
  }
  return shuffle(out, rng)
}

/** 跳級測試：每個字看一次、聽一次，都對才算會。成對的詞兩個都要考。 */
export function skipTest(lessons: Lesson[], s: Settings, rng: Rng = Math.random): Step[] {
  return lessons.flatMap(({ kana }) => {
    const all = kana.flatMap((k) => (k.pair ? [k, kanaById.get(`${k.id}-x`)!] : [k]))
    const ask = (skill: Skill) => shuffle(all, rng).map((k): Step => ({ type: 'ask', phase: 'skip', kana: k, skill, mode: skill === 'listen' ? 'listen' : s.answer === 'type' ? 'type' : 'choice' }))
    return [...ask('read'), ...ask('listen')]
  })
}

/** 專練寫字：還沒寫過的、最不熟的先來。 */
export function writeDrill(cards: Cards, n = 6): Step[] {
  const st = (k: Kana) => cards.get(`${k.id}:write`)?.stability ?? 0
  return KANA.filter((k) => k.kind === 'seion' && cards.has(`${k.id}:read`)).sort((a, b) => st(a) - st(b)).slice(0, n)
    .map((kana) => ({ type: 'write', phase: 'drill', kana, trace: !cards.has(`${kana.id}:write`) }))
}
