# 墨律 RaRein

《墨律》是一款以墨文為題的網頁音樂遊戲。玩家跟著節拍，按下墨文八個角或中央對應的按鍵。目前已完成墨文字形繪製測試，遊戲仍在開發中。

## 本機開發

使用 Node.js 24，在專案根目錄執行以下指令，再用瀏覽器開啟終端機顯示的網址。

```sh
npm ci
npm run dev
```

依序檢查型別、執行測試並建置網站。建置結果放在 `dist/`。

```sh
npm run typecheck
npm test
npm run build
```
