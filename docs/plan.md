# 墨律 RaRein 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做出公開網頁音遊試做版：〈黑潮之刃〉一首，普通／困難兩份譜、看 MV、練習試按頁（微調、換鍵、主題）、做譜調整台；鍵盤與手機都能玩，可嵌入 Larch。

**Architecture:** 新 repo `~/rarein`（GitHub 公開、Pages 部署）。遊戲邏輯（譜面、判定、按鍵、設定）是不碰 DOM 的純 TypeScript 模組，用 vitest 測；畫面用 PixiJS 8，墨文字形用打包進來的 octaink 繪製程式產 SVG 再轉貼圖；做譜工具是 Python 腳本產出 JSON 底稿，再用網頁調整台修。

**Tech Stack:** TypeScript 5.9、Vite 7、PixiJS 8、Vitest 3、Playwright（Chromium）、Python 3＋numpy、ffmpeg、demucs。

**Spec:** `~/octaink/docs/superpowers/specs/2026-12-21-ink-rhythm-design.md`（執行者先讀完整份）

## Global Constraints

- 方位：lane 0–7＝墨文 0–7 號角，`bearing(i) = i × 45° − 90°`（0 在正上、順時針）；lane 8＝中央。墨文不旋轉、接縫固定在正上方。
- 讀音：子音 `ktsrvmdl` 依序對 lane 0–7；母音 `["", "a", "o", "e", "i", "u", "ai", "ei"]` 對筆勢 0–7；內側字尾加 `n`；`ha` 無方位。
- 預設鍵（用 `KeyboardEvent.code`，不用 `key`，避免注音輸入法與鍵盤配置干擾）：lane 0 `KeyW`、1 `KeyE`、2 `KeyD`、3 `KeyC`、4 `KeyX`、5 `KeyZ`、6 `KeyA`、7 `KeyQ`、8 `KeyS`。數字鍵盤預設：0 `Numpad8`、1 `Numpad9`、2 `Numpad6`、3 `Numpad3`、4 `Numpad2`、5 `Numpad1`、6 `Numpad4`、7 `Numpad7`、8 `Numpad5`。
- 判定：完美 ±45 ms、良好 ±90 ms、可 ±135 ms，以外失誤；長按放開尾端 ±135 ms。
- 普通譜：只有 tap，沒有 hold、slide、同時按。困難譜：同時按最多 2 鍵，`sections` 標為 chorus 的段落內最多 4 鍵；同時按只來自「太鼓 S＋同一拍的歌詞或伴奏」。歌詞音符一律依序。
- 歌詞音符的 lane 照寫定的音節，時間照聽到的；被吞的音節仍出音符。
- 〈黑潮之刃〉時間基準音檔：`~/octaink/music/raw/suno_rec/finale_A_suno_rec1.wav`；BPM 156；歌詞行時間：`~/octaink/game/finale/lyrics_finale.json`；MV：YouTube `K3iyoi9aNKs`。
- 主題 `dark`｜`light`：第一次照 `prefers-color-scheme`。暗＝濃墨底、音符宣紙白＋朱紅；亮＝宣紙底、音符濃墨＋朱紅。
- 設定存 LocalStorage，鍵 `rarein.settings.v1`；讀不到或壞掉時用預設值，不得拋錯。偏移值鍵盤、觸控各一份。
- 圖一律 WebP；MIT 授權 `Copyright (c) 2026 林亞澤 (Yaze Lin)`；頁尾推廣件照 promo-footer skill；不放真實個資。
- 對外文字（README、介面字）正體中文、全形標點、無 emoji，交稿前跑 `speak-tw`。
- 提交一律逐檔 `git add <路徑>`，不用 `git add -A`。

## Review Focus

