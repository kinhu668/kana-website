import { clamp, ease, flatten, length, lerp, resample, smooth, type Pt } from './geometry'

export type Brush = 'dot' | 'stop' | 'hook' | 'sweep'
interface StrokeRef { stroke: number; brush: Brush; reverse?: boolean }
interface Track {
  label: string; from: StrokeRef[]
  cursive?: { path: number[][]; split?: number[] }
  to: StrokeRef & { split?: number[] }
}
export interface Entry {
  id: string; kana: string; romaji: string; kanji: string; script: string; summary: string; disputed: boolean
  sources: { name: string; url: string }[]
  stages: { label: string; title: string; text: string; schematic?: boolean }[]
  kanjiWidth: number; kanaWidth: number
  tracks: Track[]
  fade: StrokeRef[]
  references?: {
    title: string; note: string; items: { src: string; book: string; url: string }[]
    credit: string; creditUrl: string; license: string; licenseUrl: string
  }
}

/** 一段墨跡：pts 是中心線，w 是每一點的筆寬。 */
export interface Ink { pts: Pt[]; w: number[]; alpha: number; accent: number; wet: number; seed: number }
export interface Frame { inks: Ink[]; stage: number; centers: { pts: Pt[]; label: string }[]; guide: number }

/** 筆壓：u 是筆畫上的位置（0 起筆，1 收筆）。 */
export function pressure(brush: Brush, u: number): number {
  const entry = lerp(0.42, 1.02, ease(u / 0.09)) - 0.24 * ease((u - 0.1) / 0.25)
  switch (brush) {
    case 'dot': return lerp(0.45, 1.15, ease(u / 0.75))
    case 'stop': return entry + 0.26 * ease((u - 0.72) / 0.2) - 0.22 * ease((u - 0.94) / 0.06)
    case 'hook': return (entry + 0.15 * ease((u - 0.6) / 0.2)) * (1 - 0.85 * ease((u - 0.88) / 0.12))
    case 'sweep': return entry * (1 - 0.88 * ease((u - 0.5) / 0.5))
  }
}

/** 一組筆畫攤平成一串點；secs 記下每一段屬於第幾筆（-1 是連筆）。 */
interface Sec { a: number; b: number; src: number }
interface Key { pts: Pt[]; w: number[] }
const along = (n: number, f: (u: number) => number) => Array.from({ length: n }, (_, i) => f(n > 1 ? i / (n - 1) : 0))

/** 每組筆畫在三個階段的形狀，點數一致才能互相變形。 */
function keys(t: Track, e: Entry, strokes: Record<string, string[]>): { k: [Key, Key, Key]; secs: Sec[] } {
  const raw = t.from.map((s) => { const p = flatten(strokes[e.kanji][s.stroke]); return s.reverse ? p.reverse() : p })
  const n = raw.length, NS = n > 4 ? 30 : n > 2 ? 44 : 64, NB = n > 4 ? 8 : 14
  // 每一筆在草書和假名上各佔多長：可在資料裡指定，否則按原筆畫長度分配
  const weights = raw.map((p) => length(p) ** 0.8), sum = weights.reduce((x, y) => x + y, 0), gap = n > 1 ? Math.min(0.06, 0.3 / (n - 1)) : 0
  const auto: number[] = []
  let u = 0
  weights.slice(0, -1).forEach((w) => { u += (w / sum) * (1 - gap * (n - 1)); auto.push(u); u += gap; auto.push(u) })
  const secs: Sec[] = [], k0: Key = { pts: [], w: [] }, kw = e.kanjiWidth
  raw.forEach((p, i) => {
    const a = k0.pts.length
    k0.pts.push(...resample(p, NS))
    k0.w.push(...along(NS, (v) => kw * pressure(t.from[i].brush, t.from[i].reverse ? 1 - v : v)))
    secs.push({ a, b: k0.pts.length, src: i })
    if (i < n - 1) {
      const q0 = k0.pts[k0.pts.length - 1], q1 = raw[i + 1][0], a2 = k0.pts.length
      along(NB, (v) => v).forEach((v) => { k0.pts.push([lerp(q0[0], q1[0], v), lerp(q0[1], q1[1], v)]); k0.w.push(0) })
      secs.push({ a: a2, b: k0.pts.length, src: -1 })
    }
  })
  const lay = (path: Pt[], split: number[], width: (v: number, sec: Sec) => number): Key => {
    const cuts = [0, ...split, 1], key: Key = { pts: [], w: [] }
    secs.forEach((sec, i) => {
      const c = sec.b - sec.a
      key.pts.push(...resample(path, c, cuts[i], cuts[i + 1]))
      key.w.push(...along(c, (v) => width(lerp(cuts[i], cuts[i + 1], v), sec)))
    })
    return key
  }
  const k2 = lay(flatten(strokes[e.kana][t.to.stroke]), t.to.split ?? auto, (v) => e.kanaWidth * pressure(t.to.brush, v))
  if (!t.cursive) return { k: [k0, k0, k2], secs }
  // 草書：連筆細，筆畫本身粗
  const cw = Math.max(kw, 5.4), sp = t.cursive.split ?? auto
  const k1 = lay(smooth(t.cursive.path as Pt[]), sp, (v) => {
    const edge = sp.length ? Math.min(...sp.map((c, i) => (i % 2 ? v - c : c - v)).map((d) => (d < 0 ? 9 : d))) : 9
    const inBridge = sp.some((c, i) => i % 2 === 0 && v >= c && v <= sp[i + 1])
    return cw * lerp(0.36, pressure(t.to.brush, v), inBridge ? 0 : ease(edge / 0.07))
  })
  return { k: [k0, k1, k2], secs }
}

