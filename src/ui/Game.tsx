import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { audioOf, KANA, type Kana } from '../lib/content'
import { dealMatch, drawer, fallSeconds, gameOfDay, GAMES, matchable, NEED, playable, spawnSeconds, type Card, type GameKind, type MatchKind } from '../lib/games'
import { isCorrect, normalize } from '../lib/romaji'
import { score } from '../lib/score'
import { options } from '../lib/session'
import type { Mode } from '../lib/srs'
import { play, unlock } from '../lib/sound'
import { useStore } from './app'
import { familiar } from '../lib/familiar'
import { Growth } from './Familiar'
import { Icon } from './icons'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const say = (k: Kana) => play(audioOf(k), k.kana)
interface Result { n: number; miss: Kana[]; text?: string; won?: boolean }
interface PlayProps { fresh: Kana[]; finish: (r: Result) => void; short: boolean }

/** 每一格畫面呼叫一次；切到別的分頁時停住。 */
function useClock(tick: (dt: number) => void, running: boolean) {
  const f = useRef(tick); f.current = tick
  useEffect(() => {
    if (!running) return
    let id = 0, last = performance.now()
    const loop = (now: number) => { const dt = Math.min(1000, Math.max(0, now - last)) / 1000; last = Math.max(last, now); f.current(dt); id = requestAnimationFrame(loop) }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [running])
}
function useQuiz(fresh: Kana[], mode: Mode) {
  const store = useStore()
  const [q] = useState(() => {
    const pool = playable(store.cards, fresh)
    return { deck: drawer(pool, store.cards, store.logs), known: new Set(pool.map((k) => k.id)), scored: new Set<string>(), miss: new Map<string, Kana>() }
  })
  return {
    ...q,
    choices: (k: Kana) => options(k, q.known, store.logs),
    answer(k: Kana, picked: Kana, rt: number) {
      const ok = picked === k
      score(store, q.scored, { item: k.id, skill: 'read', mode, ok, rt: Math.round(rt), picked: ok ? undefined : picked.id })
      if (!ok) { q.miss.set(k.id, k); q.deck.missed(k) }
      return ok
    },
    /** 來不及作答：之後多出幾次，但不算答錯。 */
    late(k: Kana) { q.miss.set(k.id, k); q.deck.missed(k) },
  }
}
function Choices({ list, right, picked, choose }: { list: Kana[]; right: Kana | null; picked: Kana | null; choose: (k: Kana) => void }) {
  const m = useRef(choose); m.current = choose
  const now = useRef(list); now.current = list
  useEffect(() => {
    const f = (e: KeyboardEvent) => { const k = now.current[Number(e.key) - 1]; if (k && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); m.current(k) } }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  return (
    <div class="choices">{list.map((o, i) => (
      <button key={i} class={right ? (o === right ? 'right' : o === picked ? 'wrong' : 'dim') : ''} onClick={() => choose(o)}>
        <small>{right && o === right ? <Icon name="ok" size={18} /> : right && o === picked ? <Icon name="close" size={18} /> : i + 1}</small>{o.romaji}
      </button>
    ))}</div>
  )
}

const FAST = 60
function Fast({ fresh, finish }: PlayProps) {
  const quiz = useQuiz(fresh, 'fast'), left = useRef(FAST), since = useRef(0), count = useRef(0), over = useRef(false), timer = useRef(0)
  const [shown, setShown] = useState(FAST), [k, setK] = useState(() => quiz.deck.draw()), [picked, setPicked] = useState<Kana | null>(null)
  const list = useMemo(() => quiz.choices(k), [k])
  useEffect(() => () => clearTimeout(timer.current), [])
  // 看正確答案的時候不扣時間
  useClock((dt) => {
    left.current -= dt; since.current += dt
    const s = Math.max(0, Math.ceil(left.current)); if (s !== shown) setShown(s)
    if (left.current <= 0 && !over.current) { over.current = true; finish({ n: count.current, miss: [...quiz.miss.values()] }) }
  }, !picked)
  const choose = (o: Kana) => {
    if (picked || over.current) return
    const ok = quiz.answer(k, o, since.current * 1000)
    if (ok) count.current++
    setPicked(o); say(k)
    timer.current = window.setTimeout(() => { since.current = 0; setPicked(null); setK(quiz.deck.draw()) }, ok ? 220 : 1500)
  }
  return (
    <>
      <div class="hud"><span>剩 <b>{shown}</b> 秒</span><span>讀對 <b>{count.current}</b> 個</span></div>
      <div class="bar" aria-hidden="true"><i style={{ width: `${(shown / FAST) * 100}%` }} /></div>
      <div class="face"><p class={`glyph ${k.kana.length > 1 ? 'duo' : ''}`} lang="ja">{k.kana}</p><p class="ask" role="status">{picked && picked !== k ? <>是 <b>{k.romaji}</b>，你選的 {picked.romaji} 是 <span lang="ja">{picked.kana}</span></> : '怎麼讀？'}</p></div>
      <div class="actions"><Choices list={list} right={picked ? k : null} picked={picked} choose={choose} /></div>
    </>
  )
}

interface Drop { id: number; k: Kana; x: number; y: number; end?: 'right' | 'wrong' }
const LIVES = 3, SHORT = 20
function Fall({ fresh, finish, short, typing }: PlayProps & { typing: boolean }) {
  const [text, setText] = useState(''), field = useRef<HTMLInputElement>(null)
  const quiz = useQuiz(fresh, 'fall'), slow = useState(calm)[0]
  const g = useRef({ drops: [] as Drop[], n: 0, seq: 0, wait: 0, since: 0, active: -1, lives: LIVES, over: false }).current
  const els = useRef(new Map<number, HTMLElement>()), box = useRef<HTMLDivElement>(null), meter = useRef<HTMLElement>(null), timer = useRef(0)
  const [, draw] = useState(0), [stop, setStop] = useState<{ k: Kana; picked: Kana | null } | null>(null)
  const redraw = () => draw((n) => n + 1)
  const live = g.drops.filter((d) => !d.end), target = live.reduce<Drop | null>((a, d) => (!a || d.y > a.y ? d : a), null)
  const shownId = stop ? g.active : target?.id ?? -1
  const keep = useRef<{ id: number; list: Kana[] }>({ id: -1, list: [] })
  if (target && !stop && keep.current.id !== target.id) { keep.current = { id: target.id, list: quiz.choices(target.k) }; g.active = target.id; g.since = 0 }
  useEffect(() => () => clearTimeout(timer.current), [])
  const place = () => {
    const h = (box.current?.clientHeight ?? 300) - 74
    for (const d of g.drops) { const el = els.current.get(d.id); if (el && !slow) el.style.transform = `translateY(${d.y * h}px)` }
    if (meter.current && target) meter.current.style.width = `${Math.max(0, 1 - target.y) * 100}%`
  }
  const lose = (d: Drop, picked: Kana | null) => {
    d.end = 'wrong'; g.lives--; say(d.k); setStop({ k: d.k, picked })
    timer.current = window.setTimeout(() => {
      g.drops = g.drops.filter((x) => x !== d); setStop(null)
      if (g.lives <= 0) { g.over = true; finish({ n: g.n, miss: [...quiz.miss.values()] }) }
    }, 1700)
  }
  useClock((dt) => {
    if (g.over) return
    g.since += dt; g.wait -= dt
    for (const d of g.drops) if (!d.end) d.y += dt / fallSeconds(g.n)
    const open = g.drops.filter((d) => !d.end), landed = open.find((d) => d.y >= 1)
    if (landed) { landed.y = 1; place(); quiz.late(landed.k); lose(landed, null); return }
    if ((g.wait <= 0 && open.length < (slow ? 1 : 4)) || !open.length) {
      // 每個字落在不同的直行，不會疊在一起
      const taken = open.map((d) => d.x), lanes = [0, 1, 2, 3].filter((x) => !taken.includes(x))
      let k = quiz.deck.draw(); for (let i = 0; i < 8 && open.some((d) => d.k === k); i++) k = quiz.deck.draw()
      g.drops = [...g.drops, { id: ++g.seq, k, x: lanes[Math.floor(Math.random() * lanes.length)], y: 0 }]; g.wait = spawnSeconds(g.n); redraw()
    }
    place()
  }, !stop)
  // 打對就馬上算，不必按確定；打錯要按確定才算
  const type = (v: string, sure = false) => {
    setText(v)
    if (stop || !target || g.over) return
    if (isCorrect(target.k.kana, v)) { setText(''); return choose(target.k) }
    if (!sure || !normalize(v)) return
    setText('')
    const o = KANA.find((x) => !x.pair && x.script === target.k.script && isCorrect(x.kana, v))
    if (o) choose(o)
  }
  useEffect(() => { if (typing) field.current?.focus() }, [])
  const choose = (o: Kana) => {
    if (stop || !target || g.over) return
    if (!quiz.answer(target.k, o, g.since * 1000)) return lose(target, o)
    target.end = 'right'; g.n++; say(target.k); redraw()
    const d = target; window.setTimeout(() => { g.drops = g.drops.filter((x) => x !== d); redraw() }, 260)
    if (short && g.n >= SHORT) { g.over = true; finish({ n: g.n, miss: [...quiz.miss.values()], won: true }) }
  }
  return (
    <>
      <div class="hud"><span>讀對 <b>{g.n}</b> 個</span><span>還可以漏 <b>{g.lives}</b> 個</span></div>
      <div class={`sky ${slow ? 'still-sky' : ''} ${typing ? 'low' : ''}`} ref={box}>
        {g.drops.map((d) => (
          <div key={d.id} ref={(el) => { if (el) els.current.set(d.id, el); else els.current.delete(d.id) }} style={slow ? undefined : { left: `${d.x * 25}%` }} class={`drop ${d.end ?? ''} ${d.id === shownId ? 'now' : ''}`} lang="ja">{d.k.kana}</div>
        ))}
        {slow && <div class="bar"><i ref={meter as any} /></div>}
      </div>
      <p class="ask fall-tip" role="status">{stop ? <><span lang="ja">{stop.k.kana}</span> 讀 <b>{stop.k.romaji}</b>{stop.picked && <>，你選的 {stop.picked.romaji} 是 <span lang="ja">{stop.picked.kana}</span></>}</> : slow ? '怎麼讀？' : typing ? '寫出框起來的那個字的讀音' : '選框起來的那個字'}</p>
      {typing ? (
        <form class="actions" onSubmit={(e) => { e.preventDefault(); type(text, true) }}>
          <input id="answer" ref={field} value={text} onInput={(e) => type(e.currentTarget.value)} autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck={false} enterkeyhint="done" aria-label="羅馬音" />
        </form>
      ) : <div class="actions"><Choices list={keep.current.list} right={stop?.k ?? null} picked={stop?.picked ?? null} choose={choose} /></div>}
    </>
  )
}

function Match({ fresh, finish, kind }: PlayProps & { kind: MatchKind }) {
  const store = useStore(), [cards] = useState<Card[]>(() => dealMatch(kind, store.cards, store.logs, 6, fresh))
  const [open, setOpen] = useState<number[]>([]), [found, setFound] = useState<Set<string>>(new Set()), [turns, setTurns] = useState(0)
  const seen = useRef(new Set<number>()), muddled = useRef(new Set<string>()), timer = useRef(0), scored = useRef(new Set<string>())
  useEffect(() => () => clearTimeout(timer.current), [])
  const flip = (i: number) => {
    if (found.has(cards[i].kana.id) || (open.length < 2 && open.includes(i))) return
    clearTimeout(timer.current)
    const now = open.length === 2 ? [i] : [...open, i], [a, b] = now.map((x) => cards[x])
    setOpen(now)
    if (b) {
      const n = turns + 1; setTurns(n)
      if (a.kana === b.kana) {
        const all = new Set([...found, a.kana.id]); setFound(all); setOpen([]); say(a.kana)
        // 翻牌靠記位置，猜中不代表認得：只有沒弄混過的才算一次答對
        if (!muddled.current.has(a.kana.id)) score(store, scored.current, { item: a.kana.id, skill: 'read', mode: 'match', ok: true, rt: 6000 })
        if (all.size * 2 === cards.length) timer.current = window.setTimeout(() => finish({ n, miss: [], text: `${all.size} 對，翻了 ${n} 次` }), 900)
      } else {
        if (now.every((x) => seen.current.has(x))) { muddled.current.add(a.kana.id); muddled.current.add(b.kana.id) }
        timer.current = window.setTimeout(() => setOpen([]), 1100)
      }
    }
    seen.current.add(i)
  }
  return (
    <>
      <div class="hud"><span>找到 <b>{found.size}</b> / {cards.length / 2} 對</span><span>翻了 <b>{turns}</b> 次</span></div>
      <div class="cards">{cards.map((c, i) => {
        const done = found.has(c.kana.id), up = done || open.includes(i)
        return (
          <button key={c.key} class={`flip ${up ? 'up' : ''} ${done ? 'done' : ''}`} onClick={() => flip(i)} aria-label={up ? `${c.text}${done ? '，已配對' : ''}` : `第 ${i + 1} 張，蓋著`}>
            {up && <span lang="ja" class={c.origin ? 'from' : ''}>{c.text}</span>}{done && <small>{c.kana.romaji}</small>}
          </button>
        )
      })}</div>
      <p class="soft game-tip">{kind === 'kana' ? '平假名配片假名。' : '假名配它的漢字原型。'}配對後會念出來。</p>
    </>
  )
}

/** 遊戲外框：開始前、遊戲中、結束。 */
export function Game({ kind: want, fresh = [], end }: { kind?: GameKind; fresh?: Kana[]; end?: () => void }) {
  const store = useStore(), [kind] = useState<GameKind>(() => want ?? gameOfDay(Date.now())), info = GAMES.find((g) => g.id === kind)!
  const [phase, setPhase] = useState<'ready' | 'play' | 'over'>('ready'), [round, setRound] = useState(0), [res, setRes] = useState<Result & { record?: boolean }>({ n: 0, miss: [] })
  const can = (['kana', 'origin'] as const).filter((m) => matchable(m, store.cards, fresh).length >= NEED), [pick, setPick] = useState<MatchKind>(can[0] ?? 'origin')
  const [typing, setTyping] = useState(store.meta.settings.answer === 'type')
  const enough = kind === 'match' ? can.length > 0 : playable(store.cards, fresh).length >= NEED, best = store.meta.best[kind]
  const finish = (r: Result) => {
    // 翻牌只有六對都湊滿才記成績，次數越少越好
    const record = kind === 'match' ? r.text!.startsWith('6 對') && (!best || r.n < best) : r.n > best
    if (record) store.setMeta({ best: { ...store.meta.best, [kind]: r.n } })
    setRes({ ...r, record }); setPhase('over')
  }
  const before = useRef(0)
  const start = () => { before.current = familiar(store.cards, store.logs, Date.now()).total; unlock(); setRound(round + 1); setPhase('play') }
  const bestText = best ? `個人最佳：${kind === 'match' ? `翻 ${best} 次` : `${best} 個`}` : ''
  if (phase === 'play') {
    const p = { key: round, fresh, finish, short: !!end }
    return <div class="game">{kind === 'match' ? <Match {...p} kind={pick} /> : kind === 'fast' ? <Fast {...p} /> : <Fall {...p} typing={typing} />}</div>
  }
  return (
    <div class="game">
      <div class="face">
        {phase === 'ready' ? (
          <>
            <h1>{info.name}</h1>
            <p>{info.text}</p>
            {!enough ? <p>先學會 {NEED} 個字，就能玩。</p> : kind === 'match' && can.length > 1 && (
              <div class="segment" role="group" aria-label="配什麼"><button aria-pressed={pick === 'kana'} onClick={() => setPick('kana')}>平假名配片假名</button><button aria-pressed={pick === 'origin'} onClick={() => setPick('origin')}>假名配漢字</button></div>
            )}
            {enough && kind === 'fall' && <div class="segment" role="group" aria-label="作答方式"><button aria-pressed={!typing} onClick={() => setTyping(false)}>點選</button><button aria-pressed={typing} onClick={() => setTyping(true)}>打字</button></div>}
            {bestText && <p class="soft">{bestText}</p>}
          </>
        ) : (
          <>
            <h1>{kind === 'match' ? '全部配對了' : res.won ? '全部接住了' : kind === 'fast' ? '時間到' : '這一輪結束了'}</h1>
            <p class="result-n">{res.text ?? <>讀對 <b>{res.n}</b> 個</>}</p>
            <p class={res.record ? 'good' : 'soft'}>{res.record ? '新的個人最佳' : bestText}</p>
            {!end && <Growth from={before.current} />}
            {res.miss.length > 0 && <div><p>再聽一次這幾個：</p><p>{res.miss.slice(0, 8).map((k) => <button key={k.id} class="chip sound" onClick={() => say(k)} aria-label={`${k.kana} ${k.romaji}，播放`}><span lang="ja">{k.kana}</span><small>{k.romaji}</small></button>)}</p></div>}
          </>
        )}
      </div>
      <div class="actions">
        {phase === 'ready' ? <>{enough && <button class="main" onClick={start}>開始</button>}{end && <button onClick={end}>今天不玩，直接完成</button>}</>
          : <>{end ? <><button class="main" onClick={end}>完成</button><button onClick={start}>再玩一次</button></> : <><button class="main" onClick={start}>再玩一次</button><a class="button" href="#/drill">回練習</a></>}</>}
      </div>
    </div>
  )
}
export function GamePage({ kind }: { kind?: string }) {
  const g = GAMES.find((x) => x.id === kind)
  if (!g) return <main><p>找不到這個遊戲。<a href="#/drill">回練習</a></p></main>
  return (
    <main class="practice">
      <header><a class="button icon-only" href="#/drill" aria-label="離開遊戲"><Icon name="close" /></a><span class="soft">{g.name}</span></header>
      <Game kind={g.id} />
    </main>
  )
}
