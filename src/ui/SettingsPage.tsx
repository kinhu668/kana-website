import { useState } from 'preact/hooks'
import { SOURCES } from '../lib/content'
import { toFile } from '../lib/store'
import { useStore } from './app'

const date = (t: number) => new Date(t).toLocaleDateString('zh-Hant')
export function SettingsPage() {
  const store = useStore(), { settings, lastBackup } = store.meta
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const set = (p: Partial<typeof settings>) => store.setMeta({ settings: { ...settings, ...p } })
  const exportFile = async () => {
    const now = Date.now(), d = new Date(now), name = `假名進度-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`
    const file = new File([toFile(store.snapshot(), now)], name, { type: 'application/json' })
    try {
      // 手機用分享選單，可以存到「檔案」或傳給自己；電腦直接下載
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] })
      else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 10000)
      }
      store.setMeta({ lastBackup: now }); setMsg({ ok: true, t: '備份檔做好了。' })
    } catch (e) { if ((e as Error).name !== 'AbortError') setMsg({ ok: false, t: '匯出沒有成功，請再試一次。' }) }
  }
  const importFile = async (input: HTMLInputElement) => {
    const f = input.files?.[0]; if (!f) return
    try { await store.importFile(await f.text()); setMsg({ ok: true, t: '匯入完成。同一個字有兩份進度時，保留較新的。' }) }
    catch (e) { setMsg({ ok: false, t: (e as Error).message }) }
    input.value = ''
  }
  const Pick = ({ name, value, list, on }: { name: string; value: unknown; list: [any, string][]; on: (v: any) => void }) => (
    <div class="segment" role="group" aria-label={name}>{list.map(([v, t]) => <button key={t} aria-pressed={value === v} onClick={() => on(v)}>{t}</button>)}</div>
  )
  return (
    <div class="settings">
      <h1>設定</h1>
      <section>
        <h2>畫面顏色</h2>
        <Pick name="畫面顏色" value={settings.theme} list={[['auto', '自動'], ['light', '白天'], ['dark', '黑夜']]} on={(v) => set({ theme: v })} />
        <p class="soft">自動：晚上 7 點到早上 7 點用黑夜；手機開了深色模式時也用黑夜。</p>
        <h2>每天學幾個新字</h2>
        <Pick name="每天新字" value={settings.newPerDay} list={[[3, '3 個'], [5, '5 個'], [8, '8 個']]} on={(v) => set({ newPerDay: v })} />
        <h2>看字認音怎麼答</h2>
        <Pick name="答題方式" value={settings.answer} list={[['choice', '翻卡和選擇'], ['type', '輸入羅馬音']]} on={(v) => set({ answer: v })} />
        <h2>今日任務裡練寫字</h2>
        <Pick name="練寫字" value={settings.write} list={[[true, '要，每天最多 3 個'], [false, '不要']]} on={(v) => set({ write: v })} />
      </section>
      <section>
        <h2>備份進度</h2>
        <p>進度只存在這部裝置的瀏覽器裡。iPhone 可能會清掉久沒打開的網站資料，請把網站加到主畫面，並偶爾匯出一份備份。</p>
        <p class="soft">{lastBackup ? `上次匯出：${date(lastBackup)}` : '還沒有匯出過。'}</p>
        <div class="row">
          <button class="main" onClick={exportFile}>匯出備份</button>
          <label class="button file">匯入備份<input id="import" type="file" accept=".json,application/json" onChange={(e) => importFile(e.currentTarget)} /></label>
        </div>
        <p role="status" class={msg ? (msg.ok ? 'good' : 'bad') : ''}>{msg?.t}</p>
      </section>
      <section>
        <h2>加到主畫面</h2>
        <p><b>iPhone：</b>用 Safari 打開，點「分享」，選「加入主畫面」。</p>
        <p><b>Android：</b>用 Chrome 打開，點右上角選單，選「加到主畫面」或「安裝應用程式」。</p>
        <p class="soft">目前仍需要連網才能打開。</p>
      </section>
      <section class="about">
        <h2>關於</h2>
        <ul>
          <li>筆畫與筆順：<a href={SOURCES.strokes.url}>KanjiVG</a>，{SOURCES.strokes.copyright}，<a href={SOURCES.strokes.licenseUrl}>{SOURCES.strokes.license}</a>。本站加上毛筆粗細與變形，衍生的筆畫資料以相同授權提供。</li>
          <li>真跡圖片：<a href="https://doi.org/10.20676/00000340" lang="ja">『日本古典籍くずし字データセット』（国文学研究資料館ほか所蔵／人文学オープンデータ共同利用センター加工）</a>，<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>，已裁切。</li>
          <li>字源：<a href="https://kotobank.jp/" lang="ja">コトバンク</a>所收辭典，逐字連結在各字頁面。</li>
          <li>中文與日語音讀：<a href={SOURCES.kana.readingUrl}>Unicode Unihan</a>。</li>
          <li>例詞核對：<a href={SOURCES.words.url}>JMdict</a>（EDRDG，CC BY-SA 4.0），中文為本站翻譯。</li>
          <li>發音：Microsoft Azure 語音合成（七海），不是真人錄音。</li>
          <li>複習排程：<a href="https://github.com/open-spaced-repetition/ts-fsrs">ts-fsrs</a>（MIT）。字體：<a href="https://fonts.google.com/specimen/Klee+One">Klee One</a>（OFL）。</li>
        </ul>
      </section>
    </div>
  )
}
