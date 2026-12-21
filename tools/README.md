# 收一首新歌

在專案根目錄執行 `npm ci`，再照[做譜環境與歌曲資料範例](../README.md#收一首新歌)安裝分軌工具、準備錄音與封面，填好 `meta.yaml`。請填入這首歌的每分鐘拍數（`bpm`）、試聽起訖秒數、創作人與兩種難度的譜師。封面路徑從資料檔所在的資料夾算起。

歌詞檔 `lyrics.json` 需含 `lines` 和 `sections`。時間以秒計，每行的 `say` 用空格分隔音節。已有對齊好的音節時，可把這兩欄移到 `meta.yaml`，並將下方的 `lyrics.json` 換成 `syllables.json`。

```sh
source ~/.cache/rarein-tools/bin/activate
tools/add_song.py new-song --audio new-song.wav --lyrics lyrics.json --meta meta.yaml
```

把 `new-song` 換成尚未使用的歌曲代號，限一至六十四個小寫英文字母、數字或連字號。已有分軌可加上 `--stems 分軌資料夾`，資料夾內須有 `vocals.wav` 和 `no_vocals.wav`，兩者都要保留開頭的靜音。若只想試跑，可加上 `--root /tmp/rarein-songs`，另建測試曲庫。

工具會轉檔、量曲長、分離人聲，依歌曲的拍速估算第一拍、對齊音節並分析鼓點，接著產生兩份譜面、能量資料、WebP 封面與縮圖。檢查通過才會放入曲庫並更新索引。若中途失敗，請依終端機的訊息修正後重跑。

## 試聽與調整

逐一聽過標為「待聽」的音節，保留歌手吞掉的音節。試玩兩種難度，特別留意長按與滑動交疊處。工具會根據音符密度、同時按、長按與滑動建議等級。要調整等級，請修改歌曲資料 `song.json` 裡各難度的 `level`，再更新索引並檢查曲庫。

```sh
python3 tools/catalog.py --update
npm test -- tests/songs.test.ts
```
