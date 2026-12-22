// 墨律開場：一卷手卷。A 是書房（第一幕，固定鏡頭），B 是由草堂一路往左展開的長卷：
// 草堂寫信 → 雨中村落 → 溪谷（老樹與鳥、荷與蛙、竹林）→ 河口入海 → 往下沉進深海 → 墨群與八角環。
// 畫面是時間 t 的函數（除了哼歌的音量），同一個 t 永遠畫出同一格。
import { mk, draw, drawSeq, mass, blot, qpts } from './lemo/ink.js';
import { ridgeFn, cun, cliff, pine, reed, ripple, vn2 } from './lemo/land.js';
import { clamp, lerp, ss, eo, eio, mulberry, track, hash, vnoise } from './lemo/lib.js';
import { layer } from './paper.js';
let ENG = null;
import * as P from './paint.js';

const seg = (t, a, b) => clamp((t - a) / (b - a));
export const T = { stickPaint: 1.2, grind: 2.6, lift: 5.2, form: 5.45, fall: 5.6, hit: 5.95, push: 6.2, bloom: 10.2, bloomEnd: 12.9, writer: 12.0, rain: 28.2, stream: 32.4, sea: 45, sink: 49.6, swarm: 55.6, ring: 56.6, corner: 59.0, open: 66.6, end: 75.8 };
// 墨群的歌 swarm.mp3：八個角各落在歌裡一個明顯的音頭上（起音強度的峰值，見 tools/beats.py、shots/v4/beats.png）。
// 間隔不平均：歌本身就是長音、短音交錯，照歌走，不硬排成等距。
export const SW0 = 58.5, BEATS = [0.522, 2.043, 3.019, 3.564, 3.947, 5.062, 5.457, 6.583];

// ---------- 版面常數 ----------
const STONE = [520, 812], STICK_B = [585, 792], STICK_A = [690, 420];
const LIFT = [340, -128];                     // 墨條提起後的位移：筆尖到 (925, 664)
export const DROP_DEF = [934, 842];
// 互動狀態（main.ts 每格更新）：rt 真實時間、ct 不會停的環境時鐘（墨群繞行用）、其餘是玩家觸發的事件時間
/**
 * 互動狀態（main 寫、畫面讀）。
 * @typedef {{ x: number, y: number, r: number, d?: number, a?: number, kind?: string, len?: number, screen?: boolean, pale?: boolean }} StoryHint
 * @type {{ rainHits: Array<{ x: number, y: number, t: number }>, rt: number, ct: number, grindA: number, grindK: number, drop: number[], birdT: number, frogT: number[], bambooT: number,
 *   sinkX: number, whaleX: number, whaleTurn: number, sonar: Array<{ x: number, y: number, t: number }>, wash: number[], litCt: number[], hint: StoryHint | null, firstT: number, port: boolean, judge: number[] }}
 */
export const I = { rainHits: [], rt: 0, ct: 0, grindA: 0, grindK: 0, drop: DROP_DEF.slice(), birdT: 1e9, frogT: [], bambooT: 1e9, sinkX: 0, whaleX: 0, whaleTurn: 0, sonar: [], wash: [1e9, 1e9, 1e9, 1e9, 1e9, 1e9], litCt: [], hint: null, firstT: 1e9, port: false, judge: [0, 0, 0, 0, 0, 0, 0, 0] };
const DROP_AT = I.drop;
const I0 = JSON.stringify(I);
/** 重看故事：互動狀態回到開頭（直式與否、墨滴落點的陣列照舊沿用）。 */
export function resetI() { const f = JSON.parse(I0); for (const k of Object.keys(f)) { if (k === 'port') continue; if (k === 'drop') { I.drop[0] = f.drop[0]; I.drop[1] = f.drop[1]; } else I[k] = f[k]; } }
const RING_C = [960, 468], RING_R = 292;
const WRITER = [9772, 800], WS = .86;
export const SELF_START = 30.2;

let A = null, B = null, CACHE = {};

