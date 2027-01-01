export type Pt = [number, number]

/** 把 KanjiVG 的 SVG 路徑（只用到 M、C、S）取樣成點。 */
export function flatten(d: string, steps = 24): Pt[] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? []
  const out: Pt[] = []
  let i = 0, cmd = '', x = 0, y = 0, cx = 0, cy = 0
  const num = () => Number(tokens[i++])
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++]
    const rel = cmd === cmd.toLowerCase()
    const pt = (): Pt => { const a = num(), b = num(); return rel ? [x + a, y + b] : [a, b] }
    const op = cmd.toUpperCase()
    if (op === 'M') {
      ;[x, y] = pt(); cx = x; cy = y; out.push([x, y])
    } else if (op === 'C' || op === 'S') {
      const p0: Pt = [x, y]
      const p1: Pt = op === 'C' ? pt() : [2 * x - cx, 2 * y - cy]
      const p2 = pt(), p3 = pt()
      for (let k = 1; k <= steps; k++) {
        const t = k / steps, u = 1 - t
        const f = (n: 0 | 1) => u * u * u * p0[n] + 3 * u * u * t * p1[n] + 3 * u * t * t * p2[n] + t * t * t * p3[n]
        out.push([f(0), f(1)])
      }
      ;[cx, cy] = p2; [x, y] = p3
    } else throw new Error(`不支援的路徑指令 ${cmd}`)
  }
  return out
}

export function length(p: Pt[]): number {
  let s = 0
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])
  return s
}

/** 取路徑上 a 到 b（0 到 1，按長度）的一段，平均分成 n 個點。 */
export function resample(p: Pt[], n: number, a = 0, b = 1): Pt[] {
  const cum = [0]
  for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  const total = cum[cum.length - 1]
  const out: Pt[] = []
  let j = 1
  for (let k = 0; k < n; k++) {
    const s = total * (a + ((b - a) * k) / (n - 1))
    while (j < p.length - 1 && cum[j] < s) j++
    const t = cum[j] === cum[j - 1] ? 0 : Math.min(1, Math.max(0, (s - cum[j - 1]) / (cum[j] - cum[j - 1])))
    out.push([p[j - 1][0] + (p[j][0] - p[j - 1][0]) * t, p[j - 1][1] + (p[j][1] - p[j - 1][1]) * t])
  }
  return out
}

/** 通過所有控制點的平滑曲線（Catmull-Rom）。 */
export function smooth(p: Pt[], steps = 16): Pt[] {
  const out: Pt[] = [p[0]]
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]
    for (let k = 1; k <= steps; k++) {
      const t = k / steps
      const f = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t)
      out.push([f(0), f(1)])
    }
  }
  return out
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const ease = (t: number) => { const u = clamp(t); return u * u * (3 - 2 * u) }
