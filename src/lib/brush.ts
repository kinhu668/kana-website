import type { Frame, Ink } from './evolution'
import type { Pt } from './geometry'

/** 固定的雜訊：同一筆每次畫出來都一樣，拖動進度時不會閃。 */
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }
const noise = (x: number) => { const i = Math.floor(x), f = x - i; return hash(i) + (hash(i + 1) - hash(i)) * f * f * (3 - 2 * f) }
const canvas = (w: number, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

export interface Palette { paper: string; fiber: string; ink: string; accent: string }

/** 宣紙底紋：淡淡的長短纖維，只畫一次。 */
export function makePaper(size: number, p: Palette): HTMLCanvasElement {
  const c = canvas(size), g = c.getContext('2d')!
  g.fillStyle = p.paper; g.fillRect(0, 0, size, size)
  g.strokeStyle = p.fiber; g.lineCap = 'round'
  for (let i = 0; i < 520; i++) {
    const x = hash(i) * size, y = hash(i + 900) * size, a = hash(i + 1800) * Math.PI
    const l = size * (0.008 + 0.05 * hash(i + 2700) ** 3), bend = (hash(i + 3600) - 0.5) * l
    g.globalAlpha = 0.05 + 0.13 * hash(i + 4500)
    g.lineWidth = size * (0.0006 + 0.0012 * hash(i + 5400))
    g.beginPath(); g.moveTo(x, y)
    g.quadraticCurveTo(x + Math.cos(a) * l / 2 - Math.sin(a) * bend, y + Math.sin(a) * l / 2 + Math.cos(a) * bend, x + Math.cos(a) * l, y + Math.sin(a) * l)
    g.stroke()
  }
  return c
}

/** 一筆的左右邊緣。橫畫略細、豎畫略粗，邊緣帶一點毛。 */
function edges(ink: Ink, k: number, grow: number): { l: Pt[]; r: Pt[]; w: number[] } {
  const { pts, w } = ink, n = pts.length
  const l: Pt[] = [], r: Pt[] = [], ws: number[] = []
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1
    const dir = 0.8 + 0.2 * Math.abs(dy / d)
    const half = (w[i] * dir * grow) / 2
    const e1 = 1 + 0.16 * (noise(i * 0.2 + ink.seed * 31) - 0.5), e2 = 1 + 0.16 * (noise(i * 0.2 + ink.seed * 57) - 0.5)
    const nx = -dy / d, ny = dx / d
    l.push([(pts[i][0] + nx * half * e1) * k, (pts[i][1] + ny * half * e1) * k])
    r.push([(pts[i][0] - nx * half * e2) * k, (pts[i][1] - ny * half * e2) * k])
    ws.push(half * k)
  }
  return { l, r, w: ws }
}

function fillStroke(g: CanvasRenderingContext2D, ink: Ink, k: number, grow: number) {
  const { l, r, w } = edges(ink, k, grow), n = l.length
  // 分成小塊再加圓，急轉彎時才不會破洞
  for (let i = 0; i < n; i++) {
    if (i) { g.beginPath(); g.moveTo(...l[i - 1]); g.lineTo(...l[i]); g.lineTo(...r[i]); g.lineTo(...r[i - 1]); g.closePath(); g.fill() }
    g.beginPath(); g.arc((l[i][0] + r[i][0]) / 2, (l[i][1] + r[i][1]) / 2, Math.max(0.3, w[i] * 0.985), 0, 7); g.fill()
  }
}

/** 收筆變細的地方露出筆毛的白絲（飛白）。 */
function dryBrush(g: CanvasRenderingContext2D, ink: Ink, k: number) {
  const { l, r, w } = edges(ink, k, 1), n = l.length, max = Math.max(...w)
  if (n < 40 || w[n - 1] > max * 0.5) return
  g.save(); g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'
  for (let b = 0; b < 6; b++) {
    const side = 0.14 + 0.72 * hash(b + ink.seed * 7), i0 = Math.floor(n * (0.5 + 0.3 * hash(b + ink.seed * 13)))
    g.globalAlpha = 0.2 + 0.3 * hash(b + ink.seed * 17)
    g.lineWidth = Math.max(0.5, max * 0.07)
    g.beginPath()
    for (let i = i0; i < n; i++) {
      const x = l[i][0] + (r[i][0] - l[i][0]) * side, y = l[i][1] + (r[i][1] - l[i][1]) * side
      i === i0 ? g.moveTo(x, y) : g.lineTo(x, y)
    }
    g.stroke()
  }
  g.restore()
}