// ---------- 建場景（一次） ----------
/** 場景分成一小步一小步畫（generator：每個 yield 是一步），預載時每做幾步就讓出畫面，主執行緒不會一次卡很久。 */
export function* buildGen() {
  A = {}; B = {};
  yield 1;
  // 書房
  A.window = layer(1090, 0, 760, 720, 1.2); yield* P.moonWindowGen(A.window, 1452, 338, 262, 3);
  yield 2;
  A.desk = layer(0, 820, 1920, 260, 1.6); P.desk(A.desk, 902, 5);
  yield 3;
  A.stone = layer(300, 700, 460, 210, 1.8); P.inkstone(A.stone, STONE[0], STONE[1], 7);
  yield 4;
  A.brush = layer(1150, 780, 700, 140, 1.6); P.brushOnDesk(A.brush, 1330, 870, 9);
  yield 5;
  A.stick = layer(500, 360, 300, 470, 1.6, true); P.inkStick(A.stick, STICK_B[0], STICK_B[1], STICK_A[0], STICK_A[1], 64, 11);
  yield 6;
  { const ax = STICK_A[0] - STICK_B[0], ay = STICK_A[1] - STICK_B[1], Ls = Math.hypot(ax, ay), ux = ax / Ls, uy = ay / Ls; P.xuSeal(A.stick.ink.col, STICK_B[0] + ux * (Ls - 68), STICK_B[1] + uy * (Ls - 68), 40, Math.atan2(uy, ux) + Math.PI / 2, .95, 4); }
  yield 7;
  // 長卷：遠山（整卷）
  B.far = layer(1000, 0, 9800, 1000, .5);
  yield 8;
  const far = ridgeFn([[10300, 260, 150], [9900, 330, 140], [9400, 220, 160], [8800, 300, 140], [8200, 200, 180], [7600, 340, 150], [6900, 250, 170], [6200, 360, 160], [5500, 230, 150], [4800, 300, 160], [4200, 180, 140], [3600, 110, 160], [2700, 70, 200], [1700, 90, 160]], 640, 3, 26);
  yield 9;
  yield* P.rangeGen(B.far, 1000, 10800, 0, 1000, far, { depth: 260, tone: .13, rim: .5, rimW: 22, mist: .95, seed: 3, res: .5 });
  yield 10;
  { const c = B.far.ink.wet; c.save(); c.globalCompositeOperation = 'destination-out'; mass(c, [[9520, 560], [9826, 400], [10140, 566], [10120, 820], [9540, 820]], 1, 10, 5); c.restore(); }
  yield 11;
  // 草堂（寫信的人另外畫在動態層）
  B.hut = layer(9100, 300, 1400, 640, 1.4);
  yield 12;
  P.thatchRoof(B.hut, 9560, 10090, 9826, 410, 560, 566, 21);
  yield 13;
  P.post(B.hut, 9606, 574, 800, 13, 3); P.post(B.hut, 10040, 578, 800, 13, 4);
  yield 14;
  draw(B.hut.ink, mk([[9520, 803], [9800, 800], [10130, 798]], { w: 12, tone: .8, side: .8, darkDir: [0, 1], dry: .5, wet: .5, prof: 'even', seed: 7 }));
  yield 15;
  mass(B.hut.ink.wet, [[9520, 806], [10130, 800], [10110, 840], [9540, 846]], .2, 5, 7, [0, 800, 0, 846, 1, .3]);
  yield 16;
  // 矮几與信紙
  draw(B.hut.ink, mk([[9872, 731], [9950, 728], [10020, 727]], { w: 9, tone: .88, side: .7, darkDir: [0, 1], dry: .4, wet: .4, prof: 'even', seed: 8 }));
  yield 17;
  draw(B.hut.ink, mk([[9884, 734], [9882, 798]], { w: 6, tone: .8, dry: .5, prof: 'even', seed: 9 }));
  yield 18;
  draw(B.hut.ink, mk([[10008, 732], [10010, 798]], { w: 6, tone: .8, dry: .5, prof: 'even', seed: 10 }));
  yield 19;
  P.willow(B.hut, 10230, 806, 420, 31, -1);
  yield 20;
  for (let i = 0; i < 4; i++) P.rock(B.hut, 9460 + i * 60 + (i % 2) * 20, 818 + (i % 2) * 10, .45 + (i % 3) * .15, 300 + i);
  yield 21;
  // 村落（雨景：米點山、廟、茅屋、柳）
  B.village = layer(7500, 150, 2100, 930, 1);
  yield 22;
  // 米點山（米家山水）：圓頂、寬緩、高低不一；遠一層淡、近一層濃，米點橫向成排、聚在山頂往下漸稀
  const vb = ridgeFn([[9350, 300, 260], [8700, 380, 300], [7900, 250, 280]], 720, 14, 30);
  yield 23;
  yield* P.rangeGen(B.village, 7500, 9600, 150, 1080, vb, { depth: 300, tone: .13, rim: .35, rimW: 24, mist: 1.0, seed: 14 });
  yield 24;
  const vr = ridgeFn([[9180, 190, 230], [8350, 250, 210], [7800, 150, 190]], 760, 13, 22);
  yield 25;
  yield* P.rangeGen(B.village, 7500, 9600, 150, 1080, vr, { depth: 240, tone: .26, rim: .7, rimW: 14, mist: .85, seed: 13 });
  yield 26;
  for (const [hx, hw, n, tn] of [[8350, 170, 70, .6], [9180, 150, 52, .5], [7800, 120, 36, .45], [8700, 210, 40, .28]]) {
    const ridge = hx === 8700 ? vb : vr;
    for (let row = 0; row < 4; row++) { const xs = hx + (row % 2 ? 18 : -12); P.miDots(B.village, xs, ridge(xs) + 6 + row * 20, hw * (1 - row * .18), 26, Math.round(n / 4 * (1 - row * .2)), tn * (1 - row * .16), 400 + hx + row); }
  }
  yield 27;
  P.hut(B.village, 8040, 852, 190, 150, 51); P.hut(B.village, 8480, 836, 230, 170, 54); P.hut(B.village, 8820, 846, 150, 120, 52); P.hut(B.village, 9180, 856, 130, 110, 53);
  yield 28;
  P.willow(B.village, 8330, 846, 330, 33, 1);
  yield 29;
  for (const [x, y] of [[7640, 820], [8640, 790], [8990, 830]]) P.miDots(B.village, x, y - 120, 150, 110, 26, .55, x);   // 樹叢（點葉）
  yield 30;
  // 小橋
  draw(B.village.ink, mk([[8560, 900], [8640, 886], [8720, 900]], { w: 10, tone: .85, side: .7, darkDir: [0, 1], dry: .45, wet: .4, prof: 'even', seed: 77 }));
  yield 31;
  // 溪（整條，從草堂前流到河口）
  B.stream = layer(3200, 720, 7600, 360, 1); P.stream(B.stream, 3300, 10700, 71);
  yield 32;
  for (let i = 0; i < 18; i++) { const x = 3500 + i * 390 + (i % 3) * 60; if (x > 9300 && x < 10200) continue; const up = i % 2; P.rock(B.stream, x, P.streamY(x) + (up ? -1 : 1) * P.streamW(x) / 2 + (up ? 4 : 16), .55 + (i % 4) * .18, 500 + i); }
  yield 33;
  // 溪谷：中景山（披麻皴＋苔點）、老樹、荷
  B.valley = layer(4200, 100, 3500, 800, 1);
  yield 34;
  // 遠的一層：幾座寬緩的山、很淡、霧重、不皴；近的一層：兩組主山，形狀各不同，皴與苔點只放在這兩組
  const back = ridgeFn([[4560, 230, 330], [5450, 330, 280], [6150, 190, 360], [6980, 300, 260], [7480, 170, 220]], 740, 9, 46);
  yield 35;
  yield* P.rangeGen(B.valley, 4200, 7700, 100, 900, back, { depth: 300, tone: .14, rim: .35, rimW: 26, mist: 1.0, seed: 9, xmask: x => clamp((7690 - x) / 260) * clamp((x - 4210) / 260) });
  yield 36;
  const mid = ridgeFn([[4880, 150, 150], [5160, 345, 150], [5330, 270, 95], [5600, 140, 170], [6700, 230, 140], [6930, 150, 110], [6380, 80, 140]], 800, 7, 34);
  yield 37;
  const midMask = x => clamp((7300 - x) / 240) * clamp((x - 4560) / 240) * (x > 5850 && x < 6250 ? clamp(Math.abs(x - 6050) / 200) : 1);
  yield 38;
  yield* P.rangeGen(B.valley, 4200, 7700, 100, 900, mid, { depth: 320, tone: .34, rim: .85, rimW: 13, mist: .7, seed: 7, xmask: midMask });
  yield 39;
  cun(B.valley.ink, { x0: 4820, x1: 5650, ridge: mid, tone: .34, cun: 2.4, moss: 1.1, seed: 7, cunLen: 1.3, mossR: 1.2 });
  yield 40;
  cun(B.valley.ink, { x0: 6560, x1: 7020, ridge: mid, tone: .3, cun: 1.8, moss: .8, seed: 8, cunLen: 1.0, mossR: .9 });
  yield 41;
  B.tree = layer(6750, 250, 1000, 700, 1.2); cliff(B.tree.ink, 7290, 872, 1.05, 91, 1); pine(B.tree.ink, 7400, 880, 1.25, 95, 0, 0, -1); P.rock(B.tree, 7600, 890, .8, 97);
  yield 42;
  B.lotus = layer(5550, 560, 1200, 520, 1.3); P.lotus(B.lotus, 6150, 950, 1.25, 101);
  yield 43;
  // 竹林：竹竿一層、竹葉三層（風來會晃）
  B.bamboo = layer(4300, -100, 1300, 1180, 1);
  yield 44;
  const stalks = [[4560, 26, .6, .55], [4700, 30, -.4, .9], [4840, 22, .9, .45], [4980, 34, .2, .95], [5130, 24, -.8, .6], [5290, 28, .5, .85], [5420, 18, -.3, .4]];
  yield 45;
  stalks.forEach(([x, w, lean, tone], i) => P.bambooStalk(B.bamboo, x, 1090, 200 + (i * 53) % 130, w, lean * 60, tone, 700 + i));
  yield 46;
  B.leaves = [];
  for (const k of [0, 1, 2]) { const L = layer(4300, -100, 1300, 1000, 1); B.leaves.push(L); for (const [i, [x, w, lean, tone]] of stalks.entries()) { if (i % 3 !== k) continue; for (let j = 0; j < 3; j++) { const y = 300 + j * 190 + (i * 47) % 80; P.bambooLeaves(L, x + lean * 60 * (1 - (y + 120) / 1210) + (j % 2 ? 40 : -40), y, .9 + tone * .3, 5 + (j % 2), j % 2 ? .35 : 2.6, tone * .95 + .1, 800 + i * 10 + j); } yield; } }
  yield 47;
  // 河口與海
  B.estuary = layer(1000, 300, 3600, 960, 1);
  yield 48;
  const isl = ridgeFn([[3950, 150, 120], [3420, 70, 110], [2350, 45, 90], [1500, 80, 120]], 660, 21, 10);
  yield 49;
  yield* P.rangeGen(B.estuary, 1000, 4600, 300, 900, isl, { depth: 90, tone: .2, rim: .7, rimW: 8, mist: .8, seed: 21, xmask: x => (x > 4300 ? 0 : 1) * clamp((4300 - x) / 150) });
  yield 50;
  const head = ridgeFn([[4450, 300, 200], [4150, 160, 160]], 860, 23, 16);
  yield 51;
  yield* P.rangeGen(B.estuary, 3700, 4600, 300, 1000, head, { depth: 180, tone: .42, rim: .85, rimW: 12, mist: .5, seed: 23, xmask: x => clamp((x - 3720) / 160) });
  yield 52;
  cun(B.estuary.ink, { x0: 3800, x1: 4560, ridge: head, tone: .38, cun: 1.4, moss: 1.4, seed: 23, cunLen: .7 });
  yield 53;
  draw(B.estuary.ink, mk([[1000, 662], [2200, 660], [3600, 664]], { w: 3, tone: .35, dry: .75, prof: 'even', seed: 41, gapLen: 2000 }), 1, .7);
  yield 54;
  P.seaWaves(B.estuary, 1000, 3900, 700, 1250, 121);
  yield 55;
  P.sailboat(B.estuary, 2420, 692, 1, 131); P.sailboat(B.estuary, 1700, 680, .6, 133);
  yield 56;
  // 深海：逐像素的連續墨暈，越下越濃；上段有幾道斜光（都在 seaBands 裡算）
  B.deep = layer(1700, 1050, 2400, 3800, .5);   // 往下多留 1100：結尾鏡頭（y 3350）底下、直式畫面都還在墨裡，不露出層的邊
  yield 57;
  yield* P.seaBandsGen(B.deep, 1700, 4100, 1150, 3000, 141);
  yield 58;
  B.whale = layer(2300, 1550, 1700, 650, .8); P.whale(B.whale, 3020, 1900, .92, 161);
  yield 59;
  // 轉身後的鯨：同一隻左右翻過來（以 x = 3100 為軸），點鯨時兩張交疊淡換
  B.whaleR = layer(2200, 1550, 1700, 650, .8); for (const c of Object.values(B.whaleR.ink)) { c.translate(6200, 0); c.scale(-1, 1); } P.whale(B.whaleR, 3020, 1900, .92, 161);
  yield 60;
  B.weed = layer(1700, 1900, 2400, 600, .7); P.seaweed(B.weed, 2000, 2420, 380, 1, 151); P.seaweed(B.weed, 3830, 2440, 300, .9, 152);
  yield 61;
  P.rock(B.weed, 1980, 2440, 2.2, 171); P.rock(B.weed, 3860, 2460, 1.8, 172);
  yield 62;
  // 直式畫面上下的延伸（只有直式才貼）：天上幾座很淡的高山與雲，近景一道水岸（蘆葦、石頭、水紋）
  B.skyP = layer(1000, -760, 9800, 1100, .35);
  yield 63;
  const hi = ridgeFn([[10500, 620, 300], [9900, 820, 260], [9200, 560, 280], [8500, 760, 300], [7700, 600, 260], [7000, 880, 320], [6200, 640, 280], [5400, 780, 300], [4700, 560, 260]], 300, 37, 40);
  yield 64;
  yield* P.rangeGen(B.skyP, 1000, 10800, -760, 340, hi, { depth: 420, tone: .1, rim: .45, rimW: 30, mist: 1.0, seed: 37, res: .35, xmask: x => clamp((x - 4300) / 500) });
  yield 65;
  P.clouds(B.skyP, 1200, 4400, -420, 260, 38);
  yield 66;
  B.foreP = layer(4100, 980, 6700, 720, .4); yield* P.foreshoreGen(B.foreP, 4200, 10700, 1040, 1700, 39);
  yield 67;
  // 寫信的人的筆畫
  B.writer = P.writerStrokes(WRITER[0], WRITER[1], WS, 41);
  yield 68;
  buildLetter(); buildRing();
  yield 69;

}
export function build() { for (const _ of buildGen()) { /* 一次畫完 */ } return { A, B }; }
/** 烘焙工作拆成一件一件，讓呼叫端每做一件就讓出畫面（預載時頁面不會卡死、能顯示進度）。 */
export function bakeJobs(eng) {
  ENG = eng;
  const jobs = [];
  for (const k of Object.keys(A)) jobs.push(() => eng.bake(A[k], 4.5, .85));
  for (const k of ['far', 'hut', 'village', 'stream', 'valley', 'tree', 'lotus', 'bamboo', 'estuary', 'deep', 'whale', 'whaleR', 'weed']) jobs.push(() => eng.bake(B[k], k === 'deep' || k === 'far' ? 7 : 5, .8));
  B.leaves.forEach(L => jobs.push(() => eng.bake(L, 5, .8)));
  for (const k of ['skyP', 'foreP']) jobs.push(() => eng.bake(B[k], 6, .8));
  for (let i = 0; i < 6; i++) jobs.push(() => haloSprite(i));   // 墨暈貼圖先算好，播放時第一次用到不會卡
  return jobs;
}
export function bakeAll(eng) { for (const j of bakeJobs(eng)) j(); }

// ---------- 信：寫在草堂左邊的空白（題跋的位置），一字一字寫上去；第三幕被雨洗開 ----------
// 信的文字是暫擬（作者可以換）。字形用 AR PL UKai 楷書子集，寫進乾層＋一點濕層，靠合成器暈開、吃紙齒。
export const LETTER_TEXT = ['見字如面', '雨要來了', '窗外竹子', '沙沙地響', '我邊寫邊', '哼那首歌'];
let LETTER = [];
const LT0 = 14.9, LT1 = 27.6;
function buildLetter() {
  const R = mulberry(77); LETTER = [];
  const x0 = 9446, dx = 50, y0 = 318, dy = 42;
  LETTER_TEXT.forEach((col, c) => [...col].forEach((ch, r) => {
    const cx = x0 - c * dx + (R() - .5) * 3, cy = y0 + r * dy + (R() - .5) * 3;
    const dl = 40 + R() * 110;
    const drip = mk([[cx + (R() - .5) * 8, cy + 10], [cx + (R() - .5) * 10, cy + 10 + dl * .5], [cx + (R() - .5) * 14, cy + 10 + dl]], { w: 5 + R() * 5, tone: .55, dry: .3, wet: .9, prof: 'cone', seed: 4000 + c * 50 + r });
    LETTER.push({ ch, cx, cy, drip, col: c, i: LETTER.length, rot: (R() - .5) * .06, sz: 33 + R() * 4 });
  }));
  const N = LETTER.length;
  LETTER.forEach((l, i) => { l.t0 = lerp(LT0, LT1, i / N); l.t1 = lerp(LT0, LT1, (i + .8) / N); l.wash = 28.3 + (l.cy - 318) / 170 * .9 + (l.i % 4) * .12; });
}
// 每個字先畫成一張小圖（60×52 設計單位，GLYPH_K 倍解析度），播放時只貼圖
const GLYPH_K = 2.4;
function glyph(L) {
  if (L.g) return L.g;
  const c = document.createElement('canvas'); c.width = Math.ceil(60 * GLYPH_K); c.height = Math.ceil(52 * GLYPH_K);
  const x = c.getContext('2d'); x.scale(GLYPH_K, GLYPH_K);
  x.fillStyle = '#000'; x.font = `${L.sz}px UKaiLetter`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(L.ch, 30, 26);
  return (L.g = c);
}
function drawLetter(D, t, noFade = false, col = -1) {
  const W = D.ctx.wet, Dr = D.ctx.dry;
  for (const L of LETTER) {
    if (t < L.t0) break;
    if (col >= 0 && L.col !== col) continue;
    const p = seg(t, L.t0, L.t1);
    const w = t < L.wash ? 1 : 1 - .8 * ss(seg(t, L.wash, L.wash + 2.4));
    const fade = noFade ? 1 : 1 - ss(seg(t, 31.0 + (L.i % 7) * .1, 33.4));
    if (fade <= 0) continue;
    const g = glyph(L);
    for (const [c, a, dx] of [[Dr, .9 * w, 0], [W, .32 + .4 * (1 - w), 1.5]]) {
      c.save(); c.translate(L.cx, L.cy); c.rotate(L.rot);
      c.globalAlpha = clamp(a * fade);
      const hh = Math.min(52, 4 + 50 * eo(p));            // 由上往下寫出來：只貼上半段
      const sy = GLYPH_K;
      c.drawImage(g, 0, 0, g.width, hh * sy, -30 + dx * (1 - w) * 3, -26 + (1 - w) * 6, 60, hh);
      c.restore();
    }
    if (w < .999) {
      draw(D.ctx, L.drip, ss(seg(t, L.wash, L.wash + 2.8)), .85 * fade);
      blot(W, L.cx + ((L.i * 7) % 5 - 2), L.cy + 4, 12 + 16 * eo(seg(t, L.wash, L.wash + 2.5)), .2 * fade, 0, 1, L.i);
    }
  }
  D.used.wet = D.used.dry = 1;
}