1. 按住鍵時作業系統送出的重複 keydown（`event.repeat`）不得算成新的點按，否則長按會變連打。→ Task 4 測試。
2. 分頁切到背景或手機鎖螢幕後回來：要自動暫停，回來從暫停畫面繼續，不得音畫錯位。→ Task 6 測試。
3. 手機手指按住一片扇形後滑進別片、或 `touchcancel`：滑動判定要接得上，長按在 cancel 時算放開，不得卡住。→ Task 4 測試。
4. 在 Larch iframe 裡還沒點過畫面時按鍵沒反應、聲音不出：開始畫面一定要先點，點了才解鎖聲音與鍵盤焦點。→ Task 9 測試。
5. LocalStorage 被擋（iframe 分區、無痕模式）或存了舊版、壞掉的 JSON：用預設值照常玩。→ Task 5 測試。

---

## 檔案結構（新 repo `~/rarein`）

```
vendor/octaink/            octaink 的 src/core、src/renderer 複本＋SOURCE.md（來源 commit）
src/core/lexicon.ts        音節 ↔ 字典詞條、片語組字
src/core/chart.ts          譜面型別、載入、檢查器
src/core/judge.ts          判定（tap、hold、slide）、計分
src/input/keymap.ts        換鍵、預設組、衝突對調
src/input/keyboard.ts      鍵盤事件 → lane 按下／放開
src/input/touch.ts         觸控座標 → lane、多指追蹤
src/settings.ts            設定讀寫（主題、偏移、鍵）
src/audio/clock.ts         Web Audio 播放與歌曲時間
src/render/theme.ts        暗亮色票
src/render/glyphTextures.ts 墨文 SVG → PixiJS 貼圖
src/render/stage.ts        八角、音符、中央墨環、滑動路線、寫字
src/screens/select.ts      選歌（看 MV／普通／困難）、開始點擊閘
src/screens/play.ts        遊戲迴圈、暫停、結算
src/screens/practice.ts    試按、跟拍、偏移、換鍵、主題
src/screens/mv.ts          YouTube 嵌入
src/embed.ts               偵測 Larch iframe
editor/                    做譜調整台（只在 dev 伺服器存檔）
songs/heichao/             song.json、normal.json、hard.json、song.mp3
tools/                     align.py、drums.py、chart_gen.py
tests/                     vitest 單元測試；tests/e2e/ Playwright
```

---

### Task 1: 開 repo、打包 octaink 繪製程式

**Files:**
- Create: `package.json`、`tsconfig.json`、`vite.config.ts`、`index.html`、`LICENSE`、`README.md`、`.gitignore`、`vendor/octaink/**`、`vendor/octaink/SOURCE.md`、`tests/vendor.test.ts`、`.github/workflows/pages.yml`

**Interfaces:**
- Produces: `import { renderGlyph } from '../vendor/octaink/renderer/svg-renderer'`、`import { semanticSequence, DICTIONARY } from '../vendor/octaink/core/semantic'`、`vendor/octaink/core/semantic-dictionary.json`

- [ ] **Step 1:** `mkdir ~/rarein && git init`；複製 `~/octaink/src/core`、`~/octaink/src/renderer` 到 `vendor/octaink/`（只複製非測試檔），`SOURCE.md` 寫來源 commit（`git -C ~/octaink rev-parse HEAD`）與「不要直接改，改 octaink 再重拷」。
- [ ] **Step 2: 寫失敗測試** `tests/vendor.test.ts`：

```ts
test('時間外側頓筆的字形畫得出來', () => {
  const [g] = semanticSequence([DICTIONARY[0].outer[1]['zh-TW']])
  const svg = renderGlyph(g, {}, { transparent: true })
  expect(svg.startsWith('<svg')).toBe(true)
  expect(svg).toContain('</svg>')
})
```

- [ ] **Step 3:** `npm i pixi.js@^8 && npm i -D typescript@~5.9 vite@^7 vitest@^3 playwright @types/node`；設定 tsconfig strict、vite `base: './'`。
- [ ] **Step 4:** `npx vitest run` → PASS；`npx tsc --noEmit` → 無錯。
- [ ] **Step 5:** Pages workflow：typecheck → test → build → 部署 `dist/`。LICENSE MIT。README 先寫一段說明＋本機開發指令。
- [ ] **Step 6:** 逐檔 add、commit；`gh repo create yazelin/rarein --public --source . --push`（作者 12-21 已同意公開）；到 Settings 把 Pages 來源設成 GitHub Actions。

