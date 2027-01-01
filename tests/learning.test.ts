import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { audioOf, evolutionOf, gives, glyphs, KANA, kanaByChar, kanaById, LESSONS, partner, WORDS, wordsFor, wordsLater, wordsUsing, type Kana } from '../src/lib/content'
import { buildDrill, groups } from '../src/lib/drill'
import { dealMatch, drawer, fallSeconds, gameOfDay, matchable, playable, spawnSeconds } from '../src/lib/games'
import { score } from '../src/lib/score'
import { isCorrect, romaji } from '../src/lib/romaji'
import { buildSession, DEFAULTS, minutes, options, planToday, quickTest, requeue, REVIEW_CAP, skipTest, type Step } from '../src/lib/session'
import { dayOf, grade, isDue, level, schedule, usualTime, type Log, type Progress, type Skill } from '../src/lib/srs'
import { familiar, familiarity, percent } from '../src/lib/familiar'
import { flipped, isDark } from '../src/lib/theme'
import { cleanMeta, fromFile, indexedDb, merge, Store, toFile } from '../src/lib/store'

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
    const phase = (s: Step) => (s.type === 'intro' ? 1 : { review: 0, write: 0.5, new: 1, quiz: 2, drill: 9, skip: 9, game: 3 }[s.phase])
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
    await s.record(log({ id: 'x' }), schedule(undefined, 'a', 'read', 3, NOW)); await s.setMeta({ settings: { newPerDay: 3, answer: 'type', write: false, theme: 'dark' } })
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
    if (!'ぢづヂヅ'.includes(k.kana)) expect(romaji(k.kana)).toBe(k.romaji)
    expect(isCorrect(k.kana, k.romaji)).toBe(true)
    expect(existsSync(`public/audio/${audioOf(k)}.mp3`)).toBe(true)
    if (k.kind === 'seion' && k.kana === 'ン') expect([k.origin, k.originNote?.includes('不同說法')]).toEqual([undefined, true])
    else if (k.kind === 'seion') {
      expect(evolutionOf(k.kana)?.kanji).toBe(k.origin)
      expect(evolutionOf(k.kana)?.sources.length).toBeGreaterThan(0)
      evolutionOf(k.kana)?.references?.items.forEach((r) => expect(existsSync(`public/${r.src}`)).toBe(true))
    }
    if (k.base) expect(kanaById.get(k.base)!.lesson).toBeLessThan(k.lesson)
    if (k.pair) { expect(romaji(k.pair.kana)).toBe(k.pair.romaji); expect(existsSync(`public/audio/k-${k.id}-x.mp3`)).toBe(true) }
    if (!k.pair && k.kind !== 'yoon') expect(glyphs[k.kana].length).toBeGreaterThan(0)
    const w = k.script === 'katakana' && !wordsFor(k).length ? wordsLater(k) : wordsFor(k)
    expect(w.length).toBeGreaterThanOrEqual(k.script === 'katakana' ? (k.usage ? 0 : 1) : k.kana === 'みゅ' ? 0 : alone.has(k.kana) ? 1 : 2)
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
  it.each(['hiragana', 'katakana'])('%s：46 清音、25 濁音半濁音、33 拗音', (x) => expect(['seion', 'dakuon', 'handakuon', 'yoon'].map((t) => KANA.filter((k) => k.script === x && k.kind === t).length)).toEqual([46, 20, 5, 33]))
  it('先學完平假名才學片假名', () => expect(KANA.findIndex((k) => k.script === 'katakana')).toBe(KANA.filter((k) => k.script === 'hiragana').length))
  it('片假名和平假名一一對應，讀音相同', () => KANA.filter((k) => !k.pair).forEach((k) => { const p = partner(k)!; expect([p.romaji, partner(p)], k.kana).toEqual([k.romaji, k]) }))
  it('片假名的詞要學過 ー 和 ッ 才出現', () => {
    const ids = wordsUsing(new Set(KANA.filter((k) => !k.pair).map(gives))).map((w) => w.kana)
    for (const x of ['コーヒー', 'チケット']) expect(ids).not.toContain(x)
    for (const x of ['カメラ', 'ホテル']) expect(ids).toContain(x)
  })
  it('易混字裡提到的字都存在', () => KANA.filter((k) => k.script === 'katakana').forEach((k) => k.similar.forEach((s) => expect(kanaByChar.has(s.kana), k.kana + s.kana).toBe(true))))
})