// ---------- 八角環 ----------
let RING = null;
const corner = k => { const a = -Math.PI / 2 + k * Math.PI / 4; return [RING_C[0] + Math.cos(a) * RING_R, RING_C[1] + Math.sin(a) * RING_R]; };
function buildRing() {
  RING = [];
  for (let k = 0; k < 8; k++) {
    // 第 0 條（角0→角1）與第 7 條（角7→角0）都朝頂端的角0 收筆，第六幕從那端退開
    let a = corner(k), b = corner((k + 1) % 8);
    if (k === 0) [a, b] = [b, a];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, ox = (mx - RING_C[0]) * .012, oy = (my - RING_C[1]) * .012;
    const pts = [[a[0], a[1], .8], [lerp(a[0], b[0], .25) + ox, lerp(a[1], b[1], .25) + oy, 1.1], [lerp(a[0], b[0], .65) + ox, lerp(a[1], b[1], .65) + oy, .9], [b[0], b[1], .55]];
    RING.push(mk(pts, { w: 32, tone: .93, side: .8, darkDir: [mx - RING_C[0], my - RING_C[1]], body: .75, dry: .64, wet: .5, prof: 'brush', seed: 6000 + k * 7, nb: 40 }));
  }
}
const ringT = k => T.ring + .5 + k * .3;           // 第 k 筆開始
export const cornerT = k => SW0 + BEATS[k];
const litAt = k => I.litCt[k] ?? cornerT(k);
const CT = t => Math.max(t, I.ct || 0);

// ---------- 鏡頭 ----------
const camAt = t => {
  // 直式：圓窗、墨條、硯台上下疊著放（圓窗移到墨條上方），鏡頭往左、往上，三樣都完整在畫面裡，墨條大小跟橫式相近
  const x0 = I.port ? 600 : 960, y0 = I.port ? 380 : 540, zk = I.port ? 1.1 : 1;
  if (t < T.push) return { x: x0, y: y0, z: zk };
  const u = ss(seg(t, T.push, T.bloom + .6));
  return { x: lerp(x0, DROP_AT[0], u), y: lerp(y0, DROP_AT[1] - 40, u), z: lerp(zk, 2.05, u) };
};
// 直式的長卷鏡頭：各段換倍率與水平焦點（寫信時退一點、往左看到整封信；鯨那段退遠看到整隻鯨）
const portB = track([[10.2, [.82, 0]], [13.4, [.82, 0]], [15.2, [.82, -160]], [27.8, [.82, -160]], [28.4, [.78, -200]], [29.4, [.78, -200]], [32.4, [1, 0]], [47.5, [1, 0]], [51, [.75, 0]], [90, [.75, 0]]]);
const camBTrack = track([
  [10.2, [9700, 548, 1.32]], [14.4, [9700, 548, 1.34]], [28.2, [9712, 552, 1.42]],
  [32.4, [8660, 540, 1.0]], [35.5, [7380, 540, 1.0]], [38.8, [6200, 545, 1.0]], [42.6, [5000, 540, 1.0]],
  [45.0, [4250, 540, 1.0]], [49.6, [3000, 560, 1.0]], [55.6, [2900, 3350, 1.0]], [90, [2900, 3350, 1.0]]]);
export const camB = t => { const [x, y, z] = camBTrack(Math.max(10.2, t)); if (!I.port) return { x, y, z }; const [k, dx] = portB(Math.max(10.2, t)); return { x: x + dx, y, z: z * k }; };
const DEEP = [1500, 3000, 1];
export const deepK = wy => clamp((wy - DEEP[0]) / (DEEP[1] - DEEP[0]));

// ---------- 動態層的小工具 ----------
// 活的層：一組會動的筆觸照自己的節奏（24～30 fps）重畫進軟體畫布、重烘成濃度貼圖，其餘幀只照鏡頭貼上去。
// rect 是世界座標（screen = true 時是螢幕設計座標）；rect 可以每次重畫時移動（跟著鳥、跟著那一縷墨）。
const LIVE = {};
export const liveInfo = k => LIVE[k] && { frame: LIVE[k].frame, sig: LIVE[k].sig, empty: LIVE[k].empty, used: LIVE[k].used };
export const NOTE = [];   // 這一格做了哪些昂貴的事（新建層、算墨暈貼圖）；main.ts 記錄慢格時一起存
const OFF = new Set((new URLSearchParams(location.search).get('off') || '').split(',').filter(Boolean));  // 除錯用：關掉某些層
const PHASE = { drop: 0, letter: .5, writer: .25, bird: 0, frog: .5, self: .25, sonar: .75, rain: 0, motes: .5, ring: 0, gap: 1, c0: .75, c1: 1.25, c2: .75, c3: 1.25, c4: .75, c5: 1.25, c6: .75, c7: 1.25 }  // 20fps 的兩層：環在第 0 幀、墨群在第 1.5 幀;
function live(D, key, rect, s, fps, t, extra, fn, bleed = 5, lightBleed = 4, sig) {
  if (OFF.has(key)) return null;
  let L = LIVE[key];
  if (!L || L.w !== rect[2] || L.h !== rect[3]) { L = LIVE[key] = layer(rect[0], rect[1], rect[2], rect[3], s, extra, true); NOTE.push('新層 ' + key); }
  const ph = (PHASE[key] ?? 0);              // 錯開各層重烘的幀，免得同一幀一起烘
  const fr = Math.floor(t * fps + ph);
  const need = fr !== L.frame && (sig === undefined || sig !== L.sig);   // 有給狀態簽章的層：狀態變了才重烘（最多照 fps）
  if (need) {
    L.frame = fr; L.sig = sig; L.x0 = rect[0]; L.y0 = rect[1];
    const prev = L.used || null;
    for (const [k, c] of Object.entries(L.ink)) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; if (!prev || prev[k]) c.clearRect(0, 0, c.canvas.width, c.canvas.height); c.setTransform(s, 0, 0, s, -L.x0 * s, -L.y0 * s); }
    const PD = { ctx: L.ink, used: {} };
    fn(PD, sig === undefined ? (fr - ph) / fps : t);
    L.used = { wet: 0, dry: 0, light: 0, ldry: 0, col: 0, ...PD.used };
    L.empty = !Object.values(PD.used).some(Boolean);
    if (!L.empty) D.eng.bake(L, bleed, .9, lightBleed);
  }
  return L.empty ? null : L;
}
// 開口的墨圈（一筆畫成，起筆重收筆輕），筆畫照半徑分級快取
function ring(L, x, y, r, a, seed, sq = .2, w = 3, dry = .55) {
  if (a <= .01 || r < 1) return;
  const rq = Math.max(2, Math.round(r / 3) * 3);
  const st = cached('rg' + seed + ':' + rq + ':' + sq + ':' + w, () => { const n = 28, ph = (seed * 1.7) % 6.28, pts = []; for (let i = 0; i <= n; i++) { const t = ph + i / n * Math.PI * 1.82; pts.push([Math.cos(t) * rq, Math.sin(t) * rq * sq]); } return mk(pts, { w, tone: .78, dry, wet: .4, prof: 'brush', seed: seed * 7 }); });
  for (const c of [L.wet, L.dry]) if (c) { c.save(); c.translate(x, y); }
  draw(L, st, 1, a);
  for (const c of [L.wet, L.dry]) if (c) c.restore();
}
function setXf(D, cam) { const k = D.DS * cam.z; for (const c of D.all) c.setTransform(k, 0, 0, k, D.w / 2 - cam.x * k, D.h / 2 - cam.y * k); }
function setDesign(D) { const k = D.DS; for (const c of D.all) c.setTransform(k, 0, 0, k, D.w / 2 - 960 * k, D.h / 2 - 540 * k); }
const memo = new Map();
function cached(key, f) { let v = memo.get(key); if (!v) { v = f(); memo.set(key, v); if (memo.size > 3000) memo.delete(memo.keys().next().value); } return v; }

// ---------- 書房：墨條、墨滴 ----------
function stickOff(t) {
  if (t < T.grind) return [0, 0];
  if (t < T.lift) { const k = (1 - seg(t, T.lift - .35, T.lift)) * I.grindK, a = I.grindA; return [(Math.cos(a) - 1) * 15 * k, Math.sin(a) * 4.5 * k]; }
  const u = eio(seg(t, T.lift, T.form)), up = ei3(seg(t, 6.35, 8.2));
  return [LIFT[0] * u, LIFT[1] * u - 900 * up];
}
const ei3 = u => u * u * u;
function drawDrop(D, t, am) {
  const c = D.ctx;
  const off = stickOff(t), tip = [STICK_B[0] + off[0], STICK_B[1] + off[1] + 4];
  if (t >= T.form && t < T.fall + .02) {
    const u = seg(t, T.form, T.fall);
    blot(c.wet, tip[0], tip[1] + 4 + 10 * u, 5 + 5 * u, .95, Math.PI / 2, .75 - .1 * u, 3);
    D.used.wet = 1;
  }
  if (t >= T.fall && t < T.hit) {
    const u = seg(t, T.fall, T.hit), y = lerp(tip[1] + 14, DROP_AT[1], u * u), x = lerp(tip[0], DROP_AT[0], u);
    blot(c.wet, x, y, 8.5, .96, Math.PI / 2, .7 - .12 * u, 4);
    draw(c, mk([[x, y - 70 * u - 10], [x, y - 10]], { w: 3, tone: .4, dry: .7, prof: 'tip', seed: 5 }), 1, .5 * u);
    D.used.wet = D.used.dry = 1;
  }
  if (t >= T.hit) {
    const u = t - T.hit, R = mulberry(31), cx = DROP_AT[0], cy = DROP_AT[1];
    const core = 20 * eo(u / .09) + 13 * eo(u / 5);
    // 濕暈：三圈不規則的淡墨慢慢往紙纖維裡滲，邊上自己積出水痕（合成器的邊緣積墨）
    for (const [r0, r1, a, sd, sq] of [[30, 96, .2, 1, .9], [40, 150, .085, 2, .86], [26, 66, .16, 3, .92]]) {
      const r = r0 + (r1 - r0) * eo(u / 6.5), pts = [];
      for (let i = 0; i < 72; i++) { const ang = i / 72 * Math.PI * 2, rr = r * (.78 + .3 * vnoise(sd * 31 + i * .16) + .14 * vnoise(sd * 7 + i * .55) + .1 * Math.sin(ang * 3 + sd)); pts.push([cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr * sq]); }
      mass(c.wet, pts, a * am, r * .1, sd);
    }
    // 纖維滲線：暈的外緣沿紙纖維伸出的細毛
    const fr = 30 + 70 * eo(u / 6.5);
    for (let i = 0; i < 22; i++) {
      const ang = R() * 6.28, l = (6 + R() * 20) * eo(u / 3), r0 = fr * (.9 + R() * .2);
      if (l > 1.5) draw(c, cached('fb' + i + ':' + Math.round(r0 / 3) + ':' + Math.round(l / 2), () => mk([[cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0 * .9], [cx + Math.cos(ang + .05) * (r0 + l), cy + Math.sin(ang + .05) * (r0 + l) * .9]], { w: 1.6, tone: .35, dry: .5, wet: .8, prof: 'tip', seed: 200 + i })), 1, .7 * am);
    }
    // 墨心：濃墨一灘，邊上破碎（一圈小墨點疊出鋸齒），中間略淡（墨往邊上積）
    for (let i = 0; i < 6; i++) { const a = R() * 6.28, d = R() * core * .35; blot(c.wet, cx + Math.cos(a) * d, cy + Math.sin(a) * d * .85, core * (.5 + R() * .35), .62 * am, R() * 3, .78 + R() * .22, 20 + i); }
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.28 + R() * .2, d = core * (.72 + R() * .3); blot(c.wet, cx + Math.cos(a) * d, cy + Math.sin(a) * d * .85, core * (.14 + R() * .16), .75 * am, a, .6, 40 + i); }
    blot(c.dry, cx + 3, cy - 2, core * .55, .5 * am, .5, .8, 9);
    // 濺：幾道往外甩的短筆（飛白）、遠一點的噴點沿方向拉長
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + R() * .6, l = (8 + R() * 22) * eo(u / .1), r0 = core * .8;
      if (l > 2) draw(c, cached('cr' + i + ':' + Math.round(l), () => mk([[cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * .85, 1], [cx + Math.cos(a + .08) * (r0 + l), cy + Math.sin(a + .08) * (r0 + l) * .85, .5]], { w: 5 + R() * 6, tone: .9, dry: .55, wet: .35, prof: 'nail', seed: 60 + i })), 1, am);
    }
    for (let i = 0; i < 30; i++) {
      const a = R() * 6.28, d = (36 + Math.pow(R(), 1.7) * 200) * eo(u / .16), r = 1 + R() * 4.5;
      blot(c.wet, cx + Math.cos(a) * d, cy + Math.sin(a) * d * .82, r, .8 * am, a, .45 + R() * .3, 90 + i);
    }
    D.used.wet = D.used.dry = 1;
  }
}