---

### Task 2: 音節字典與片語組字

**Files:**
- Create: `src/core/lexicon.ts`、`tests/lexicon.test.ts`

**Interfaces:**
- Produces:
  - `type Entry = { dimension: number; side: 'inner'|'outer'; terminal: number; zh: string }`
  - `syllableEntry(s: string): Entry | null`（`ha` 回 `null`；字典外拋錯）
  - `laneOf(s: string): number`（`ha` → 8）
  - `phraseGlyphs(syllables: string[]): Glyph[]`：一個片語組成一個字；同一方位同一側放不下（已有延伸又來一個延伸，或已有壓痕又來壓痕）就開新字；`ha` 讓下一個詞那個方位帶 `negate`。

- [ ] **Step 1: 寫失敗測試**

```ts
test('子音決定方位', () => {
  expect(laneOf('kin')).toBe(0); expect(laneOf('ten')).toBe(1)
  expect(laneOf('sa')).toBe(2);  expect(laneOf('ri')).toBe(3)
  expect(laneOf('la')).toBe(7);  expect(laneOf('ha')).toBe(8)
})
test('n 結尾是內側', () => {
  expect(syllableEntry('kin')).toMatchObject({ dimension: 0, side: 'inner', terminal: 4 })
  expect(syllableEntry('ki')).toMatchObject({ dimension: 0, side: 'outer', terminal: 4 })
})
test('ai、ei 母音', () => {
  expect(syllableEntry('sai')!.terminal).toBe(6); expect(syllableEntry('kei')!.terminal).toBe(7)
})
test('〈黑潮之刃〉155 個音節全都查得到', () => {
  const all = lyrics.lines.flatMap(l => l.say.replace(/,/g, ' ').split(/\s+/).filter(Boolean))
  expect(all).toHaveLength(155)
  for (const s of all) expect(() => laneOf(s)).not.toThrow()
})
test('片語組字：ha 讓下一詞帶否定、衝突就分字', () => {
  const gs = phraseGlyphs(['tei', 'ha', 'le'])
  expect(gs.some(g => g.sectors[7].modifier?.negate)).toBe(true)
  expect(phraseGlyphs(['la', 'la']).length).toBe(2)
})
```

（測試把 `~/octaink/game/finale/lyrics_finale.json` 複製到 `tests/fixtures/` 讀取。）

- [ ] **Step 2:** 跑 → FAIL。
- [ ] **Step 3:** 實作。反查表照 `~/octaink/tools/inkspeak.py` 的規則，從 `semantic-dictionary.json` 建出（terminal 0 不列）。組字用 vendor 的 `StackedSector`／`gestureStack`：壓痕類＝筆勢 1、2，延伸類＝3–7。
- [ ] **Step 4:** 跑 → PASS。
- [ ] **Step 5:** commit。

---

### Task 3: 譜面格式與檢查器

**Files:**
- Create: `src/core/chart.ts`、`tests/chart.test.ts`

**Interfaces:**
- Produces:
  - `type Note = { t: number; lane: number; type: 'tap'|'hold'|'slide'; len?: number; path?: number[]; kind: 'lyric'|'ha'|'drum'|'inst'; syl?: string; island?: boolean; group?: string; line?: number; phrase?: number }`
  - `type Song = { id: string; title: string; artist: string; bpm: number; offset: number; audio: string; youtube?: string; duration: number; lines: { t0: number; t1: number; text: string; say: string }[]; sections: { from: number; to: number; kind: 'verse'|'chorus'|'bridge'|'other' }[] }`
  - `type Chart = { song: string; level: 'normal'|'hard'; notes: Note[] }`
  - `validateChart(chart: Chart, song: Song): string[]`（回傳錯誤訊息清單，空＝通過）

