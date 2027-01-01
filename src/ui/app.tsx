import { createContext } from 'preact'
import { useContext, useEffect, useLayoutEffect, useReducer, useState } from 'preact/hooks'
import type { Store } from '../lib/store'
import { applyTheme } from '../lib/theme'
import { Detail } from './Detail'
import { Drill, Skip } from './Drill'
import { GamePage } from './Game'
import { Home } from './Home'
import { Icon } from './icons'
import { Practice } from './Practice'
import { SettingsPage } from './SettingsPage'
import { Table } from './Table'

export const StoreContext = createContext<Store>(null as unknown as Store)
export function useStore() {
  const s = useContext(StoreContext), [, tick] = useReducer((n: number) => n + 1, 0)
  useEffect(() => s.subscribe(() => tick(0)), [s])
  return s
}
const path = () => decodeURIComponent(location.hash.replace(/^#\/?/, ''))
const TABS = [{ to: '', icon: 'today', t: '今日' }, { to: 'drill', icon: 'drill', t: '練習' }, { to: 'table', icon: 'table', t: '總表' }, { to: 'settings', icon: 'gear', t: '設定' }]

export function App() {
  const [route, setRoute] = useState(path)
  const store = useStore(), theme = store.meta.settings.theme
  useLayoutEffect(() => applyTheme(theme), [theme])
  useEffect(() => {
    const f = () => { setRoute(path()); scrollTo(0, 0) }
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f)
  }, [])
  // 從主畫面回來時可能已經過了一天，重新計算今日任務
  const [, wake] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const f = () => { if (!document.hidden) wake(0) }
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f)
  }, [])
  const [page, arg, more] = route.split('/')
  if (page === 'practice') return <Practice key={route} kind={arg ?? 'today'} arg={more} />
  if (page === 'game') return <GamePage key={route} kind={arg} />
  const tab = page === 'kana' ? 'table' : page === 'skip' ? 'drill' : page
  return (
    <>
      <main>
        {store.failed && <p class="notice" role="alert">這個瀏覽器現在不能保存進度（可能是無痕模式或空間不足）。請換成一般視窗再練習。</p>}
        {page === 'table' ? <Table script={arg === 'katakana' ? 'katakana' : 'hiragana'} /> : page === 'kana' ? <Detail key={arg} char={arg} /> : page === 'settings' ? <SettingsPage /> : page === 'drill' ? <Drill /> : page === 'skip' ? <Skip /> : <Home />}
      </main>
      <nav class="tabs" aria-label="主選單">
        {TABS.map((t) => <a key={t.to} href={`#/${t.to}`} aria-current={tab === t.to ? 'page' : undefined}><Icon name={t.icon} />{t.t}</a>)}
      </nav>
    </>
  )
}