// ---------- 草堂：寫信的人、哼歌、信、雨 ----------
function writerArm(t) {
  const t12 = Math.floor(t * 12) / 12;
  const w = t12 > LT0 && t12 < LT1 ? 1 : 0;
  return [w * (Math.sin(t12 * 5.3) * 3 + Math.sin(t12 * 2.1) * 2), w * (Math.cos(t12 * 6.1) * 2.5)];
}
function drawWriterDyn(D, t, am) {
  const p = seg(t, T.writer, T.writer + 2.6);
  const S = B.writer, arm = writerArm(t);
  const ink = D.ctx;
  // 手臂與筆跟著寫字微動（12 fps）
  const S2 = S.slice();
  if (arm[0] || arm[1]) {
    const k = Math.round(arm[0] * 2) + ',' + Math.round(arm[1] * 2);
    S2[S.armIdx] = cached('arm' + k, () => mk([[WRITER[0] + 10 * WS, WRITER[1] - 170 * WS], [WRITER[0] + 44 * WS, WRITER[1] - 128 * WS], [WRITER[0] + 86 * WS + arm[0] * .5, WRITER[1] - 104 * WS + arm[1] * .5], [WRITER[0] + 132 * WS + arm[0], WRITER[1] - 96 * WS + arm[1]]], { w: 22 * WS, tone: .78, side: .85, darkDir: [0, 1], brWet: true, body: .45, dry: .42, wet: .9, prof: 'brush', seed: 42 }));
  }
  ink.wet.globalAlpha = 1;
  P.drawWriter(ink, S2, p);
  // 筆：焦墨一筆
  if (p > .85) {
    const hx = WRITER[0] + 132 * WS + arm[0], hy = WRITER[1] - 96 * WS + arm[1];
    draw(ink, cached('pen' + Math.round(hx) + ',' + Math.round(hy), () => mk([[hx - 4, hy - 34], [hx + 1, hy + 4], [hx + 3, hy + 12]], { w: 4.2, tone: .96, dry: .3, prof: 'nail', seed: 43 })), 1, am * seg(p, .85, 1));
  }
  D.used.wet = D.used.dry = 1;
}
// 哼歌：頭邊冒出一個個開口的小墨圈，往左上飄；第 23.2 秒後被吸進信裡
const HUM = []; { const R = mulberry(55); for (let i = 0; i < 46; i++) HUM.push({ t0: 16.5 + i * .25 + R() * .2, a: -2.75 + R() * .55, sp: 22 + R() * 26, r: 6 + R() * 7, s: i, tgt: Math.floor(R() * 37) }); }
function drawHum(D, t, amp) {
  const head = [WRITER[0] - 30 * WS, WRITER[1] - 196 * WS];
  for (const h of HUM) {
    const age = t - h.t0; if (age < 0 || age > 5.5) continue;
    let x = head[0] + Math.cos(h.a) * h.sp * age * 1.6, y = head[1] + Math.sin(h.a) * h.sp * age - age * 6;
    let a = Math.min(seg(age, 0, .4), 1 - seg(age, 3.2, 5.5)) * (.55 + amp * .8);
    if (t > 23.2) {   // 聚：往信上的字飛
      const L = LETTER[h.tgt % LETTER.length], g = ss(seg(t, Math.max(23.2, h.t0 + .3), Math.max(23.2, h.t0 + .3) + 2.2));
      x = lerp(x, L.cx, g); y = lerp(y, L.cy, g); a *= 1 - g * .9;
    }
    if (a < .02) continue;
    const r = h.r * (1 + age * .35);
    ring(D.ctx, x, y, r, a, h.s % 9 + 1, .75, 2.4);
  }
  D.used.wet = D.used.dry = 1;
}
// 雨：螢幕座標的斜細乾筆。每一絲是兩三段斷開的乾筆（中間粗、兩頭細），一陣一陣有疏有密；
// 玩家拖過的地方（I.rainHits，設計座標）雨打得更密，地上濺起小點
const RAIN = []; { const R = mulberry(88); for (let i = 0; i < 260; i++) RAIN.push({ x: R() * 2400 - 150, ph: R(), sp: 1250 + R() * 550, len: 60 + R() * 110, a: .36 + R() * .4, w: 1.6 + R() * 2, g: R() }); }
const RAIN2 = []; { const R = mulberry(89); for (let i = 0; i < 40; i++) RAIN2.push({ dx: (R() - .5) * 340, ph: R(), sp: 1500 + R() * 500, len: 70 + R() * 90, a: .4 + R() * .35, w: 1.8 + R() * 1.6 }); }
function rainStreak(c, x, y, len, w, a) {
  const dx = -len * .2;
  for (const [f0, f1, ww, aa] of [[0, .22, .45, .6], [.28, .78, 1, 1], [.84, 1, .5, .55]]) {
    c.globalAlpha = a * aa; c.lineWidth = w * ww; c.beginPath(); c.moveTo(x + dx * f0, y + len * f0); c.lineTo(x + dx * f1, y + len * f1); c.stroke();
  }
}
function drawRain(D, t, k, y0 = -120, H = 1300) {
  if (k <= .01) return;
  const c = D.ctx.dry; c.lineCap = 'round'; c.strokeStyle = '#000';
  const reps = Math.ceil(H / 1300);
  for (let q = 0; q < reps; q++) for (const r of RAIN) {
    const y = ((r.ph * 1300 + t * r.sp) % 1300) + y0 + q * 1300, x = r.x - y * .2 + (t * -40) % 200;
    const gust = vnoise(x * .0035 + t * .35 + 7) * .8 + vnoise(t * .6 + r.g * 3) * .4;   // 一陣一陣：雜訊決定這一帶現在密不密
    if (gust < .28 + r.g * .28) continue;
    rainStreak(c, x, y, r.len, r.w, r.a * k);
  }
  for (const h of I.rainHits) {   // 拖過的地方：一小片更密的雨，濺起幾點
    const age = I.rt - h.t; if (age < 0 || age > 1.6) continue;
    const ka = k * (1 - ss(seg(age, .5, 1.6)));
    for (const r of RAIN2) { const y = h.y - 260 + ((r.ph * 520 + t * r.sp) % 520), x = h.x + r.dx - (y - h.y) * .2; rainStreak(c, x, y, r.len, r.w, r.a * ka); }
    const R = mulberry(Math.floor(h.t * 100));
    for (let i = 0; i < 8; i++) { const a = R() * 6.28, d = 30 + R() * 140 * eo(age / .5); c.globalAlpha = .5 * ka * (1 - seg(age, .2, 1.2)); c.beginPath(); c.ellipse(h.x + Math.cos(a) * d, h.y + 60 + Math.sin(a) * d * .3, 1.4 + R() * 2, 1 + R(), 0, 0, 6.29); c.fillStyle = '#000'; c.fill(); }
  }
  c.globalAlpha = 1; D.used.dry = 1;
}

