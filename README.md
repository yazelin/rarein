# 墨律 RaRein

點一下開始，選〈黑潮之刃〉的「普通」或「困難」。音符到達墨環的角時，按下對應的鍵。手機直接點該方向的扇形，太鼓點中央。「看 MV」可開啟影片，按「回選歌」就能回來。

普通譜只需依序點按。困難譜遇到長按時，按住到尾端再放開。遇到滑動時，依序按過沿途的鍵，或用手指沿路線滑過扇形。同拍的太鼓和另一顆音符要一起按。

早晚相差在 45 毫秒內算完美，90 毫秒內算良好，135 毫秒內算可，超過就算失誤。按「暫停」或 Esc 可休息。切到其他分頁也會暫停，回來後按「繼續」。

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

準備 Python 3、uv、FFmpeg（含 ffprobe）。以下用 CPU 版 PyTorch 建立 Demucs 分軌環境，並安裝 NumPy。

```sh
uv venv --system-site-packages ~/.cache/rarein-tools
source ~/.cache/rarein-tools/bin/activate
uv pip install torch==2.7.1 torchaudio==2.7.1 --index-url https://download.pytorch.org/whl/cpu
uv pip install numpy demucs pyyaml jsonschema
```

### 放入歌曲與製譜

準備錄音、封面與歌詞。歌詞檔 `lyrics.json` 請照 `songs/heichao/song.json` 的 `lines`、`sections` 兩個欄位填寫，時間用秒，每行的 `say` 用空格分隔音節。也可以直接提供已對齊的 `syllables.json`，這時需把上述兩欄寫進歌曲資料。

將以下範例存成 `meta.yaml`，換成實際資料。封面路徑相對於這份檔案。若有 MV，優先附上影片檔：選填欄位 `video`（橫式 16:9 mp4）與 `videoPortrait`（直式 9:16 mp4，手機直式時使用），路徑相對於 `meta.yaml`，工具會原樣複製進歌曲資料夾、不重新編碼；選歌頁會在封面位置靜音循環播放試聽區段，「看 MV」頁直接播放。沒有影片檔時才用 `youtube` 欄位（影片代號）：選歌頁嵌入 YouTube 預覽；在 Larch 這類沙盒 iframe 裡 YouTube 無法播放，只顯示封面，MV 頁改成「在 YouTube 觀看」按鈕。MV 與音檔的起點不同時，加選填欄位 `mvOffset`（秒，預設 0），預覽會從試聽起點加上這個值開始播。

```yaml
title: 新曲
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

工具會依音符密度、同時按、長按與滑動建議等級。可在 `song.json` 修改各難度的 `level`，再執行 `python3 tools/catalog.py --update` 更新索引。

在開發站開啟 `/editor/?song=new-song&level=normal`，按「播放」聽拍點，拖動音符對齊半拍，按住 Shift 可對齊四分之一拍。按「存檔」後把網址的 `normal` 改成 `hard` 再修一次。回選歌頁試玩兩種難度。重跑對齊或製譜會覆寫手調結果，請先備份。另見[製譜範例](tools/README.md)。

## 授權

[MIT 授權條款](LICENSE)

Copyright (c) 2026 林亞澤 (Yaze Lin)

---

[GitHub 原始碼](https://github.com/yazelin/rarein)｜[Facebook](https://www.facebook.com/yaze.lin.gm)｜[請亞澤喝杯咖啡](https://buymeacoffee.com/yazelin)｜[亞澤的部落格](https://yazelin.github.io/)