- [ ] **Step 1: 寫失敗測試**（每條一個 test，各造一份最小譜）：
  - 普通譜出現 `hold`／`slide`／兩個音符同 `t`（差 < 10 ms）→ 各有錯誤訊息。
  - `kind: 'lyric'` 的 `lane !== laneOf(syl)` → 錯；`kind: 'ha'` 的 lane ≠ 8 → 錯。
  - `t` 不遞增、`t < 0`、`t + (len ?? 0) > song.duration` → 錯。
  - 困難譜同一 `group` 超過 2 個音符、且不在 chorus section 時間內 → 錯；在 chorus 內 4 個 → 通過、5 個 → 錯。
  - 同時按的群組裡沒有 `drum` → 錯（同時按只來自太鼓＋同拍）。
  - `slide` 的 `path` 相鄰兩格必須是八角上相鄰的角或經過中央（`[0,8,4]` 可、`[0,3]` 不可）。
  - 一份合法的普通譜與困難譜 → `[]`。
- [ ] **Step 2:** 跑 → FAIL。**Step 3:** 實作。**Step 4:** PASS。**Step 5:** commit。

---

### Task 4: 判定、按鍵、觸控

**Files:**
- Create: `src/core/judge.ts`、`src/input/keymap.ts`、`src/input/keyboard.ts`、`src/input/touch.ts`、`tests/judge.test.ts`、`tests/input.test.ts`

**Interfaces:**
- Consumes: `Note`（Task 3）
- Produces:
  - `type Grade = 'perfect'|'great'|'good'|'miss'`；`WINDOWS = { perfect: 0.045, great: 0.09, good: 0.135 }`
  - `class Judge { constructor(notes: Note[]); press(lane: number, t: number): JudgeEvent | null; release(lane: number, t: number): JudgeEvent | null; tick(t: number): JudgeEvent[]; score(): { grades: Record<Grade, number>; combo: number; maxCombo: number; accuracy: number } }`，`JudgeEvent = { note: Note; grade: Grade; delta: number }`
  - `type KeyMap = string[]`（長度 9，索引＝lane，值＝`KeyboardEvent.code`）；`DEFAULT_KEYS`、`NUMPAD_KEYS`；`rebind(map: KeyMap, lane: number, code: string): KeyMap`（code 已被別的 lane 用就對調）
  - `attachKeyboard(target: EventTarget, getMap: () => KeyMap, on: { down(lane: number): void; up(lane: number): void }): () => void`
  - `laneAt(x: number, y: number, cx: number, cy: number, centerRadius: number): number`；`attachTouch(el: HTMLElement, geometry: () => { cx: number; cy: number; centerRadius: number }, on: 同上): () => void`

- [ ] **Step 1: 寫判定測試**：
  - tap：差 0.03 → perfect、0.08 → great、0.13 → good、超過 0.135 未按 → `tick` 回 miss。
  - 按錯 lane 不吃別的音符；同 lane 兩個音符只吃最早未判的。
  - hold：按下 perfect 後，`release` 在尾端 ±0.135 內 → 該 hold 尾判不失誤；提早 0.3 放開 → miss。
  - slide `[0,1,2]`、len 0.6：時間平均分成 0.0／0.3／0.6，每格在 ±0.135 內按到 → 成功；漏中間一格 → miss。
  - combo 遇 miss 歸零；`accuracy` = (perfect×1 + great×0.7 + good×0.4) ÷ 音符數。
- [ ] **Step 2: 寫輸入測試**：
  - `rebind(DEFAULT_KEYS, 0, 'KeyE')` → lane 0 變 `KeyE`、lane 1 變 `KeyW`。
  - `attachKeyboard`：送 `keydown {code:'KeyW'}` → `down(0)`；再送 `repeat: true` 的 keydown → 不再呼叫；`keyup` → `up(0)`；不在 map 裡的鍵不呼叫且不 `preventDefault`。（Review Focus 1）
  - `laneAt`：中心 (0,0)、正上 (0,−100) → 0；右 (100,0) → 2；左上 (−70,−70) → 7；距中心 < centerRadius → 8。
  - `attachTouch`（jsdom 模擬 TouchEvent）：手指在 lane 0 按下再移到 lane 1 → `up(0)`、`down(1)`；`touchcancel` → 該指所在 lane `up`。（Review Focus 3）