// ---------- 溪谷：鳥、蛙 ----------
const PERCH = [7298, 650];
function birdPos(rt) {
  const fly = seg(rt, I.birdT + .9, I.birdT + 3.8);
  let x = PERCH[0], y = PERCH[1];
  if (fly > 0) { x -= 1500 * Math.pow(fly, 1.25); y -= 260 * Math.sin(fly * 1.7) + 80 * fly; }
  return [x, y, fly];
}
function drawBird(D, t) {
  const [x, y, fly] = birdPos(t);
  const t12 = Math.floor(t * 12) / 12;
  const chirp = [0, .3, .6].some(c => t12 > I.birdT + c && t12 < I.birdT + c + .22);
  const c = D.ctx;
  const key = fly > 0 ? 'f' + (Math.floor(t12 * 12) % 3) : chirp ? 'c' : 's';
  const S = cached('bird' + key, () => birdStrokes(key));
  c.wet.save(); c.dry.save(); c.wet.translate(x, y); c.dry.translate(x, y);
  for (const st of S) { if (st.blot) blot(c.wet, ...st.blot); else draw(c, st); }
  c.wet.restore(); c.dry.restore();
  D.used.wet = D.used.dry = 1;
}
function birdStrokes(k) {
  // 原點在腳；頭朝左
  const S = [];
  if (k[0] !== 'f') {
    S.push({ blot: [0, -24, 20, .55, -.25, .62, 1] });
    S.push(mk([[22, -34], [-4, -36], [-26, -30]], { w: 16, tone: .92, side: .8, darkDir: [0, -1], brWet: true, body: .4, dry: .35, wet: .7, prof: 'nail', seed: 11 }));
    S.push(mk([[14, -22], [40, -12], [64, k === 'c' ? -24 : -4]], { w: 9, tone: .9, dry: .35, wet: .4, prof: 'nail', seed: 12 }));
    S.push({ blot: [-30, -42, 10, .9, .2, .9, 2] });
    S.push(mk([[-38, -44], [-50, k === 'c' ? -50 : -43]], { w: 3.2, tone: .96, dry: .2, prof: 'tip', seed: 13 }));
    if (k === 'c') S.push(mk([[-38, -40], [-49, -36]], { w: 2.6, tone: .96, dry: .2, prof: 'tip', seed: 14 }));
    S.push(mk([[-4, -8], [-2, 4]], { w: 2.4, tone: .9, dry: .4, prof: 'tip', seed: 15 }), mk([[6, -8], [10, 4]], { w: 2.4, tone: .9, dry: .4, prof: 'tip', seed: 16 }));
    S.push({ blot: [-33, -44, 1.6, .2, 0, 1, 3] });
  } else {
    const f = +k[1], wy = [-40, -6, 26][f];
    S.push({ blot: [0, -20, 17, .6, -.1, .55, 4] });
    S.push({ blot: [-24, -28, 8, .9, 0, .9, 5] });
    S.push(mk([[-34, -30], [-44, -30]], { w: 3, tone: .96, dry: .2, prof: 'tip', seed: 17 }));
    S.push(mk([[0, -24], [14, -24 + wy * .6], [34, -26 + wy]], { w: 18, tone: .9, side: .8, darkDir: [0, -1], brWet: true, body: .4, dry: .4, wet: .7, prof: 'nail', seed: 18 }));
    S.push(mk([[-6, -22], [-4, -22 + wy * .5], [10, -24 + wy * .9]], { w: 13, tone: .6, dry: .5, wet: .6, prof: 'nail', seed: 19 }));
    S.push(mk([[16, -18], [40, -14], [60, -12]], { w: 8, tone: .9, dry: .35, prof: 'nail', seed: 20 }));
  }
  return S;
}
const FROG = [6150, 918];
function drawFrog(D, t) {
  const c = D.ctx, t12 = Math.floor(t * 12) / 12;
  const croak = I.frogT.flatMap(f => [f, f + .6, f + 1.2]).reduce((m, c0) => Math.max(m, Math.sin(Math.PI * clamp((t12 - c0) / .42))), 0);
  const S = cached('frog', () => {
    const S = [];
    S.push({ mass: [[-34, 0], [-30, -20], [-8, -32], [18, -30], [34, -12], [36, 2]], a: .34 });
    S.push(mk([[-30, -14], [-10, -30], [16, -30], [34, -10]], { w: 12, tone: .85, side: .85, darkDir: [0, -1], brWet: true, body: .35, dry: .4, wet: .75, prof: 'brush', seed: 31 }));
    S.push({ blot: [-12, -32, 6, .9, 0, .9, 32] }, { blot: [10, -33, 6, .9, 0, .9, 33] });
    S.push(mk([[-26, -2], [-46, 4], [-40, 10]], { w: 6, tone: .9, dry: .4, prof: 'brush', seed: 34 }), mk([[28, -2], [50, 6], [44, 12]], { w: 6, tone: .9, dry: .4, prof: 'brush', seed: 35 }));
    S.push(mk([[-14, 2], [-18, 10]], { w: 4, tone: .9, dry: .4, prof: 'tip', seed: 36 }), mk([[12, 2], [16, 10]], { w: 4, tone: .9, dry: .4, prof: 'tip', seed: 37 }));
    return S;
  });
  c.wet.save(); c.dry.save(); c.wet.translate(FROG[0], FROG[1]); c.dry.translate(FROG[0], FROG[1]);
  for (const st of S) { if (st.blot) blot(c.wet, ...st.blot); else if (st.mass) mass(c.wet, st.mass, st.a, 2, 7); else draw(c, st); }
  if (croak > .02) blot(c.wet, 0, -4 + 2 * croak, 8 + 12 * croak, .16 + .12 * croak, 0, .8, 9);
  c.wet.restore(); c.dry.restore();
  if (croak > .3) { const k = Math.floor(t12 * 4); ring(c, FROG[0] + 20, FROG[1] + 18, 40 + 60 * croak, .4 * croak, k % 5, .25, 2.4); }
  D.used.wet = D.used.dry = 1;
}

// ---------- 我（溪裡那一縷墨） ----------
function selfHead(t) {
  const cb = camB(t);
  if (t < T.stream) {   // 從洗開的信流下去，進到草堂前的小溪
    const u = ss(seg(t, SELF_START, T.stream + .8));
    const x = lerp(9330, cb.x - 220, u * u);
    return [x, lerp(620, P.streamY(x), Math.min(1, u * 1.6))];
  }
  if (t < T.sink) { const x = cb.x - 230 - Math.sin(t * .7) * 30; const y = x > 3400 ? P.streamY(x) + Math.sin(t * 1.3) * 8 : lerp(P.streamY(3400), 760, clamp((3400 - x) / 300)) + Math.sin(t * 1.6) * 10; return [x, y]; }
  const u = seg(t, T.sink, T.swarm);
  return [lerp(cb.x - 230, cb.x - 60, ss(u)) + Math.sin(t * .9) * 26 + I.sinkX, Math.max(cb.y + 130 - 120 * (1 - u), 760)];
}
function drawSelf(D, t) {
  if (t < SELF_START || t > T.swarm + 1.6) return;
  const t24 = Math.floor(t * 24) / 24;
  const pts = [];
  const h0 = selfHead(t24);
  for (let k = 0; k <= 9; k++) { const tk = Math.max(SELF_START, t24 - k * .16), h = selfHead(tk); let dx = h[0] - h0[0], dy = h[1] - h0[1]; const d = Math.hypot(dx, dy), lim = 18 * k; if (d > lim) { dx *= lim / d; dy *= lim / d; } pts.push([h0[0] + dx + Math.sin(tk * 3 + k) * k * 2.2, h0[1] + dy + Math.cos(tk * 2.3 + k * .7) * k * 1.6, 1 - k / 12]); }
  pts.reverse();
  if (Math.hypot(pts[0][0] - pts[9][0], pts[0][1] - pts[9][1]) < 6) return;
  const head = pts[9], dk = deepK(head[1]);
  const a = Math.min(seg(t, SELF_START, SELF_START + .8), 1 - seg(t, T.swarm + .2, T.swarm + 1.6));
  const st = mk(pts, { w: 9, tone: .9, dry: .45, wet: .6, prof: 'rise', seed: 7000 + Math.floor(t24 * 6) % 5, gapLen: 260 });
  const sinking = t > T.sink;
  if (dk < .7 && !sinking) { draw(D.ctx, st, 1, a * (1 - ss(seg(dk, .35, .7)))); blot(D.ctx.wet, head[0], head[1], 6, .9 * a * (1 - ss(seg(dk, .35, .7))), 0, .8, 3); D.used.wet = D.used.dry = 1; }
  if (sinking && dk < .7) {   // 往下沉：跟開場落下的那一滴同一個樣子（直立的濃墨一滴＋上方一道細細的落痕），身後散成淡淡的墨暈
    const k = a * (1 - ss(seg(dk, .35, .7)));
    selfDrop(D.ctx, D.ctx.wet, head, pts, t, t24, k, .2);
    D.used.wet = D.used.dry = 1;
  }
  if (dk > .35) {   // 深處：同一滴墨，換成淡墨（暗底上看得見）
    const k = a * ss(seg(dk, .35, .7));
    selfDrop({ wet: D.ctx.light, dry: D.ctx.ldry }, D.ctx.light, head, pts, t, t24, k, .16);
    D.used.light = D.used.ldry = 1;
  }
}
function selfDrop(L, c, head, pts, t, t24, k, haze) {
  const x = head[0];   // 身後的墨暈只留在墨滴正上方（往旁邊漂時不拖出一團灰）
  for (let j = 9; j >= 3; j--) {   // 身後：越往上越散、越淡的墨暈
    const q = pts[9 - j], R = mulberry(40 + j * 13 + Math.floor(t24 * 3)), r0 = 3 + j * 1.7;
    for (let m = 0; m < 3; m++) blot(c, x + (q[0] - x) * .25 + Math.sin(j * 2.1 + t) * j * .6 + (R() - .5) * r0 * .5, q[1] + (R() - .5) * r0 * .6, r0 * (.7 + R() * .6), k * (haze - j * .01) * .55, R() * 6, .7 + R() * .3, 40 + j * 5 + m);   // 淡、散，像墨在水裡化開
  }
  const y = head[1];
  const trail = cached('selfTrail', () => mk([[0, -78], [0, -14]], { w: 3, tone: .4, dry: .7, prof: 'tip', seed: 5 }));   // 上方一道細細的落痕
  for (const cc of [L.wet, L.dry]) { cc.save(); cc.translate(x, y); }
  draw(L, trail, 1, .5 * k);
  for (const cc of [L.wet, L.dry]) cc.restore();
  blot(c, x, y, 10.5, .96 * k, Math.PI / 2, .64, 4);            // 墨滴本身：直立的橢圓（開場落下的那一滴用同一組參數）
  blot(c, x, y - 7, 5.5, .8 * k, Math.PI / 2, .5, 6);           // 上端收尖
}

