import evolution from '../data/evolution.json'
import kanaData from '../data/kana.json'
import strokeData from '../data/strokes.json'
import wordData from '../data/words.json'
import type { Entry } from './evolution'

export interface Kana {
  id: string; kana: string; romaji: string; script: string; kind: string; row: string; col: number; lesson: number
  origin: string; jyutping: string; pinyin: string; kaiping: string | null; on: string
  readingNote: string; mnemonic: string; similar: { kana: string; tip: string }[]
}
export interface Word { id: string; kana: string; written: string; zh: string; level: string | null }

export const KANA = kanaData.kana as Kana[]
export const WORDS = wordData.words as Word[]
export const SOURCES = { kana: kanaData, words: wordData, strokes: strokeData }
export const glyphs = strokeData.glyphs as Record<string, string[]>
export const kanaById = new Map(KANA.map((k) => [k.id, k]))
export const kanaByChar = new Map(KANA.map((k) => [k.kana, k]))
export const evolutionOf = (kana: string) => (evolution as Entry[]).find((e) => e.kana === kana)

/** 只用到這些假名的詞。 */
export const wordsUsing = (known: Set<string>) => WORDS.filter((w) => [...w.kana].every((c) => known.has(c)))

/** 某個假名的例詞：只用到這一課為止學過的字，最多三個，優先選新課的字。 */
export function wordsFor(k: Kana): Word[] {
  const known = new Set(KANA.filter((x) => x.lesson <= k.lesson).map((x) => x.kana))
  return wordsUsing(known).filter((w) => w.kana.includes(k.kana)).slice(0, 3)
}
