import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { evolutionOf, glyphs, KANA, kanaById, WORDS, wordsFor, wordsUsing } from '../src/lib/content'
import { isCorrect, romaji } from '../src/lib/romaji'
import { buildSession, DEFAULTS, options, planToday, quickTest, requeue, REVIEW_CAP, type Step } from '../src/lib/session'
import { dayOf, grade, isDue, level, schedule, usualTime, type Log, type Progress, type Skill } from '../src/lib/srs'
import { fromFile, indexedDb, merge, Store, toFile } from '../src/lib/store'

const NOW = new Date(2027, 0, 10, 20).getTime(), DAY = 86400000
const rng = () => 0.42
const learn = (ids: string[], at: number, rating: 1 | 2 | 3 | 4 = 3) => new Map<string, Progress>(
  ids.flatMap((id) => (['read', 'listen'] as Skill[]).map((s) => { const p = schedule(undefined, id, s, rating, at); return [p.id, p] as const })))
const log = (o: Partial<Log>): Log => ({ id: Math.random().toString(), item: 'a', skill: 'read', mode: 'choice', ok: true, rt: 2000, at: NOW, ...o })

describe('答案判定', () => {
  it.each([['し', 'shi'], ['し', 'si'], ['し', 'SHI'], ['し', ' ｓｉ '], ['ち', 'ti'], ['つ', 'tu'], ['つ', 'tsu'], ['ふ', 'hu'], ['ふ', 'fu'], ['すし', 'susi'], ['すし', 'sushi'], ['あい', 'a i']])('%s 接受 %s', (k, v) => expect(isCorrect(k, v)).toBe(true))
  it.each([['し', 'chi'], ['し', 's'], ['し', ''], ['あ', 'o'], ['すし', 'sush'], ['さ', 'ki']])('%s 不接受 %s', (k, v) => expect(isCorrect(k, v)).toBe(false))
})

describe('自動評分', () => {
  it('答錯一定是重來', () => expect(grade(false, 300, 2000, false)).toBe(1))
  it('越快分數越高', () => expect([5000, 2000, 900].map((t) => grade(true, t, 2000, false))).toEqual([2, 3, 4]))
  it('新字再快也只給良好', () => expect(grade(true, 300, 2000, true)).toBe(3))
  it('以自己的速度為準，答錯的和太少的樣本不算', () => {
    expect(usualTime([log({ rt: 9000 })], 'choice')).toBe(2800)
    const many = Array.from({ length: 10 }, () => log({ rt: 1500 }))
    expect(usualTime([...many, log({ ok: false, rt: 9999 })], 'choice')).toBe(1500)
  })
})

describe('排程', () => {
  it('答對間隔變長，答錯間隔大幅縮短', () => {
    let p = schedule(undefined, 'a', 'read', 3, NOW), last = 0
    for (let i = 0; i < 4; i++) { expect(p.due - p.last).toBeGreaterThan(last); last = p.due - p.last; p = schedule(p, 'a', 'read', 3, p.due) }
    const bad = schedule(p, 'a', 'read', 1, p.due)
    expect(bad.due - bad.last).toBeLessThanOrEqual(7 * DAY)
    expect(bad.lapses).toBe(1)
    const first = schedule(undefined, 'a', 'read', 1, NOW)
    expect(Math.round((first.due - NOW) / DAY)).toBe(1)
    expect(bad.created).toBe(NOW)
  })
  it('一天從凌晨四點算起', () => {
    expect(dayOf(new Date(2027, 0, 11, 1).getTime())).toBe(dayOf(NOW))
    expect(dayOf(new Date(2027, 0, 11, 5).getTime())).toBe(dayOf(NOW) + 1)
  })
  it('到期當天早上就能複習', () => { const p = { ...schedule(undefined, 'a', 'read', 3, NOW), due: NOW + 3 * 3600000 }; expect(isDue(p, NOW - 8 * 3600000)).toBe(true) })
  it('認讀和聽辨都熟才算熟', () => {
    const a = { ...schedule(undefined, 'a', 'read', 3, NOW), stability: 50 }
    expect([level(), level(a), level(a, { ...a, stability: 6 }), level(a, a)]).toEqual([0, 1, 2, 3])
  })
})