// ---------- 深海：聲納圈 ----------
function drawSonar(D, rt) {
  I.sonar.forEach((e, i) => {
    const u = (rt - e.t) / 2.6; if (u < 0 || u > 1) return;
    const pale = deepK(e.y) > .5, L = pale ? { wet: D.ctx.light, dry: D.ctx.ldry } : { wet: D.ctx.wet, dry: D.ctx.dry }, k = pale ? 1 : .55;   // 紙還亮用濃墨乾筆，暗了用淡墨
    ring(L, e.x, e.y, 40 + 640 * eo(u), .7 * k * (1 - u), 9 + i % 3, .3, 4, .7);
    ring(L, e.x, e.y, 20 + 420 * eo(u), .45 * k * (1 - u), 12 + i % 3, .3, 3, .75);
    if (pale) D.used.light = D.used.ldry = 1; else D.used.wet = D.used.dry = 1;
  });
}
// 墨暈貼圖：逐像素算一次（不規則的邊由雜訊決定、邊上一圈積墨水痕、裡面有濃淡），之後只縮放貼上
const HALO = {};
function haloSprite(seed) {
  if (HALO[seed]) return HALO[seed];
  NOTE.push('墨暈 ' + seed);
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'), img = x.createImageData(N, N), A = img.data;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const dx = (px - 128) / 128, dy = (py - 128) / 128, r = Math.hypot(dx, dy), an = Math.atan2(dy, dx) + Math.PI;
    const edge = .7 + .3 * (.6 * vnoise(seed * 7.3 + an * 1.9) + .4 * vnoise(seed * 3.1 + an * 5.7));
    const u = r / edge; if (u >= 1) continue;
    const fall = 1 - ss(seg(u, .35, 1)), rim = Math.exp(-Math.pow((u - .9) / .07, 2)) * .45;
    const tex = .7 + .6 * (vn2(px * .045 + seed, py * .045 - seed) * .65 + vn2(px * .13 + 3, py * .13 + seed) * .35);
    A[(py * N + px) * 4 + 3] = clamp((fall * .7 + rim) * tex * (1 - ss(seg(u, .93, 1)))) * 255;
  }
  x.putImageData(img, 0, 0);
  return (HALO[seed] = c);
}
function halo(c, cx, cy, R, a, seed, sq = 1) {
  if (a <= .005 || R < 1) return;
  c.save(); c.globalAlpha = a; c.drawImage(haloSprite(seed % 6), cx - R, cy - R * sq, 2 * R, 2 * R * sq); c.restore();
}
const wetA0 = (d, a) => (1 - d) * a;
// 提示墨點：等待開始時是濕的一滴（會微微呼吸、往外暈），等越久越淡、越乾，邊緣飛白越多；乾透就是自動往下走的時候
function drawHint(D, rt, h) {
  const d = Math.round(clamp(h.d || 0) * 16) / 16, a = Math.round(h.a * 10) / 10, r = h.r;   // 乾度分 16 級：只有變一級才重烘
  const ink = h.pale ? { wet: D.ctx.light, dry: D.ctx.ldry } : D.ctx, R = mulberry(4242), U = h.pale ? ['light', 'ldry'] : ['wet', 'dry'];   // 暗底（深海、結尾）用淡墨
  if (h.kind === 'swipe') {   // 雨：信紙上緣一道由右往左的濕墨筆痕（拖過信紙的方向），等越久越乾、飛白越多
    const q = Math.round(d * 8), L2 = h.len;
    const st = cached('sw' + q + ':' + L2, () => mk([[h.x, h.y + 4, .75], [h.x - L2 * .12, h.y - 2, 1.15], [h.x - L2 * .55, h.y - 6, .95], [h.x - L2, h.y + 4, .45]], { w: 20, tone: .92, side: .8, darkDir: [0, 1], body: .9 - .6 * d, dry: .22 + .7 * d, wet: .75 - .6 * d, prof: 'brush', seed: 4600 + q, nb: 30 }));
    draw(ink, st, 1, a * (1 - .4 * d));
    if (wetA0(d, a) > .01) { halo(ink.wet, h.x - L2 * .2, h.y, 30 * (1.5 - .6 * d), .3 * wetA0(d, a), 4, .55); halo(ink.wet, h.x - L2 * .6, h.y - 2, 26 * (1.4 - .6 * d), .2 * wetA0(d, a), 2, .5); }
    D.used[U[0]] = D.used[U[1]] = 1;
    return;
  }
  // 濕：一團濃墨加一圈外暈（烘焙時會再暈開），乾了就收掉
  const wetA = (1 - d) * a;
  if (wetA > .01) {
    for (let i = 0; i < 5; i++) { const an = R() * 6.28, dd = R() * r * .22; blot(ink.wet, h.x + Math.cos(an) * dd, h.y + Math.sin(an) * dd, r * (.55 + R() * .2), .55 * wetA, R() * 3, .8 + R() * .2, 500 + i); }
    halo(ink.wet, h.x, h.y, r * (2.1 - .9 * d), .42 * wetA, 2);
    D.used[U[0]] = 1;
  }
  // 乾：同一個位置的乾筆，越乾飛白越多、墨越淡
  const dryA = a * (.25 + .5 * d) * (1 - .5 * d);
  const R2 = mulberry(4343);
  for (let i = 0; i < 4; i++) {
    const an = -.4 + R2() * .8, l = r * (1.2 + R2() * .5), ox = (R2() - .5) * r * .6, oy = (i - 1.5) * r * .34;
    const key = 'hd' + i + ':' + Math.round(d * 8) + ':' + Math.round(r);
    const st = cached(key, () => mk([[-l * .5, 0, 1], [0, -2, .9], [l * .5, 1, .5]], { w: r * .55, tone: .9, dry: .35 + .6 * d, wet: .5 - .4 * d, prof: 'brush', seed: 4400 + i + Math.round(d * 8) * 7 }));
    for (const c of [ink.wet, ink.dry]) { c.save(); c.translate(h.x + ox, h.y + oy); c.rotate(an); }
    draw({ wet: null, dry: ink.dry }, st, 1, dryA);
    for (const c of [ink.wet, ink.dry]) c.restore();
  }
  D.used[U[1]] = 1;
}
// 結尾：玩家寫下的第一筆。逆鋒起筆頓一下（一團飽墨），行筆往右略提，收筆墨乾、飛白拉長；落筆後墨往紙裡暈開。
// 暗底上的墨用胡粉（淡墨通道），跟八角環同一種墨色。
// 最後：寫下墨律。墨律的字形是八角環加上右下角（客體角）內外各一筆：內側 ra（墨）是一點濃墨落下、往環心濺開；
// 外側 rein（回音）是一筆往外頓出去的重墨，暈開。位置、方向、大小照 public/ui/brand-*.webp 的標誌（標誌 128px、環半徑約 62px）。
// 暗底上用淡墨（胡粉）通道，跟八角環同一套墨色。u 是落筆後的秒數。
export const MARK_K = 3, MARK_DONE = 2.2;
function drawFirst(D, u) {
  if (u < 0) return;
  const L = { wet: D.ctx.light, dry: D.ctx.ldry }, [px, py] = corner(MARK_K), R = mulberry(7731);
  const nx = (px - RING_C[0]) / RING_R, ny = (py - RING_C[1]) / RING_R;   // 往外的方向
  const q = [px - nx * 26, py - ny * 26];                                   // 內側落點
  // ra：一滴濃墨從上方落進內側（0.16 秒），落地後墨心破碎、往環心那一側濺開
  if (u < .16) {
    const k = u / .16, y = lerp(q[1] - 170, q[1], k * k);
    blot(L.wet, q[0], y, 9, .95, Math.PI / 2, .7 - .12 * k, 4);
    draw(L, cached('markFall', () => mk([[q[0], q[1] - 240], [q[0], q[1] - 12]], { w: 3, tone: .4, dry: .7, prof: 'tip', seed: 7705 })), k, .4 * k);
    D.used.light = D.used.ldry = 1; return;
  }
  const v = u - .16, hit = eo(v / .12), core = 13 * eo(v / .08) + 5 * eo(v / 2);
  const inA = Math.atan2(-ny, -nx);
  // 濺：九道往環心那側甩出的細筆，頭粗尾尖、帶飛白（標誌裡那一束放射線）
  for (let i = 0; i < 12; i++) {
    const a = inA - 1.05 + i / 11 * 1.45 + (R() - .5) * .16, l = (26 + R() * 52) * hit, r0 = 8 + R() * 6, bend = (R() - .5) * .12;
    if (l > 3) draw(L, cached('mf' + i + ':' + Math.round(l / 3), () => mk([[q[0] + Math.cos(a) * r0, q[1] + Math.sin(a) * r0, 1], [q[0] + Math.cos(a + bend) * (r0 + l * .5), q[1] + Math.sin(a + bend) * (r0 + l * .5), .6], [q[0] + Math.cos(a + bend * 2) * (r0 + l), q[1] + Math.sin(a + bend * 2) * (r0 + l), .1]], { w: 2.4 + R() * 2, tone: .75, dry: .68, wet: .12, prof: 'tip', seed: 7300 + i, gapLen: 40 })), 1, .85);
  }
  // 遠一點的墨珠：沿濺的方向排開，大小不一
  for (let i = 0; i < 8; i++) { const a = inA - .75 + R() * .8, d = (48 + R() * 60) * eo(v / .18), r = i === 0 ? 4.2 : 1.4 + R() * 2.2; blot(L.wet, q[0] + Math.cos(a) * d, q[1] + Math.sin(a) * d, r, .7, a, .75 + R() * .2, 7330 + i); }
  // 墨心：濃墨一團，邊上一圈小墨點疊出毛邊
  for (let i = 0; i < 5; i++) { const a = R() * 6.28, d = R() * core * .3; blot(L.wet, q[0] + Math.cos(a) * d, q[1] + Math.sin(a) * d, core * (.55 + R() * .3), .8, R() * 3, .8 + R() * .2, 7220 + i); }
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28 + R() * .3, d = core * (.75 + R() * .3); blot(L.wet, q[0] + Math.cos(a) * d, q[1] + Math.sin(a) * d, core * (.16 + R() * .14), .82, a, .6, 7240 + i); }
  blot(L.dry, q[0] + 2, q[1] - 2, core * .5, .5, .5, .8, 7209);
  // rein：外側一筆往外頓出去的重墨，略往下垂（標誌右下角外凸的那一團），接著慢慢暈開
  const e = eo(seg(v, .22, .8)), oA = Math.atan2(ny, nx) + .32;
  if (e > 0) {
    // 起筆壓在環的角上（從環身裡面起），所以這團重墨是黏在角上往外凸出去的，不是另外一塊
    const sx = px - nx * 16, sy = py - ny * 16;
    const st = cached('rein', () => mk([[sx, sy, 1], [sx + Math.cos(oA) * 18, sy + Math.sin(oA) * 18, 1.2], [sx + Math.cos(oA) * 38, sy + Math.sin(oA) * 38 + 5, 1.05], [sx + Math.cos(oA) * 52, sy + Math.sin(oA) * 52 + 14, .5]], { w: 46, tone: .97, side: .7, darkDir: [-ny, nx], body: 1, dry: .26, wet: .7, prof: 'nail', seed: 7400, nb: 44 }));
    draw(L, st, e, 1);
    // 頓筆收尾的墨堆：幾團濃墨疊在末端，往下垂出一點尖（標誌那團是往下掛的水滴形）
    const ex = sx + Math.cos(oA) * 40, ey = sy + Math.sin(oA) * 40 + 8, dA = oA + .35;
    for (let i = 0; i < 7; i++) { const a = R() * 6.28, d = R() * 9; blot(L.wet, ex + Math.cos(a) * d, ey + Math.sin(a) * d, (13 + R() * 8) * e, .8, R() * 3, .8 + R() * .2, 7420 + i); }
    for (let i = 0; i < 4; i++) { const f = (i + 1) / 5; blot(L.wet, ex + Math.cos(dA) * 30 * f, ey + Math.sin(dA) * 30 * f, (12 - 8 * f) * e, .8, dA, .55, 7430 + i); }
    // 纖維滲線：重墨邊上沿紙纖維伸出的細毛
    const g = eo(seg(v, .5, 2.6));
    for (let i = 0; i < 18; i++) { const a = oA - 1.7 + R() * 3.4, r0 = 24 + R() * 12, l = (4 + R() * 12) * g;
      if (l > 1.5) draw(L, cached('rf' + i + ':' + Math.round(l / 2), () => mk([[ex + Math.cos(a) * r0 * .7, ey + Math.sin(a) * r0 * .7], [ex + Math.cos(a + .05) * (r0 * .7 + l), ey + Math.sin(a + .05) * (r0 * .7 + l)]], { w: 1.5, tone: .35, dry: .5, wet: .8, prof: 'tip', seed: 7450 + i })), 1, .7); }
    // 暈：回音往外滲開，用幾團很淡、位置錯開的濕墨疊出來（同心的暈圈看起來像向量圖）
    for (let i = 0; i < 9; i++) { const a = oA - 1.4 + R() * 2.8, d = (10 + R() * 26) * g; blot(L.wet, ex + Math.cos(a) * d, ey + Math.sin(a) * d, (18 + R() * 20) * (.4 + .6 * g), .07 * e, R() * 3, .5 + R() * .3, 7470 + i); }
    halo(L.wet, ex, ey, 30 + 26 * g, .1 * e, 3, .9);
  }
  halo(L.wet, q[0], q[1], 22 + 26 * eo(seg(v, .1, 2)), .2 * seg(v, .05, .4), 1, .95);
  D.used.light = D.used.ldry = 1;
}
/** 寫下墨律之後，頂上的缺口合起來（0 開著，1 合上）。 */
const closeK = () => ss(seg(I.rt, I.firstT + .5, I.firstT + 1.6));
const openP = (t, k, p) => (k === 0 || k === 7) && t > T.open ? Math.min(p, 1 - .56 * ss(seg(t, T.open, T.open + 1.3)) * (1 - closeK())) : p;

