# Larch 玩家帳號對應調查（2026-12-21）

調查範圍：本機 Larch 桌面版 MCP `larch_plugin_spec`（官方規格，本次實際讀取）、~/.claude/skills、記憶筆記、~/larch-chayu。沒有呼叫雲端 Larch MCP，因此 `larch_web_game_spec` 沒讀到，網頁遊戲卡的訊息協定是「未查證」。

## 結論摘要

1. 官方文件記載的唯一取得玩家身分的管道是 `player:id` 權限：HUD 送 `{type:'larch:player-id'}`，玩家按「允許」後回 `id:'lp_…'`，是這位玩家在這部作品的匿名代號，換裝置不變、換作品不同，拿不到帳號名、名字、Email。
2. 規格只在 HUD 段落寫明此訊息；插件卡（iframe 卡）、miniGame、網頁遊戲卡是否能用 `larch:player-id`，文件沒寫，需向官方確認，不要先假設。
3. 沒登入的玩家拿不到（id 為 null、reason `signin`），匯出版與離線也拿不到（`unavailable`）；所以分數紀錄要有「訪客本機紀錄」後備。
4. 存回 Larch：文件載明的只有「故事變數」（`larch:set` 寫入已授權變數，作者端勾選可寫）與玩家存檔面板；沒有文件記載的雲端存檔 API 讓遊戲寫自訂資料。排行榜與跨裝置分數仍要自己的後端，以 `lp_` 代號當鍵。
5. 建議：墨律本體保持獨立（localStorage 存本機分數），另做一個小 HUD 插件只負責取 `lp_` 代號，再把分數與代號送到自有後端或寫進變數。

## 各機制比較表

| 機制 | 運作 | 支援卡型 | 穩定唯一 id？ | 訪客 | 隱私與限制 | 文件或推論 |
|---|---|---|---|---|---|---|
| `larch:player-id`（需 manifest 宣告 `player:id`） | HUD 送 `{type:'larch:player-id'}`；播放器先問玩家允許／不要（記在該裝置）；回 `{type:'larch:player-id', plugin, hud, id:'lp_…'}`；失敗 `id:null`＋`reason`：`signin`／`denied`／`permission`／`unavailable` | 文件只在 HUD 段明寫；其他卡型未載明 | 是：每部作品一個匿名代號，跨裝置同一人，跨作品不同 | 否（`signin`） | 不給帳號、名字、Email；匯出遊戲拿不到；代號只能對資料，不可當登入或付款憑證 | 文件記載（HUD 段）；實作範例見 chayu |
| 插件卡 iframe 傳來的 `larch:init` | 卡片送 `larch:ready`，收 `larch:init`：`{plugin, card, values, variables, assets, characters, locale, font…}` | 插件卡、miniGame | 否：欄位裡沒有玩家身分欄位 | 不適用 | 變數只含作者勾選可讀的 | 文件記載 |
| 故事變數讀寫（`larch:set`／`variables`） | 卡片或 HUD 送 `{type:'larch:set',name,value}`；變數需授權、miniGame 要列 `miniGameWriteVars` | 插件卡、miniGame、HUD | 是（隨該玩家存檔）但不是帳號識別 | 隨本機存檔 | 只存數值、文字；整專案存檔有大小壓力；卡片沙盒沒有 localStorage，須存變數 | 文件記載；miniGame 欄位來自記憶筆記實測 |
| 玩家存檔面板 | HUD 送 `{type:'larch:open-saves', mode?:'load'}` 打開原生存檔面板 | HUD | 不適用 | 視 Larch 存檔規則 | 只能叫出面板，不能讀寫內容 | 文件記載 |
| `larch:action`（`action:'next'`） | GitHub Pages 內嵌頁送給外層推進故事 | `plugin-iframe` 內嵌卡（larch-embed skill） | 否 | 不適用 | 只推進流程，不帶身分 | skill 記載（非官方 spec，可能是特定補丁版） |
| 網頁遊戲卡（zip 上傳） | 不明；只查到大小上限（zip 解壓 500 MB／1000 檔／單檔 200 MB） | 網頁遊戲卡 | 未知 | 未知 | 匯出單檔 HTML／EXE 不包含網頁遊戲卡 | 上限來自記憶筆記（2026-12-10 查官方），訊息協定未查證 |
| 自己的後端 ＋ `lp_` 代號 | 取得代號後 POST 到自有 Worker | HUD 取得、後端儲存 | 是（只要拿得到代號） | 退回本機匿名 id | 要自己顧資料與濫用；代號可被偽造，不可信任成績排名 | 推論（chayu 配對碼流程是同類做法） |

## 證據

