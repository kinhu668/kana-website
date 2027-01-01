import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { KANA, kanaById, type Kana } from '../lib/content'
import { isCorrect, normalize, romaji } from '../lib/romaji'
import { buildSession, options, planToday, quickTest, requeue, type Step } from '../lib/session'
import { grade, schedule, showRomaji, usualTime, type Mode, type Skill } from '../lib/srs'
import { play, preload } from '../lib/sound'
import { useStore } from './app'
import { Icon } from './icons'

const PHASE = { review: '複習', new: "新字", quiz: '快速測驗' }
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
const soundOf = (s: Step): readonly [string, string] => (s.type === 'word' ? ([`w-${s.word.id}`, s.word.written] as const) : ([`k-${s.kana.id}`, s.kana.kana] as const))

/** 只算畫面看得見的時間：中途切出去回訊息，不會被當成想很久。 */
function useTimer(key: unknown) {
  const t = useRef({ sum: 0, from: 0 })
  useEffect(() => {
    t.current = { sum: 0, from: document.hidden ? 0 : performance.now() }
    const f = () => {
      const c = t.current
      if (document.hidden) { if (c.from) c.sum += performance.now() - c.from; c.from = 0 } else c.from = performance.now()
    }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [key])
  return () => Math.round(t.current.sum + (t.current.from ? performance.now() - t.current.from : 0))
}

export function Practice({ extra }: { extra: boolean }) {
  const store = useStore()
  const [first] = useState(() => {
    const s = store.meta.settings
    return extra ? quickTest(store.cards, store.logs, [], s, Math.random, 12) : buildSession(planToday(store.cards, s, Date.now()), store.cards, store.logs, s)
  })
  const [queue, setQueue] = useState(first)
  const [turn, setTurn] = useState(0)
  const scored = useRef(new Set<string>()), stats = useRef({ n: 0, ok: 0, miss: new Map<string, string>() })
  const introduced = useRef(new Set(KANA.filter((k) => store.cards.has(`${k.id}:read`)).map((k) => k.id)))
  const step = queue[0], total = turn + queue.length

  useEffect(() => { preload(first.map((s) => soundOf(s)[0])); if (!store.meta.started) store.setMeta({ started: Date.now() }) }, [])
  useEffect(() => { if (!step && first.length) store.setMeta({ lastDone: Date.now() }) }, [!step])

  const next = (again = false) => {
    if (step.type === 'intro') introduced.current.add(step.kana.id)
    setQueue(again ? requeue(queue.slice(1), step) : queue.slice(1)); setTurn(turn + 1); scrollTo(0, 0)
  }
  /** 每個字每種能力，一次練習只有第一次作答影響排程；之後的重考只留紀錄。 */
  const answer = (ok: boolean, rt: number, picked?: string) => {
    if (step.type === 'intro') return
    const now = Date.now(), st = stats.current
    const [item, skill, mode]: [string, Skill, Mode] = step.type === 'word' ? [`w:${step.word.id}`, 'read', 'word'] : [step.kana.id, step.skill, step.mode]
    st.n++; if (ok) st.ok++; else st.miss.set(item, step.type === 'word' ? step.word.kana : step.kana.kana)
    const id = `${item}:${skill}`, prev = store.cards.get(id)
    const fromPlan = step.type === 'ask' && !step.retry && !scored.current.has(id)
    // 測驗裡考到還沒到期的字：答對不提前加長間隔，答錯才重新安排
    const count = fromPlan && (step.phase !== 'quiz' || !ok)
    const rating = grade(ok, rt, usualTime(store.logs, mode), !prev)
    if (fromPlan) scored.current.add(id)
    store.record({ id: uid(), item, skill, mode, ok, rt, at: now, picked, ...(count && { rating }) }, count ? schedule(prev, item, skill, rating, now) : undefined)
  }

  if (!step) return <Done empty={!first.length} st={stats.current} />
  const label = step.type === 'intro' ? '新字' : PHASE[step.phase]
  return (
    <main class="practice">
      <header>
        <a class="button icon-only" href="#/" aria-label="離開練習，進度已保存"><Icon name="close" /></a>
        <div class="bar" role="progressbar" aria-label="練習進度" aria-valuemin={0} aria-valuemax={total} aria-valuenow={turn}><i style={{ width: `${(turn / total) * 100}%` }} /></div>
        <span class="soft">{label}</span>
      </header>
      {step.type === 'intro' ? <Intro key={turn} k={step.kana} next={next} />
        : step.type === 'word' || step.mode === 'flash' ? <Flash key={turn} step={step} answer={answer} next={next} />
          : step.mode === 'type' ? <Typing key={turn} k={step.kana} answer={answer} next={next} />
            : <Choice key={turn} k={step.kana} listen={step.mode === 'listen'} known={introduced.current} answer={answer} next={next} />}
    </main>
  )
}

const SoundButton = ({ s, big, text = '再聽一次' }: { s: readonly [string, string]; big?: boolean; text?: string }) => (
  <button class={big ? 'sound huge' : 'sound'} onClick={() => play(...s)}><Icon name="sound" size={big ? 56 : 24} />{text}</button>
)
function useKeys(map: Record<string, () => void>) {
  const m = useRef(map); m.current = map
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return
      const g = m.current[e.key]; if (g) { e.preventDefault(); g() }
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
}

function Intro({ k, next }: { k: Kana; next: () => void }) {
  const [open, setOpen] = useState(false)
  const reveal = () => { setOpen(true); play(`k-${k.id}`, k.kana) }
  const go = open ? next : reveal
  useKeys({ ' ': go, Enter: go })
  return (
    <>
      <div class="face">
        <p class="glyph" lang="ja">{k.kana}</p>
        {open ? (
          <div class="back">
            <p class="romaji">{k.romaji}</p>
            <SoundButton s={[`k-${k.id}`, k.kana]} />
            <p>{k.mnemonic}</p>
            {k.readingNote && <p class="soft">「{k.origin}」粵語 {k.jyutping}、國語 {k.pinyin}。{k.readingNote}</p>}
          </div>
        ) : <p class="ask">它是從漢字「<span lang="ja">{k.origin}</span>」變來的。<br />猜猜怎麼讀？</p>}
      </div>
      <div class="actions"><button class="main" onClick={go}>{open ? '記住了，下一個' : '看答案'}</button></div>
    </>
  )
}

interface AskProps { answer: (ok: boolean, rt: number, picked?: string) => void; next: (again?: boolean) => void }

function Flash({ step, answer, next }: AskProps & { step: Exclude<Step, { type: 'intro' }> }) {
  const store = useStore(), time = useTimer(0), rt = useRef(0), done = useRef(false)
  const [open, setOpen] = useState(false), [dx, setDx] = useState(0), from = useRef<{ x: number; y: number } | null>(null)
  const s = soundOf(step), word = step.type === 'word' ? step.word : null, kana = word ? word.kana : (step as any).kana.kana as string
  const [hint, setHint] = useState(() => [...kana].some((c) => showRomaji(store.cards.get(`${KANA.find((k) => k.kana === c)?.id}:read`))))
  const reveal = () => { if (open) return; rt.current = time(); setOpen(true); play(...s) }
  const judge = (ok: boolean) => { if (!open || done.current) return; done.current = true; answer(ok, rt.current); next(!ok) }
  useKeys({ ' ': reveal, Enter: reveal, ArrowRight: () => judge(true), ArrowLeft: () => judge(false) })
  const end = () => { if (!from.current) return; from.current = null; if (Math.abs(dx) > 80) judge(dx > 0); else setDx(0) }
  return (
    <>
      <div class={`face card ${dx > 80 ? 'yes' : dx < -80 ? 'no' : ''}`} style={{ transform: dx ? `translateX(${dx}px) rotate(${dx / 30}deg)` : undefined }}
        onClick={reveal}
        onPointerDown={(e) => { if (open && !(e.target as HTMLElement).closest('button')) { from.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId) } }}
        onPointerMove={(e) => { if (from.current) setDx(e.clientX - from.current.x) }} onPointerUp={end} onPointerCancel={() => { from.current = null; setDx(0) }}>
        <p class={`glyph ${word ? 'long' : ''}`} lang="ja">{kana}</p>
        {open ? (
          <div class="back">
            {hint ? <p class="romaji">{romaji(kana)}</p> : <button onClick={() => setHint(true)}>顯示羅馬音</button>}
            {word && <p class="meaning">{word.written !== word.kana && <span lang="ja">{word.written}</span>} {word.zh}</p>}
            <SoundButton s={s} />
          </div>
        ) : <p class="ask">{word ? '這個詞怎麼讀？' : '怎麼讀？'}先在心裡念出來</p>}
      </div>
      <div class="actions">
        {open ? <div class="two"><button class="no" onClick={() => judge(false)}>沒記住</button><button class="yes" onClick={() => judge(true)}>記得</button></div>
          : <button class="main" onClick={reveal}>看答案</button>}
        <p class="soft">{open ? '也可以左右滑動卡片，或按鍵盤 ← →' : '\u00a0'}</p>
      </div>
    </>
  )
}

