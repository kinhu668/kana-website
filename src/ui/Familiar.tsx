import { useMemo } from 'preact/hooks'
import { familiar, percent } from '../lib/familiar'
import { useStore } from './app'

export function useFamiliar() {
  const { cards, logs } = useStore()
  return familiar(cards, logs, Date.now())
}
const Meter = ({ name, n }: { name: string; n: number }) => (
  <div class="bar" role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(n)}><i style={{ width: `${n}%` }} /></div>
)
export function FamiliarPanel() {
  const f = useFamiliar()
  return (
    <section class="familiar">
      <h2>五十音熟悉度</h2>
      <p class="score">{percent(f.total)}</p>
      <Meter name="五十音熟悉度" n={f.total} />
      <dl>{([['平假名', f.hiragana], ['片假名', f.katakana]] as const).map(([t, n]) => <div key={t}><dt>{t}</dt><dd>{percent(n)}</dd><Meter name={`${t}熟悉度`} n={n} /></div>)}</dl>
      <details>
        <summary>怎麼算的</summary>
        <p>每個假名各有一個分數，再合起來：一半看記得多牢，三成看最近的答對率，兩成看答對過多少次。</p>
        <p>複習、測驗、專練、寫字和小遊戲都算；單詞不算。清音最重要，濁音和拗音的份量較輕。</p>
        <p>每天照常複習，就幾乎不會因為時間降低；很久沒練才會慢慢降，練回來就會升。</p>
      </details>
    </section>
  )
}
/** 練完之後：升了就寫從多少到多少，沒升只寫現在的數字。 */
export function Growth({ from }: { from: number }) {
  const { cards, logs } = useStore(), to = useMemo(() => familiar(cards, logs, Date.now()).total, [logs.length])
  const a = percent(from), b = percent(to)
  return <p class="growth">五十音熟悉度 {to > from && a !== b ? <>{a} → <b class="good">{b}</b></> : <b>{b}</b>}</p>
}
