import { HISTORIC, KANA, originOf, type Kana, type Kind, type Script } from '../lib/content'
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
export const Grid = ({ kinds, script, list = KANA.filter((k) => k.script === script && kinds.includes(k.kind)) }: { kinds: Kind[]; script: Script; list?: Kana[] }) => (
  <div class={`kana-grid ${kinds[0]}`}>{list.map((k) => <Tile key={k.id} k={k} />)}</div>
)
const NAMES: [Script, string][] = [['hiragana', '平假名'], ['katakana', '片假名']]
export const ScriptTabs = ({ now, pick }: { now: Script; pick: (s: Script) => void }) => (
  <div class="segment scripts" role="group" aria-label="平假名或片假名">{NAMES.map(([s, t]) => <button key={s} aria-pressed={now === s} onClick={() => pick(s)}>{t}</button>)}</div>
)
export const sections = (script: Script): { id: string; name: string; kinds: Kind[]; text: string }[] => {
  const kt = script === 'katakana'
  return [
    { id: 'seion', name: '清音', kinds: ['seion'], text: `${kt ? '片假名多半取漢字的一部分。' : ''}假名下面的小字，是它的漢字原型和羅馬音。` },
    { id: 'dakuon', name: '濁音和半濁音', kinds: ['dakuon', 'handakuon'], text: '加兩點是濁音，加小圈是半濁音。字形和漢字原型都跟清音一樣。' },
    { id: 'sokuon', name: '促音', kinds: ['sokuon'], text: `小「${kt ? 'ッ' : 'っ'}」不發音，停一拍。用一對詞來分辨。` },
    { id: 'long', name: '長音', kinds: ['long'], text: kt ? '片假名用「ー」把前面的母音拉長一拍。' : '同一個母音拉長一拍，意思就不同。' },
    { id: 'yoon', name: '拗音', kinds: ['yoon'], text: `大字加小的「${kt ? 'ャ、ュ、ョ' : 'ゃ、ゅ、ょ'}」，合成一個音。` },
  ]
}
export const Table = ({ script }: { script: Script }) => (
  <>
    <h1>五十音總表</h1>
    <ScriptTabs now={script} pick={(s) => { location.hash = `#/table/${s}` }} />
    <p class="soft">點一個字，看筆順、字源和發音。很熟的字不再顯示羅馬音。</p>
    <Legend />
    {sections(script).map((s) => <section key={s.id}><h2>{s.name}</h2><p class="soft">{s.text}</p><Grid kinds={s.kinds} script={script} /></section>)}
    <section><h2>歷史假名</h2><p class="soft">現在不用了，只介紹字源，不列入練習。</p><Grid kinds={['historic']} script={script} list={HISTORIC.filter((k) => k.script === script)} /></section>
  </>
)