// ---------- 墨群與八角環（螢幕座標） ----------
const MOTES = []; { const R = mulberry(123); for (let i = 0; i < 380; i++) { const k = Math.floor(R() * 8), f = R(); MOTES.push({ a0: R() * 6.28, r0: 360 + R() * 700, k, f, ta: T.swarm + .8 + R() * 2.8, r: .9 + R() * 3.2, al: .45 + R() * .5, w: (R() < .5 ? -1 : 1) * (.5 + R() * .9), ph: R() * 6.28 }); } }
function ringPoint(k, f) { const a = corner(k), b = corner((k + 1) % 8); return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]; }
function drawSwarm(D, t, amp, ct = t) {
  const L = D.ctx.light;
  const buckets = [[], [], [], []];
  for (const m of MOTES) {
    let x, y, a;
    if (t < m.ta) {   // 由外往環上旋
      const u = ss(seg(t, T.swarm - .4, m.ta)), tp = ringPoint(m.k, m.f);
      const ang = m.a0 + m.w * (1 - u) * 2.4, rr = m.r0 * (1 - u);
      x = lerp(RING_C[0] + Math.cos(ang) * rr * 1.3, tp[0], u * u); y = lerp(RING_C[1] + Math.sin(ang) * rr, tp[1], u * u);
      a = m.al * seg(t, T.swarm - .4, T.swarm + .6);
    } else {          // 留在環邊緩緩繞，跟著歌聲起伏
      const tp = ringPoint(m.k, m.f), ang = Math.atan2(tp[1] - RING_C[1], tp[0] - RING_C[0]) + (ct - m.ta) * .05 * m.w;
      const rr = Math.hypot(tp[0] - RING_C[0], tp[1] - RING_C[1]) + Math.sin(ct * 1.3 + m.ph) * 14 + (m.f - .5) * 30 + amp * 30 * Math.sin(m.ph * 3 + ct * 4);
      x = RING_C[0] + Math.cos(ang) * rr; y = RING_C[1] + Math.sin(ang) * rr;
      a = m.al * (1 - .65 * seg(t, m.ta, m.ta + 3)) * (t > T.open ? 1 - .7 * seg(t, T.open, T.open + 2) : 1);
      if (t > T.open && m.k === 0 && m.f < .5 || t > T.open && m.k === 7 && m.f > .5) a *= 1 - seg(t, T.open, T.open + 1.2);
    }
    if (a < .03) continue;
    buckets[Math.min(3, Math.floor(a * 4))].push(x, y, m.r * (t < m.ta ? 1 : .8));
  }
  buckets.forEach((b, i) => { if (!b.length) return; L.globalAlpha = (i + .5) / 4; L.fillStyle = '#000'; L.beginPath(); for (let j = 0; j < b.length; j += 3) { L.moveTo(b[j] + b[j + 2], b[j + 1]); L.ellipse(b[j], b[j + 1], b[j + 2], b[j + 2] * .8, b[j] * .01, 0, 6.29); } L.fill(); });
  L.globalAlpha = 1;
  D.used.light = 1;
}
function drawRing(D, t) {
  const L = { wet: D.ctx.light, dry: D.ctx.ldry };
  D.used.ldry = 1;
  for (let k = 0; k < 8; k++) {
    let p = seg(t, ringT(k), ringT(k) + .55);
    if (p <= 0) continue;
    p = openP(t, k, p);
    draw(L, RING[k], eo(p));
  }
  D.used.light = 1;
}
// 一個角：淡墨點、亮起時的朱紅、往外散的一圈水紋（各角自己一個小層）
function drawCorner(D, t, k) {
  const L = { wet: D.ctx.light, dry: D.ctx.ldry };
  {
    const [x, y] = corner(k);
    const on = seg(t, ringT(Math.max(0, k - 1)) + .4, ringT(Math.max(0, k - 1)) + .9);
    const gone = goneK(t, k);
    if (on > 0) { blot(D.ctx.light, x, y, 15 * eo(on), .7 * gone, k, .9, 70 + k); for (let i = 0; i < 5; i++) { const R = mulberry(300 + k * 9 + i), a = R() * 6.28, d = 10 + R() * 16; blot(D.ctx.ldry, x + Math.cos(a) * d, y + Math.sin(a) * d, 1.5 + R() * 2.5, .8 * gone * on, a, .6, i); } }
    const pre = t < cornerT(k) ? seg(t, cornerT(k) - .6, cornerT(k)) : 0;
    if (pre > 0) { const R = mulberry(600 + k); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28 + R() * .4, d = 14 + 46 * (1 - eo(pre)) + R() * 8; blot(D.ctx.light, x + Math.cos(a) * d, y + Math.sin(a) * d, 2.5 + 5 * pre * R(), .75 * pre, a, .6, 610 + i); } blot(D.ctx.light, x, y, 6 + 12 * pre, .5 * pre, 0, .9, 620); }
    const lit = t >= cornerT(k) ? seg(CT(t), litAt(k), litAt(k) + .45) : 0;
    if (lit > 0) {
      const jg = I.judge[k] || 0, js = [.62, 1.0, 1.4][jg], ja = [.42, .85, .95][jg];   // 沒按：淡淡亮；良好：中；完美：最大
      if (jg) { const g = eo(seg(CT(t), litAt(k), litAt(k) + 1.4)); halo(D.ctx.light, x, y, (20 + 26 * g) * js, .42 * gone, k + 1); if (jg === 2) halo(D.ctx.light, x + 3, y - 2, (30 + 34 * g) * js, .2 * gone, k + 4); }   // 判定：完美暈得最大
      const c = D.ctx.col, R = mulberry(80 + k);
      // 朱紅：幾團不規則的印泥疊在一起，邊上幾點濺開，中間挖幾個小白點（印泥不勻）
      for (let i = 0; i < 5; i++) { const a = R() * 6.28, d = R() * 6 * js * eo(lit); P.colorBlot(c, x + Math.cos(a) * d, y + Math.sin(a) * d, (8 + R() * 6) * js * eo(lit), ja * gone, P.VERM, R() * 3, .7 + R() * .3, k * 10 + i); }
      for (let i = 0; i < 8; i++) { const a = R() * 6.28, d = (18 + R() * 24) * js * eo(lit); P.colorBlot(c, x + Math.cos(a) * d, y + Math.sin(a) * d, .9 + R() * 2.2, ja * .95 * gone, P.VERM, a, .6, k * 20 + i); }
      c.save(); c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 7; i++) { const a = R() * 6.28, d = R() * 9; c.globalAlpha = .5 + R() * .4; c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, .8 + R() * 1.6, 0, 6.29); c.fill(); } c.restore();
      c.globalAlpha = 1; D.used.col = 1;
    }
  }
  const u = t >= cornerT(k) ? seg(CT(t), litAt(k), litAt(k) + 1.6) : 0;
  if (u > 0 && u < 1) { const [x, y] = corner(k), js = [.6, 1, 1.45][I.judge[k] || 0]; ring(L, x, y, 22 + 70 * js * eo(u), .6 * (1 - u) * (js > .7 ? 1 : .6), 90 + k, .9, 6.5, .82); }   // 乾筆水紋：粗、有飛白，不畫成等寬細線
  D.used.light = D.used.ldry = 1;
}
// 頂端的角讓出缺口時淡掉；快淡完時直接當成 0（狀態簽章分 12 級，不這樣做會停在 1/24 的殘影上，留下一團暗紅）
function goneK(t, k) { const g = k === 0 && t > T.open ? 1 - ss(seg(t, T.open, T.open + 1.1)) : 1; return g < .06 ? 0 : g; }
function cornerSig(t, k) {
  const q = v => Math.round(clamp(v) * 12);
  const on = seg(t, ringT(Math.max(0, k - 1)) + .4, ringT(Math.max(0, k - 1)) + .9), lit = t >= cornerT(k) ? seg(CT(t), litAt(k), litAt(k) + .45) : 0;
  const gone = goneK(t, k), u = t >= cornerT(k) ? seg(CT(t), litAt(k), litAt(k) + 1.6) : 0;
  const pre = t < cornerT(k) ? seg(t, cornerT(k) - .6, cornerT(k)) : 0;
  return q(on) + '.' + q(lit) + '.' + q(gone) + '.' + (u > 0 && u < 1 ? Math.round(u * 20) : -1) + '.' + q(pre) + '.' + (I.judge[k] || 0);
}
// 環身的狀態簽章：各筆進度、角點淡墨與朱紅的進度（量化），一樣就不用重烘
function ringSig(t) {
  const q = v => Math.round(clamp(v) * 30);
  let s = '';
  for (let k = 0; k < 8; k++) {
    let p = openP(t, k, seg(t, ringT(k), ringT(k) + .55));
    s += q(p) + '|';
  }
  return s;
}
// 角點亮起時的一圈淡墨水紋
function ringRipples(t) { const out = []; for (let k = 0; k < 8; k++) { const u = seg(t, cornerT(k), cornerT(k) + 1.6); if (u > 0 && u < 1) out.push([k, u]); } return out; }
function drawRingFx(D, t) {
  const L = { wet: D.ctx.light, dry: D.ctx.ldry };
  for (const [k, u] of ringRipples(t)) { const [x, y] = corner(k); ring(L, x, y, 22 + 70 * eo(u), .55 * (1 - u), 90 + k, .9, 2.4, .65); }
  D.used.light = D.used.ldry = 1;
}
// 缺口：一縷淡墨在頂端繞，等玩家
function drawGap(D, t) {
  const L = { wet: D.ctx.light, dry: D.ctx.ldry };
  if (t > T.open + .6) {
    const [x, y] = corner(0), a0 = (CT(t) - T.open) * 1.6;
    const pts = []; for (let i = 0; i <= 8; i++) { const a = a0 - i * .32; pts.push([x + Math.cos(a) * (24 + i), y + Math.sin(a) * (16 + i * .6), 1 - i / 10]); }
    const k = Math.floor(CT(t) * 24);
    draw(L, cached('gap' + k, () => mk(pts, { w: 8, tone: .9, dry: .5, wet: .5, prof: 'cone', seed: 8800 + k % 4 })), 1, .85 * seg(t, T.open + .6, T.open + 1.6) * (1 - closeK()));
  }
  D.used.light = D.used.ldry = 1;
}

// ---------- 旁白位置（設計座標，0..1920 × 0..1080 的中心點） ----------
export const viewCam = t => t < T.bloom ? camAt(t) : camB(t);
export const cornerPos = k => corner(k);
export const RINGC = { c: RING_C, r: RING_R };
export { FROG, PERCH, LETTER_COL_X };
const LETTER_COL_X = c => 9446 - c * 50;
export function linePos(t) {
  if (t < 10.2) return { x: 960, y: 236, align: 'center' };
  if (t < 28.2) return { x: 1200, y: 150, align: 'center' };
  if (t < 32.4) return { x: 1300, y: 150, align: 'center' };
  if (t < 45) return { x: 960, y: 128, align: 'center' };
  if (t < 49.6) return { x: 960, y: 150, align: 'center' };
  if (t < 55.6) return { x: 1380, y: 600, align: 'center' };   // 往下沉時：海面浪線會經過上方，旁白放右側空處
  return { x: 960, y: 900, align: 'center' };
}

