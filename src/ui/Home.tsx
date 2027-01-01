import { useEffect, useState } from 'preact/hooks'
import { minutes, planToday } from '../lib/session'
import { dayOf } from '../lib/srs'
import { darkNow, flipped, THEME_EVENT } from '../lib/theme'
import { unlock } from '../lib/sound'
import { KANA, kanaById, type Script } from '../lib/content'
import { useStore } from './app'
import { FamiliarPanel } from './Familiar'
import { Icon } from './icons'
import { Grid, Legend, ScriptTabs, sections } from './Table'

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true

const show5 = (fresh: unknown[]) => (fresh.length ? 8 : 5)

function ThemeButton() {
  const store = useStore(), [dark, setDark] = useState(darkNow)
  useEffect(() => { const f = () => setDark(darkNow()); f(); addEventListener(THEME_EVENT, f); return () => removeEventListener(THEME_EVENT, f) }, [])
  return <button onClick={() => store.setMeta({ settings: { ...store.meta.settings, theme: flipped() } })}><Icon name={dark ? 'sun' : 'moon'} size={20} />{dark ? '白天' : '黑夜'}</button>
}
export function Home() {
  const store = useStore(), { cards, meta } = store, now = Date.now()
  const plan = planToday(cards, meta.settings, now), todo = plan.reviews.length + plan.fresh.length + plan.writes.length
  const done = meta.lastDone > 0 && dayOf(meta.lastDone) === dayOf(now)
  const started = cards.size > 0
  const all = KANA.every((k) => cards.has(`${k.id}:read`))
  const backupDue = started && now - Math.max(meta.lastBackup, meta.started) > 14 * 86400000
  const show = plan.fresh.length ? plan.fresh : [...plan.reviews.map((r) => kanaById.get(r.item)!), ...plan.writes].filter((k, i, a) => a.indexOf(k) === i).slice(0, show5(plan.fresh))
  const [script, setScript] = useState<Script>(() => (cards.size && KANA.every((k) => k.script === 'katakana' || cards.has(`${k.id}:read`)) ? 'katakana' : 'hiragana'))
  return (
    <>
      <section class="today">
        <header><h1>今日任務</h1><ThemeButton /></header>
        {todo > 0 ? (
          <>
            <p class={`chars ${show.some((k) => k.kana.length > 1) ? 'small' : ''}`} lang="ja">{show.map((k) => <span key={k.id}>{k.kana}</span>)}</p>
            <p class="sum">
              {plan.reviews.length > 0 && <span>複習 <b>{plan.reviews.length}</b> 題</span>}
              {plan.fresh.length > 0 && <span>新字 <b>{plan.fresh.length}</b> 個</span>}
              {plan.writes.length > 0 && <span>學寫 <b>{plan.writes.length}</b> 個</span>}
              <span>約 <b>{minutes(plan)}</b> 分鐘</span>
            </p>
            {plan.later > 0 && <p class="soft">先做這些就好，其餘 {plan.later} 題會分到之後幾天。</p>}
            <a class="button big" href="#/practice" onClick={unlock}>{done ? '再做一輪' : '開始'}</a>
          </>
        ) : (
          <>
            <p class="chars done" lang="ja"><span>いい</span></p>
            <p class="sum"><span><span lang="ja">いい</span> 就是「很好」。今天的份做完了。</span>{all && '平假名和片假名都學過了，每天回來複習就好。'}</p>
            <a class="button big quiet" href="#/practice/more" onClick={unlock}>再練一會兒</a>
          </>
        )}
      </section>
      {!installed() && isIos() && !meta.hideInstall && (
        <section class="notice">
          <h2>{started ? '加到主畫面，進度才不容易不見' : '開始之前，先加到主畫面'}</h2>
          <p>點 Safari 的「分享」按鈕，選「加入主畫面」，以後從主畫面的圖示打開。iPhone 可能會清掉久沒開的網站資料，而且主畫面版和 Safari 裡的進度是分開的。</p>
          {started && <p>已經有進度的話：先在「設定」匯出，再到主畫面版匯入。</p>}
          <button onClick={() => store.setMeta({ hideInstall: true })}>知道了</button>
        </section>
      )}
      {backupDue && <p class="notice">有兩週沒備份了。<a href="#/settings">到設定匯出一份</a>，換手機也不怕。</p>}
      <FamiliarPanel />
      <section>
        <h2>每個字的掌握度</h2>
        <ScriptTabs now={script} pick={setScript} />
        <Grid kinds={['seion']} script={script} />
        <Legend />
        <ul class="counts">{sections(script).slice(1).map((x) => {
          const list = KANA.filter((k) => k.script === script && x.kinds.includes(k.kind)), n = list.filter((k) => cards.has(`${k.id}:read`)).length
          return <li key={x.id}><a href={`#/table/${script}`}>{x.name}<span>學過 {n} / {list.length}</span></a></li>
        })}</ul>
      </section>
    </>
  )
}
