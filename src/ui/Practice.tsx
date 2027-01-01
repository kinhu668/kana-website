import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { audioOf, KANA, kanaByChar, kanaById, LESSONS, partner, sound as soundKey, type Kana } from '../lib/content'
import { buildDrill } from '../lib/drill'
import { score, uid } from '../lib/score'
import { isCorrect, normalize, romaji, tokens } from '../lib/romaji'
import { buildSession, itemOf, options, planToday, quickTest, requeue, skipTest, writeDrill, type Step } from '../lib/session'
import { schedule, showRomaji, type Mode, type Skill } from '../lib/srs'
import { play, preload } from '../lib/sound'
import type { Store } from '../lib/store'
import { useStore } from './app'
import { familiar } from '../lib/familiar'
import { Growth } from './Familiar'
import { Game } from './Game'
import { Icon } from './icons'
import { Write } from './Write'

const PHASE = { review: '複習', write: '寫字', new: '新字', quiz: '快速測驗', drill: '專練', skip: '跳級測試', game: '小遊戲' }
const glyphClass = (t: string) => `glyph ${t.length > 4 ? 'longer' : t.length > 2 ? 'long' : t.length > 1 ? 'duo' : ''}`
const soundOf = (s: Exclude<Step, { type: 'game' }>): readonly [string, string] => (s.type === 'word' ? ([`w-${s.word.id}`, s.word.written] as const) : ([audioOf(s.kana), s.kana.kana] as const))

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

function steps(kind: string, arg: string | undefined, { cards, logs, meta: { settings: s } }: Store): Step[] {
  if (kind === 'more') return quickTest(cards, logs, [], s, Math.random, 12)
  if (kind === 'looks' || kind === 'sounds') return buildDrill(kind, cards, logs)
  if (kind === 'write') {
    const k = arg ? kanaByChar.get(arg) : undefined
    return k ? [{ type: 'write', phase: 'drill', kana: k, trace: true }] : writeDrill(cards)
  }
  if (kind === 'skip') {
    const want = new Set((arg ?? '').split('-').map(Number))
    return skipTest(LESSONS.filter((l) => want.has(l.n)).map((l) => ({ ...l, kana: l.kana.filter((k) => !cards.has(`${k.id}:read`)) })), s)
  }
  return buildSession(planToday(cards, s, Date.now()), cards, logs, s)
}

