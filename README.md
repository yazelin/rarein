# 墨律 RaRein

點一下開始，選一首歌的「普通」或「困難」。音符到達墨環的角時，按下對應的鍵。手機直接點該方向的扇形，太鼓點中央。「看 MV」可開啟影片，按「回選歌」就能回來。

普通譜只需依序點按。困難譜遇到長按時，按住到尾端再放開。遇到滑動時，依序按過沿途的鍵，或用手指沿路線滑過扇形。同拍的太鼓和另一顆音符要一起按。

早晚相差在 45 毫秒內算完美，90 毫秒內算良好，135 毫秒內算可，超過就算失誤。按「暫停」或 Esc 可休息。切到其他分頁也會暫停，回來後按「繼續」。

## 收錄曲目

| 歌曲 | 作者 | 作品 | 歌詞 |
| --- | --- | --- | --- |
| 黑潮之刃 | 林亞澤 | [《黑潮之刃》](https://larch.ink/play/market/47b3ce35-19dd-4c62-a71a-386ba4e2f877) | 墨文 |
| 格莉奇 4KB | 林亞澤（演唱：格莉奇，AI 合成） | 《格莉奇》 | 中文 |
| Mana 的搬家日（A 版） | Yapi | [《Mana 的搬家日》](https://larch.ink/play/market/e0376988-1214-4496-aa16-94610dbb5701) | 中文（未校對，遊戲中不顯示） |
| Novita | 憂律（中文翻譯：憂律） | [《諾維塔人工島》](https://larch.ink/play/market/ffb293cb-8e33-4814-b2e2-1facdaacba4d) | 法文 |
| 禁戲斷魂 | 拾舊 | [《整宅》](https://larch.ink/play/market/46635738-dbb0-4626-9d2a-de2630ade82a) 主題曲 | 中文 |

歌曲版權屬於各自的作者，收錄已取得同意。選歌頁頂列與墨帖都能進「收錄曲目」頁，看每首歌的作者、作品與連結。

## 按鍵

從正上方順時針排列。遊戲依鍵盤上的實體位置判斷，切換輸入法也能用。

| 位置 | 方位編號 | 鍵盤 | 數字鍵盤 |
| --- | --- | --- | --- |
| 上 | 0 | W | 8 |
| 右上 | 1 | E | 9 |
| 右 | 2 | D | 6 |
| 右下 | 3 | C | 3 |
| 下 | 4 | X | 2 |
| 左下 | 5 | Z | 1 |
| 左 | 6 | A | 4 |
| 左上 | 7 | Q | 7 |
| 中央 | 8 | S | 5 |

## 練習與設定

先試按九個位置。要換鍵，點選方位再按新鍵，已用過的鍵會和原鍵互換。按 Esc 取消，按「回復預設」還原。觸控裝置會隱藏換鍵區。

初次開啟時主題跟隨系統，可按「切換主題」改變明暗。瀏覽器無法儲存設定時仍可用預設值遊玩。

打擊音效音量預設 35％，調到 0 時顯示「關」；演奏中按暫停也能調同一個音量，回到演奏立刻生效。「畫面律動」分強、弱、關三段：拍點上墨圈放大、八個判定點亮一下（每小節第一拍與副歌更明顯），連段到 50、100、200（之後每 100）時墨圈甩一圈墨。弱約為強的一半，關掉時只留判定字與打中的墨點。預設為強；系統設定要求減少動態時預設為弱。

## 教學關

第一次進選歌頁會問「先玩教學？」，只問一次，可略過；之後從選歌頁的「操作教學」或練習頁隨時重玩。共八關，一關教一種操作：角上的音符、中央的圈、墨點與墨文、長按、同時按、滑動、否定記號 ha 與孤島音符、判定的鬆緊。每關先由程式示範（音符飛到位置，示意圖亮起對應的鍵或手指），再讓你自己做到連續達標才過關；每關都能重看示範或略過。鍵盤與觸控依最後一次輸入顯示各自的說明，鍵盤會顯示目前綁定的鍵。教學用遊戲本身的判定與音符，節奏是合成鼓點，固定慢速。

## 校準

練習頁分兩步，鍵盤與觸控各記一份偏移，頁面會顯示目前調的是哪一份。

1. 判定偏移（聲音與按鍵）：音符照正常速度飛向判定點，聽著鼓聲按下。下方的早晚分布條，中線是準，每一下畫成一道刻度並顯示平均早晚與建議值；按「套用建議值」後馬上生效，再按一輪，刻度回到中線就準了。
2. 畫面偏移（音符與聲音）：不用按鍵。看音符碰到判定點的瞬間和鼓聲是否同時，用滑桿或左右鍵（Shift 一次 10 毫秒）微調，畫面立即反映。

## 墨帖與成績

完美、良好、可、失誤分別得 101、80、50、0 分，平均就是達成率，達到 80％ 即過關。墨階把每首歌各難度的最佳達成率（百分數）乘以譜面等級，四捨五入後加總。只計入完整演奏。

選歌時按「墨帖」查看印譜。換裝置前先按「匯出紀錄」，複製整段文字。在新裝置貼上後按「匯入紀錄」，會取代該裝置上的紀錄。

## 本機開發

使用 Node.js 24。測試與建置會用 Python 3 的 jsonschema 套件檢查曲庫，請在 Python 虛擬環境執行 `python3 -m pip install jsonschema`。在專案根目錄執行下列指令，開啟終端機顯示的網址。

```sh
npm ci
npm run dev
```

另開終端機執行檢查。瀏覽器測試使用已安裝的 Playwright Chromium，建置結果放在 `dist/`。

```sh
npm test
npm run typecheck
npm run build
npm run test:e2e
```

## 收一首新歌

### 做譜工具需要的環境

準備 Python 3、uv、FFmpeg（含 ffprobe）。以下用 CPU 版 PyTorch 建立 Demucs 分軌環境，並安裝 NumPy；pypinyin、opencc-python-reimplemented 給中文歌查拼音、轉正體用。

```sh
uv venv --system-site-packages ~/.cache/rarein-tools
source ~/.cache/rarein-tools/bin/activate
uv pip install torch==2.7.1 torchaudio==2.7.1 --index-url https://download.pytorch.org/whl/cpu
uv pip install numpy demucs pyyaml jsonschema pypinyin opencc-python-reimplemented
```

### 放入歌曲與製譜

準備錄音、封面與歌詞。歌詞檔 `lyrics.json` 請照 `songs/heichao/song.json` 的 `lines`、`sections` 兩個欄位填寫，時間用秒，每行的 `say` 用空格分隔音節。也可以直接提供已對齊的 `syllables.json`，這時需把上述兩欄寫進歌曲資料。

將以下範例存成 `meta.yaml`，換成實際資料。封面路徑相對於這份檔案。若有 MV，優先附上影片檔：選填欄位 `video`（橫式 16:9）與 `videoPortrait`（直式 9:16，手機直式時使用），路徑相對於 `meta.yaml`。已經是 720p 以內、faststart 的 H.264 mp4 會原樣複製，其他的壓成 720p（直式 720×1280）H.264 CRF 31、AAC 112k、faststart，存成 `mv.mp4`、`mvv.mp4`；影片有聲音時工具會和音檔互相關，時間差超過 0.02 秒就自動填 `mvOffset`。只有直式影片的歌也可以：看 MV 頁任何方向都播直式，選歌頁預覽把直式裁成橫的。選歌頁會在封面位置靜音循環播放試聽區段，「看 MV」頁直接播放。沒有影片檔時才用 `youtube` 欄位（影片代號）：選歌頁嵌入 YouTube 預覽；在 Larch 這類沙盒 iframe 裡 YouTube 無法播放，只顯示封面，MV 頁改成「在 YouTube 觀看」按鈕。MV 與音檔的起點不同時，加選填欄位 `mvOffset`（秒，預設 0），預覽會從試聽起點加上這個值開始播。剪過的短版 MV 從歌的中段開始時，`mvOffset` 是負的（影片第 0 秒對到歌的第幾秒，取負值），試聽區段要選在影片涵蓋的範圍內。

```yaml
title: 新曲
language: ink          # ink（墨文）｜zh｜fr
work: 作品名稱
artist: 演唱者
lyricist: 作詞者
composer: 作曲者
bpm: 120
version: 1
cover: cover.webp
preview: {from: 15, to: 30}
charts:
  normal: {author: 譜師}
  hard: {author: 譜師}
```

```sh
tools/add_song.py new-song --audio new-song.wav --lyrics lyrics.json --meta meta.yaml
```

工具會分軌、估算第一拍、對齊音節、分析鼓點、製譜、計算能量、轉換封面並檢查曲庫。全部通過才會更新索引。已有分軌可加 `--stems` 指定含有 `vocals.wav` 和 `no_vocals.wav` 的資料夾。請聽過標為「待聽」的音節，確認被吞掉的音節也有保留。

### 中文、法文歌

墨文以外的歌，音符照「聲母對墨文子音」落角（作者 12-21 定）：每個唱出的音節照開頭的子音落在墨文對應的角，同一個音永遠同一個角。

| 角 | 墨文 | 中文拼音聲母 | 法文開頭子音 |
| --- | --- | --- | --- |
| 0 時間（W） | k | g k h | k g r（小舌音） |
| 1 空間（E） | t | d t | t d |
| 2 主體（D） | s | z c s | s z |
| 3 客體（C） | r | zh ch sh r | ch j（ʃ ʒ） |
| 4 行為（X） | v | b p f w | p b f v，oi、ou、ui 開頭的 w |
| 5 狀態（Z） | m | m n | m n |
| 6 因果（A） | d | j q x | gn（ɲ） |
| 7 意識（Q） | l | l、y、沒有聲母 | l、y（j）、沒有子音 |

法文的 r 是小舌擦音，發音部位和中文 h（舌根擦音）最接近，所以歸「時間」。太鼓重拍一樣打中央；ha 只屬墨文歌。對照表寫在 `tools/lang/`（`zh.py`、`fr.py`，墨文是 `ink.py`）。中文、法文歌的音符不畫墨文字形；歌詞校對過的歌在畫面下方顯示歌詞，有逐行翻譯時譯文顯示在下一行。

歌詞的時間用語音辨識取得：先用 whisper 對人聲分軌辨識出逐字時間，再用 `tools/asr_lyrics.py` 整理成 `words.json`，把它當成 `--lyrics` 交給收歌工具。

```sh
# 有正式歌詞：辨識稿只拿時間，字照正式歌詞，[Chorus] 這類段落標記拿來定段落；可附逐行翻譯
tools/asr_lyrics.py asr.json --out words.json --language fr --text lyrics.txt --translation lyrics-zh.txt
# 只有辨識稿：刪掉辨識幻覺，轉正體，另出一份待校對歌詞稿
tools/asr_lyrics.py asr.json --out words.json --language zh --drop '李宗盛|Zither Harp' --proof docs/歌詞待校對/new-song.md
# 已對時的 LRC 配逐字時間
tools/asr_lyrics.py words.json --out words.json --language zh --lrc lyrics.lrc
```

辨識不出來的段落（戲曲唱腔、合唱）可用 `--lines` 給手標時間的正式歌詞行，那幾行的音節照人聲起音排。笑聲這類照樣顯示、不出音符的行用 `--no-notes`。只有辨識稿的歌，words.json 會標成未校對（`lyricsVerified: false`），遊戲裡不顯示歌詞，譜面照常。作者校對好歌詞後不要只換 `song.json` 的字，音符的角是照辨識字的聲母算的：把校對後的歌詞用 `--text` 重跑 `asr_lyrics.py`、再跑 `ctc_align.py`，刪掉舊的歌曲資料夾後用收歌工具重產，歌詞、落角與時間一起更新。

有正式歌詞（或校對過）時，再用 CTC 強制對齊補上逐音節時間，比辨識稿的逐字時間準（法文一個字有好幾個音節，辨識稿只能內插）。模型是 torchaudio 的 MMS_FA，第一次執行會下載約 1.3 GB：

```sh
tools/ctc_align.py words.json vocals.wav --out words.json
```

收歌工具拿到時間後，用單調動態規劃把每個音節吸附到人聲起音（30 毫秒內人聲音量上升超過 6 dB 的點）：照順序、一個起音只給一個音節、前後至少相隔 0.1 秒；附近沒有起音的音節保留估計時間，標成待聽。終端機最後會印出「離人聲起音 50 毫秒內」的比例，抽查也用同一個起音定義。

### 作者署名

`meta.yaml` 可加選填的 `credits`：`author`（作者）、`authorRole`（例如「詞曲」）、`work`（作品）、`workUrl`、`videoUrl`（https 網址）、`translator`（譯者）。選歌頁在曲名下寫「作者 ○○・作品《○○》」，有作品網址時加「作品頁」按鈕；結算畫面與收錄曲目頁也會列出。外部連結一律開新分頁，在 Larch 裡由 Larch 先問玩家。舊欄位 `artist`、`lyricist`、`composer` 照舊保留。

工具會依音符密度、同時按、長按與滑動建議等級。可在 `song.json` 修改各難度的 `level`，再執行 `python3 tools/catalog.py --update` 更新索引。

在開發站開啟 `/editor/?song=new-song&level=normal`，按「播放」聽拍點，拖動音符對齊半拍，按住 Shift 可對齊四分之一拍。按「存檔」後把網址的 `normal` 改成 `hard` 再修一次。回選歌頁試玩兩種難度。重跑對齊或製譜會覆寫手調結果，請先備份。另見[製譜範例](tools/README.md)。

## 授權

[MIT 授權條款](LICENSE)

Copyright (c) 2026 林亞澤 (Yaze Lin)

---

[GitHub 原始碼](https://github.com/yazelin/rarein)｜[Facebook](https://www.facebook.com/yaze.lin.gm)｜[請亞澤喝杯咖啡](https://buymeacoffee.com/yazelin)｜[亞澤的部落格](https://yazelin.github.io/)
