import { describe, expect, it } from 'vitest'
import data from '../src/data/evolution.json'
import strokes from '../src/data/strokes.json'
import { buildTimeline, type Entry } from '../src/lib/evolution'

const glyphs = strokes.glyphs as Record<string, string[]>
describe.each(data as Entry[])('$kanji → $kana', (e) => {
  const line = buildTimeline(e, glyphs)
  it('漢字每一筆都用到，而且只用一次', () => {
    const used = [...e.tracks.flatMap((t) => t.from), ...e.fade].map((s) => s.stroke).sort((a, b) => a - b)
    expect(used).toEqual(glyphs[e.kanji].map((_, i) => i))
  })
  it('假名用到的字都有筆畫資料', () => expect(glyphs[e.kana].length).toBeGreaterThan(0))
  it('假名每一筆都有來源', () => expect(e.tracks.map((t) => t.to.stroke).sort()).toEqual(glyphs[e.kana].map((_, i) => i)))
  it('三個階段按鈕停在對的階段', () => expect(line.stops.map((t) => line.at(t).stage)).toEqual([0, 1, 2]))
  it('整段動畫沒有無效座標，也不會跑出格子', () => {
    const bad: unknown[] = []
    for (let t = 0; t <= line.duration; t += 0.05)
      for (const ink of line.at(t).inks) {
        if (ink.pts.length !== ink.w.length) bad.push(['點數', t])
        for (const [x, y] of ink.pts) if (!(x > 3 && x < 106 && y > 3 && y < 106)) bad.push([t, x, y])
        for (const w of ink.w) if (!(w >= 0)) bad.push([t, w])
      }
    expect(bad.slice(0, 3)).toEqual([])
  })
  it('有字源依據', () => expect(e.sources.length).toBeGreaterThan(0))
})