function Result({ k, picked, next }: { k: Kana; picked?: Kana; next: () => void }) {
  const tip = picked && (k.similar.find((x) => x.kana === picked.kana)?.tip ?? picked.similar.find((x) => x.kana === k.kana)?.tip)
  useKeys({ ' ': next, Enter: next })
  return (
    <div class="result" role="status">
      <p>正確答案是 <b lang="ja">{k.kana}</b> <b>{k.romaji}</b>。{picked && <>你選的是 <span lang="ja">{picked.kana}</span> {picked.romaji}。</>}</p>
      <p>{tip ?? k.mnemonic}</p>
      <div class="two"><SoundButton s={[`k-${k.id}`, k.kana]} /><button class="main" onClick={next}>繼續</button></div>
    </div>
  )
}

function Choice({ k, listen, known, answer, next }: AskProps & { k: Kana; listen: boolean; known: Set<string> }) {
  const store = useStore(), time = useTimer(0), list = useMemo(() => options(k, known, store.logs), [])
  const [picked, setPicked] = useState<Kana | null>(null), [blocked, setBlocked] = useState(false), timer = useRef(0)
  const s = [`k-${k.id}`, k.kana] as const
  useEffect(() => { if (listen) play(...s).then((ok) => setBlocked(!ok)); return () => clearTimeout(timer.current) }, [])
  const choose = (o: Kana) => {
    if (picked) return
    const ok = o === k
    answer(ok, time(), ok ? undefined : o.id); setPicked(o)
    if (!listen || !ok) play(...s)
    if (ok) timer.current = window.setTimeout(() => next(), 900)
  }
  const keys: Record<string, () => void> = {}
  list.forEach((o, i) => { keys[i + 1] = () => choose(o) })
  if (listen) keys.r = () => { play(...s) }
  useKeys(keys)
  return (
    <>
      <div class="face">
        {listen ? <><SoundButton s={s} big text={blocked ? '點一下聽發音' : '再聽一次'} /><p class="ask">聽到的是哪一個？</p></>
          : <><p class="glyph" lang="ja">{k.kana}</p><p class="ask">怎麼讀？</p></>}
      </div>
      <div class="actions">
        <div class="choices">
          {list.map((o, i) => {
            const st = !picked ? '' : o === k ? 'right' : o === picked ? 'wrong' : 'dim'
            return <button key={o.id} class={st} disabled={!!picked && st === 'dim'} onClick={() => choose(o)} lang={listen ? 'ja' : undefined}>
              <small>{st === 'right' ? <Icon name="ok" size={18} /> : st === 'wrong' ? <Icon name="close" size={18} /> : i + 1}</small>{listen ? o.kana : o.romaji}
            </button>
          })}
        </div>
        {picked && picked !== k && <Result k={k} picked={picked} next={() => next(true)} />}
      </div>
    </>
  )
}

