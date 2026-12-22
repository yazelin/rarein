# 收一首新歌

在專案根目錄執行 `npm ci`，再照[做譜環境與歌曲資料範例](../README.md#收一首新歌)安裝分軌工具、準備錄音與封面，填好 `meta.yaml`。請填入這首歌的每分鐘拍數（`bpm`）、試聽起訖秒數、創作人與各難度的譜師（簡單譜沒寫時沿用普通譜的）。封面路徑從資料檔所在的資料夾算起。

歌詞檔 `lyrics.json` 需含 `lines` 和 `sections`。時間以秒計，每行的 `say` 用空格分隔音節。已有對齊好的音節時，可把這兩欄移到 `meta.yaml`，並將下方的 `lyrics.json` 換成 `syllables.json`。

```sh
source ~/.cache/rarein-tools/bin/activate
tools/add_song.py new-song --audio new-song.wav --lyrics lyrics.json --meta meta.yaml
```

把 `new-song` 換成尚未使用的歌曲代號，限一至六十四個小寫英文字母、數字或連字號。已有分軌可加上 `--stems 分軌資料夾`，資料夾內須有 `vocals.wav` 和 `no_vocals.wav`，兩者都要保留開頭的靜音。若只想試跑，可加上 `--root /tmp/rarein-songs`，另建測試曲庫。

工具會轉檔、量曲長、分離人聲，依歌曲的拍速估算第一拍、對齊音節並分析鼓點，接著產生三份譜面（簡單、普通、困難）、能量資料、WebP 封面與縮圖。檢查通過才會放入曲庫並更新索引。若中途失敗，請依終端機的訊息修正後重跑。

## 試聽與調整

逐一聽過標為「待聽」的音節，保留歌手吞掉的音節。試玩三種難度，特別留意長按與滑動交疊處。簡單譜的建議等級會落在 1～3。工具會根據音符密度、同時按、長按與滑動建議等級。要調整等級，請修改歌曲資料 `song.json` 裡各難度的 `level`，再更新索引並檢查曲庫。

```sh
python3 tools/catalog.py --update
npm test -- tests/songs.test.ts
```

## 中文、法文、英文歌

中文歌要 `pypinyin` 與 `opencc-python-reimplemented`（安裝步驟已含；舊環境補裝：`uv pip install pypinyin opencc-python-reimplemented`）。非墨文歌先用 whisper 辨識人聲分軌的逐字時間，再整理成 `words.json` 當作 `--lyrics`：

```sh
tools/asr_lyrics.py asr.json --out words.json --language zh --text 正式歌詞.txt
tools/ctc_align.py words.json vocals.wav --out words.json   # 有正式歌詞時用強制對齊補逐音節時間
tools/add_song.py new-song --audio new-song.wav --lyrics words.json --meta meta.yaml
```

`meta.yaml` 加 `language: zh`（或 `fr`、`en`）。音節照 `tools/lang/` 的語言模組切開，開頭子音照對照表落角（表見[專案說明](../README.md#中文法文英文歌)）。時間的估計依序取強制對齊（`lines[].ctc`）、辨識的逐字時間（照附近 8 秒的字各自估位移）、手標行的人聲起音；再用單調動態規劃吸附到人聲起音（一個起音只給一個音節、不倒序、至少相隔 0.1 秒）。沒吸附到起音的音節標為「待聽」。沒有正式歌詞時加 `--proof` 產生待校對歌詞稿，並在 `meta.yaml` 寫 `lyricsVerified: false`。
