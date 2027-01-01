/** 白天和黑夜的顏色。「自動」：手機開了深色模式，或是晚上七點到早上七點，就用黑夜。 */
export type Theme = 'auto' | 'light' | 'dark'
export const isNight = (hour: number) => hour >= 19 || hour < 7
export const isDark = (t: Theme, hour: number, system: boolean) => (t === 'auto' ? system || isNight(hour) : t === 'dark')

const system = () => matchMedia('(prefers-color-scheme: dark)')
const KEY = 'kana-theme'
let now: Theme = 'auto'
const autoDark = () => isDark('auto', new Date().getHours(), system().matches)
/** 顏色真的變了，畫布才要重畫。 */
export const THEME_EVENT = 'themechange'
function paint() {
  const root = document.documentElement, want = isDark(now, new Date().getHours(), system().matches) ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', want === 'dark' ? '#15191b' : '#e9ecea')
  if (root.dataset.theme === want) return
  root.dataset.theme = want
  dispatchEvent(new Event(THEME_EVENT))
}
export function applyTheme(t: Theme) {
  now = t
  // index.html 開頭的小程式會先讀這個，打開網頁時才不會閃一下白畫面
  try { localStorage.setItem(KEY, t) } catch { /* 無痕模式：不記也沒關係 */ }
  paint()
}
/** 時間到了、從別的程式回來、手機換了深色設定，都重新看一次。 */
export function watchTheme() {
  setInterval(paint, 30000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) paint() })
  system().addEventListener('change', paint)
}
export const darkNow = () => document.documentElement.dataset.theme === 'dark'
/** 首頁的按鈕：換成另一種；如果剛好和自動的結果一樣，就回到自動。 */
export const flipped = (dark = darkNow(), auto = autoDark()): Theme => (auto === !dark ? 'auto' : dark ? 'light' : 'dark')