const mixPts = (p: Pt[], q: Pt[], t: number): Pt[] => p.map((v, i) => [lerp(v[0], q[i][0], t), lerp(v[1], q[i][1], t)])
const mixW = (p: number[], q: number[], t: number) => p.map((v, i) => lerp(v, q[i], t))

export interface Timeline {
  duration: number
  /** 每個階段完整呈現的時間點，也是拖動條上的刻度。 */
  stops: number[]
  at(t: number): Frame
}

export function buildTimeline(e: Entry, strokes: Record<string, string[]>): Timeline {
  const tracks = e.tracks.map((t) => keys(t, e, strokes))
  const fades = e.fade.map((s) => {
    const pts = resample(flatten(strokes[e.kanji][s.stroke]), 64)
    return { pts, w: along(64, (u) => e.kanjiWidth * pressure(s.brush, u)) }
  })
  const T = tracks.length
  // 書寫一筆的時間隨長度增加，但長筆會寫得快一些
  const dur = (len: number) => 0.16 + 0.085 * Math.sqrt(len)
  let clock = 0.25
  const order = [...e.tracks.flatMap((t, g) => t.from.map((f, s) => ({ g, s, n: f.stroke }))), ...e.fade.map((f, i) => ({ g: T + i, s: 0, n: f.stroke }))].sort((a, b) => a.n - b.n)
  // 筆畫多的字寫快一點，總長度才不會太長
  const pace = Math.min(1, 7 / order.length)
  const writes = order.map(({ g, s }) => {
    const sec = g < T ? tracks[g].secs.find((x) => x.src === s)! : null
    const p = sec ? tracks[g].k[0].pts.slice(sec.a, sec.b) : fades[g - T].pts
    const w = { g, s, t0: clock, t1: clock + dur(length(p)) * pace }
    clock = w.t1 + 0.16 * pace
    return w
  })
  const hold0 = clock + 0.5
  const m1 = hold0 + 0.9, m1e = m1 + 2
  const hold1 = m1e + 0.4
  const m2 = hold1 + 1.1, m2e = m2 + 1.8
  const clear = m2e + 0.9
  clock = clear + 0.5
  const kana = e.tracks.map((t, i) => ({ i, order: t.to.stroke })).sort((a, b) => a.order - b.order).map(({ i }) => {
    const { pts, w } = tracks[i].k[2]
    const r = { pts, w, t0: clock, t1: clock + dur(length(pts)) * 1.25 }
    clock = r.t1 + 0.22
    return r
  })
  const end = clock + 1
  const katakana = e.script === 'katakana'

  const cut = (pts: Pt[], w: number[], r: number): [Pt[], number[]] => {
    const n = Math.max(2, Math.ceil(r * pts.length))
    return [pts.slice(0, n), w.slice(0, n)]
  }

  const at = (raw: number): Frame => {
    const t = clamp(raw, 0, end)
    const inks: Ink[] = []
    const stage = t < (m1 + m1e) / 2 ? 0 : t < (m2 + m2e) / 2 ? 1 : 2
    const p1 = ease((t - m1) / (m1e - m1)), p2 = ease((t - m2) / (m2e - m2))
    const accent = katakana ? p1 * (1 - ease((t - m2e) / 0.6)) : 0
    const ghost = 1 - 0.88 * ease((t - clear) / 0.4)
    const centers: Frame['centers'] = []
    const wrote = (g: number, s: number) => writes.find((w) => w.g === g && w.s === s)!

    tracks.forEach(({ k: [k0, k1, k2], secs }, g) => {
      const from = p2 > 0 ? k1 : k0, to = p2 > 0 ? k2 : k1, p = p2 > 0 ? p2 : p1
      const pts = mixPts(from.pts, to.pts, p), w = mixW(from.w, to.w, p)
      centers.push({ label: e.tracks[g].label, pts })
      if (ghost < 1 || p2 >= 1) {
        // 已經是一整筆，分段疊起來接縫會變深
        inks.push({ pts: k2.pts, w: k2.w, alpha: ghost, accent, wet: 1, seed: g * 3 + 3 })
        return
      }
      for (const sec of secs) {
        const a = Math.max(0, sec.a - (p1 > 0 && sec.a ? 1 : 0))
        if (sec.src < 0) {
          const ww = w.slice(a, sec.b)
          if (Math.max(...ww) > 0.25) inks.push({ pts: pts.slice(a, sec.b), w: ww, alpha: 1, accent, wet: 1, seed: g * 3 + 2 })
          continue
        }
        const rec = wrote(g, sec.src), r = clamp((t - rec.t0) / (rec.t1 - rec.t0))
        if (r <= 0) continue
        const n = Math.max(2, Math.ceil(r * (sec.b - a)))
        const [i, j] = e.tracks[g].from[sec.src].reverse ? [sec.b - n, sec.b] : [a, a + n]
        inks.push({ pts: pts.slice(i, j), w: w.slice(i, j), alpha: 1, accent, wet: ease((t - rec.t0) / 1.8), seed: g * 3 + sec.src * 5 + 1 })
      }
    })
    fades.forEach((f, i) => {
      const rec = wrote(T + i, 0)
      const r = clamp((t - rec.t0) / (rec.t1 - rec.t0))
      const alpha = katakana ? 1 - p1 * 0.86 - p2 * 0.14 : 1 - p1
      if (r <= 0 || alpha <= 0.005) return
      const [pts, w] = cut(f.pts, f.w, r)
      inks.push({ pts, w, alpha, accent: 0, wet: ease((t - rec.t0) / 1.8), seed: 20 + i })
    })
    kana.forEach((k, i) => {
      const r = clamp((t - k.t0) / (k.t1 - k.t0))
      if (r <= 0) return
      const [pts, w] = cut(k.pts, k.w, r)
      inks.push({ pts, w, alpha: 1, accent: 0, wet: ease((t - k.t0) / 1.8), seed: 40 + i })
    })
    return { inks, stage, centers, guide: t >= hold0 - 0.5 && t < clear ? 1 : 0 }
  }
  return { duration: end, stops: [hold0, hold1, end], at }
}