function Typing({ k, answer, next }: AskProps & { k: Kana }) {
  const time = useTimer(0), [text, setText] = useState(''), [res, setRes] = useState<null | boolean>(null), input = useRef<HTMLInputElement>(null), timer = useRef(0)
  useEffect(() => { input.current?.focus(); return () => clearTimeout(timer.current) }, [])
  const wrong = res === false ? KANA.find((x) => isCorrect(x.kana, text)) : undefined
  const submit = (e: Event) => {
    e.preventDefault()
    if (res !== null || !normalize(text)) return
    const ok = isCorrect(k.kana, text)
    answer(ok, time(), ok ? undefined : KANA.find((x) => isCorrect(x.kana, text))?.id)
    setRes(ok); play(`k-${k.id}`, k.kana); input.current?.blur()
    if (ok) timer.current = window.setTimeout(() => next(), 900)
  }
  return (
    <>
      <div class="face"><p class="glyph" lang="ja">{k.kana}</p><p class="ask">用羅馬音寫出讀音</p></div>
      <form class="actions" onSubmit={submit}>
        <input id="answer" ref={input} class={res === null ? '' : res ? 'right' : 'wrong'} value={text} readOnly={res !== null} onInput={(e) => setText(e.currentTarget.value)}
          autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck={false} enterkeyhint="done" aria-label="羅馬音" />
        {res === null ? <button class="main">確定</button> : res ? <p class="good"><Icon name="ok" /> 對了</p> : <Result k={k} picked={wrong} next={() => next(true)} />}
      </form>
    </>
  )
}

function Done({ empty, st }: { empty: boolean; st: { n: number; ok: number; miss: Map<string, string> } }) {
  const store = useStore(), miss = [...st.miss].slice(0, 6)
  const tomorrow = useMemo(() => planToday(store.cards, store.meta.settings, Date.now() + 86400000), [])
  return (
    <main class="practice end">
      <div class="face">
        <p class="glyph long" lang="ja">{empty ? 'あ' : 'いい'}</p>
        {empty ? <p>還沒有可以練的字，先從今日任務開始。</p> : (
          <>
            <h1>很好，練完了</h1>
            <p>答了 {st.n} 題，答對 {st.ok} 題。</p>
            {miss.length > 0 && <p>可以再看一眼：{miss.map(([id, k]) => kanaById.has(id) ? <a key={id} class="chip" lang="ja" href={`#/kana/${encodeURIComponent(k)}`}>{k}</a> : <span key={id} class="chip" lang="ja">{k}</span>)}</p>}
            <p class="soft">明天：複習 {tomorrow.reviews.length} 題{tomorrow.fresh.length > 0 && `，新字 ${tomorrow.fresh.length} 個`}。</p>
          </>
        )}
      </div>
      <div class="actions"><a class="button big" href="#/">回首頁</a></div>
    </main>
  )
}
