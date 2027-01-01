# 每日五十音

給中文母語者的日語假名練習：從漢字字源認識假名，每天幾分鐘，用間隔重複記住。

目前進度：全部平假名和片假名，包括濁音、半濁音、拗音、促音和長音，加上手寫、易混專練、跳級測試和三個小遊戲。

## 在自己電腦上打開

需要 [Node.js](https://nodejs.org/) 24 以上。

```
npm install
npm run dev
```

`npm test` 跑測試，`npm run build` 打包。推送到 `main` 後，GitHub 會自動測試並更新網站。

## 內容在哪裡

- `src/data/kana.json`、`words.json`：假名與例詞
- `tools/build-evolution.mjs`：演變動畫的內容，改完執行它產生 `src/data/evolution.json`
- `tools/import-kanjivg.mjs`、`tools/tts.py`、`tools/icons.py`：匯入筆畫、產生音檔、產生圖示

## 授權與出處

- `src/data/strokes.json`、`src/data/evolution.json`：衍生自 [KanjiVG](https://kanjivg.tagaini.net/)（© Ulrich Apel），[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- `public/ref/`：[『日本古典籍くずし字データセット』](https://doi.org/10.20676/00000340)（国文学研究資料館ほか所蔵／人文学オープンデータ共同利用センター加工），[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)，已裁切
- 例詞以 [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html)（EDRDG，CC BY-SA 4.0）核對；字源依據コトバンク所收辭典；讀音依據 Unicode Unihan
- 發音：Microsoft Azure 語音合成
- 字體：Klee One（OFL）；排程：ts-fsrs（MIT）
