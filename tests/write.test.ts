import { describe, expect, it } from 'vitest'
import { glyphs, KANA, kanaByChar } from '../src/lib/content'
import { flatten, resample, type Pt } from '../src/lib/geometry'
import { judge, traceOk } from '../src/lib/write'

let seed = 11
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
/** 模擬手寫：大小、位置、傾斜和每一筆的位置都有偏差，線條會抖。 */
const hand = (ds: string[], { scale = 1, dx = 0, dy = 0, wobble = 3, shift = 4 } = {}): Pt[][] => ds.map((d) => {
  const ox = rnd() * shift, oy = rnd() * shift, a = rnd() * 6, b = rnd() * 6
  return resample(flatten(d), 40).map(([x, y], i): Pt => [x * scale + dx + ox + Math.sin(i / 7 + a) * wobble, y * scale + dy + oy + Math.cos(i / 6 + b) * wobble])
})
const SEION = KANA.filter((k) => k.kind === 'seion')

const others = (k: string) => SEION.filter((x) => x.kana !== k && x.script === kanaByChar.get(k)!.script).map((x) => ({ kana: x.kana, ds: glyphs[x.kana] }))

describe('手寫判定', () => {
  it('寫得歪、寫小、偏一邊都算對', () => {
    const bad: string[] = []
    for (const k of SEION) for (const o of [{}, { scale: 0.55, dx: 30, dy: 5 }, { scale: 1.1, dx: -5 }, { wobble: 4, shift: 6 }]) for (let n = 0; n < 5; n++) { const v = judge(hand(glyphs[k.kana], o), glyphs[k.kana], others(k.kana)); if (!v.ok) bad.push(`${k.kana} ${JSON.stringify(o)} ${v.tip}`) }
    expect(bad.length, bad.slice(0, 8).join('\n')).toBeLessThanOrEqual(18) // 1840 次裡最多誤判 1%
  })
  it('寫成別的字不算對', () => {
    const wrong: string[] = []
    for (const k of SEION) for (const x of SEION) if (x !== k && x.script === k.script && glyphs[x.kana].length === glyphs[k.kana].length && judge(glyphs[x.kana].map((d) => resample(flatten(d), 40)), glyphs[k.kana], others(k.kana)).ok) wrong.push(`${x.kana}→${k.kana}`)
    expect(wrong).toEqual([])
  })
  it('手抖也分得出最像的幾組', () => {
    const wrong: string[] = []
    for (const g of ['シツ', 'ソン', 'ぬめ', 'るろ', 'われね', 'クワ', 'コユ', 'フラ', 'チテ'].map((x) => [...x])) for (const a of g) for (const b of g) if (a !== b && glyphs[a].length === glyphs[b].length)
      for (let n = 0; n < 20; n++) { const v = judge(hand(glyphs[a]), glyphs[b], others(b)); if (v.ok && v.clean) wrong.push(`${a}→${b}`) }
    expect(wrong.filter((x) => /[シツソン]/.test(x))).toEqual([]) // 這四個最容易寫錯，一次都不能放過
    expect(wrong.length, wrong.join()).toBeLessThanOrEqual(3) // 其餘 1% 以內
  })
  it('筆數不對', () => expect(judge(hand(glyphs['あ']).slice(0, 2), glyphs['あ'])).toMatchObject({ ok: false, tip: '應該有 3 筆，你寫了 2 筆。' }))
  it('筆順或方向不同：字算對，但會提醒', () => {
    for (const k of SEION) {
      const s = glyphs[k.kana].map((d) => resample(flatten(d), 40))
      expect(judge(s, glyphs[k.kana], others(k.kana)), k.kana).toMatchObject({ ok: true, clean: true })
      if (s.length > 1) { const v = judge([s[1], s[0], ...s.slice(2)], glyphs[k.kana]); expect([v.ok, v.clean, v.tip.includes('筆順')], k.kana).toEqual([true, false, true]) }
      const back = judge([[...s[0]].reverse(), ...s.slice(1)], glyphs[k.kana]); expect([back.ok, back.clean, back.tip.includes('方向')], k.kana).toEqual([true, false, true])
    }
  })
  it('空白、只點一下都不會壞', () => { expect(judge([], glyphs['く']).ok).toBe(false); expect(judge([[[5, 5]]], glyphs['く']).ok).toBe(false) })
  it('描紅：順著描可以過，反方向不行', () => {
    for (const k of SEION) for (const d of glyphs[k.kana]) { const s = hand([d])[0]; expect(traceOk(s, d), k.kana).toBe(true); if (flatten(d).length && k.kana !== 'の') expect(traceOk([...resample(flatten(d), 40)].reverse(), d), k.kana).toBe(false) }
  })
})
