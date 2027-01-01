import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { audioOf, glyphs, KANA, type Kana } from '../lib/content'
import { resample, flatten, type Pt } from '../lib/geometry'
import { play } from '../lib/sound'
import { judge, traceOk, type Verdict } from '../lib/write'
import { Icon } from './icons'

const line = (p: Pt[]) => p.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('')

interface PadProps { strokes: Pt[][]; onStroke?: (s: Pt[]) => void; guide?: string[]; current?: number; label: string }
/** 寫字的格子：手指、滑鼠、觸控筆都可以。座標一律是 0 到 109。 */
function Pad({ strokes, onStroke, guide, current, label }: PadProps) {
  const box = useRef<HTMLDivElement>(null), live = useRef<Pt[] | null>(null), pointer = useRef(-1), ink = useRef<SVGPathElement>(null)
  const at = (e: PointerEvent): Pt => { const r = box.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 109, ((e.clientY - r.top) / r.height) * 109] }
  const draw = () => ink.current?.setAttribute('d', live.current ? line(live.current) : '')
  const down = (e: PointerEvent) => {
    if (!onStroke || live.current || e.button !== 0) return
    e.preventDefault(); pointer.current = e.pointerId; box.current!.setPointerCapture(e.pointerId); live.current = [at(e)]; draw()
  }
  const move = (e: PointerEvent) => {
    if (!live.current || e.pointerId !== pointer.current) return
    for (const x of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) live.current.push(at(x))
    draw()
  }
  const up = (e: PointerEvent) => {
    if (!live.current || e.pointerId !== pointer.current) return
    const s = live.current; live.current = null; draw()
    if (e.type === 'pointerup' && s.length > 2) onStroke?.(s)
  }
  const start = guide && current !== undefined && guide[current] ? flatten(guide[current]) : null, dir = start && resample(start, 8, 0, 0.3)
  return (
    <div class="pad" ref={box} role="img" aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <svg viewBox="0 0 109 109" aria-hidden="true">
        <path class="grid" d="M54.5 3V106M3 54.5H106" />
        {guide?.map((d, i) => <path key={i} d={d} class={`ghost ${i === current ? 'now' : ''}`} />)}
        {strokes.map((s, i) => <path key={i} d={line(s)} class="ink" />)}
        <path ref={ink} class="ink" />
        {start && dir && <><path class="way" d={line(dir)} /><g class="num"><circle cx={start[0][0]} cy={start[0][1]} r="4.6" /><text x={start[0][0]} y={start[0][1] + 1.9}>{current! + 1}</text></g></>}
      </svg>
    </div>
  )
}

interface Props { k: Kana; trace: boolean; time: () => number; answer: (ok: boolean, rt: number, clean: boolean) => void; next: (again?: boolean) => void }
/** 先描紅，再不看範本默寫。只有默寫計分。 */
export function Write({ k, trace, time, answer, next }: Props) {
  const ds = glyphs[k.kana], sound = useMemo(() => [audioOf(k), k.kana] as const, [k])
  const [phase, setPhase] = useState<'trace' | 'recall' | 'done'>(trace ? 'trace' : 'recall')
  const [strokes, setStrokes] = useState<Pt[][]>([]), [tip, setTip] = useState(''), [miss, setMiss] = useState(0), [res, setRes] = useState<Verdict | null>(null)
  const from = useRef(0), rt = useRef(0), timer = useRef(0), sent = useRef(false)
  useEffect(() => { play(...sound); return () => clearTimeout(timer.current) }, [])
  const recall = () => { setPhase('recall'); setStrokes([]); setTip(''); from.current = time(); play(...sound) }

  const onTrace = (s: Pt[]) => {
    const i = strokes.length
    if (traceOk(s, ds[i])) {
      const all = [...strokes, s]
      setStrokes(all); setTip(''); setMiss(0)
      if (all.length === ds.length) timer.current = window.setTimeout(recall, 700)
    } else {
      setMiss(miss + 1)
      setTip(miss > 1 ? '慢慢來，也可以直接跳到默寫。' : `第 ${i + 1} 筆再描一次：從數字的地方開始，順著深色的線走。`)
    }
  }
  const finish = () => { const v = judge(strokes, ds, KANA.filter((x) => x.kind === 'seion' && x.script === k.script && x !== k && x.id !== k.base).map((x) => ({ kana: x.kana, ds: glyphs[x.kana] }))); rt.current = time() - from.current; setRes(v); setPhase('done'); if (v.clean) timer.current = window.setTimeout(() => leave(v.ok, v.clean), 1300) }
  const leave = (ok: boolean, clean: boolean) => { if (sent.current) return; sent.current = true; clearTimeout(timer.current); answer(ok, rt.current, clean); next(!ok) }

  return (
    <>
      <div class="face writing">
        <p class="ask">{phase === 'trace' ? <>描一次「<span lang="ja">{k.kana}</span>」<b>{k.romaji}</b></> : phase === 'recall' ? <>寫出{k.script === 'katakana' ? '片假名' : '平假名'} <b>{k.romaji}</b>，不看範本</> : <><span lang="ja" class="model">{k.kana}</span> <b>{k.romaji}</b></>}</p>
        <Pad strokes={strokes} label={phase === 'recall' ? '寫字的格子' : `「${k.kana}」的範本和你寫的字`}
          onStroke={phase === 'trace' && strokes.length < ds.length ? onTrace : phase === 'recall' ? (s) => setStrokes([...strokes, s]) : undefined}
          guide={phase === 'recall' ? undefined : ds} current={phase === 'trace' ? strokes.length : undefined} />
        <p class={`tip ${res ? (res.ok ? 'good' : 'bad') : ''}`} role="status">{res ? <>{res.ok && <Icon name="ok" size={20} />} {res.tip}</> : tip || (phase === 'trace' ? '從數字的地方開始寫。' : `一共 ${ds.length} 筆。`)}</p>
      </div>
      <div class="actions">
        {phase === 'trace' && <div class="two"><button onClick={() => play(...sound)}><Icon name="sound" />發音</button><button onClick={() => { clearTimeout(timer.current); recall() }}>直接默寫</button></div>}
        {phase === 'recall' && (
          <>
            <div class="two"><button disabled={!strokes.length} onClick={() => setStrokes(strokes.slice(0, -1))}>退一筆</button><button onClick={() => play(...sound)}><Icon name="sound" />發音</button></div>
            {strokes.length ? <button class="main" onClick={finish}>寫好了</button> : <button onClick={() => { rt.current = time() - from.current; setRes({ ok: false, clean: false, tip: '沒關係，看一下範本，等等再寫一次。' }); setPhase('done') }}>想不起來</button>}
          </>
        )}
        {phase === 'done' && res && (res.ok ? <button class="main" onClick={() => leave(true, res.clean)}>繼續</button>
          : <div class="two">{strokes.length ? <button onClick={() => leave(true, false)}>我覺得寫對了</button> : <span />}<button class="main" onClick={() => leave(false, false)}>繼續</button></div>)}
      </div>
    </>
  )
}
