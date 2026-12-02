# 自然發音查詢 · Synthetic Phonics Lookup

輸入英文單字，依英國 **Systematic Synthetic Phonics**（Letters and Sounds／Floppy's Phonics 的 alphabetic code）把單字拆成字母組合（grapheme），每組下方畫底線，並可逐音發聲：

1. 每組字母依序發亮（黃色）並唸出音素，例如 **b → oo → k**
2. 最後整個字一起發亮，唸出 **book**

a‑e、e‑e、i‑e、o‑e、u‑e 這類分開的字母組合（split digraph）以上方弧線相連。音素是本站作者親自錄製的真人發音。

整字聲音：
- 預設使用裝置內建的英國腔女聲（Windows：Hazel，Edge 另有 Sonia、Libby；Chrome：Google UK English Female；Mac：Serena、Kate 等），可在「設定」中更換。
- 裝置上沒有自然的英國女聲時（例如 iPhone 的 Safari 不提供 Kate/Serena 給網頁使用），常用字改用預錄的 Kokoro TTS 英國女聲（`bf_alice`）。
- 只會自動選女聲，絕不自動選男聲。Android 的語音通常不標示男女（例如「English United Kingdom」），這類語音只列在「設定」裡，要自己選才會使用。

👉 網站：https://konguly.github.io/phonics/

## 功能
- 任意英文單字都能查：
  - 約 9,100 個字（常用字、Floppy's Phonics 書中單字、大考中心高中英文參考詞彙表 Level 1–6）有預錄的整字音檔。
  - 另外約 215,000 個字已預先算好拆法，整字用裝置的語音。
  - 其餘單字由瀏覽器即時分析；在電腦上整字可即時產生同一個 Kokoro 聲音（首次需下載約 90 MB 模型，之後存在瀏覽器快取），手機上用裝置的語音。
- 點任一組字母可單獨聽該音素；手指滑過整個字唸整字；可調整音素間隔、隱藏 /ai/ 等音素標示、依 Level 上色、顯示音節分界。
- 「音素表」依 Floppy's Phonics Stage 1+～5 列出各音素與關鍵字；「字母編碼表」依 The Alphabetic Code 排列。
- 網址可直接帶單字，例如 `…/phonics/#knight`。
- Service worker 把看過的頁面、資料和音檔存在裝置上，換頁很快，離線也能用已查過的內容。

## 運作方式
| 部分 | 做法 |
|---|---|
| 英式發音 | espeak-ng `en`（英式），與 Kokoro 使用相同的音標字串（`js/kphon.js`） |
| 拆音 | `js/align.js`：以動態規劃把字母對齊音素，規則表依 SSP alphabetic code（含 split digraph、-le /ul/、x /ks/、qu /kw/、nk /ngk/、-ture /chu/、tricky words） |
| 音節 | `js/syl.js`：音節界線只放在字母組合之間；短母音只有在重讀時才帶走後面的單一子音（lem·on，但 el·e·phant、de·cide） |
| 音素音檔 | 本站作者親自錄製（`tools/import_my_recordings.py`：裁掉前後空白、統一音量）；/yoor/ 暫用 [minormending/learn-letters](https://github.com/minormending/learn-letters/tree/main/audio) 的真人錄音 |
| 整字、音節音檔 | Kokoro `bf_alice`，`tools/gen_words.py`、`tools/gen_syl.py` 預先產生；其餘在電腦瀏覽器用 kokoro-js 即時產生 |
| 聲音播放 | `js/audio.js`：三個頁面共用（Web Audio、iPhone 靜音模式與鎖屏後的處理、選擇裝置語音） |

## 字庫
- `data/words.json`：約 9,100 個字，有預錄整字音檔（只去除開頭雜音，保留自然收尾）。字表在 `tools/wordlist.txt`。
- `data/w/<前兩個字母>.json`：另外約 215,000 個字的拆法（wordfreq 前 20 萬字 + CMU 字典；`tools/build_shards.mjs`、`tools/add_shards.mjs`），整字使用裝置的語音。
- `data/syl.json`：音節發音（IPA → `audio/syl/<id>.mp3`）。

## 部署
1. 執行檢查：`cd tools && npm run qc`（全部通過才部署）。
2. 把 `version.txt` 的數字加 1。所有程式、資料、音檔都依這個數字更新，**不要**在其他地方寫固定的 `?v=` 數字（檢查會擋下）。

## 重新產生資料
```bash
cd tools && npm install
node build_words.mjs wordlist.txt > ../data/words.json     # 拆音資料 + words_ph.tsv
pip install kokoro-onnx onnx onnxruntime soundfile          # 模型放 tools/models/（見 kokoro_dur.py 開頭的說明）
VOICE=bf_alice python3 gen_words.py                         # audio/words/*.mp3：缺少的、或音標改變的字（words_audio.tsv 記錄每個音檔的音標）
VOICE=bf_alice python3 gen_syl.py <id\tipa 檔>              # audio/syl/*.mp3
npm run qc
```

## 授權與致謝
- 音素錄音：本站作者；/yoor/ 取自 [minormending/learn-letters](https://github.com/minormending/learn-letters)（public-use phoneme set）
- 語音模型：[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)（Apache-2.0）；[kokoro-js](https://www.npmjs.com/package/kokoro-js)（Apache-2.0，`vendor/kokoro.web.js`）
- 音標：[phonemizer](https://github.com/xenova/phonemizer.js)（Apache-2.0，`vendor/phonemizer.js`），內含編譯成 WebAssembly 的 [espeak-ng](https://github.com/espeak-ng/espeak-ng)（GPL-3.0，原始碼見其專案頁）
- 字型：Andika（SIL OFL）
- 本工具為個人教學用途，參考 Floppy's Phonics Sounds and Letters 的教學方法自行實作，與 Oxford University Press 無關，未包含其文字或圖片。