- [ ] **Step 3:** 跑 → FAIL。**Step 4:** 實作（vitest 環境設 jsdom 給 input 測試）。**Step 5:** PASS。**Step 6:** commit。

---

### Task 5: 設定

**Files:**
- Create: `src/settings.ts`、`tests/settings.test.ts`

**Interfaces:**
- Consumes: `KeyMap`、`DEFAULT_KEYS`（Task 4）
- Produces: `type Settings = { theme: 'dark'|'light'; keys: KeyMap; offset: { keyboard: { judge: number; visual: number }; touch: { judge: number; visual: number } } }`（毫秒）；`loadSettings(storage: Storage | null, prefersDark: boolean): Settings`；`saveSettings(storage: Storage | null, s: Settings): void`；鍵名 `rarein.settings.v1`

- [ ] **Step 1: 寫失敗測試**：沒有存過 → theme 照 `prefersDark`、keys＝預設、偏移全 0；存了壞 JSON、`storage` 為 null、`getItem` 拋錯 → 都回預設不拋錯（Review Focus 5）；存了缺欄位的舊資料 → 缺的補預設；keys 長度不是 9 或有重複 → 改用預設鍵；`saveSettings` 在 `setItem` 拋錯時不拋錯。
- [ ] **Step 2–4:** FAIL → 實作 → PASS。**Step 5:** commit。

---

### Task 6: 播放時鐘

**Files:**
- Create: `src/audio/clock.ts`、`tests/clock.test.ts`

**Interfaces:**
- Produces: `class SongClock { constructor(ctx: AudioContext, buffer: AudioBuffer); play(from?: number): void; pause(): void; get time(): number; get playing(): boolean; onEnded?: () => void }`。`time` 以 `ctx.currentTime` 推算、扣掉 `ctx.outputLatency`（無此屬性時當 0）；判定偏移在 play 畫面套，不在時鐘裡。
- Produces: `autoPauseOnHidden(doc: Document, clock: SongClock, onPaused: () => void): () => void`

- [ ] **Step 1: 寫失敗測試**（假 AudioContext，手動推 `currentTime`）：play(10) 後推 2 秒 → time 12；pause 後再推 → 不變；再 play → 從 12 接續；`visibilitychange` 變 hidden → 自動 pause 並呼叫 onPaused（Review Focus 2）。
- [ ] **Step 2–4:** FAIL → 實作 → PASS。**Step 5:** commit。

---

### Task 7: 做〈黑潮之刃〉的譜（工具＋底稿）

**Files:**
- Create: `tools/align.py`、`tools/drums.py`、`tools/chart_gen.py`、`tools/README.md`、`songs/heichao/song.json`、`songs/heichao/song.mp3`、`songs/heichao/syllables.json`、`songs/heichao/normal.json`、`songs/heichao/hard.json`、`tests/songs.test.ts`

**Interfaces:**
- Consumes: `Song`、`Chart`、`validateChart`（Task 3）；`laneOf`（Task 2）
- Produces: `songs/<id>/` 三個 JSON 照 Task 3 型別；`syllables.json` ＝ `[{ line, phrase, syl, t, heard: boolean }]`

