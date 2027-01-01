/** 作答怎麼影響進度：練習和遊戲共用同一套規則。 */
import type { Store } from './store'
import { grade, gradeWrite, isDue, schedule, usualTime, type Mode, type Skill } from './srs'

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
export interface Answer {
  item: string; skill: Skill; mode: Mode; ok: boolean; rt: number; picked?: string
  /** 寫字：筆順和方向都對。 */
  clean?: boolean
  /** 只留紀錄，不影響排程（例如重考、整個詞）。 */
  logOnly?: boolean
}
/** 每個字每種能力，一次練習只有第一次作答影響排程；還沒到期的字，答對不提前加長間隔，答錯才重新安排。 */
export function score(store: Store, scored: Set<string>, a: Answer, now = Date.now()) {
  const { item, skill, mode, ok, rt, picked } = a, id = `${item}:${skill}`, prev = store.cards.get(id)
  const first = !a.logOnly && !scored.has(id), count = first && (!ok || !prev || isDue(prev, now))
  const rating = mode === 'write' ? gradeWrite(ok, a.clean !== false) : grade(ok, rt, usualTime(store.logs, mode), !prev)
  if (first) scored.add(id)
  return store.record({ id: uid(), item, skill, mode, ok, rt, at: now, picked, ...(count && { rating }) }, count ? schedule(prev, item, skill, rating, now) : undefined)
}
