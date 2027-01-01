import { KANA } from '../lib/content'
import { level, LEVELS, showRomaji } from '../lib/srs'
import { useStore } from './app'
import { LevelMark } from './icons'

export function Grid() {
  const { cards } = useStore()
  return (
    <>
      <div class="kana-grid">
        {KANA.map((k) => {
          const read = cards.get(`${k.id}:read`), l = level(read, cards.get(`${k.id}:listen`))
          return (
            <a key={k.id} class={`tile l${l}`} href={`#/kana/${encodeURIComponent(k.kana)}`} aria-label={`${k.kana}，${LEVELS[l]}`}>
              <span class="k" lang="ja">{k.kana}</span>
              <span class="r">{showRomaji(read) ? k.romaji : ''}</span>
              <LevelMark level={l} />
            </a>
          )
        })}
      </div>
      <ul class="levels">{LEVELS.map((t, i) => <li key={t}><LevelMark level={i} />{t}</li>)}</ul>
    </>
  )
}
export const Table = () => (
  <>
    <h1>五十音總表</h1>
    <p class="soft">點一個字，看筆順、字源和發音。很熟的字不再顯示羅馬音。</p>
    <Grid />
  </>
)
