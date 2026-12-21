# 製作〈黑潮之刃〉譜面

在專案根目錄執行。需要 Python 3、NumPy、FFmpeg、Node.js 和專案的開發套件。原始錄音與分軌放在本機，請保留兩條分軌的開頭靜音。

```bash
wav=~/octaink/music/raw/suno_rec/finale_A_suno_rec1.wav
stem=.stems/htdemucs/finale_A_suno_rec1
song=songs/heichao
ffmpeg -i "$wav" -af afade=t=out:st=181:d=0.2 -ac 2 -b:a 128k "$song/song.mp3"
ffprobe -v error -show_entries format=duration "$song/song.mp3"
python3 -B tools/drums.py "$stem/no_vocals.wav" /tmp/drums.json
python3 -B tools/align.py "$wav" "$song/song.json" "$song/syllables.json" --vocals "$stem/vocals.wav"
python3 -B tools/chart_gen.py "$song" --backing "$stem/no_vocals.wav"
npx tsx tools/validate.ts "$song"
npm test -- tests/songs.test.ts
```

轉檔只需做一次。製譜前，先把實測曲長和鼓點分析印出的第一拍秒數填入歌曲資料的 `duration` 和 `offset`。歌詞沿用 `lyrics_finale.json` 的行時間、原文與讀音。依歌曲段落表標記三段副歌和橋段，前奏、預副歌和尾聲歸入主歌。

鼓點分析取低於 200 Hz 的起音中最強的兩成，以強度加權估算每分鐘 156 拍的相位。太鼓與全頻伴奏起音都對齊半拍，重疊時保留太鼓。製譜時會從分軌重新計算，不必保存鼓點清單。

已有分軌時請指定 `--vocals`。省略時會用本機的 Demucs 分離人聲。對齊結果的行號及行內分句編號從零起算，分句以逗號區隔。終端機列出的行號從一開始，依序顯示候選數、音節數及補拍數。請先聽過 `heard: false` 的位置，必要時修改音節時間，再執行製譜。重跑對齊會覆寫手調時間。

製譜會覆寫兩份譜面，自動呼叫驗證程式，發現錯誤就以非零狀態結束。驗證只檢查譜面規則，仍需試玩長按與滑動交疊處。

## 畫面連動用的能量資料

背景活墨、墨環脈動與副歌加強都讀 `songs/<id>/energy.json`。收新歌時，在譜面完成後（需要 `song.json` 與分軌）執行：

```bash
python3 -B tools/energy.py songs/heichao .stems/htdemucs/finale_A_suno_rec1
```

輸出每 1/60 秒的低頻、全頻、人聲能量（0 到 1）、鼓點時刻與強度，以及補齊前奏、間奏、尾聲的段落表。沒有這個檔時遊戲照常進行，只是背景不隨音樂起伏。
