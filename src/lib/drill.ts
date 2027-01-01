/** 易混字、易混音專練：從學過的字裡出題，你實際答錯過的組合會多出。 */
import { KANA, kanaByChar, kanaById, sound, type Kana } from './content'
import { itemOf, shuffle, type Step } from './session'
import type { Log, Progress } from './srs'

const LOOKS = ['ぬめ', 'るろ', 'れねわ', 'はほ', 'さきち', 'あお', 'いり', 'シツ', 'ソン', 'クケタ', 'スヌ', 'コユ', 'チテ', 'ナメ', 'マム', 'フワウ', 'ラヲ', 'ルレ', 'アマ']
const SOUNDS = ['なら', 'にり', 'ぬる', 'ねれ', 'のろ', 'かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ', 'ただ', 'てで', 'とど', 'はば', 'ひび', 'ふぶ', 'へべ', 'ほぼ', 'ばぱ', 'びぴ', 'ぶぷ', 'べぺ', 'ぼぽ']
export type DrillKind = 'looks' | 'sounds'
export interface Group { kana: Kana[]; missed: number }
type Cards = Map<string, Progress>

/** 最近的作答裡，這幾個字互相選錯了幾次。 */
const mixUps = (g: Kana[], logs: Log[], kind: DrillKind) => {
  const ids = new Set(g.map((k) => k.id))
  return logs.slice(-600).filter((l) => !l.ok && l.picked && ids.has(l.picked) && g.some((k) => k.id !== l.picked && itemOf(k) === l.item) && (kind === 'looks' ? l.skill === 'read' : l.skill === 'listen')).length
}

export function groups(kind: DrillKind, cards: Cards, logs: Log[]): Group[] {
  const known = (k: Kana) => cards.has(`${itemOf(k)}:read`)
  const sets = (kind === 'looks' ? LOOKS : SOUNDS).map((g) => [...g].map((c) => kanaByChar.get(c)!))
  if (kind === 'sounds') for (const k of KANA) if (k.pair) sets.push([k, kanaById.get(`${k.id}-x`)!])
  // 你自己常選錯、但不在上面清單裡的組合
  const inSet = (a: Kana, b: Kana) => sets.some((g) => g.includes(a) && g.includes(b))
  for (const l of logs.slice(-600)) {
    if (l.ok || !l.picked || (l.skill === 'listen') !== (kind === 'sounds')) continue
    const a = kanaById.get(l.item), b = kanaById.get(l.picked)
    if (a && b && a !== b && !a.pair && !b.pair && sound(a) !== sound(b) && !inSet(a, b)) sets.push([a, b])
  }
  return sets.map((g) => g.filter(known)).filter((g) => g.length > 1).map((kana) => ({ kana, missed: mixUps(kana, logs, kind) }))
    .sort((a, b) => b.missed - a.missed)
}

export function buildDrill(kind: DrillKind, cards: Cards, logs: Log[], rng = Math.random, size = 14): Step[] {
  const all = groups(kind, cards, logs)
  if (!all.length) return []
  const out: Step[] = [], seen = new Map<Group, number>()
  while (out.length < size) {
    // 每組的比重：沒錯過是 1，每錯一次加 2；已經出過的往後排
    const w = all.map((g) => (1 + 2 * Math.min(5, g.missed)) / (1 + 2 * (seen.get(g) ?? 0)))
    let r = rng() * w.reduce((a, b) => a + b, 0), i = 0
    while (i < all.length - 1 && (r -= w[i]) > 0) i++
    const g = all[i], n = seen.get(g) ?? 0
    seen.set(g, n + 1)
    const last = out.at(-1), pool = shuffle(g.kana, rng), kana = pool.find((k) => last?.type !== 'ask' || last.kana !== k)!
    const listen = kind === 'sounds' || n % 2 === 1
    out.push({ type: 'ask', phase: 'drill', kana, skill: listen ? 'listen' : 'read', mode: listen ? 'listen' : 'choice', among: g.kana })
  }
  return out
}
