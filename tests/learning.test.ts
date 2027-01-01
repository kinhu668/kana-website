import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { evolutionOf, gives, glyphs, KANA, kanaById, LESSONS, WORDS, wordsFor, wordsUsing, type Kana } from '../src/lib/content'
import { buildDrill, groups } from '../src/lib/drill'
import { isCorrect, romaji } from '../src/lib/romaji'
import { buildSession, DEFAULTS, minutes, options, planToday, quickTest, requeue, REVIEW_CAP, skipTest, type Step } from '../src/lib/session'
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
    KANA.slice(0, 15).forEach((k, i) => (['read', 'listen', 'write'] as Skill[]).forEach((s) => many.set(`${k.id}:${s}`, { ...schedule(undefined, k.id, s, 3, NOW - 60 * DAY), stability: 1 + i })))
    const p = planToday(many, DEFAULTS, NOW)
    expect([p.reviews.length, p.later, p.fresh.length]).toEqual([REVIEW_CAP, 5, 0])
    expect(p.reviews[0].item).toBe('a')
  })
  it('整次練習：先複習，再新字，最後測驗；新字一定先介紹才考', () => {
    const cards = learn(['a', 'i', 'u', 'e', 'o'], NOW - 5 * DAY), plan = planToday(cards, DEFAULTS, NOW)
    const steps = buildSession(plan, cards, [], DEFAULTS, rng)
    const phase = (s: Step) => (s.type === 'intro' ? 1 : { review: 0, write: 0.5, new: 1, quiz: 2, drill: 9, skip: 9 }[s.phase])
    expect(steps.map(phase)).toEqual([...steps.map(phase)].sort())
    const known = new Set(['a', 'i', 'u', 'e', 'o'])
    for (const s of steps) {
      if (s.type === 'intro') known.add(s.kana.id)
      else if (s.type === 'ask') expect(known.has(s.kana.id)).toBe(true)
      else if (s.type === 'word') expect([...s.word.kana].every((c) => KANA.some((k) => k.kana === c && known.has(k.id)))).toBe(true)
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
    for (const k of KANA.slice(0, 15)) {
      const o = options(k, new Set(['a']), [log({ item: k.id, ok: false, picked: k.id === 'so' ? 'sa' : 'so' })])
      expect(o).toContain(k); expect(new Set(o).size).toBe(4); expect(o.map((x) => x.id)).toContain(k.id === 'so' ? 'sa' : 'so')
    }
  })
})