- [ ] **Step 1: 歌檔**：`ffmpeg -i finale_A_suno_rec1.wav` → `song.mp3`（128k 立體聲），181.0 秒起 0.2 秒淡出到靜音，蓋掉 181.17 秒的雜音。`song.json` 填：bpm 156、`youtube: 'K3iyoi9aNKs'`、lines 從 `lyrics_finale.json` 帶入、duration 實測。`sections` 依 `~/octaink/docs/heiren/finale-song.md` 歌詞表的段落標出各行屬於 verse／chorus／bridge（Chorus 1、Chorus 2、Final Chorus 標 chorus）。
- [ ] **Step 2: `tools/align.py <wav> <song.json> <out syllables.json>`**：`pip install --user demucs`，分出人聲，在每行 `[t0−0.15, t1+0.15]` 內抓人聲起音點（能量突增，同 `~/octaink/game/finale/onsets.py` 的做法換成人聲音軌）。起音點數＝音節數就依序配；多了取最強的 N 個；少了（被吞）在缺的位置照鄰近音節間距、吸附到 1/2 拍補上，`heard: false`。印出每行配對狀態，`heard: false` 的列出來給作者聽。
- [ ] **Step 3: `tools/drums.py`**：沿用 `onsets.py` 的低頻偵測，只留強度前段的鼓點，吸附到 156 BPM 的 1/2 拍，輸出秒數清單。
- [ ] **Step 4: `tools/chart_gen.py <song dir>`** 依規格表產兩份譜：
  - 普通：每個音節一個 tap（lane＝`laneOf`，`ha` → 8），下一個字 `island: true`。
  - 困難：普通的全部；n 結尾音節改 hold（長度到下一音節前 1/4 拍，不足 0.25 秒維持 tap）；鼓點 → lane 8 tap，與歌詞音節差 ≤ 1/4 拍時吸附到同一時間並設同一 `group`；伴奏：歌詞間隔 ≥ 2 拍的空檔，依 1/2 拍補角上 tap，左右交替、相鄰兩個 lane 差不超過 3 格；每個 chorus 結尾一拍起放一個繞一圈 slide（path `[0,1,2,3,4,5,6,7]`、len 4 拍）；歌詞空檔 ≥ 4 拍處放一個沿邊 slide（3 格、2 拍）。產完套 `validateChart` 規則（Python 版同等檢查或呼叫 `npx tsx`），不過就報錯停下。
- [ ] **Step 5: 寫測試** `tests/songs.test.ts`：讀 `songs/heichao/*.json`，`validateChart` 兩份都回 `[]`；普通譜音符數 ≥ 155；困難譜音符數 > 普通 × 1.5。
- [ ] **Step 6:** 跑 → PASS。commit（mp3 一起，約 3 MB）。

---

### Task 8: 畫面（PixiJS）

**Files:**
- Create: `src/render/theme.ts`、`src/render/glyphTextures.ts`、`src/render/stage.ts`、`tests/theme.test.ts`

**Interfaces:**
- Consumes: `Note`、`Settings['theme']`、`phraseGlyphs`、vendor `renderGlyph`
- Produces:
  - `THEMES: Record<'dark'|'light', { paper: number; ink: number; accent: number; noteFill: number; dim: number }>`（暗：paper 濃墨、noteFill 宣紙白、accent 朱紅；亮：paper 宣紙、noteFill 濃墨、accent 朱紅）
  - `glyphTexture(glyph: Glyph, theme: 'dark'|'light', size: number): Promise<Texture>`（SVG → Image → Texture，快取鍵＝glyph JSON＋theme＋size）
  - `class Stage { constructor(app: Application, theme: 'dark'|'light'); layout(w: number, h: number): { cx: number; cy: number; radius: number; centerRadius: number }; setTheme(t): void; render(notes: Note[], songTime: number, approach: number): void; flash(lane: number, grade: Grade): void; writeStroke(note: Note, missed: boolean): void; showLineGlyph(glyphs: Glyph[]): void }`