describe('新的讀音寫法', () => {
  it.each([['きゃ', 'kya'], ['しゃ', 'sya'], ['じょ', 'zyo'], ['ちゅ', 'tyu'], ['きって', 'kitte'], ['ざっし', 'zassi'], ['ざっし', 'zasshi'], ['まっちゃ', 'matcha'], ['まっちゃ', 'maccha'], ['を', 'o'], ['を', 'wo'], ['ぢ', 'ji'], ['ぢ', 'di'], ['づ', 'zu'], ['づ', 'du'], ['ほんや', "hon'ya"], ['おばあさん', 'obaasan'], ['シャツ', 'syatu'], ['コーヒー', 'koohii'], ['コーヒー', 'ko-hi-'], ['コーヒー', 'kōhī'], ['マッチ', 'matchi'], ['チョコレート', 'chokoreeto'], ['ヲ', 'o']])('%s 接受 %s', (k, v) => expect(isCorrect(k, v)).toBe(true))
  it.each([['きって', 'kite'], ['おばあさん', 'obasan'], ['きゃ', 'kiya'], ['が', 'ka'], ['ぱ', 'ba'], ['ビール', 'biru'], ['ビル', 'biiru'], ['シ', 'tsu'], ['カット', 'kaato']])('%s 不接受 %s', (k, v) => expect(isCorrect(k, v)).toBe(false))
})