- `larch_plugin_spec` 權限清單：`player:id` — 取得玩家代號；HUD 段落「要對上玩家……宣告 `player:id` 權限，HUD 送 `{type:'larch:player-id'}`……回 `id:'lp_…'`……拿不到帳號、名字或 Email……`reason`：`signin`／`denied`／`permission`／`unavailable`」。出處：本次呼叫 `mcp__larch-desktop__larch_plugin_spec` 回傳（無檔案行號）。
- 同規格：卡片沙盒 `sandbox="allow-scripts"`、卡片與 HUD 無可保存的 localStorage，要留的請寫進變數；`larch:init` 欄位 `{plugin, card, values, variables, assets, characters, locale, font}`；HUD `larch:hud:init`／`update` 帶 `theme`、`active`、`variables`。
- 真實使用：/home/ct/larch-chayu/新版/hud/README.md:88（權限含 `player:id`）、:152（第一次產碼時送 `larch:player-id`，玩家同意後記 `hudPlayerId`，5 秒沒回覆就記原因繼續）；/home/ct/larch-chayu/新版/hud/hud_plugin.py:20；/home/ct/larch-chayu/新版/hud/src/hud.src.html:366（送出）、:551（接收）；測試 mock 在 test/flow_pairing_mock.mjs:25。這是已有的實作，但我沒有重新在真實 Larch 上跑一次。
- miniGame 協定與限制：memory `reference_larch_minigame_calendar_routing.md`（`larch:ready`→`larch:init`→`larch:set`→`larch:complete`、`miniGameWriteVars`）、`reference_larch_minigame_cannot_control_bgm.md`（miniGame 只支援這三種訊息，2026-11-16 官方回覆；HUD 另有 `larch:hud:music`）。miniGame 內再套 iframe 時，內層無 localStorage，要由外殼轉發（同筆記 2026-11-05 實測）。
- 網頁遊戲卡上限：memory `reference_larch_web_game_limits.md`。
- `larch:action` 內嵌協議：/home/ct/.claude/skills/larch-embed/SKILL.md 第 109–118 行附近。
- 墨律現況：/home/ct/rarein/docs/design.md:154–159（嵌入 Larch、`inLarch` 偵測）、plan.md:274。

## 建議做法給墨律

1. 紀錄分兩層：本機層（localStorage，key 含歌曲與難度）一定要做，訪客與匯出版都靠它；帳號層為選配。
2. 帳號層走 HUD：做一個只有 `player:ui`、`player:id` 權限的極小 HUD 插件，掛在放墨律的卡所在的白板。注意前提是 HUD 與遊戲在同一個 Larch 播放器裡，但網頁遊戲卡裡的遊戲與 HUD 是兩個不同 iframe，HUD 要靠故事變數把代號傳給遊戲（HUD 寫變數、遊戲卡讀變數），這條路是否可行取決於網頁遊戲卡能不能讀變數，須先向官方確認。
3. 若網頁遊戲卡完全拿不到身分，退一步：遊戲做成插件卡 iframe 內嵌（larch-embed 做法），由外層 HUD 取代號，再把分數寫回變數，或讓玩家用「分享碼」手動貼到網站。
4. 後端排行榜以 `lp_` 為鍵，但必須承認它可被偽造；排行只當趣味，不當獎勵依據。取不到時顯示暱稱輸入框（本機存）。
5. 分數累積要能在 Larch 外延續：另設「匯出／匯入存檔碼」，避免玩家換作品或匯出版後紀錄消失（`lp_` 每部作品不同，換作品就不通用）。
6. 取得代號前要先讓玩家知道會跳「允許」提示，並提供「不要」的退路（`denied` 時走本機紀錄）。

## 待向 Larch 官方確認的問題清單

1. `larch:player-id` 能否在插件卡（iframe 卡）、miniGame、網頁遊戲卡內直接使用？回覆的 `plugin`／`hud` 欄位在非 HUD 時是什麼？
2. 網頁遊戲卡（zip／html）與外層播放器之間有沒有 postMessage 協定（`larch:ready`、`larch:init`、`larch:set` 是否適用）？能否讀寫故事變數、取得 `lp_` 代號？
3. 網頁遊戲卡的 iframe sandbox 屬性為何（有沒有 same-origin、localStorage／IndexedDB 是否保存、跨連線是否保留）？
4. `lp_` 代號是否在整個作品所有版本、重新發佈後都不變？玩家清除裝置資料、改登入帳號後是否仍相同？同一玩家用不同 Larch 帳號登入時如何處理？
5. 有沒有官方的雲端存檔或玩家資料 API（玩家級變數、成績榜），供遊戲存自訂紀錄？故事變數上限（數量、單值大小）與寫入頻率限制？
6. 匯出版（網頁 HTML／Windows）拿不到代號的行為，是否有替代的本機識別？
7. 作品收費或審核時，`player:id` 與外部伺服器傳送玩家代號是否需要在作品說明或隱私條款揭露？
