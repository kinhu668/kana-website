import { evolutionOf, KANA, kanaByChar, wordsFor } from '../lib/content'
import { play } from '../lib/sound'
import { Icon } from './icons'
import { Evolution, StrokeOrder } from './InkPlayer'

const href = (k: string) => `#/kana/${encodeURIComponent(k)}`
export function Detail({ char }: { char: string }) {
  const k = kanaByChar.get(char)
  if (!k) return <p>找不到這個字。<a href="#/table">回總表</a></p>
  const i = KANA.indexOf(k), prev = KANA[i - 1], next = KANA[i + 1], evo = evolutionOf(k.kana)!
  return (
    <article class="detail">
      <header>
        <a class="button icon-only" href="#/table" aria-label="回總表"><Icon name="back" /></a>
        <h1><span lang="ja">{k.kana}</span> <small>{k.romaji}</small></h1>
        <button class="sound" onClick={() => play(`k-${k.id}`, k.kana)}><Icon name="sound" />發音</button>
      </header>
      <StrokeOrder entry={evo} />
      <section class="memo"><h2>記憶法</h2><p>{k.mnemonic}</p></section>
      <section>
        <h2>例詞</h2>
        <ul class="wordlist">
          {wordsFor(k).map((w) => (
            <li key={w.id}><button onClick={() => play(`w-${w.id}`, w.written)} aria-label={`播放 ${w.kana}`}>
              <Icon name="sound" /><span class="k" lang="ja">{w.kana}</span><span class="w">{w.written !== w.kana && <span lang="ja">{w.written}</span>} {w.zh}</span>
            </button></li>
          ))}
        </ul>
      </section>
      <div class="evo-title"><h2>字源：<span lang="ja">{evo.kanji}</span> → <span lang="ja">{evo.kana}</span></h2><p>{evo.summary}</p></div>
      <Evolution entry={evo} />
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
      {k.similar.length > 0 && (
        <section>
          <h2>容易混淆</h2>
          <ul class="similar">{k.similar.map((s) => (
            <li key={s.kana}><span class="pair" lang="ja">{k.kana} {kanaByChar.has(s.kana) ? <a href={href(s.kana)}>{s.kana}</a> : s.kana}</span><span lang="ja-Hant" class="tip">{s.tip}</span></li>
          ))}</ul>
        </section>
      )}
      {evo.references && (
        <section>
          <h2>真跡參考</h2>
          <div class="refs">
            {evo.references.items.map((r) => <a key={r.src} href={r.url} target="_blank" rel="noreferrer"><img src={r.src} alt={`古籍中的「${evo.kanji}」字`} /></a>)}
            <p>古籍《<span lang="ja">{evo.references.items[0].book}</span>》裡的「{evo.kanji}」。這本書比平假名形成的時代晚了幾百年，只用來看連筆的樣子，不是演變過程的證據。</p>
          </div>
        </section>
      )}
      <p class="soft src">字源依據：{evo.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer" lang="ja">{s.name}</a>)}。其他出處見<a href="#/settings">設定裡的「關於」</a>。</p>
      <nav class="pager" aria-label="上一個和下一個">
        {prev ? <a class="button" href={href(prev.kana)}><Icon name="back" /><span lang="ja">{prev.kana}</span></a> : <span />}
        {next ? <a class="button" href={href(next.kana)}><span lang="ja">{next.kana}</span><Icon name="next" /></a> : <span />}
      </nav>
    </article>
  )
}