- [ ] **Step 1: 寫失敗測試**（theme.test）：兩套主題 noteFill 與 paper 對比度 ≥ 4.5；accent 兩套都是朱紅系。
- [ ] **Step 2–3:** FAIL → 實作 theme → PASS。
- [ ] **Step 4:** 實作 Stage：
  - 八角半徑取短邊 0.42；角音符從中心沿 `bearing(lane)` 走到角，`approach` 普通 1.2 秒、困難 0.9 秒；中央音符是外圈墨環在 `approach` 內收到 `centerRadius`。
  - 歌詞音符畫該音節筆勢的小字形貼圖；伴奏音符畫墨點；`island` 音符兩側加斷口；同 `group` 的音符用朱紅細線相連；hold 拖墨尾；slide 先畫淡墨路線，☆ 沿路線走。
  - `writeStroke`：該角寫出筆勢，漏按時用淡墨；一行唱完呼叫 `showLineGlyph` 在中央淡入整行的字。
  - 墨暈濾鏡：`devicePixelRatio > 2` 或觸控裝置且掉格時自動關。
- [ ] **Step 5:** `npm run dev` 開暫時的 `?stage-demo` 頁，用假時間跑 10 秒自動輪播各類音符，截圖暗、亮各一張自己看：八個角位置正確（0 在正上）、字形沒旋轉、音符看得清楚。
- [ ] **Step 6:** commit。

---

### Task 9: 選歌、遊戲、看 MV、Larch 嵌入

**Files:**
- Create: `src/main.ts`、`src/embed.ts`、`src/screens/select.ts`、`src/screens/play.ts`、`src/screens/mv.ts`、`src/songs.ts`、`tests/embed.test.ts`
- Modify: `index.html`

**Interfaces:**
- Consumes: Task 2–8 全部
- Produces: `inLarch(win: Window): boolean`（`win.self !== win.top` 或網址帶 `?larch=1`）；`listSongs(): Promise<Song[]>`（讀 `songs/index.json`）；畫面路由 `#/`、`#/play/<id>/<level>`、`#/mv/<id>`、`#/practice`

- [ ] **Step 1: 寫失敗測試**：`inLarch` 在 iframe 模擬與 `?larch=1` 回 true、一般視窗回 false。
- [ ] **Step 2–3:** FAIL → 實作 → PASS。
- [ ] **Step 4:** 實作：
  - 開始畫面：全螢幕一個「點一下開始」，點了才建立 AudioContext、`focus()` 遊戲畫布（Review Focus 4）。
  - 選歌：每首一張卡，三個鈕「看 MV」「普通」「困難」，另有「練習與設定」。
  - 遊戲：套判定偏移（依最近一次輸入是鍵盤或觸控選那一份）與畫面偏移；暫停鈕在畫面角落，Esc 暫停；暫停畫面「繼續／重來／回選歌」；結算顯示四種判定數、最大連擊、準確率。
  - 看 MV：`https://www.youtube-nocookie.com/embed/K3iyoi9aNKs`，有返回鈕。
  - 在 Larch 裡隱藏頁頭頁尾；不在 Larch 時頁尾放推廣件（照 promo-footer skill）。
- [ ] **Step 5:** commit。

---

### Task 10: 練習試按頁

**Files:**
- Create: `src/screens/practice.ts`、`src/core/calibrate.ts`、`tests/calibrate.test.ts`

**Interfaces:**
- Consumes: `Stage`、`Judge`、`rebind`、`DEFAULT_KEYS`、`NUMPAD_KEYS`、`loadSettings`／`saveSettings`
- Produces: `suggestOffset(deltas: number[]): number`（毫秒；取中位數、去掉最大最小各 10%，少於 8 筆回 0）；`practiceChart(bpm: number, bars: number): Note[]`（九個位置輪流＋一組 hold＋一組 slide）

- [ ] **Step 1: 寫失敗測試**：`suggestOffset([20,22,25,18,21,300,19,23,20,24])` → 21（極端值被去掉）；7 筆 → 0；`practiceChart(120, 4)` 九個 lane 都出現、含 1 個 hold 與 1 個 slide、`validateChart` 以困難規則通過。
- [ ] **Step 2–3:** FAIL → 實作 → PASS。
- [ ] **Step 4:** 實作頁面：試按區（按鍵或點扇形，角亮起並顯示鍵名）；跟拍練習（120 BPM 鼓點循環，顯示每下早晚毫秒與分布條）；「套用建議值」與判定偏移滑桿（1 ms 一格，±200）、畫面偏移滑桿；換鍵（點位置→按新鍵，衝突對調，「鍵盤預設」「數字鍵盤」「回復預設」）；主題切換當場生效；手機隱藏換鍵區。全部即時存設定。
- [ ] **Step 5:** commit。

