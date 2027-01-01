import { useState } from 'preact/hooks'
import { KANA, LESSONS, type Lesson } from '../lib/content'
import { groups, type DrillKind } from '../lib/drill'
import { GAMES, NEED, playable } from '../lib/games'
import { unlock } from '../lib/sound'
import { useStore } from './app'

function Pairs({ kind, title, text, need }: { kind: DrillKind; title: string; text: string; need: string }) {
  const store = useStore(), list = groups(kind, store.cards, store.logs)
  return (
    <section class="drill">
      <h2>{title}</h2>
      <p class="soft">{text}</p>
      {list.length ? (
        <>
          <ul class="groups">{list.slice(0, 8).map((g) => <li key={g.kana.map((k) => k.id).join()}><span lang="ja">{g.kana.map((k) => k.kana).join('・')}</span>{g.missed > 0 && <small>混淆過 {g.missed} 次</small>}</li>)}{list.length > 8 && <li class="more">還有 {list.length - 8} 組</li>}</ul>
          <a class="button main" href={`#/practice/${kind}`} onClick={unlock}>開始，14 題</a>
        </>
      ) : <p>{need}</p>}
    </section>
  )
}

export function Drill() {
  const store = useStore(), read = KANA.filter((k) => k.kind === 'seion' && store.cards.has(`${k.id}:read`)), wrote = read.filter((k) => store.cards.has(`${k.id}:write`))
  const left = KANA.filter((k) => !store.cards.has(`${k.id}:read`))
  return (
    <div class="drills">
      <h1>練習</h1>
      <p class="soft">想多練時再來，不做也不影響今日任務。答錯的字會早一點複習。</p>
      <section class="drill">
        <h2>小遊戲</h2>
        <p class="soft">較弱的字會多出，結果也算進學習進度。</p>
        {playable(store.cards).length >= NEED ? <ul class="games">{GAMES.map((g) => { const b = store.meta.best[g.id]; return <li key={g.id}><a href={`#/game/${g.id}`} onClick={unlock}><b>{g.name}</b><span>{g.text}</span>{b > 0 && <small>個人最佳：{g.id === 'match' ? `翻 ${b} 次` : `${b} 個`}</small>}</a></li> })}</ul> : <p>先從今日任務學會 {NEED} 個字，就能玩。</p>}
      </section>
      <Pairs kind="looks" title="易混字" text="長得像的字放在一起選。你常選錯的組合會多出。" need="學過「あ」和「お」之後就能練。" />
      <Pairs kind="sounds" title="易混音" text="只聽聲音分辨：な行和ら行、清音和濁音、有沒有停頓或拉長。" need="學到な行和ら行，或濁音之後就能練。" />
      <section class="drill">
        <h2>寫字</h2>
        <p class="soft">先描一次，再不看範本寫。會檢查筆數、筆順和方向，寫得不漂亮沒關係。</p>
        {read.length ? <><p>學過的 {read.length} 個字裡，寫過 {wrote.length} 個。</p><a class="button main" href="#/practice/write" onClick={unlock}>寫最不熟的 {Math.min(6, read.length)} 個</a></> : <p>先從今日任務學幾個字。</p>}
      </section>
      <section class="drill">
        <h2>跳級測試</h2>
        <p class="soft">已經會的字，測過就不用從頭學。</p>
        {left.length ? <a class="button main" href="#/skip">選要測的行</a> : <p>平假名和片假名都學過了。</p>}
      </section>
    </div>
  )
}

export function Skip() {
  const { cards } = useStore(), [on, setOn] = useState<number[]>([])
  const open = LESSONS.map((l): Lesson => ({ ...l, kana: l.kana.filter((k) => !cards.has(`${k.id}:read`)) })).filter((l) => l.kana.length)
  const n = open.filter((l) => on.includes(l.n)).reduce((s, l) => s + l.kana.length * (l.kana[0].pair ? 4 : 2), 0)
  return (
    <div class="drills">
      <h1>跳級測試</h1>
      <p>選你覺得已經會的行。每個字看一次、聽一次，兩次都對就算學過，之後直接進入複習。沒過的字照常從今日任務學。</p>
      {open.length ? (
        <>
          {[false, true].map((kt) => open.some((l) => l.kt === kt) && <section key={String(kt)}><h2>{kt ? '片假名' : '平假名'}</h2><ul class="rows">{open.filter((l) => l.kt === kt).map((l) => (
            <li key={l.n}><label><input type="checkbox" checked={on.includes(l.n)} onChange={() => setOn(on.includes(l.n) ? on.filter((x) => x !== l.n) : [...on, l.n])} />
              <b>{l.name}</b><span lang="ja">{l.kana.map((k) => k.kana).join('　')}</span></label></li>
          ))}</ul></section>)}
          <div class="stick">{n ? <a class="button big" href={`#/practice/skip/${[...on].sort((a, b) => a - b).join('-')}`} onClick={unlock}>開始測試，{n} 題</a> : <button class="big" disabled>先選一行</button>}</div>
        </>
      ) : <p>平假名和片假名都學過了。<a href="#/">回首頁</a></p>}
    </div>
  )
}
