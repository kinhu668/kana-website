import { HISTORIC, KANA, originOf, type Kana, type Kind } from '../lib/content'
import { level, LEVELS, showRomaji } from '../lib/srs'
import { useStore } from './app'
import { LevelMark } from './icons'

function Tile({ k }: { k: Kana }) {
  const { cards } = useStore(), read = cards.get(`${k.id}:read`), l = level(read, cards.get(`${k.id}:listen`)), origin = originOf(k), old = k.kind === 'historic'
  return (
    <a class={`tile l${l} ${k.pair ? 'wide' : ''}`} style={k.pair || k.kind === 'yoon' ? undefined : { gridColumn: k.col + 1 }} href={`#/kana/${encodeURIComponent(k.kana)}`}
      aria-label={`${k.kana}，${origin ? `來自漢字「${origin}」，` : ''}${old ? '歷史假名' : LEVELS[l]}`}>
      <span class="k" lang="ja">{k.kana}</span>
      <span class="r">{origin && <span class="o" lang="ja">{origin}</span>}{showRomaji(read) && k.romaji}</span>
      {!old && <LevelMark level={l} />}
    </a>
  )
}
export const Legend = () => <ul class="levels">{LEVELS.map((t, i) => <li key={t}><LevelMark level={i} />{t}</li>)}</ul>
export const Grid = ({ kinds, list = KANA.filter((k) => kinds.includes(k.kind)) }: { kinds: Kind[]; list?: Kana[] }) => (
  <div class={`kana-grid ${kinds[0]}`}>{list.map((k) => <Tile key={k.id} k={k} />)}</div>
)
export const SECTIONS: { id: string; name: string; kinds: Kind[]; text: string }[] = [
  { id: 'seion', name: '清音', kinds: ['seion'], text: '假名下面的小字，是它的漢字原型和羅馬音。' },
  { id: 'dakuon', name: '濁音和半濁音', kinds: ['dakuon', 'handakuon'], text: '加兩點是濁音，加小圈是半濁音。字形和漢字原型都跟清音一樣。' },
  { id: 'sokuon', name: '促音', kinds: ['sokuon'], text: '小「っ」不發音，停一拍。用一對詞來分辨。' },
  { id: 'long', name: '長音', kinds: ['long'], text: '同一個母音拉長一拍，意思就不同。' },
  { id: 'yoon', name: '拗音', kinds: ['yoon'], text: '大字加小的「ゃ、ゅ、ょ」，合成一個音。' },
]
export const Table = () => (
  <>
    <h1>五十音總表</h1>
    <p class="soft">點一個字，看筆順、字源和發音。很熟的字不再顯示羅馬音。</p>
    <Legend />
    {SECTIONS.map((s) => <section key={s.id}><h2>{s.name}</h2><p class="soft">{s.text}</p><Grid kinds={s.kinds} /></section>)}
    <section><h2>歷史假名</h2><p class="soft">現在不用了，只介紹字源，不列入練習。</p><Grid kinds={['historic']} list={HISTORIC} /></section>
  </>
)
