/** 發音：先用預先做好的音檔，失敗才用裝置的日語語音。
 *  iPhone 只允許「點過之後」出聲，所以全站共用同一個播放器，並在第一次點「開始」時解鎖。 */
const el = typeof Audio === 'undefined' ? null : new Audio()
if (el) el.preload = 'auto'
let token = 0
let unlocked = false
const SILENT = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA=='

export function unlock() {
  if (unlocked || !el) return
  unlocked = true
  el.src = SILENT
  el.play().catch(() => { unlocked = false })
}
export const audioUrl = (name: string) => `audio/${name}.mp3`
/** 先把這次要用的音檔抓好，練習中途斷網也不受影響。 */
export const preload = (names: string[]) => { for (const n of new Set(names)) fetch(audioUrl(n)).catch(() => {}) }

/** 播放；回傳 false 表示被瀏覽器擋住，要請使用者自己點。 */
export async function play(name: string, text: string): Promise<boolean> {
  const mine = ++token
  if (!el) return speak(text)
  try {
    el.src = audioUrl(name)
    await el.play()
    unlocked = true
    return true
  } catch (e) {
    if (mine !== token) return true // 已經改播別的音
    if ((e as Error).name === 'NotAllowedError') return false
    return speak(text)
  }
}
function speak(text: string): boolean {
  if (!('speechSynthesis' in globalThis)) return false
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'ja-JP'; u.rate = 0.85
  const v = speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-').startsWith('ja'))
  if (v) u.voice = v
  speechSynthesis.cancel(); speechSynthesis.speak(u)
  return true
}
