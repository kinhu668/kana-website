import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { BrushRenderer, type Palette } from '../lib/brush'
import { glyphs } from '../lib/content'
import { buildStrokeOrder, buildTimeline, type Entry, type Frame, type Timeline } from '../lib/evolution'

const SPEEDS = [{ v: 1, t: '正常' }, { v: 0.5, t: '慢' }, { v: 0.25, t: '更慢' }]
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const palette = (el: Element): Palette => {
  const s = getComputedStyle(el), v = (n: string) => s.getPropertyValue(n).trim()
  return { paper: v('--paper'), fiber: v('--fiber'), ink: v('--ink-brush'), accent: v('--seal') }
}

function usePlayback(line: Timeline, start: number, auto: boolean) {
  const [time, setTime] = useState(start)
  const [playing, setPlaying] = useState(auto && !calm())
  const [speed, setSpeed] = useState(1)
  const now = useRef(time); now.current = time
  useEffect(() => {
    if (!playing) return
    let id = 0, last = performance.now()
    const tick = (n: number) => {
      const next = now.current + (Math.min(100, Math.max(0, n - last)) / 1000) * speed
      last = n; now.current = next
      if (next >= line.duration) { setTime(line.duration); setPlaying(false); return }
      setTime(next); id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, speed, line])
  const ended = time >= line.duration - 0.001
  return {
    time, playing, speed, setSpeed, ended,
    go: (t: number) => { setPlaying(false); setTime(t) },
    toggle: () => { if (ended) { now.current = 0; setTime(0) } setPlaying(!playing) },
  }
}

function Paper({ frame, label, children }: { frame: Frame; label: string; children?: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), brush = useRef<BrushRenderer | null>(null)
  const latest = useRef(frame); latest.current = frame
  useEffect(() => {
    const el = box.current!, r = (brush.current = new BrushRenderer(cv.current!, palette(el)))
    const fit = () => { r.resize(Math.round(el.clientWidth * Math.min(2, devicePixelRatio || 1))); r.draw(latest.current) }
    const ro = new ResizeObserver(fit); ro.observe(el); fit()
    const dark = matchMedia('(prefers-color-scheme: dark)')
    const recolor = () => { r.setPalette(palette(el)); r.draw(latest.current) }
    dark.addEventListener('change', recolor)
    return () => { ro.disconnect(); dark.removeEventListener('change', recolor) }
  }, [])
  useEffect(() => brush.current?.draw(frame), [frame])
  return (
    <div class="stage" ref={box}>
      <canvas ref={cv} role="img" aria-label={label} />
      <svg viewBox="0 0 109 109" aria-hidden="true"><path class="grid" d="M54.5 3V106M3 54.5H106" /></svg>
      {children}
    </div>
  )
}

function Controls({ p, line, text, id }: { p: ReturnType<typeof usePlayback>; line: Timeline; text: string; id: string }) {
  const pct = (p.time / line.duration) * 100
  return (
    <>
      <input id={`progress-${id}`} type="range" min="0" max={line.duration} step="0.01" value={p.time} aria-label="動畫進度"
        aria-valuetext={`${text}，${Math.round(pct)}%`} style={{ '--p': `${pct}%` }} onInput={(ev) => p.go(Number(ev.currentTarget.value))} />
      <div class="controls">
        <button class="main" onClick={p.toggle}>{p.playing ? '暫停' : p.ended ? '重播' : '播放'}</button>
        <div class="speeds" role="group" aria-label="播放速度">
          {SPEEDS.map((s) => <button key={s.v} aria-pressed={p.speed === s.v} onClick={() => p.setSpeed(s.v)}>{s.t}</button>)}
        </div>
      </div>
    </>
  )
}

export function StrokeOrder({ entry }: { entry: Entry }) {
  const kana = entry.kana
  const { line, starts } = useMemo(() => buildStrokeOrder(glyphs[kana], glyphs[kana].map((_, i) => entry.tracks.find((t) => t.to.stroke === i)?.to.brush ?? 'stop')), [kana])
  const p = usePlayback(line, calm() ? line.duration : 0, true)
  const frame = useMemo(() => line.at(p.time), [line, p.time])
  return (
    <section class="player" aria-label={`「${kana}」的筆順`}>
      <Paper frame={frame} label={`「${kana}」，共 ${starts.length} 筆`}>
        <svg viewBox="0 0 109 109" aria-hidden="true">
          {starts.map((s, i) => p.time >= s.t && <g class="num" key={i}><circle cx={s.at[0]} cy={s.at[1]} r="4" /><text x={s.at[0]} y={s.at[1] + 1.9}>{i + 1}</text></g>)}
        </svg>
      </Paper>
      <div class="panel">
        <h2>筆順</h2>
        <p>一共 {starts.length} 筆，數字是每一筆的起點。</p>
        <Controls p={p} line={line} text="筆順" id="order" />
      </div>
    </section>
  )
}

export function Evolution({ entry }: { entry: Entry }) {
  const line = useMemo(() => buildTimeline(entry, glyphs), [entry])
  const p = usePlayback(line, line.stops[0], false)
  const [lines, setLines] = useState(false)
  const frame = useMemo(() => line.at(p.time), [line, p.time])
  const stage = entry.stages[frame.stage]
  const atStart = p.time === line.stops[0] && !p.playing
  const start = { ...p, toggle: () => { if (atStart) p.go(0); setTimeout(p.toggle) } }
  return (
    <section class="player" aria-label={`「${entry.kanji}」變成「${entry.kana}」的演變動畫`}>
      <Paper frame={frame} label={`${stage.label}：${stage.title}`}>
        <svg viewBox="0 0 109 109" aria-hidden="true">
          {lines && frame.guide > 0 && frame.centers.map((c, i) => (
            <g class={`c${i}`} key={i}>
              <polyline points={c.pts.map((q) => q.map((n) => n.toFixed(1)).join()).join(' ')} />
              <circle cx={c.pts[0][0]} cy={c.pts[0][1]} r="3.6" />
              <text x={c.pts[0][0]} y={c.pts[0][1] + 1.7}>{i + 1}</text>
            </g>
          ))}
        </svg>
        {stage.schematic && <span class="tag">示意</span>}
      </Paper>
      <div class="panel">
        <div class="stages" role="group" aria-label="逐階段查看">
          {entry.stages.map((s, i) => <button key={s.label} aria-pressed={frame.stage === i} onClick={() => p.go(line.stops[i])}>{s.label}</button>)}
        </div>
        <div class="words">
          <h2>{stage.title}</h2>
          <p>{stage.text}</p>
          {stage.schematic && <p class="soft">這個草書是為教學畫的示意圖，不是史料。</p>}
        </div>
        <Controls p={start} line={line} text={stage.label} id="evolution" />
        <label class="check"><input id="lines" type="checkbox" checked={lines} onChange={(ev) => setLines(ev.currentTarget.checked)} />標出哪些筆畫變成了哪一筆</label>
        {lines && <ol class="legend">{entry.tracks.map((t, i) => <li class={`c${i}`} key={t.label}>{t.label}</li>)}</ol>}
      </div>
    </section>
  )
}