---

### Task 11: 做譜調整台

**Files:**
- Create: `editor/index.html`、`editor/editor.ts`、`vite-plugin-save-chart.ts`、`tests/save-chart.test.ts`
- Modify: `vite.config.ts`

**Interfaces:**
- Consumes: `Chart`、`Song`、`validateChart`
- Produces: dev 伺服器端點 `POST /__save-chart?song=<id>&level=<normal|hard>`（body＝Chart JSON；先 `validateChart`，有錯回 400 與錯誤清單；只允許寫 `songs/<id>/<level>.json`，id 只接受 `[a-z0-9-]+`）。`vite build` 不帶 editor。

- [ ] **Step 1: 寫失敗測試**：插件處理函式收到 id `../x` → 400；不合法譜 → 400 帶訊息；合法 → 寫檔、回 200，寫出的檔與 body 相同。
- [ ] **Step 2–3:** FAIL → 實作 → PASS。
- [ ] **Step 4:** 實作調整台：波形（從 song.mp3 解碼取峰值）＋時間軸、九條 lane 軌、拖曳音符時間（吸附 1/2 拍，按住 Shift 吸附 1/4 拍）、改 lane、刪除與新增、從游標處播放、存檔。檢查器錯誤直接標在音符上。存檔前備份舊檔成 `<level>.json.bak`（作者存的值是底稿，代理不覆蓋）。
- [ ] **Step 5:** commit。

---

### Task 12: 瀏覽器實測、部署、交試玩

**Files:**
- Create: `tests/e2e/play.spec.ts`、`tests/e2e/practice.spec.ts`、`tests/e2e/mobile.spec.ts`
- Modify: `README.md`

- [ ] **Step 1: 寫 e2e**（Playwright Chromium，假時鐘或縮短的測試譜）：
  - 開始畫面要先點才進選歌；選歌三個入口都打得開；看 MV 有 iframe 與返回。
  - 普通、困難各玩到結算：腳本照譜在正確時間送對應鍵，結算 miss＝0；故意晚 200 ms 送 → 全 miss。
  - 長按（keydown 不放、repeat 事件）、同時按、滑動各一次判定正確。
  - 分頁切到 hidden → 進暫停畫面。
  - 練習頁：九鍵試按都亮；換鍵 lane 0 改成 `KeyE` 後 lane 1 變 `KeyW`、遊戲裡用新鍵按得中；回復預設；主題切換後重新整理仍保留。
  - LocalStorage 被停用（`page.addInitScript` 讓 `localStorage` 拋錯）仍能開始遊戲。
  - 手機（iPhone 13 橫向、Pixel 7 直向模擬）：觸控點扇形打得中；換鍵區不顯示。
  - `?larch=1` 不顯示頁頭頁尾。
- [ ] **Step 2:** `npx playwright test` → 全 PASS。
- [ ] **Step 3:** README 補：玩法、按鍵表、練習頁、如何加新歌（放歌、跑三支工具、調整台修、試玩）、授權、頁尾推廣件。跑 `speak-tw README.md`。
- [ ] **Step 4:** push，等 Pages workflow 綠燈，用公開網址開一次、手機實機（或模擬）點一次。
- [ ] **Step 5:** 實測清單（每個按鈕、拖曳、返回實際操作過）寫進 `docs/試玩前實測.md`，連同 `align.py` 的 `heard: false` 清單一起交作者：請他聽一遍音節對位，再玩普通、困難。Larch 網頁遊戲卡上傳等作者點頭。