describe('出題', () => {
  const everyone = new Set(KANA.map((k) => k.id)), snd = (k: Kana) => ('をヲ'.includes(k.kana) ? 'o' : k.romaji)
  it('選項裡沒有兩個讀音一樣的，也都是同一類', () => {
    for (let n = 0; n < 5; n++) for (const k of KANA) {
      const o = options(k, everyone, [])
      expect(o).toContain(k); expect(o).toHaveLength(k.pair ? 2 : 4); expect(new Set(o.map(snd)).size).toBe(o.length); expect(o.every((x) => x.script === k.script)).toBe(true)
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
  it('每天五個新字、答對九成，平假名和片假名都學完：學得完，而且每天時間合理', () => {
    let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const cards = new Map<string, Progress>(), mins: number[] = []; let done = 0
    const go = (id: string, s: Skill, t: number) => { const ok = rand() < 0.9; const p = schedule(cards.get(`${id}:${s}`), id, s, ok ? 3 : 1, t); cards.set(p.id, p) }
    for (let d = 0; d < 110; d++) {
      const t = NOW + d * DAY, p = planToday(cards, DEFAULTS, t); mins.push(minutes(p))
      p.reviews.forEach((r) => go(r.item, r.skill, t)); p.writes.forEach((k) => go(k.id, 'write', t)); p.fresh.forEach((k) => { go(k.id, 'read', t); go(k.id, 'listen', t) })
      if (!done && KANA.every((k) => cards.has(`${k.id}:read`))) done = d + 1
    }
    expect(done).toBeGreaterThan(0); expect(Math.max(...mins)).toBeLessThanOrEqual(12)
  })
})

it('手機時間倒退也不會出錯', () => {
  const p = schedule(undefined, 'a', 'read', 3, NOW + 15 * DAY)
  for (const r of [1, 3] as const) { const q = schedule(p, 'a', 'read', r, NOW); expect(q.last).toBe(NOW + 15 * DAY); expect(q.due).toBeGreaterThan(q.last) }
})
describe('白天和黑夜', () => {
  it('自動：晚上七點到早上七點，或手機是深色', () => {
    expect([6, 7, 18, 19, 0].map((h) => isDark('auto', h, false))).toEqual([true, false, false, true, true])
    expect(isDark('auto', 12, true)).toBe(true); expect(isDark('light', 23, true)).toBe(false); expect(isDark('dark', 12, false)).toBe(true)
  })
  it('index.html 開頭的小程式規則相同', () => {
    const code = readFileSync('index.html', 'utf8').match(/<script>([\s\S]*?)<\/script>/)![1]
    for (const t of [null, 'auto', 'light', 'dark'] as const) for (const sys of [true, false]) for (let h = 0; h < 24; h++) {
      const document = { documentElement: { dataset: {} as { theme?: string } } }
      new Function('document', 'localStorage', 'matchMedia', 'Date', code)(document, { getItem: () => t }, () => ({ matches: sys }), class { getHours() { return h } })
      expect(document.documentElement.dataset.theme).toBe(isDark(t ?? 'auto', h, sys) ? 'dark' : 'light')
    }
  })
  it('按鈕一定換成另一種；和自動一樣時回到自動', () => {
    for (const d of [true, false]) for (const a of [true, false]) { const t = flipped(d, a); expect(t === 'auto' ? a : t === 'dark').toBe(!d) }
    expect(flipped(false, true)).toBe('auto'); expect(flipped(true, true)).toBe('light')
  })
  it('舊備份沒有這項設定就是自動', () => expect(cleanMeta({ settings: { newPerDay: 3 } }).settings!.theme).toBe('auto'))
})
describe('小遊戲', () => {
  const some = (ids: string[]) => learn(ids, NOW), hira = KANA.filter((k) => k.script === 'hiragana' && !k.pair).map((k) => k.id), both = [...hira, ...hira.map((i) => `kt-${i}`)]
  it('只抽學過的字，不抽成對的長詞', () => {
    const c = some(['a', 'i', 'u', 'e', 'q-kitte']), d = drawer(playable(c), c, [])
    for (let i = 0; i < 60; i++) expect(['a', 'i', 'u', 'e']).toContain(d.draw().id)
  })
  it('不會馬上重複；字很少也不會卡住', () => {
    const c = some(both), d = drawer(playable(c), c, []); let last = ''
    for (let i = 0; i < 300; i++) { const k = d.draw().id; expect(k).not.toBe(last); last = k }
    const one = some(['a']); expect(drawer(playable(one), one, []).draw().id).toBe('a')
  })
  it('較弱、常錯的字抽到更多', () => {
    const c = some(hira.slice(0, 20)); c.forEach((p) => { p.stability = p.item === 'a' ? 1 : 40 })
    const d = drawer(playable(c), c, Array.from({ length: 3 }, () => log({ item: 'a', ok: false }))); let n = 0
    for (let i = 0; i < 600; i++) if (d.draw().id === 'a') n++
    expect(n).toBeGreaterThan(70) // 平均分是 30
  })
  it('翻牌：六對，兩張一組，不會有兩對互相配得起來', () => {
    for (const kind of ['kana', 'origin'] as const) for (let n = 0; n < 40; n++) {
      const cs = dealMatch(kind, some(both), [])
      expect(cs).toHaveLength(12); expect(new Set(cs.map((c) => c.text)).size).toBe(12); expect(new Set(cs.map((c) => c.kana.id)).size).toBe(6); expect(new Set(cs.map((c) => snd(c.kana))).size).toBe(6)
    }
    expect(matchable('kana', some(hira))).toEqual([])
    expect(dealMatch('origin', some(['a', 'i', 'u', 'e']), [])).toHaveLength(8)
  })
  const snd = (k: Kana) => ('をヲ'.includes(k.kana) ? 'o' : k.romaji)
  it('今日任務最後是小遊戲；學不到四個字就沒有', () => {
    const s = (c: Map<string, Progress>, n: number) => buildSession({ reviews: [], later: 0, fresh: KANA.slice(0, n), writes: [] }, c, [], DEFAULTS).at(-1)?.type
    expect(s(new Map(), 5)).toBe('game'); expect(s(new Map(), 3)).not.toBe('game')
    expect(new Set([0, 1, 2].map((d) => gameOfDay(NOW + d * DAY))).size).toBe(3)
  })
  it('越玩越快，但有底線', () => { expect(fallSeconds(0)).toBe(8); expect(fallSeconds(500)).toBe(3.2); expect(spawnSeconds(500)).toBe(1.7) })
  it('計分：到期的字會重新安排；沒到期答對只留紀錄，答錯才提前；同一局只算第一次', () => {
    const st = new Store(null); some(['a', 'i']).forEach((p) => st.cards.set(p.id, p))
    const due = (i: string) => st.cards.get(`${i}:read`)!.due, go = (item: string, ok: boolean, t: number, seen = new Set<string>()) => score(st, seen, { item, skill: 'read', mode: 'fast', ok, rt: 1500 }, t)
    const a = due('a'); go('a', true, NOW + 1000); expect(due('a')).toBe(a)
    const later = a + DAY; go('a', true, later); expect(due('a')).toBeGreaterThan(later)
    const seen = new Set<string>(), t = NOW + 2000; go('i', false, t, seen); const i = due('i'); expect(st.cards.get('i:read')!.last).toBe(t); go('i', false, t + 1000, seen); expect(due('i')).toBe(i)
    expect(st.logs).toHaveLength(4)
  })
  it('個人最佳：舊備份沒有也能讀；合併時留較好的', () => {
    expect(cleanMeta({}).best).toEqual({ fast: 0, fall: 0, match: 0 })
    const m = (best: object) => ({ cards: [], logs: [], meta: { best } as any })
    expect(merge(m({ fast: 20, fall: 9, match: 12 }), m({ fast: 15, fall: 30, match: 0 })).meta.best).toEqual({ fast: 20, fall: 30, match: 12 })
  })
})

describe('熟悉度', () => {
  const run = (days: number, right: number, seed = 7) => {
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const cards = new Map<string, Progress>(), logs: Log[] = [], curve: number[] = []
    const go = (id: string, s: Skill, t: number, again = false) => { const ok = rand() < right; logs.push(log({ item: id, skill: s, ok, at: t })); if (!again) { const p = schedule(cards.get(`${id}:${s}`), id, s, ok ? 3 : 1, t); cards.set(p.id, p) } }
    for (let d = 0; d < days; d++) {
      const t = NOW + d * DAY, p = planToday(cards, DEFAULTS, t)
      p.reviews.forEach((r) => go(r.item, r.skill, t)); p.fresh.forEach((k) => { for (const s of ['read', 'listen'] as const) { go(k.id, s, t); go(k.id, s, t, true) } })
      curve.push(familiar(cards, logs, t).total)
    }
    return { cards, logs, curve, end: NOW + (days - 1) * DAY }
  }
  it('一步步升到九成以上，不會太早滿', () => {
    const { curve } = run(150, 0.95)
    console.log('熟悉度', [1, 7, 14, 30, 46, 60, 90, 120, 150].map((d) => `${d}天 ${percent(curve[d - 1])}`).join('，'))
    expect(curve[0]).toBeGreaterThan(0); expect(curve[0]).toBeLessThan(5); expect(curve[149]).toBeGreaterThan(90); expect(Math.max(...curve)).toBeLessThanOrEqual(100)
    for (let i = 7; i < 60; i++) expect(curve[i], `第 ${i + 1} 天比一週前高`).toBeGreaterThan(curve[i - 7])
  })
  it('答對率高的人比較高', () => expect(run(40, 0.95).curve[39]).toBeGreaterThan(run(40, 0.7).curve[39]))
  it('沒學是 0；到複習日之前不降，久沒練才降，但不會歸零', () => {
    expect(familiar(new Map(), [], NOW)).toEqual({ total: 0, hiragana: 0, katakana: 0 })
    const { cards, logs, end } = run(20, 0.95), p = schedule(undefined, 'a', 'read', 3, NOW), one = [log({})]
    expect(familiarity(p, p, one, NOW + DAY)).toBe(familiarity(p, p, one, NOW))
    const a = familiar(cards, logs, end).total, b = familiar(cards, logs, end + 60 * DAY).total
    expect(b).toBeLessThan(a); expect(b).toBeGreaterThan(a * 0.4)
  })
  it('遊戲答對會升，答錯會降；單詞和成對的詞不影響', () => {
    const { cards, logs, end } = run(5, 0.9), base = familiar(cards, logs, end).total, more = (o: Partial<Log>) => familiar(cards, [...logs, log({ item: 'a', at: end, ...o })], end).total
    expect(more({ mode: 'fast' })).toBeGreaterThan(base); expect(more({ mode: 'fast', ok: false })).toBeLessThan(base)
    expect(more({ item: 'w:sushi', mode: 'word' })).toBe(base); expect(more({ item: 'q-kitte', mode: 'choice' })).toBe(base)
  })
  it('沒真的滿就不寫 100', () => expect([99.99, 100, 0, 12.34, 5].map(percent)).toEqual(['99.9%', '100%', '0%', '12.3%', '5%']))
  it('一萬筆紀錄也算得很快', () => {
    const { cards } = run(30, 0.9), many = Array.from({ length: 10000 }, (_, i) => log({ item: KANA[i % 200].id })), t = performance.now()
    familiar(cards, many, NOW); expect(performance.now() - t).toBeLessThan(50)
  })
})
