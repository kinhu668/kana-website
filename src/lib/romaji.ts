/** 假名的各種羅馬音寫法，第一個是本站顯示的寫法。 */
const T: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o', か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi si', す: 'su', せ: 'se', そ: 'so', た: 'ta', ち: 'chi ti', つ: 'tsu tu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no', は: 'ha', ひ: 'hi', ふ: 'fu hu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo', や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro', わ: 'wa', を: 'wo o', ん: 'n nn',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go', ざ: 'za', じ: 'ji zi', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji di zi', づ: 'zu du', で: 'de', ど: 'do', ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
}
// 拗音：前面的子音加上 a、u、o
const Y: Record<string, string> = { き: 'ky', ぎ: 'gy', し: 'sh sy', じ: 'j zy jy', ち: 'ch ty cy', に: 'ny', ひ: 'hy', び: 'by', ぴ: 'py', み: 'my', り: 'ry' }
for (const [k, heads] of Object.entries(Y))
  for (const [small, v] of [['ゃ', 'a'], ['ゅ', 'u'], ['ょ', 'o']]) T[k + small] = heads.split(' ').map((h) => h + v).join(' ')

/** 切成一個個音：「きゃ」算一個，「っ」和「ー」也各算一個。 */
export const tokens = (kana: string): string[] => kana.match(/.[ゃゅょャュョ]?/gu) ?? []
/** 片假名換成平假名，「ー」不變。 */
export const toHira = (t: string) => t.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))

export const readings = (kana: string): string[] => {
  let out = [''], double = false
  for (const c of tokens(toHira(kana))) {
    // 「ー」重複前面的母音：ケーキ → keeki
    if (c === 'ー') { out = out.map((a) => a + a.at(-1)); continue }
    if (c === 'っ') { double = true; continue }
    const r = T[c]?.split(' ')
    if (!r) throw new Error(`沒有「${c}」的羅馬音`)
    // 促音把後面的子音寫兩次；ち 也有人寫成 tch
    const all = double ? r.flatMap((x) => (x.startsWith('ch') ? ['t' + x, 'c' + x] : [x[0] + x])) : r
    double = false
    out = out.flatMap((a) => all.map((x) => a + x))
  }
  return out
}
export const romaji = (kana: string) => readings(kana)[0]
/** 全形、大寫、空格都接受。 */
export const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s'’-]/g, '')
/** 長音也接受 ke-ki、kēki 這兩種寫法。 */
const longer = (s: string) => s.normalize('NFKC').toLowerCase().replace(/([aiueo])[-ー]/g, '$1$1').normalize('NFD').replace(/([aiueo])\u0304/g, '$1$1').normalize('NFC')
export const isCorrect = (kana: string, input: string) => readings(kana).includes(normalize(kana.includes('ー') ? longer(input) : input))
