/** 假名的各種羅馬音寫法，第一個是本站顯示的寫法。 */
const T: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o', か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi si', す: 'su', せ: 'se', そ: 'so', た: 'ta', ち: 'chi ti', つ: 'tsu tu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no', は: 'ha', ひ: 'hi', ふ: 'fu hu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo', や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro', わ: 'wa', を: 'wo o', ん: 'n nn',
}
export const readings = (kana: string): string[] =>
  [...kana].reduce<string[]>((acc, c) => {
    const r = T[c]?.split(' ')
    if (!r) throw new Error(`沒有「${c}」的羅馬音`)
    return acc.flatMap((a) => r.map((x) => a + x))
  }, [''])
export const romaji = (kana: string) => readings(kana)[0]
/** 全形、大寫、空格都接受。 */
export const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s'’-]/g, '')
export const isCorrect = (kana: string, input: string) => readings(kana).includes(normalize(input))