export function Practice({ kind, arg }: { kind: string; arg?: string }) {
  const store = useStore()
  const [first] = useState(() => steps(kind, arg, store)), [before] = useState(() => familiar(store.cards, store.logs, Date.now()).total)
  // 跳級測試：每個字還剩幾題沒考，答錯就移除
  const exam = useRef(new Map<string, number>()), passed = useRef<Kana[]>([])
  useState(() => { if (kind === 'skip') for (const x of first) if (x.type === 'ask') exam.current.set(itemOf(x.kana), (exam.current.get(itemOf(x.kana)) ?? 0) + 1) })
  const [queue, setQueue] = useState(first)
  const [turn, setTurn] = useState(0)
  const scored = useRef(new Set<string>()), stats = useRef({ n: 0, ok: 0, miss: new Map<string, string>() })
  const introduced = useRef(new Set(KANA.filter((k) => store.cards.has(`${k.id}:read`)).map((k) => k.id)))
  const step = queue[0], total = turn + queue.length

  useEffect(() => { preload(first.flatMap((s) => (s.type === 'game' ? [] : [soundOf(s)[0]]))); if (!store.meta.started) store.setMeta({ started: Date.now() }) }, [])
  useEffect(() => { if (!step && first.length && kind === 'today') store.setMeta({ lastDone: Date.now() }) }, [!step])

  const next = (again = false) => {
    if (step.type === 'intro') introduced.current.add(step.kana.id)
    setQueue(again && kind !== 'skip' ? requeue(queue.slice(1), step) : queue.slice(1)); setTurn(turn + 1); scrollTo(0, 0)
  }
  const answer = (ok: boolean, rt: number, picked?: string, clean = true) => {
    if (step.type === 'intro' || step.type === 'game') return
    const now = Date.now(), st = stats.current
    const [item, skill, mode]: [string, Skill, Mode] = step.type === 'word' ? [`w:${step.word.id}`, 'read', 'word'] : step.type === 'write' ? [step.kana.id, 'write', 'write'] : [itemOf(step.kana), step.skill, step.mode]
    st.n++; if (ok) st.ok++; else st.miss.set(item, step.type === 'word' ? step.word.kana : step.kana.kana)
    if (kind === 'skip') {
      store.record({ id: uid(), item, skill, mode, ok, rt, at: now, picked })
      const left = exam.current.get(item)
      if (!ok) exam.current.delete(item)
      else if (left === 1) {
        passed.current.push(kanaById.get(item)!); exam.current.delete(item)
        for (const x of ['read', 'listen'] as const) store.put({ ...schedule(undefined, item, x, 4, now), skipped: true })
      } else if (left) exam.current.set(item, left - 1)
      return
    }
    score(store, scored.current, { item, skill, mode, ok, rt, picked, clean, logOnly: step.type === 'word' || step.retry || (step.type === 'write' && step.kana.kind !== 'seion') }, now)
  }

  if (!step) return <Done empty={!first.length} st={stats.current} kind={kind} passed={passed.current} before={before} />
  const label = step.type === 'intro' ? '新字' : PHASE[step.phase]
  return (
    <main class="practice">
      <header>
        <a class="button icon-only" href={kind === 'today' || kind === 'more' ? '#/' : arg && kind === 'write' ? `#/kana/${encodeURIComponent(arg)}` : '#/drill'} aria-label="離開練習，進度已保存"><Icon name="close" /></a>
        <div class="bar" role="progressbar" aria-label="練習進度" aria-valuemin={0} aria-valuemax={total} aria-valuenow={turn}><i style={{ width: `${(turn / total) * 100}%` }} /></div>
        <span class="soft">{label}</span>
      </header>
      {step.type === 'game' ? <Game key={turn} fresh={step.fresh} end={() => next()} /> : step.type === 'intro' ? <Intro key={turn} k={step.kana} next={next} />
        : step.type === 'write' ? <Writing key={turn} step={step} answer={answer} next={next} />
        : step.type === 'word' || step.mode === 'flash' ? <Flash key={turn} step={step} answer={answer} next={next} />
          : step.mode === 'type' ? <Typing key={turn} k={step.kana} exam={kind === 'skip'} answer={answer} next={next} />
            : <Choice key={turn} k={step.kana} listen={step.mode === 'listen'} among={step.among} exam={kind === 'skip'} known={introduced.current} answer={answer} next={next} />}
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
  const reveal = () => { setOpen(true); play(audioOf(k), k.kana) }
  const go = open ? next : reveal
  useKeys({ ' ': go, Enter: go })
  return (
    <>
      <div class="face">
        <p class={glyphClass(k.kana)} lang="ja">{k.kana}</p>
        {open ? (
          <div class="back">
            <p class="romaji">{k.romaji}</p>
            {k.script === 'katakana' && partner(k) && <p>平假名是 <span lang="ja" class="twin">{partner(k)!.kana}</span></p>}
            {k.pair ? <div class="compare"><SoundButton s={[audioOf(k), k.kana]} text={`${k.kana} ${k.zh}`} /><SoundButton s={[`k-${k.id}-x`, k.pair.kana]} text={`${k.pair.kana} ${k.pair.zh}`} /></div> : <SoundButton s={[audioOf(k), k.kana]} />}
            <p>{k.mnemonic}</p>
            {k.usage && <p>{k.usage}</p>}
            {k.readingNote && <p class="soft">「{k.origin}」粵語 {k.jyutping}、國語 {k.pinyin}。{k.readingNote}</p>}
          </div>
        ) : <Clue k={k} />}
      </div>
      <div class="actions"><button class="main" onClick={go}>{open ? '記住了，下一個' : '看答案'}</button></div>
    </>
  )
}

function Writing({ step, answer, next }: AskProps & { step: Extract<Step, { type: 'write' }> }) {
  const time = useTimer(0)
  return <Write k={step.kana} trace={step.trace} time={time} answer={(ok, rt, clean) => answer(ok, rt, undefined, clean)} next={next} />
}

/** 新字先猜再看：清音從漢字猜，濁音和拗音從學過的字猜，促音和長音跟短的那個詞比。 */
function Clue({ k }: { k: Kana }) {
  const J = ({ c }: { c: string }) => <span lang="ja">{c}</span>, base = k.base && kanaById.get(k.base)!
  if (k.pair) return <p class="ask">「<J c={k.pair.kana} />」讀 {k.pair.romaji}。<br />{k.kind === 'sokuon' ? <>中間多了小「<J c={k.script === 'katakana' ? 'ッ' : 'っ'} />」，</> : '多了一個拉長的音，'}猜猜怎麼讀？</p>
  if (k.kind === 'yoon' && base) return <p class="ask"><J c={base.kana} />（{base.romaji}）加上小的「<J c={k.kana[1]} />」。<br />猜猜怎麼讀？</p>
  if (base) return <p class="ask"><J c={base.kana} />（{base.romaji}）{k.kind === 'handakuon' ? '加上小圈' : '加上兩點'}。<br />猜猜怎麼讀？</p>
  if (k.script === 'katakana') return <p class="ask">{k.origin ? <>它取自漢字「<J c={k.origin} />」。</> : '它可能是一個記號變來的。'}<br />想想是哪個平假名的音？</p>
  return <p class="ask">它是從漢字「<J c={k.origin!} />」變來的。<br />猜猜怎麼讀？</p>
}

interface AskProps { answer: (ok: boolean, rt: number, picked?: string, clean?: boolean) => void; next: (again?: boolean) => void }

function Flash({ step, answer, next }: AskProps & { step: Extract<Step, { type: 'ask' | 'word' }> }) {
  const store = useStore(), time = useTimer(0), rt = useRef(0), done = useRef(false)
  const [open, setOpen] = useState(false), [dx, setDx] = useState(0), from = useRef<{ x: number; y: number } | null>(null)
  const s = soundOf(step), word = step.type === 'word' ? step.word : null, kana = word ? word.kana : (step as any).kana.kana as string
  const [hint, setHint] = useState(() => step.type === 'ask' ? showRomaji(store.cards.get(`${itemOf(step.kana)}:read`)) : tokens(kana).some((c) => !'っッー'.includes(c) && showRomaji(store.cards.get(`${kanaByChar.get(c)?.id}:read`))))
  const meaning = word ?? (step.type === 'ask' && step.kana.written ? step.kana : null)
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
        <p class={glyphClass(kana)} lang="ja">{kana}</p>
        {open ? (
          <div class="back">
            {hint ? <p class="romaji">{romaji(kana)}</p> : <button onClick={() => setHint(true)}>顯示羅馬音</button>}
            {meaning && <p class="meaning">{meaning.written !== kana && <span lang="ja">{meaning.written}</span>} {meaning.zh}</p>}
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
      <div class="two"><SoundButton s={[audioOf(k), k.kana]} /><button class="main" onClick={next}>繼續</button></div>
    </div>
  )
}

function Choice({ k, listen, known, among, exam, answer, next }: AskProps & { k: Kana; listen: boolean; known: Set<string>; among?: Kana[]; exam: boolean }) {
  const store = useStore(), time = useTimer(0), list = useMemo(() => options(k, known, store.logs, Math.random, 4, among), [])
  const [picked, setPicked] = useState<Kana | null>(null), [unsure, setUnsure] = useState(false), [blocked, setBlocked] = useState(false), timer = useRef(0)
  const s = [audioOf(k), k.kana] as const
  useEffect(() => { if (listen) play(...s).then((ok) => setBlocked(!ok)); return () => clearTimeout(timer.current) }, [])
  const giveUp = () => { answer(false, time()); setUnsure(true); if (!listen) play(...s) }
  const choose = (o: Kana) => {
    if (picked || unsure) return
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
          : <><p class={glyphClass(k.kana)} lang="ja">{k.kana}</p><p class="ask">怎麼讀？</p></>}
      </div>
      <div class="actions">
        <div class={`choices ${list.some((o) => o.kana.length > 2) ? 'words' : ''}`}>
          {list.map((o, i) => {
            const st = !picked && !unsure ? '' : o === k ? 'right' : o === picked ? 'wrong' : 'dim'
            return <button key={o.id} class={st} disabled={(!!picked || unsure) && st === 'dim'} onClick={() => choose(o)} lang={listen ? 'ja' : undefined}>
              <small>{st === 'right' ? <Icon name="ok" size={18} /> : st === 'wrong' ? <Icon name="close" size={18} /> : i + 1}</small>{listen ? o.kana : o.romaji}
            </button>
          })}
        </div>
        {exam && !picked && !unsure && <button onClick={giveUp}>這個還不會</button>}
        {(unsure || (picked && picked !== k)) && <Result k={k} picked={picked ?? undefined} next={() => next(true)} />}
      </div>
    </>
  )
}

function Typing({ k, exam, answer, next }: AskProps & { k: Kana; exam: boolean }) {
  const time = useTimer(0), [text, setText] = useState(''), [res, setRes] = useState<null | boolean>(null), input = useRef<HTMLInputElement>(null), timer = useRef(0)
  useEffect(() => { input.current?.focus(); return () => clearTimeout(timer.current) }, [])
  const typed = () => KANA.find((x) => !x.pair && x.script === k.script && soundKey(x) !== soundKey(k) && isCorrect(x.kana, text)), wrong = res === false ? typed() : undefined
  const submit = (e: Event) => {
    e.preventDefault()
    if (res !== null || !normalize(text)) return
    const ok = isCorrect(k.kana, text)
    answer(ok, time(), ok ? undefined : typed()?.id)
    setRes(ok); play(audioOf(k), k.kana); input.current?.blur()
    if (ok) timer.current = window.setTimeout(() => next(), 900)
  }
  return (
    <>
      <div class="face"><p class={glyphClass(k.kana)} lang="ja">{k.kana}</p><p class="ask">用羅馬音寫出讀音</p></div>
      <form class="actions" onSubmit={submit}>
        <input id="answer" ref={input} class={res === null ? '' : res ? 'right' : 'wrong'} value={text} readOnly={res !== null} onInput={(e) => setText(e.currentTarget.value)}
          autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck={false} enterkeyhint="done" aria-label="羅馬音" />
        {res === null ? <><button class="main">確定</button>{exam && <button type="button" onClick={() => { answer(false, time()); setRes(false); play(audioOf(k), k.kana) }}>這個還不會</button>}</> : res ? <p class="good"><Icon name="ok" /> 對了</p> : <Result k={k} picked={wrong} next={() => next(true)} />}
      </form>
    </>
  )
}

function Done({ empty, st, kind, passed, before }: { before: number; empty: boolean; kind: string; passed: Kana[]; st: { n: number; ok: number; miss: Map<string, string> } }) {
  const store = useStore(), miss = [...st.miss].slice(0, 6)
  const tomorrow = useMemo(() => planToday(store.cards, store.meta.settings, Date.now() + 86400000), [])
  return (
    <main class="practice end">
      <div class="face">
        <p class="glyph long" lang="ja">{empty ? 'あ' : 'いい'}</p>
        {empty ? <p>還沒有可以練的字，先從今日任務開始。</p> : kind === 'skip' ? (
          <>
            <h1>測完了</h1>
            {passed.length ? <><p>這 {passed.length} 個算學過了，過幾天會開始複習：</p><p class="passed" lang="ja">{passed.map((k) => k.kana).join('　')}</p></> : <p>這次沒有通過的字，從今日任務慢慢學就好。</p>}
            {passed.length > 0 && st.miss.size > 0 && <p class="soft">其他的字照常從今日任務學。</p>}
          </>
        ) : (
          <>
            <h1>很好，練完了</h1>
            <p>答了 {st.n} 題，答對 {st.ok} 題。</p>
            {miss.length > 0 && <p>可以再看一眼：{miss.map(([id, k]) => kanaById.has(id) ? <a key={id} class="chip" lang="ja" href={`#/kana/${encodeURIComponent(k)}`}>{k}</a> : <span key={id} class="chip" lang="ja">{k}</span>)}</p>}
            {kind === 'today' && <p class="soft">明天：複習 {tomorrow.reviews.length} 題{tomorrow.fresh.length > 0 && `，新字 ${tomorrow.fresh.length} 個`}{tomorrow.writes.length > 0 && `，學寫 ${tomorrow.writes.length} 個`}。</p>}
          </>
        )}
        {!empty && <Growth from={before} />}
      </div>
      <div class="actions"><a class="button big" href={kind === 'today' || kind === 'more' ? '#/' : '#/drill'}>{kind === 'today' || kind === 'more' ? '回首頁' : '回練習'}</a></div>
    </main>
  )
}