// ---------- 每一格 ----------
export function frame(t, D, amp = 0) {
  /** @type {{ itemsA: any[], itemsB: any[], trans: number[], deepA: number[], deepB: number[], used: any, textDark?: number, topDark?: number, [k: string]: any }} */
  const f = { itemsA: [], itemsB: [], trans: [0, 0, 0, 0], deepA: [0, 1, 0], deepB: DEEP, used: D.used };
  const inA = t < T.bloomEnd, inB = t >= T.bloom;
  const ca = camAt(t), cb = camB(t);
  if (inA) {
    const rv = (c, R, t0, t1) => [c[0], c[1], R * Math.pow(eo(seg(t, t0, t1)), 1.1), 1];
    if (I.port) { const wo = [640 - 1452, 70 - 338]; f.itemsA.push({ L: A.window, off: wo, rev: rv([1452 + wo[0], 338 + wo[1]], 900, .1, 2.5) }); }   // 直式：圓窗移到墨條上方（畫面窄，原位置看不到）
    else f.itemsA.push({ L: A.window, rev: rv([1452, 338], 900, .1, 2.5) });
    f.itemsA.push({ L: A.desk, wipe: t < 1.8 || !I.port ? [1, 0, lerp(-120, 2200, eo(seg(t, .0, 1.7))), 1] : [0, 1, A.desk.y0 + A.desk.h - 24, 1] });   // 直式：畫完後換成底邊淡出（直式畫面看得到底邊）
    f.itemsA.push({ L: A.stone, rev: rv(STONE, 520, .5, 2.0) });
    f.itemsA.push({ L: A.brush, wipe: [-1, 0, lerp(-1800, -1150, eo(seg(t, .9, 2.1))), 1] });
    f.itemsA.push({ L: A.stick, off: stickOff(t), rev: [STICK_B[0] + stickOff(t)[0], STICK_B[1] + stickOff(t)[1], 620 * eo(seg(t, T.stickPaint, 2.6)), 1] });
  }
  if (inB) {
    const rt = I.rt, sway = ss(seg(rt, I.bambooT, I.bambooT + .7)) * (1 - seg(rt, I.bambooT + 2.4, I.bambooT + 4.2));   // 點竹子：風吹過
    const fb = L => I.port ? [0, 1, L.y0 + L.h - 24, 1] : undefined;   // 直式：層的底邊用帶雜訊的柔邊淡出，往下看也不會出現直線（橫式底邊在畫面外，照舊）
    f.itemsB.push({ L: B.far, wipe: fb(B.far) }, { L: B.estuary }, { L: B.deep }, { L: B.weed });
    if (I.port) f.itemsB.push({ L: B.skyP }, { L: B.foreP, wipe: [0, 1, B.foreP.y0 + B.foreP.h - 40, 1] });
    { const wa = ss(seg(t, 49.2, 51.8)), wo = [I.whaleX, Math.sin(I.rt * .6) * 8];   // 從暗處慢慢浮現、游過；點了會轉身
      f.itemsB.push({ L: B.whale, off: wo, alpha: wa * (1 - I.whaleTurn) }, { L: B.whaleR, off: wo, alpha: wa * I.whaleTurn }); }
    f.itemsB.push({ L: B.valley, wipe: fb(B.valley) }, { L: B.village, wipe: fb(B.village) }, { L: B.stream, wipe: fb(B.stream) }, { L: B.tree, wipe: fb(B.tree) }, { L: B.lotus, wipe: fb(B.lotus) }, { L: B.bamboo, wipe: fb(B.bamboo) });
    B.leaves.forEach((L, k) => f.itemsB.push({ L, wipe: fb(L), off: [Math.sin(rt * (2.2 + k * .5) + k * 2) * (2 + 11 * sway) + 9 * sway, Math.cos(rt * 1.7 + k) * 3 * sway] }));
    f.itemsB.push({ L: B.hut, wipe: fb(B.hut) });
  }
  // 視圖：書房 → 墨暈 → 長卷
  const S = D.S;
  if (t < T.bloom) { f.camA = ca; f.camB = ca; }
  else if (t < T.bloomEnd) {
    f.camA = ca; f.camB = cb;
    const dp = [(DROP_AT[0] - ca.x) * ca.z * S + D.RW / 2, (DROP_AT[1] - ca.y) * ca.z * S + D.RH / 2];
    f.trans = [dp[0], dp[1], 10 + 2.3 * Math.max(D.RW, D.RH) * Math.pow(ss(seg(t, T.bloom, T.bloomEnd)), 1.15), 1];
    f.deepB = DEEP; f.deepA = [0, 1, 0];
  } else { f.camA = cb; f.itemsA = f.itemsB; f.itemsB = []; f.deepA = DEEP; }
  // 活的層（會動的筆觸）
  const D2 = { eng: ENG };
  if (t < T.bloomEnd) {
    const am = 1 - ss(seg(t, T.bloom + .2, T.bloom + 1.6));
    if (am > .01 && t >= T.form) { const L = live(D2, 'drop', [Math.round(DROP_AT[0]) - 330, 560, 660, 540], 1.5, t < T.hit + 1.2 ? 30 : 15, t, false, (PD, tq) => drawDrop(PD, Math.min(tq, T.bloom), 1), 6.5, 4, t >= T.bloom ? 'freeze' : undefined); /* 轉場開始後墨滴凍結，不再重烘 */ if (L) f.itemsA.push({ L, alpha: am }); }
  }
  const BI = t < T.bloomEnd ? f.itemsB : f.itemsA;
  if (t >= T.bloom) {
    const push = (L, o = {}) => { if (L) BI.push({ L, ...o }); };
    // 信與人形分成兩個小層：信 24fps（寫字、雨洗字），人形 15fps（手臂微動）
    if (t >= LT0 - .1 && t < LT1 + .2) push(live(D2, 'letter', [9140, 270, 360, 470], 1.2, 24, t, false, (PD, tq) => drawLetter(PD, tq)));
    // 雨洗字：只烘「寫好的信」與「洗開的信」兩張，洗的邊界由上往下推（不用每格重畫滴痕）
    if (t >= LT1 + .2 && t < 33.6) {   // 雨洗字：每一欄各烘「寫好」「洗開」兩張，玩家拖過哪一欄，那一欄就由上往下洗開
      const fadeK = 1 - ss(seg(t, 31.2, 33.4));
      for (let c = 0; c < 6; c++) {
        const x = 9446 - c * 50, front = lerp(250, 800, ss(seg(I.rt, I.wash[c], I.wash[c] + 2.2)));
        push(live(D2, 'lA' + c, [x - 36, 270, 72, 470], 1.2, 1, t, false, (PD) => drawLetter(PD, 28.2, false, c), 5, 4, 'A'), { wipe: [0, 1, front, 2], alpha: fadeK });
        push(live(D2, 'lB' + c, [x - 36, 270, 72, 520], 1.2, 1, t, false, (PD) => drawLetter(PD, 32.2, true, c), 5, 4, 'B'), { wipe: [0, 1, front, 1], alpha: fadeK });
      }
    }
    if (t >= T.writer && t < 34) push(live(D2, 'writer', [9560, 540, 520, 330], 1.2, 15, t, false, (PD, tq) => drawWriterDyn(PD, tq, 1)));
    const rt = I.rt;
    if (t > 34.4 && t < 39.8) { const rq = Math.floor(rt * 20) / 20, [bx, by, fly] = birdPos(rq), idle = rq < I.birdT || rq > I.birdT + 4;   // 沒點時鳥停著不動，不必重烘
      if (fly < 1) push(live(D2, 'bird', [bx - 100, by - 120, 200, 170], 1.5, 20, rt, false, (PD, tq) => drawBird(PD, tq), 5, 4, idle ? 's' : undefined)); }
    if (t > 36 && t < 44) { const idle = !I.frogT.some(f => rt > f - .1 && rt < f + 2.2); push(live(D2, 'frog', [FROG[0] - 110, FROG[1] - 90, 260, 170], 1.5, 20, rt, false, (PD, tq) => drawFrog(PD, tq), 5, 4, idle ? 's' + I.frogT.length : undefined)); }
    if (t >= SELF_START && t < T.swarm + 1.6) { const tq = Math.floor(t * 24) / 24, h = selfHead(tq); push(live(D2, 'self', [h[0] - 230, h[1] - 230, 460, 460], 1.3, 24, rt, true, (PD) => drawSelf(PD, tq), 5, 9, tq + ':' + Math.round(I.sinkX))); }
    const rk = t < T.rain ? 0 : Math.min(seg(t, T.rain - .2, T.rain + .3), 1 - .8 * seg(t, 35, 40.5)) * (1 - seg(t, 43, 45));
    if (rk > .01) { const port = D.RH > D.RW, rr = port ? [520, -460, 880, 2000] : [0, 0, 1920, 1080];
      push(live(D2, 'rain', rr, port ? .4 : .5, 24, rt, false, (PD, tq) => drawRain(PD, tq, rk, rr[1] - 120, rr[3] + 220), 2), { screen: true }); }
    if (I.sonar.some(e => rt - e.t < 2.6)) { const e = I.sonar[I.sonar.length - 1]; push(live(D2, 'sonar', [e.x - 720, e.y - 240, 1440, 480], .6, 20, rt, true, (PD, tq) => drawSonar(PD, tq), 4, 4)); }
    if (t >= T.swarm - .4) {
      const ct = CT(t); push(live(D2, 'motes', [0, 0, 1920, 1080], .5, 20, ct, true, (PD, cq) => drawSwarm(PD, t, amp, cq), 3, 2.5), { screen: true });
      push(live(D2, 'ring', [560, 70, 800, 800], 1.1, 20, t, true, (PD, tq) => drawRing(PD, tq), 4, 4, ringSig(t)), { screen: true });
      for (let k = 0; k < 8; k++) { if (t < ringT(Math.max(0, k - 1)) + .4) continue; const [cx, cy] = corner(k); push(live(D2, 'c' + k, [cx - 115, cy - 115, 230, 230], 1.1, 20, t, true, (PD, tq) => drawCorner(PD, tq, k), 4, 4, cornerSig(t, k)), { screen: true }); }
      if (t > T.open + .6 && closeK() < 1) { const [gx, gy] = corner(0); push(live(D2, 'gap', [gx - 90, gy - 80, 180, 160], 1.1, 20, CT(t), true, (PD) => drawGap(PD, t), 4, 4), { screen: true }); }
      if (I.rt >= I.firstT) { const u = I.rt - I.firstT;
        const [mx, my] = corner(MARK_K); const L = live(D2, 'first', [Math.round(mx) - 240, Math.round(my) - 400, 460, 640], 1, 24, I.rt, true, (PD, tq) => drawFirst(PD, Math.min(3.2, tq - I.firstT)), 4, 6.5, u > 3.2 ? 'done' : undefined); if (L) BI.push({ L, screen: true }); }
    }
  }
  // 提示圈（會呼吸的乾筆淡墨）
  if (I.hint && I.hint.a > .01) {   // 層的大小固定（換關卡不重建層），墨點在層裡畫；呼吸用貼上時的濃淡，不必重烘
    const h = I.hint, list = t < T.bloom ? f.itemsA : BI, s = 1.2, sw = h.kind === 'swipe';
    const rect = sw ? [Math.round(h.x - h.len - 60), Math.round(h.y - 70), h.len + 120, 140] : [Math.round(h.x - 60), Math.round(h.y - 60), 120, 120];
    const L = live(D2, sw ? 'hintSw' : h.screen ? 'hintS' : 'hintW', rect, s, 20, I.rt, true, (PD, tq) => drawHint(PD, tq, h), 3, 3, Math.round(clamp(h.d || 0) * 16) + ':' + Math.round(h.a * 10) + ':' + Math.round(h.x) + ':' + Math.round(h.y));
    if (L) list.push({ L, screen: !!h.screen, alpha: .84 + .16 * Math.sin(I.rt * 2.6) });
  }
  // 結尾：輕輕收暗
  f.fade = .0;
  f.vig = t > 52 ? .32 : .22;
  // 旁白底下的紙有多暗（決定字色）
  const lp = linePos(t), cam = t < T.bloomEnd ? (t < T.bloom ? ca : ca) : cb;
  const wy = (lp.y - 540) / cam.z + cam.y;
  f.textDark = t < T.bloomEnd ? 0 : deepK(wy);
  f.topDark = t < T.bloomEnd ? 0 : deepK((40 - 540) / cam.z + cam.y);
  return f;
}