describe('進度保存', () => {
  it('寫進去、重開還在；匯出再匯入到另一台一樣', async () => {
    const s = new Store(await indexedDb('t1')); await s.init()
    await s.record(log({ id: 'x' }), schedule(undefined, 'a', 'read', 3, NOW)); await s.setMeta({ settings: { newPerDay: 3, answer: 'type', write: false } })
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
  const alone = new Set(['びゅ', 'ひゅ', 'ぴゅ', 'を', 'びゃ', 'おばあさん'])
  it.each(KANA)('$kana 資料齊全', (k) => {
    if (k.kana !== 'ぢ' && k.kana !== 'づ') expect(romaji(k.kana)).toBe(k.romaji)
    expect(isCorrect(k.kana, k.romaji)).toBe(true)
    expect(existsSync(`public/audio/k-${k.id}.mp3`)).toBe(true)
    if (k.kind === 'seion') {
      expect(evolutionOf(k.kana)?.kanji).toBe(k.origin)
      expect(evolutionOf(k.kana)?.sources.length).toBeGreaterThan(0)
      evolutionOf(k.kana)?.references?.items.forEach((r) => expect(existsSync(`public/${r.src}`)).toBe(true))
    }
    if (k.base) expect(kanaById.get(k.base)!.lesson).toBeLessThan(k.lesson)
    if (k.pair) { expect(romaji(k.pair.kana)).toBe(k.pair.romaji); expect(existsSync(`public/audio/k-${k.id}-x.mp3`)).toBe(true) }
    if (!k.pair && k.kind !== 'yoon') expect(glyphs[k.kana].length).toBeGreaterThan(0)
    const w = wordsFor(k)
    expect(w.length).toBeGreaterThanOrEqual(k.kana === 'みゅ' ? 0 : alone.has(k.kana) ? 1 : 2)
  })
  it('例詞都有音檔，也都學得到', () => {
    WORDS.forEach((w) => expect(existsSync(`public/audio/w-${w.id}.mp3`), w.id).toBe(true))
    expect(wordsUsing(new Set(KANA.map(gives)))).toHaveLength(WORDS.length)
    expect(new Set(KANA.map((k) => k.id)).size).toBe(KANA.length)
  })
  it('長音的詞要學過長音才出現', () => {
    const before = new Set(KANA.filter((k) => k.kind !== 'long').map(gives)), ids = wordsUsing(before).map((w) => w.id)
    for (const x of ['sensei', 'tooi', 'kyou', 'okaasan', 'yakyuu', 'hikouki']) expect(ids).not.toContain(x)
    for (const x of ['kippu', 'chotto', 'shashin', 'kiku', 'au', 'tsukue', 'shiroi']) expect(ids).toContain(x)
  })
  it('全部平假名：46 清音、25 濁音半濁音、33 拗音', () => expect(['seion', 'dakuon', 'handakuon', 'yoon'].map((t) => KANA.filter((k) => k.kind === t).length)).toEqual([46, 20, 5, 33]))
})

describe('新的讀音寫法', () => {
  it.each([['きゃ', 'kya'], ['しゃ', 'sya'], ['じょ', 'zyo'], ['ちゅ', 'tyu'], ['きって', 'kitte'], ['ざっし', 'zassi'], ['ざっし', 'zasshi'], ['まっちゃ', 'matcha'], ['まっちゃ', 'maccha'], ['を', 'o'], ['を', 'wo'], ['ぢ', 'ji'], ['ぢ', 'di'], ['づ', 'zu'], ['づ', 'du'], ['ほんや', "hon'ya"], ['おばあさん', 'obaasan']])('%s 接受 %s', (k, v) => expect(isCorrect(k, v)).toBe(true))
  it.each([['きって', 'kite'], ['おばあさん', 'obasan'], ['きゃ', 'kiya'], ['が', 'ka'], ['ぱ', 'ba']])('%s 不接受 %s', (k, v) => expect(isCorrect(k, v)).toBe(false))
})

describe('出題', () => {
  const everyone = new Set(KANA.map((k) => k.id)), snd = (k: Kana) => (k.kana === 'を' ? 'o' : k.romaji)
  it('選項裡沒有兩個讀音一樣的，也都是同一類', () => {
    for (let n = 0; n < 5; n++) for (const k of KANA) {
      const o = options(k, everyone, [])
      expect(o).toContain(k); expect(o).toHaveLength(k.pair ? 2 : 4); expect(new Set(o.map(snd)).size).toBe(o.length)
      if (k.kind === 'yoon') expect(o.every((x) => x.kind === 'yoon')).toBe(true)
    }
  })
  it('隔天才學寫，每天最多三個，只寫清音；關掉就沒有', () => {
    const a = learn(['a', 'i', 'u', 'e', 'o'], NOW)
    expect(planToday(a, DEFAULTS, NOW).writes).toEqual([])
    expect(planToday(a, DEFAULTS, NOW + DAY).writes.map((k) => k.kana).join('')).toBe('あいう')
    expect(planToday(a, { ...DEFAULTS, write: false }, NOW + DAY).writes).toEqual([])
    expect(planToday(learn(['ga'], NOW), DEFAULTS, NOW + DAY).writes).toEqual([])
  })
  it('跳級通過的字不佔當天的新字', () => {
    const a = learn(['a', 'i'], NOW); a.forEach((p) => { p.skipped = true })
    expect(planToday(a, DEFAULTS, NOW).fresh.map((k) => k.kana).join('')).toBe('うえおかき')
    expect(schedule({ ...a.get('a:read')! }, 'a', 'read', 3, NOW + DAY).skipped).toBe(true)
  })
  it('跳級測試：每個字看一次、聽一次，成對的詞兩個都考', () => {
    const t = skipTest([LESSONS[0], LESSONS.find((l) => l.kana[0].kind === 'sokuon')!], DEFAULTS)
    expect(t).toHaveLength(10 + 16)
    expect(t.every((s) => s.type === 'ask' && s.phase === 'skip')).toBe(true)
  })
  it('寫錯的字重考時先描紅', () => expect(requeue([], { type: 'write', phase: 'write', kana: KANA[0], trace: false })[0]).toMatchObject({ trace: true, retry: true }))
  it('答錯過的組合在專練裡多出', () => {
    const cards = learn(KANA.filter((k) => k.kind === 'seion').map((k) => k.id), NOW)
    const bad = Array.from({ length: 4 }, () => log({ item: 'nu', ok: false, picked: 'me' }))
    expect(groups('looks', cards, bad)[0]).toMatchObject({ missed: 4 })
    const count = (l: Log[]) => Array.from({ length: 40 }, () => buildDrill('looks', cards, l)).flat().filter((s) => s.type === 'ask' && 'ぬめ'.includes(s.kana.kana)).length
    expect(count(bad)).toBeGreaterThan(count([]) * 1.3)
    // 清單以外的混淆也會加進來
    expect(groups('looks', cards, [log({ item: 'ku', ok: false, picked: 'he' })]).some((g) => g.kana.map((k) => k.kana).join('') === 'くへ')).toBe(true)
  })
  it('專練只用學過的字，正解一定在選項裡', () => {
    expect(buildDrill('looks', new Map(), [])).toEqual([])
    const cards = learn(['a', 'o', 'nu', 'sa'], NOW)
    for (const s of buildDrill('looks', cards, [])) if (s.type === 'ask') { expect(s.among).toContain(s.kana); expect(s.among!.every((k) => cards.has(`${k.id}:read`))).toBe(true) }
    const sok = buildDrill('sounds', learn(['q-kitte'], NOW), [])
    expect(new Set(sok.map((s) => s.type === 'ask' && s.kana.kana))).toEqual(new Set(['きって', 'きて']))
  })
})

describe('三個月的負擔', () => {
  it('每天五個新字、答對九成：學得完，而且每天時間合理', () => {
    let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const cards = new Map<string, Progress>(), mins: number[] = []; let done = 0
    const go = (id: string, s: Skill, t: number) => { const ok = rand() < 0.9; const p = schedule(cards.get(`${id}:${s}`), id, s, ok ? 3 : 1, t); cards.set(p.id, p) }
    for (let d = 0; d < 90; d++) {
      const t = NOW + d * DAY, p = planToday(cards, DEFAULTS, t); mins.push(minutes(p))
      p.reviews.forEach((r) => go(r.item, r.skill, t)); p.writes.forEach((k) => go(k.id, 'write', t)); p.fresh.forEach((k) => { go(k.id, 'read', t); go(k.id, 'listen', t) })
      if (!done && KANA.every((k) => cards.has(`${k.id}:read`))) done = d + 1
    }
    expect(done).toBeGreaterThan(0); expect(Math.max(...mins)).toBeLessThanOrEqual(12)
  })
})
