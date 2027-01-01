/** 五十音熟悉度：把練習、測驗、專練和遊戲的結果合成一個百分比。只算單個假名，詞（包括促音、長音那些成對的詞）不算。 */
import { KANA, type Kana, type Kind, type Script } from './content'
import { recall, type Log, type Mode, type Progress } from './srs'

/** 濁音和拗音是從清音變來的，會了清音就不難，所以份量較輕。 */
const SHARE: Partial<Record<Kind, number>> = { seion: 1, dakuon: 0.5, handakuon: 0.5, yoon: 0.3 }
/** 翻卡是自己說記得，翻牌有運氣，都只算半次。 */
const TRUST: Partial<Record<Mode, number>> = { flash: 0.5, match: 0.5 }
const RECENT = 12, FADE = 0.85, FULL_RIGHT = 15, ENOUGH = 10, FULL_DAYS = 30

/** 記得多牢：估計能記住 30 天就滿分。還沒到複習日不會降，過了很久沒練才慢慢降。 */
const hold = (p: Progress | undefined, now: number) => (p ? Math.min(1, Math.log1p(p.stability) / Math.log1p(FULL_DAYS)) * Math.min(1, recall(p, now) / 0.9) : 0)

/** 一個假名，0 到 1。logs 是這個字自己的紀錄，從舊到新。 */
export function familiarity(read: Progress | undefined, listen: Progress | undefined, logs: Log[], now: number): number {
  if (!read && !listen) return 0
  let right = 0, good = 0, all = 0
  logs.forEach((l, i) => {
    const t = TRUST[l.mode] ?? 1, w = i < logs.length - RECENT ? 0 : t * FADE ** (logs.length - 1 - i)
    if (l.ok) { right += t; good += w }
    all += w
  })
  const rate = all ? good / all : 0
  return 0.5 * (0.6 * hold(read, now) + 0.4 * hold(listen, now)) + 0.3 * rate * Math.min(1, right / ENOUGH) + 0.2 * Math.min(1, right / FULL_RIGHT)
}

const COUNTED = KANA.filter((k) => !k.pair && SHARE[k.kind])
export interface Familiar { total: number; hiragana: number; katakana: number }
/** 全部、平假名、片假名各一個百分比，0 到 100。 */
export function familiar(cards: Map<string, Progress>, logs: Log[], now: number): Familiar {
  const by = new Map<string, Log[]>()
  for (const l of logs) { const a = by.get(l.item); if (a) a.push(l); else by.set(l.item, [l]) }
  const sum = { hiragana: 0, katakana: 0 }, full = { hiragana: 0, katakana: 0 }
  for (const k of COUNTED) {
    const w = SHARE[k.kind]!, s: Script = k.script
    full[s] += w; sum[s] += w * familiarity(cards.get(`${k.id}:read`), cards.get(`${k.id}:listen`), by.get(k.id) ?? [], now)
  }
  return { total: (sum.hiragana + sum.katakana) / (full.hiragana + full.katakana) * 100, hiragana: sum.hiragana / full.hiragana * 100, katakana: sum.katakana / full.katakana * 100 }
}
export const familiarOf = (k: Kana, cards: Map<string, Progress>, logs: Log[], now: number) => familiarity(cards.get(`${k.id}:read`), cards.get(`${k.id}:listen`), logs.filter((l) => l.item === k.id), now) * 100
/** 留一位小數，練一點點也看得到在漲；無條件捨去，沒真的滿就不會寫 100。 */
export const percent = (n: number) => `${(Math.floor(n * 10 + 1e-6) / 10).toFixed(1).replace(/\.0$/, '')}%`
