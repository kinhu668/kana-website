/** 手寫判定：不辨識是什麼字，只比對「寫的」和「應該寫的」。判定寬鬆，重點是筆數、筆順和方向。 */
import { flatten, length, resample, type Pt } from './geometry'

export interface Verdict { ok: boolean; clean: boolean; tip: string }
const N = 24
const dist = (a: Pt[], b: Pt[]) => a.reduce((s, p, i) => s + Math.hypot(p[0] - b[i][0], p[1] - b[i][1]), 0) / a.length
const flip = (p: Pt[]) => [...p].reverse()

/** 整個字一起縮放、移動到和範本一樣的位置：寫大寫小、偏左偏右都不算錯。 */
function align(user: Pt[][], ref: Pt[][]): Pt[][] {
  const box = (s: Pt[][]) => {
    const x = s.flat().map((p) => p[0]), y = s.flat().map((p) => p[1]), [l, r, t, b] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]
    return { cx: (l + r) / 2, cy: (t + b) / 2, size: Math.max(r - l, b - t, 1) }
  }
  const u = box(user), v = box(ref), k = v.size / u.size
  return user.map((s) => s.map(([x, y]): Pt => [(x - u.cx) * k + v.cx, (y - u.cy) * k + v.cy]))
}
/** 每一筆的外形：只看彎法，不看位置。分得出「る」最後的小圈和「ろ」。 */
function turning(p: Pt[]): number {
  let sum = 0
  for (let i = 2; i < p.length; i++) {
    const a = Math.atan2(p[i - 1][1] - p[i - 2][1], p[i - 1][0] - p[i - 2][0]), b = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0])
    sum += Math.atan2(Math.sin(b - a), Math.cos(b - a))
  }
  return sum
}

export const templates = (ds: string[]) => ds.map((d) => resample(flatten(d), N))
const NTH = ['一', '二', '三', '四', '五', '六']

/** 找出總誤差最小的對應，才知道哪一筆寫在什麼順序。 */
function match(drawn: Pt[][], ds: string[]) {
  const ref = templates(ds), n = ref.length, user = align(drawn.map((s) => resample(s, N)), ref)
  const cost = user.map((s) => ref.map((r) => Math.min(dist(s, r), dist(flip(s), r))))
  let best: number[] = [], low = Infinity
  const walk = (done: number[], sum: number) => {
    if (sum >= low) return
    if (done.length === n) { low = sum; best = done; return }
    for (let j = 0; j < n; j++) if (!done.includes(j)) walk([...done, j], sum + cost[done.length][j])
  }
  walk([], 0)
  return { ref, user, best, cost: low / n }
}

/** 全部寫完再判。strokes 用 0 到 109 的座標；others 是筆數相同的其他字，用來發現「寫成別的字」。 */
export function judge(strokes: Pt[][], ds: string[], others: { kana: string; ds: string[] }[] = []): Verdict {
  const n = ds.length
  const drawn = strokes.filter((s) => s.length > 1 && length(s) > 2)
  if (drawn.length !== n) return { ok: false, clean: false, tip: `應該有 ${n} 筆，你寫了 ${drawn.length} 筆。` }
  const { ref, user, best, cost } = match(drawn, ds)
  const twin = others.filter((o) => o.ds.length === n).map((o) => ({ ...o, cost: match(drawn, o.ds).cost })).sort((x, y) => x.cost - y.cost)[0]
  if (twin && twin.cost < cost - 2.5) return { ok: false, clean: false, tip: `看起來比較像「${twin.kana}」。` }
  const long = ref.map((r) => length(r))
  for (let i = 0; i < n; i++) {
    const j = best[i], same = dist(user[i], ref[j]), back = dist(flip(user[i]), ref[j])
    const u = back < same ? flip(user[i]) : user[i]
    if (Math.min(same, back) > 17) return { ok: false, clean: false, tip: `第${NTH[j]}筆的位置或形狀差得比較多。` }
    // 打圈的字（る、ぬ、ね…）要真的打圈，不打圈的不能打圈
    if (long[j] > 90 && Math.abs(turning(u) - turning(ref[j])) > 3.3) return { ok: false, clean: false, tip: `第${NTH[j]}筆的彎法不一樣，看看有沒有打圈。` }
  }
  const order = best.findIndex((j, i) => j !== i)
  if (order >= 0) return { ok: true, clean: false, tip: `字形對了，但筆順不同：你寫的第${NTH[order]}筆，應該是第${NTH[best[order]]}筆。` }
  const back = best.findIndex((j, i) => long[j] > 14 && dist(flip(user[i]), ref[j]) + 4 < dist(user[i], ref[j]))
  if (back >= 0) return { ok: true, clean: false, tip: `字形對了，但第${NTH[back]}筆的方向相反。` }
  return { ok: true, clean: true, tip: '筆順和方向都對。' }
}

/** 描紅時逐筆檢查：要從起點附近開始，方向大致對。 */
export function traceOk(stroke: Pt[], d: string): boolean {
  if (stroke.length < 2) return false
  const r = resample(flatten(d), N), s = resample(stroke, N)
  return dist(s, r) < 15 && dist(s, r) < dist(flip(s), r) + 4
}
