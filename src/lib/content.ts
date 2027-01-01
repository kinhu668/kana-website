import evolution from '../data/evolution.json'
import kanaData from '../data/kana.json'
import strokeData from '../data/strokes.json'
import wordData from '../data/words.json'
import type { Brush, Entry } from './evolution'
import { tokens } from './romaji'

export type Kind = 'seion' | 'dakuon' | 'handakuon' | 'yoon' | 'sokuon' | 'long' | 'historic'
export interface Kana {
  id: string; kana: string; romaji: string; script: string; kind: Kind; row: string; col: number; lesson: number
  /** 字源和讀音對照只有清音有；濁音、拗音由 base（和 small）組成。 */
  origin?: string; originNote?: string; jyutping?: string; pinyin?: string; kaiping?: string | null; on?: string; readingNote?: string
  base?: string; small?: string
  /** 促音和長音用一對只差一拍的詞來教。 */
  pair?: { kana: string; romaji: string; written: string; zh: string }; written?: string; zh?: string; vowel?: string
  usage?: string; mnemonic: string; similar: { kana: string; tip: string }[]
}
export interface Word { id: string; kana: string; written: string; zh: string; level: string | null }

export const KANA = kanaData.kana as Kana[]
/** ゐ、ゑ：只在字源頁介紹，不列入練習。 */
export const HISTORIC = kanaData.historic as Kana[]
export const WORDS = wordData.words as Word[]
export const SOURCES = { kana: kanaData, words: wordData, strokes: strokeData }
export const glyphs = strokeData.glyphs as Record<string, string[]>
/** 促音、長音那一對詞裡「沒有多一拍」的那個，只當選項用。 */
export const plain = (k: Kana): Kana => ({ ...k, ...k.pair!, id: `${k.id}-x`, pair: undefined })
const PLAIN = KANA.filter((k) => k.pair).map(plain)
export const kanaById = new Map([...KANA, ...PLAIN].map((k) => [k.id, k]))
export const kanaByChar = new Map([...HISTORIC, ...PLAIN, ...KANA].map((k) => [k.kana, k]))
export const evolutionOf = (kana: string) => (evolution as Entry[]).find((e) => e.kana === kana)
export const originOf = (k: Kana) => k.origin ?? (k.base && k.kind !== 'yoon' ? kanaById.get(k.base)!.origin : undefined)
/** 讀起來一樣的字（を和お、ぢ和じ、づ和ず）不能放在同一題的選項裡。 */
export const sound = (k: Kana) => (k.kana === 'を' ? 'o' : k.romaji)

/** 筆順動畫每一筆的筆法。濁點和小圈沿用原本的字，再加上點。 */
export function brushesOf(k: Kana): Brush[] {
  const e = evolutionOf(k.base && k.kind !== 'yoon' ? kanaById.get(k.base)!.kana : k.kana)
  return glyphs[k.kana].map((_, i) => e?.tracks.find((t) => t.to.stroke === i)?.to.brush ?? (k.kind === 'handakuon' ? 'stop' : 'dot'))
}

const VOWEL: Record<string, string> = {}
for (const k of KANA) for (const c of tokens(k.kana)) if (k.kind !== 'sokuon' && k.kind !== 'long') VOWEL[c] = k.romaji.at(-1)!
// 看起來像長音，其實是動詞詞尾或兩個分開的音
const NOT_LONG = new Set(['iu', 'keiko'])
/** 詞裡有沒有長音，是哪一種。 */
export function longVowels(w: Word): string[] {
  if (NOT_LONG.has(w.id)) return []
  const t = tokens(w.kana), out: string[] = []
  t.slice(1).forEach((c, i) => {
    const v = VOWEL[t[i]]
    if (v === 'a' && c === 'あ') out.push('a')
    if (v === 'i' && c === 'い') out.push('i')
    if (v === 'u' && c === 'う') out.push('u')
    if (v === 'e' && (c === 'い' || c === 'え')) out.push('e')
    if (v === 'o' && c === 'う') out.push('ou')
    if (v === 'o' && c === 'お') out.push('oo')
  })
  return out
}
const NEEDS = new Map(WORDS.map((w) => [w, [...tokens(w.kana).map((c) => (c === 'っ' ? 'sokuon' : c)), ...longVowels(w).map((v) => `long-${v}`)]]))
/** 學過一個字，等於認得哪些寫法。 */
export const gives = (k: Kana) => (k.kind === 'sokuon' ? 'sokuon' : k.kind === 'long' ? `long-${k.vowel}` : k.kana)
export const has = (w: Word, k: Kana) => NEEDS.get(w)!.includes(gives(k))

/** 只用到這些字的詞。known 放的是 gives() 的結果。 */
export const wordsUsing = (known: Set<string>) => WORDS.filter((w) => NEEDS.get(w)!.every((c) => known.has(c)))

/** 某個字的例詞：只用到這一課為止學過的字，最多三個。 */
export function wordsFor(k: Kana): Word[] {
  const known = new Set(KANA.filter((x) => x.lesson <= k.lesson).map(gives))
  return wordsUsing(known).filter((w) => has(w, k)).slice(0, 3)
}

const ROW: Record<string, string> = { a: 'あ行', ka: 'か行', sa: 'さ行', ta: 'た行', na: 'な行', ha: 'は行', ma: 'ま行', ya: 'や行', ra: 'ら行', wa: 'わ行和 ん', g: 'が行', z: 'ざ行', d: 'だ行', b: 'ば行', p: 'ぱ行', sokuon: '促音 っ', long: '長音' }
export interface Lesson { n: number; name: string; kana: Kana[] }
export const LESSONS: Lesson[] = [...new Set(KANA.map((k) => k.lesson))].map((n) => {
  const kana = KANA.filter((k) => k.lesson === n)
  return { n, name: ROW[kana[0].row] ?? `${kanaById.get(kana[0].base!)!.kana} 的拗音`, kana }
})
