# 自然發音查詢 · Synthetic Phonics Lookup

輸入英文單字，依英國 **Systematic Synthetic Phonics**（Letters and Sounds／Floppy's Phonics 的 alphabetic code）把單字拆成字母組合（grapheme），每組下方畫底線，並可逐音發聲：

1. 每組字母依序發亮（黃色）並唸出音素，例如 **b → oo → k**
2. 最後整個字一起發亮，唸出 **book**

a‑e、e‑e、i‑e、o‑e、u‑e 這類分開的字母組合（split digraph）以上方弧線相連。音素為真人錄音的英國女聲，整字由裝置內建的英國腔女聲，或預錄的英國女聲 Kokoro TTS（`bf_alice`）發音。

整字使用使用者裝置內建的英國腔女聲朗讀（Windows：Hazel，Edge 另有 Sonia、Libby；Chrome：Google UK English Female），可在設定中更換。iPhone 的 Safari 不提供自然的英國女聲給網頁使用，因此 iPhone 預設使用預錄的 Kokoro 聲音。

👉 網站：https://konguly.github.io/phonics/

## 功能
- 任意英文單字都能查。約 9,100 個字（常用字、Floppy's Phonics 書中單字、大考中心高中英文參考詞彙表 Level 1–6）已預先產生音檔，其餘單字由瀏覽器即時產生同一個聲音（首次需下載約 90 MB 模型，之後存在瀏覽器快取）。
- 點任一組字母可單獨聽該音素；可調整音素間隔、隱藏 /ai/ 等音素標示。
- 「音素表」頁列出 44 個音素與關鍵字，可逐一試聽。
- 網址可直接帶單字，例如 `…/phonics/#knight`。

## 運作方式
| 部分 | 做法 |
|---|---|
| 英式發音 | espeak-ng `en`（英式），與 Kokoro 使用相同的音標字串 |
| 拆音 | `js/align.js`：以動態規劃把字母對齊音素，規則表依 SSP alphabetic code（含 split digraph、-le /ul/、x /ks/、qu /kw/、nk /ngk/、-ture /chu/、tricky words） |
| 音素音檔 | 本站作者親自錄製的音素（`tools/import_my_recordings.py`：裁掉前後空白、統一音量）；/yoor/ 暫用真人錄音的英式 44 音素（取自 [minormending/learn-letters](https://github.com/minormending/learn-letters/tree/main/audio)，該專案註明為 public-use phoneme set），裁掉靜音並統一音量；/kw/、/ul/、/chu/ 從整字聲音自然唸出的 queen、bottle、picture 中切出，保留口腔的連續動作（`tools/gen_coarticulated.py`）；/ks/、/gz/、/ngk/、/yoo/ 只取前一個音的核心（如 k 的爆破、ch 的摩擦、y 的滑音），再以交叉淡入接上後一個音，聽起來是一個音（`tools/join_phonemes.py`）；ure 本身即 /yoor/，/oor/ 取其母音段，/yoo/ 由 ure 的 y 滑音接 oo 而成（`tools/import_phonemes.py`） |
| 整字音檔 | `tools/gen_words.py` 預先產生；其餘在瀏覽器用 kokoro-js 即時產生 |

## 字庫
- `data/words.json`：約 9,100 個字（常用字、Floppy 書中單字、大考中心高中 Level 1–6），有預錄整字音檔（Kokoro `bf_alice`；只去除開頭雜音，保留自然收尾）。
- `data/w/<前兩個字母>.json`：另外約 214,000 個字的拆法（wordfreq 前 20 萬字 + CMU 字典；`tools/build_shards.mjs`、`tools/add_shards.mjs`），整字使用裝置內建的英國腔女聲。

## 重新產生資料
```bash
cd tools && npm install
node build_words.mjs wordlist.txt > ../data/words.json     # 拆音資料 + words_ph.tsv
pip install kokoro-onnx onnx soundfile                      # 模型放 tools/models/
python3 gen_words.py                                        # audio/words/*.mp3
```

## 授權與致謝
- 音素錄音：[minormending/learn-letters](https://github.com/minormending/learn-letters)（public-use phoneme set）
- 語音模型：[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)（Apache-2.0）、[kokoro-js](https://www.npmjs.com/package/kokoro-js)
- 音標：[phonemizer](https://www.npmjs.com/package/phonemizer)（espeak-ng）
- 字型：Andika（SIL OFL）
- 本工具為個人教學用途，參考 Floppy's Phonics Sounds and Letters 的教學方法自行實作，與 Oxford University Press 無關，未包含其文字或圖片。
