/** 三個小遊戲的出題。只用學過的字，較弱的字多出。 */
import { KANA, kanaById, originOf, sound, type Kana } from './content'
import { shuffle } from './session'
import { dayOf, type Log, type Progress } from './srs'

export type GameKind = 'match' | 'fast' | 'fall'
export const GAMES: { id: GameKind; name: string; text: string }[] = [
  { id: 'match', name: '配對翻牌', text: '翻開兩張，找出同一個音，或假名和它的漢字。' },
  { id: 'fast', name: '限時快認', text: '60 秒內，看你能讀出幾個字。' },
  { id: 'fall', name: '假名落下', text: '落地之前，選出正確的讀音。' },
]
/** 至少要學過幾個字才玩得起來。 */
export const NEED = 4
type Cards = Map<string, Progress>
type Rng = () => number

/** 單個假名和拗音；促音、長音那些成對的詞太長，不放進遊戲。 */
export const playable = (cards: Cards, fresh: Kana[] = []) => KANA.filter((k) => !k.pair && (cards.has(`${k.id}:read`) || fresh.includes(k)))

/** 抽籤的份量：記得越不牢、最近錯越多，越容易抽到。 */
export function weigh(k: Kana, cards: Cards, misses: Map<string, number>): number {
  const s = Math.min(cards.get(`${k.id}:read`)?.stability ?? 1, cards.get(`${k.id}:listen`)?.stability ?? 1)
  return (1 + 6 / (1 + s / 3)) * (1 + Math.min(4, misses.get(k.id) ?? 0))
}
const missesOf = (logs: Log[]) => {
  const m = new Map<string, number>()
  logs.slice(-300).forEach((l) => { if (!l.ok) m.set(l.item, (m.get(l.item) ?? 0) + 1) })
  return m
}
/** 一個個抽，最近出過的先不重複。 */
export function drawer(pool: Kana[], cards: Cards, logs: Log[], rng: Rng = Math.random) {
  const miss = missesOf(logs), recent: Kana[] = [], gap = Math.min(6, pool.length - 1)
  return {
    /** 遊戲裡剛答錯的字，等一下再出現。 */
    missed: (k: Kana) => miss.set(k.id, (miss.get(k.id) ?? 0) + 1),
    draw(): Kana {
      const can = pool.filter((k) => !recent.includes(k)), w = can.map((k) => weigh(k, cards, miss))
      let r = rng() * w.reduce((a, b) => a + b, 0), i = 0
      while (i < can.length - 1 && (r -= w[i]) > 0) i++
      recent.push(can[i]); if (recent.length > gap) recent.shift()
      return can[i]
    },
  }
}

export interface Card { key: string; text: string; kana: Kana; origin: boolean }
export type MatchKind = 'kana' | 'origin'
/** 翻牌可以用的字：平假名配片假名要兩個都學過；配漢字不能有兩個字用同一個漢字。 */
export function matchable(kind: MatchKind, cards: Cards, fresh: Kana[] = []): Kana[] {
  const ok = playable(cards, fresh), ids = new Set(ok.map((k) => k.id))
  return kind === 'kana' ? ok.filter((k) => k.script === 'katakana' && ids.has(k.id.slice(3))) : ok.filter((k) => k.kind === 'seion' && originOf(k))
}
export function dealMatch(kind: MatchKind, cards: Cards, logs: Log[], n = 6, fresh: Kana[] = [], rng: Rng = Math.random): Card[] {
  const d = drawer(matchable(kind, cards, fresh), cards, logs, rng), picked: Kana[] = [], sounds = new Set<string>(), origins = new Set<string>()
  for (let i = 0; i < 200 && picked.length < n; i++) {
    const k = d.draw(), o = originOf(k) ?? ''
    if (sounds.has(sound(k)) || (kind === 'origin' && origins.has(o))) continue
    picked.push(k); sounds.add(sound(k)); origins.add(o)
  }
  return shuffle(picked.flatMap((k): Card[] => [
    { key: `${k.id}-1`, text: k.kana, kana: k, origin: false },
    kind === 'kana' ? { key: `${k.id}-2`, text: kanaById.get(k.id.slice(3))!.kana, kana: k, origin: false } : { key: `${k.id}-2`, text: originOf(k)!, kana: k, origin: true },
  ]), rng)
}

/** 今天任務最後玩哪一個：每天輪流。 */
export const gameOfDay = (now: number): GameKind => GAMES[((dayOf(now) % 3) + 3) % 3].id

/** 落下的速度：前面慢，每答對幾個快一點。秒數是從頂端到落地。 */
export const fallSeconds = (done: number) => Math.max(3.2, 8 - done * 0.14)
export const spawnSeconds = (done: number) => Math.max(1.7, 4 - done * 0.07)