/** 單純的筆順動畫：淡影打底，一筆一筆寫上去。brushes 是每一筆的筆法。 */
export function buildStrokeOrder(ds: string[], brushes: Brush[], width = 8.4): { line: Timeline; starts: { t: number; at: Pt }[] } {
  let clock = 0.4
  const strokes = ds.map((d, i) => {
    const raw = flatten(d), len = length(raw), n = Math.max(40, Math.round(len * 1.1))
    const pts = resample(raw, n)
    const s = { pts, w: along(n, (u) => width * pressure(brushes[i] ?? 'stop', u)), t0: clock, t1: clock + (0.16 + 0.085 * Math.sqrt(len)) * 1.5 }
    clock = s.t1 + 0.35
    return s
  })
  const end = clock + 0.4
  const at = (t: number): Frame => {
    const inks: Ink[] = strokes.map((s, i) => ({ pts: s.pts, w: s.w, alpha: 0.12, accent: 0, wet: 0, seed: i }))
    strokes.forEach((s, i) => {
      const r = clamp((t - s.t0) / (s.t1 - s.t0))
      if (r <= 0) return
      const n = Math.max(2, Math.ceil(r * s.pts.length))
      inks.push({ pts: s.pts.slice(0, n), w: s.w.slice(0, n), alpha: 1, accent: 0, wet: ease((t - s.t0) / 1.8), seed: 40 + i })
    })
    return { inks, stage: 0, centers: [], guide: 0 }
  }
  return { line: { duration: end, stops: [end], at }, starts: strokes.map((s) => ({ t: s.t0, at: s.pts[0] })) }
}
