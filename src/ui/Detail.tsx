import { familiarOf, percent } from '../lib/familiar'
import { audioOf, evolutionOf, glyphs, HISTORIC, KANA, kanaByChar, kanaById, partner, wordsFor, wordsLater, type Kana } from '../lib/content'
import { play, unlock } from '../lib/sound'
import { LEVELS, levelOf } from '../lib/srs'
import { useStore } from './app'
import { Icon, LevelMark } from './icons'
import { Evolution, StrokeOrder } from './InkPlayer'

const href = (k: string) => `#/kana/${encodeURIComponent(k)}`
const J = ({ c }: { c: string }) => <a href={href(c)} lang="ja">{c}</a>

/** 濁音和拗音：由哪幾個學過的字組成。 */
function Parts({ k }: { k: Kana }) {
  const base = kanaById.get(k.base!)!, small = k.small && kanaById.get(k.small)!
  return (
    <section>
      <h2>怎麼組成</h2>
      <p class="parts"><J c={base.kana} /><i>＋</i>{small ? <span lang="ja">{k.kana[1]}</span> : <span>{k.kind === 'handakuon' ? '小圈' : '兩點'}</span>}<i>＝</i><b lang="ja">{k.kana}</b></p>
      <p>{small ? <>小的「<span lang="ja">{k.kana[1]}</span>」就是 <J c={small.kana} /> 縮小，寫在右下角。</> : <>漢字原型也是「<span lang="ja">{base.origin}</span>」，演變過程看 <J c={base.kana} /> 的頁面。</>}</p>
    </section>
  )
}
function Compare({ k }: { k: Kana }) {
  return (
    <section>
      <h2>聽聽看差別</h2>
      <div class="compare">
        {[{ ...k, a: `k-${k.id}` }, { ...k.pair!, a: `k-${k.id}-x` }].map((x) => (
          <button key={x.kana} class="sound" onClick={() => play(x.a, x.kana)}><Icon name="sound" /><span><b lang="ja">{x.kana}</b> {x.romaji}<br /><small>{x.written !== x.kana && <span lang="ja">{x.written}</span>} {x.zh}</small></span></button>
        ))}
      </div>
    </section>
  )
}