describe('今日任務', () => {
  it('第一天：五個新字，沒有複習', () => {
    const p = planToday(new Map(), DEFAULTS, NOW)
    expect([p.reviews.length, p.later, p.fresh.map((k) => k.kana).join('')]).toEqual([0, 0, 'あいうえお'])
  })
  it('做到一半離開，再回來只補剩下的新字', () => expect(planToday(learn(['a', 'i'], NOW), DEFAULTS, NOW).fresh.map((k) => k.kana).join('')).toBe('うえお'))
  it('今天學滿了就不再加', () => expect(planToday(learn(['a', 'i', 'u', 'e', 'o'], NOW), DEFAULTS, NOW).fresh).toEqual([]))
  it('漏掉很多天：有上限、最易忘的在前、不加新字', () => {
    const many = new Map<string, Progress>()
    KANA.forEach((k, i) => (['read', 'listen', 'write'] as Skill[]).forEach((s) => many.set(`${k.id}:${s}`, { ...schedule(undefined, k.id, s, 3, NOW - 60 * DAY), stability: 1 + i })))
    const p = planToday(many, DEFAULTS, NOW)
    expect([p.reviews.length, p.later, p.fresh.length]).toEqual([REVIEW_CAP, 5, 0])
    expect(p.reviews[0].item).toBe('a')
  })
  it('整次練習：先複習，再新字，最後測驗；新字一定先介紹才考', () => {
    const cards = learn(['a', 'i', 'u', 'e', 'o'], NOW - 5 * DAY), plan = planToday(cards, DEFAULTS, NOW)
    const steps = buildSession(plan, cards, [], DEFAULTS, rng)
    const phase = (s: Step) => (s.type === 'intro' ? 1 : { review: 0, new: 1, quiz: 2 }[s.phase])
    expect(steps.map(phase)).toEqual([...steps.map(phase)].sort())
    const known = new Set(['a', 'i', 'u', 'e', 'o'])
    for (const s of steps) {
      if (s.type === 'intro') known.add(s.kana.id)
      else if (s.type === 'ask') expect(known.has(s.kana.id)).toBe(true)
      else expect([...s.word.kana].every((c) => KANA.some((k) => k.kana === c && known.has(k.id)))).toBe(true)
    }
    plan.fresh.forEach((k) => (['read', 'listen'] as Skill[]).forEach((sk) => expect(steps.some((s) => s.type === 'ask' && s.phase === 'new' && s.kana === k && s.skill === sk)).toBe(true)))
    expect(steps.some((s) => s.type === 'word')).toBe(true)
  })
  it('第一課就有真詞', () => expect(quickTest(new Map(), [], KANA.slice(0, 5), DEFAULTS, rng).filter((s) => s.type === 'word')).toHaveLength(4))
  it('答錯的字隔三題再出現', () => {
    const q = quickTest(new Map(), [], KANA.slice(0, 5), DEFAULTS, rng), r = requeue(q.slice(1), q[0])
    expect(r).toHaveLength(q.length)
    expect(r[3]).toMatchObject({ ...q[0], retry: true })
    expect(requeue([], q[0])).toHaveLength(1)
  })
  it('選項有正解、不重複，並放進以前選錯的字', () => {
    for (const k of KANA) {
      const o = options(k, new Set(['a']), [log({ item: k.id, ok: false, picked: k.id === 'so' ? 'sa' : 'so' })])
      expect(o).toContain(k); expect(new Set(o).size).toBe(4); expect(o.map((x) => x.id)).toContain(k.id === 'so' ? 'sa' : 'so')
    }
  })
})

describe('進度保存', () => {
  it('寫進去、重開還在；匯出再匯入到另一台一樣', async () => {
    const s = new Store(await indexedDb('t1')); await s.init()
    await s.record(log({ id: 'x' }), schedule(undefined, 'a', 'read', 3, NOW)); await s.setMeta({ settings: { newPerDay: 3, answer: 'type' } })
    const again = new Store(await indexedDb('t1')); await again.init()
    expect(again.cards.get('a:read')?.reps).toBe(1); expect(again.meta.settings.newPerDay).toBe(3)
    const other = new Store(await indexedDb('t2')); await other.init()
    await other.importFile(toFile(s.snapshot(), NOW))
    expect(other.cards).toEqual(s.cards); expect(other.logs).toEqual(s.logs); expect(other.meta.settings).toEqual(s.meta.settings)
    const reopened = new Store(await indexedDb('t2')); await reopened.init()
    expect(reopened.cards).toEqual(s.cards)
  })
  it('匯入舊備份不會蓋掉新進度', () => {
    const old = schedule(undefined, 'a', 'read', 3, NOW), fresh = schedule(old, 'a', 'read', 3, NOW + DAY)
    const m = merge({ cards: [fresh], logs: [log({ id: '1' })], meta: {} }, { cards: [old], logs: [log({ id: '1' }), log({ id: '2' })], meta: {} })
    expect(m.cards).toEqual([fresh]); expect(m.logs).toHaveLength(2)
  })
  it.each(['', '{}', '[]', 'null', '{"app":"kana-website","version":1,"cards":[{"id":"a:read"}],"logs":[]}', '{"app":"kana-website","version":9,"cards":[],"logs":[]}'])('拒絕壞檔案 %s', (t) => expect(() => fromFile(t)).toThrow())
})

describe('內容資料', () => {
  it.each(KANA)('$kana 資料齊全', (k) => {
    expect(romaji(k.kana)).toBe(k.romaji)
    expect(evolutionOf(k.kana)?.kanji).toBe(k.origin)
    expect(evolutionOf(k.kana)?.sources.length).toBeGreaterThan(0)
    evolutionOf(k.kana)?.references?.items.forEach((r) => expect(existsSync(`public/${r.src}`)).toBe(true))
    expect(glyphs[k.kana].length).toBeGreaterThan(0)
    expect(existsSync(`public/audio/k-${k.id}.mp3`)).toBe(true)
    const w = wordsFor(k)
    expect(w.length).toBeGreaterThanOrEqual(2)
    w.forEach((x) => [...x.kana].forEach((c) => expect(KANA.find((y) => y.kana === c)!.lesson).toBeLessThanOrEqual(k.lesson)))
  })
  it('例詞都有音檔，也都學得到', () => {
    WORDS.forEach((w) => expect(existsSync(`public/audio/w-${w.id}.mp3`), w.id).toBe(true))
    expect(wordsUsing(new Set(KANA.map((k) => k.kana)))).toHaveLength(WORDS.length)
    expect(kanaById.size).toBe(KANA.length)
  })
})
