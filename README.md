# 自然發音查詢 · Synthetic Phonics Lookup

輸入英文單字，依英國 **Systematic Synthetic Phonics**（Floppy's Phonics 的 alphabetic code）把單字拆成字母組合（grapheme），每組下方畫底線，並可逐音發聲：

1. 每組字母依序發亮（黃色）並唸出音素，例如 **b → oo → k**
2. 最後整個字一起發亮，唸出 **book**

a‑e、e‑e、i‑e、o‑e、u‑e 這類分開的字母組合（split digraph）以上方弧線相連。

👉 網站：https://konguly.github.io/phonics/

## 三個頁面
- **查單字**：任意英文單字都能查。點一組字母聽音素，慢慢滑過逐一發音，快速滑過唸整字；設定裡可顯示音節分界（快速滑過一個音節唸該音節）、依 Level 顏色標示字母組合、選整字聲音。
- **音素表**：依 Floppy's Phonics Stage 1+ 到 Stage 5 分組並標色。
- **字母編碼表**：依「The Alphabetic Code」字母編碼表整理，50 個音與各種拼法，框色為 Level；虛線框為本站補充。

## 聲音
| 部分 | 來源 |
|---|---|
| 音素 | 本站作者親自錄製（`tools/import_my_recordings.py`：裁掉前後空白、統一音量）；/yoor/ 暫用 [minormending/learn-letters](https://github.com/minormending/learn-letters) 的錄音 |
| 整字（約 10,700 個字） | 預錄的 Kokoro TTS 英國女聲 `bf_alice`（`tools/gen_words.py`）。電腦上也可改用裝置內建的英國腔女聲 |
| 整字（其他約 21 萬個字） | 裝置內建的英國腔語音（只用女聲；Android 上使用其英國腔語音）。沒有可用語音時不發整字音，設定裡有下載說明 |
| 音節 | 約 3,000 個音節，同樣用 `bf_alice` 單獨錄製（`tools/gen_syl.py`） |

iPhone／iPad 的 Safari 不提供自然的英國女聲給網頁，因此預設用預錄的 Kokoro 聲音。

## 拆音
- 英式發音：espeak-ng `en`（經 `js/kphon.js` 轉成 Kokoro 用的音標）。
- `js/align.js`：以動態規劃把字母對齊音素，規則依 SSP alphabetic code（split digraph、-le /ul/、x /ks/、qu /kw/、nk /ngk/、-ture /chu/、軟音 ci/cy/ge/gi/gy、tricky words 等）。
- 已用 CMU 發音字典全字比對並修正 s/z、n/ng、ch 等常見錯誤（`tools/fullcmp.mjs`）。

## 字庫
- `data/words.json`：約 10,700 個字（常用字、Floppy 書中單字、大考中心高中英文參考詞彙表 Level 1–6、單字記憶卡 konguly/vocab-cards 的全部單字；清單見 `tools/wordlist.txt`），有預錄整字。
- `data/w/<前兩個字母>.json`：另外約 21.5 萬個字的拆法（wordfreq 英文前 20 萬字 + CMU 字典）。
- `data/syl.json`：音節發音 → `audio/syl/` 檔名。

## 重新產生資料
```bash
cd tools && npm install
node build_words.mjs wordlist.txt > ../data/words.json      # 拆音資料 + words_ph.tsv
node add_shards.mjs <wordlist> <cmu.json>                    # 加入分片字（只加新字）
node realign.mjs --write                                     # 規則改了之後，重拆所有已存的字
KOKORO_MODELS=models VOICE=bf_alice python3 gen_words.py     # audio/words/*.mp3（FORCE=1 重錄已存在的檔案）
KOKORO_MODELS=models VOICE=bf_alice python3 gen_syl.py <syl.tsv>
```
部署：改了程式只要更新 `version.txt`；改了任何錄音要同時更新 `js/config.js` 的 `AUDIO_V`。

## 授權與致謝
- 語音模型：[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)（Apache-2.0）、[kokoro-js](https://www.npmjs.com/package/kokoro-js)
- 音標：[phonemizer](https://www.npmjs.com/package/phonemizer)（內含 espeak-ng，GPL-3.0）
- /yoor/ 錄音：[minormending/learn-letters](https://github.com/minormending/learn-letters)
- 發音比對：CMU Pronouncing Dictionary；字頻：wordfreq
- 字型：Andika（SIL OFL）
- 本工具為個人非商業教學用途，參考 Floppy's Phonics 的教學方法自行實作，與 Oxford University Press 無關，未包含其圖片。