export function Detail({ char }: { char: string }) {
  const { cards, logs } = useStore(), k = kanaByChar.get(char)
  if (!k) return <p>找不到這個字。<a href="#/table">回總表</a></p>
  const list = (k.kind === 'historic' ? HISTORIC : KANA).filter((x) => x.script === k.script), twin = partner(k), i = list.indexOf(k), prev = list[i - 1], next = list[i + 1], evo = evolutionOf(k.kana), now = wordsFor(k), words = now.length ? now : wordsLater(k)
  const skills = [['read', '認讀'], ['listen', '聽辨'], ...(k.kind === 'seion' ? [['write', '寫字']] : [])]
  return (
    <article class="detail">
      <header>
        <a class="button icon-only" href={`#/table/${k.script}`} aria-label="回總表"><Icon name="back" /></a>
        <h1 class={k.pair ? 'word' : ''}><span lang="ja">{k.kana}</span> <small>{k.romaji}</small></h1>
        <button class="sound" onClick={() => play(audioOf(k), k.kana)}><Icon name="sound" />發音</button>
      </header>
      {k.kind !== 'historic' && <ul class="skills">{skills.map(([s, t]) => { const l = levelOf(cards.get(`${k.id}:${s}`)); return <li key={s}><LevelMark level={l} />{t}：{LEVELS[l]}</li> })}{!k.pair && <li>熟悉度 <b>{percent(familiarOf(k, cards, logs, Date.now()))}</b></li>}</ul>}
      {twin && <p class="usage">{k.script === 'katakana' ? '平' : '片'}假名是 <a href={href(twin.kana)} lang="ja" class="twin">{twin.kana}</a>，讀音一樣。</p>}
      {k.usage && <p class="usage">{k.usage}</p>}
      {k.pair ? <Compare k={k} /> : k.kind === 'yoon' ? <p class="still" lang="ja">{k.kana}</p> : <StrokeOrder k={k} />}
      {glyphs[k.kana] && k.kind !== 'historic' && <a class="button practise" href={`#/practice/write/${encodeURIComponent(k.kana)}`} onClick={unlock}><Icon name="drill" />自己寫寫看</a>}
      <section class="memo"><h2>{k.kind === 'seion' || k.kind === 'historic' ? '記憶法' : '規則'}</h2><p>{k.mnemonic}</p></section>
      {k.base && <Parts k={k} />}
      {words.length > 0 && (
        <section>
          <h2>例詞</h2>
          {!now.length && <p class="soft">裡面有些字之後才會學到，先聽聽看。</p>}
          <ul class="wordlist">
            {words.map((w) => (
              <li key={w.id}><button onClick={() => play(`w-${w.id}`, w.written)} aria-label={`播放 ${w.kana}`}>
                <Icon name="sound" /><span class="k" lang="ja">{w.kana}</span><span class="w">{w.written !== w.kana && <span lang="ja">{w.written}</span>} {w.zh}</span>
              </button></li>
            ))}
          </ul>
        </section>
      )}
      {evo && (
        <>
          <div class="evo-title"><h2>字源：<span lang="ja">{evo.kanji}</span> → <span lang="ja">{evo.kana}</span>{evo.disputed && <span class="dispute">有不同說法</span>}</h2><p>{evo.summary}</p>{k.originNote && !evo.disputed && <p class="soft">{k.originNote}</p>}</div>
          <Evolution entry={evo} />
        </>
      )}
      {!evo && k.originNote && <section><h2>字源<span class="dispute">有不同說法</span></h2><p>{k.originNote}</p><p class="soft src">依據：<a href="https://kotobank.jp/word/%E3%82%93-666120" target="_blank" rel="noreferrer" lang="ja">日本大百科全書（コトバンク）</a></p></section>}
      {k.origin && (
        <section>
          <h2>讀音對照</h2>
          <dl class="reading">
            <div><dt>粵語</dt><dd>{k.jyutping}</dd></div>
            <div><dt>國語</dt><dd>{k.pinyin}</dd></div>
            <div><dt>日語音讀</dt><dd lang="ja">{k.on}</dd></div>
            {k.kaiping && <div><dt>開平話</dt><dd>{k.kaiping}</dd></div>}
          </dl>
          <p>{k.readingNote || '這個字的中文讀音對記憶幫助不大，不用硬湊。'}</p>
        </section>
      )}
      {k.similar.length > 0 && (
        <section>
          <h2>容易混淆</h2>
          <ul class="similar">{k.similar.map((s) => (
            <li key={s.kana}><span class="pair" lang="ja">{k.kana} {kanaByChar.has(s.kana) ? <a href={href(s.kana)}>{s.kana}</a> : s.kana}</span><span lang="ja-Hant" class="tip">{s.tip}</span></li>
          ))}</ul>
        </section>
      )}
      {evo?.references && (
        <section>
          <h2>真跡參考</h2>
          <div class="refs">
            {evo.references.items.map((r) => <a key={r.src} href={r.url} target="_blank" rel="noreferrer"><img src={r.src} alt={`古籍中的「${evo.kanji}」字`} loading="lazy" /></a>)}
            <p>古籍《<span lang="ja">{evo.references.items[0].book}</span>》裡的「{evo.kanji}」。這本書比平假名形成的時代晚了幾百年，只用來看連筆的樣子，不是演變過程的證據。</p>
          </div>
        </section>
      )}
      {evo && <p class="soft src">字源依據：{evo.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer" lang="ja">{s.name}</a>)}。其他出處見<a href="#/settings">設定裡的「關於」</a>。</p>}
      <nav class="pager" aria-label="上一個和下一個">
        {prev ? <a class="button" href={href(prev.kana)}><Icon name="back" /><span lang="ja">{prev.kana}</span></a> : <span />}
        {next ? <a class="button" href={href(next.kana)}><span lang="ja">{next.kana}</span><Icon name="next" /></a> : <span />}
      </nav>
    </article>
  )
}
