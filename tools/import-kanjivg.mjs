// 從 KanjiVG 原始 SVG 取出筆畫，寫成 src/data/strokes.json
// 用法：node tools/import-kanjivg.mjs <放 SVG 的資料夾> あ カ 安 加
import { readFileSync, writeFileSync } from 'node:fs'
const [dir, ...chars] = process.argv.slice(2)
const glyphs = {}
for (const c of chars) {
  const code = c.codePointAt(0).toString(16).padStart(5, '0')
  const svg = readFileSync(`${dir}/${code}.svg`, 'utf8')
  glyphs[c] = [...svg.matchAll(/<path [^>]*\bd="([^"]+)"/g)].map((m) => m[1])
  if (!glyphs[c].length) throw new Error(`${c} 沒有筆畫`)
}
writeFileSync(new URL('../src/data/strokes.json', import.meta.url), JSON.stringify({
  source: 'KanjiVG', url: 'https://kanjivg.tagaini.net/', copyright: '© Ulrich Apel',
  license: 'CC BY-SA 3.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  viewBox: 109, glyphs,
}, null, 2) + '\n')
console.log(Object.entries(glyphs).map(([c, s]) => `${c}:${s.length}`).join(' '))