export class BrushRenderer {
  private paper?: HTMLCanvasElement
  private one = canvas(1)
  private small = canvas(1)
  private tiny = canvas(1)
  private grain?: HTMLCanvasElement
  private size = 0
  constructor(private out: HTMLCanvasElement, private palette: Palette) {}

  setPalette(p: Palette) { this.palette = p; this.paper = undefined }

  resize(size: number) {
    if (size === this.size) return
    this.size = size
    this.out.width = this.out.height = this.one.width = this.one.height = size
    this.small.width = this.small.height = Math.ceil(size / 4)
    this.tiny.width = this.tiny.height = Math.ceil(size / 12)
    this.paper = undefined
    // 墨色濃淡不勻
    const n = 96, s = canvas(n), g = s.getContext('2d')!, im = g.createImageData(n, n)
    for (let i = 0; i < n * n; i++) im.data[i * 4 + 3] = 30 * hash(i * 1.7) ** 2
    g.putImageData(im, 0, 0)
    this.grain = s
  }

  draw(frame: Frame) {
    const { size, palette } = this
    if (!size) return
    this.paper ??= makePaper(size, palette)
    const g = this.out.getContext('2d')!, k = size / 109
    g.globalAlpha = 1; g.drawImage(this.paper, 0, 0)
    // 半透明的筆畫合成一層再淡出，重疊處才不會變深
    const groups: Ink[][] = []
    for (const ink of frame.inks) {
      const last = groups[groups.length - 1]
      if (last && ink.alpha < 1 && last[0].alpha === ink.alpha && last[0].accent === ink.accent) last.push(ink)
      else groups.push([ink])
    }
    for (const group of groups) {
      const ink = group[0]
      const o = this.one.getContext('2d')!
      const paint = () => {
        o.fillStyle = palette.ink; o.fillRect(0, 0, size, size)
        if (ink.accent > 0) { o.globalCompositeOperation = 'source-atop'; o.globalAlpha = ink.accent; o.fillStyle = palette.accent; o.fillRect(0, 0, size, size); o.globalAlpha = 1 }
      }
      // 暈染：放大一點，縮小再放大成柔邊
      o.globalCompositeOperation = 'source-over'; o.clearRect(0, 0, size, size)
      o.fillStyle = '#000'
      for (const s of group) fillStroke(o, s, k, 1.04 + 0.18 * s.wet)
      o.globalCompositeOperation = 'source-in'; paint()
      const s = this.small.getContext('2d')!, t = this.tiny.getContext('2d')!
      s.clearRect(0, 0, this.small.width, this.small.width); s.drawImage(this.one, 0, 0, this.small.width, this.small.width)
      t.clearRect(0, 0, this.tiny.width, this.tiny.width); t.drawImage(this.small, 0, 0, this.tiny.width, this.tiny.width)
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'
      g.globalAlpha = ink.alpha * (0.06 + 0.12 * ink.wet); g.drawImage(this.tiny, 0, 0, size, size)
      g.globalAlpha = ink.alpha * 0.16 * ink.wet; g.drawImage(this.small, 0, 0, size, size)
      // 筆畫本身
      o.globalCompositeOperation = 'source-over'; o.clearRect(0, 0, size, size)
      o.fillStyle = '#000'; for (const s of group) fillStroke(o, s, k, 1)
      o.globalCompositeOperation = 'source-in'; paint()
      o.globalCompositeOperation = 'destination-out'; o.drawImage(this.grain!, 0, 0, size, size)
      for (const s of group) dryBrush(o, s, k)
      g.globalAlpha = ink.alpha * 0.95; g.drawImage(this.one, 0, 0)
    }
    g.globalAlpha = 1
  }
}
