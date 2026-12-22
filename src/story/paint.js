// 各場景的畫法：全部用 lemo 筆刷引擎（ink.js）畫成筆觸、墨塊、墨點，沒有平塗加乾淨邊。
import { mk, draw, drawSeq, mass, blot, qpts, TONE } from './lemo/ink.js';
import { ridgeFn, mountainLayerGen, cun, cliff, pine, reed, vn2 } from './lemo/land.js';
import { clamp, lerp, mulberry, vnoise, ss } from './lemo/lib.js';
import { XU } from './xu-path.js';

export const VERM = [176, 46, 34];

// 一段山：直接在世界座標算（ridge 給世界 x → 世界 y）
export function range(L, x0, x1, y0, y1, ridge, o) { for (const _ of rangeGen(L, x0, x1, y0, y1, ridge, o)) { /* 一次畫完 */ } }
/** 同 range，分段畫（預載時每段之間讓出畫面）。 */
export function* rangeGen(L, x0, x1, y0, y1, ridge, o) {
  const res = o.res || L.s || 1;
  const W = Math.ceil((x1 - x0) * res), H = Math.ceil((y1 - y0) * res);
  const out = {};
  yield* mountainLayerGen({ W, H, ridge: px => (ridge(x0 + px / res) - y0) * res, depth: o.depth * res, tone: o.tone, rim: o.rim, rimW: (o.rimW || 16) * res, mist: o.mist, seed: o.seed, xmask: o.xmask ? (px => o.xmask(x0 + px / res)) : null }, out);
  const c = L.ink[o.dry ? 'dry' : 'wet']; c.save(); c.imageSmoothingEnabled = true; c.drawImage(out.cv, x0, y0, x1 - x0, y1 - y0); c.restore();
}

// 米點（雨景山樹）：橫臥的濕墨點，一叢一叢
export function miDots(L, x, y, w, h, n, tone, seed) {
  const R = mulberry(seed);
  for (let i = 0; i < n; i++) {
    const u = R(), v = Math.pow(R(), 1.6);
    const px = x + (u - .5) * w * (1 - v * .3), py = y + v * h;
    blot(L.ink.wet, px, py, 3 + R() * 5.5, tone * (.45 + .45 * R()) * (1 - v * .6), (R() - .5) * .25, .32 + R() * .16, seed * 7 + i);
  }
}

// ---------------- 書房 ----------------
export function moonWindow(L, cx, cy, r, seed = 3) { for (const _ of moonWindowGen(L, cx, cy, r, seed)) { /* 一次畫完 */ } }
export function* moonWindowGen(L, cx, cy, r, seed = 3) {
  const R = mulberry(seed);
  // 窗裡：遠山、雲霧、一枝松（剪在圓裡）
  for (const c of [L.ink.wet, L.ink.dry]) { c.save(); c.beginPath(); for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2, rr = r - 10 + (vnoise(seed + i * .7) - .5) * 4; i ? c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : c.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } c.clip(); }
  const far = ridgeFn([[cx - r * .5, r * .55, r * .35], [cx + r * .15, r * .38, r * .3], [cx + r * .7, r * .5, r * .3]], cy + r * .35, seed, 10);
  yield* rangeGen(L, cx - r, cx + r, cy - r, cy + r, far, { depth: r * .7, tone: .14, rim: .5, rimW: 12, mist: .9, seed });
  const mid = ridgeFn([[cx - r * .7, r * .32, r * .25], [cx - r * .2, r * .22, r * .22]], cy + r * .62, seed + 4, 12);
  yield* rangeGen(L, cx - r, cx + r, cy - r, cy + r, mid, { depth: r * .4, tone: .34, rim: .75, rimW: 9, mist: .7, seed: seed + 4 });
  yield;
  cun(L.ink, { x0: cx - r * .95, x1: cx + r * .1, ridge: mid, tone: .3, cun: 1.3, moss: 1.6, seed: seed + 4, cunLen: .5, cunW: .7, mossR: .8 });
  pine(L.ink, cx + r * .62, cy + r * .95, .78, seed + 9, 0, 0, -1);
  for (const c of [L.ink.wet, L.ink.dry]) c.restore();
  yield;
  // 窗框：外圈兩筆飽墨大筆（左右各一），內圈一筆細線
  const arc = (a0, a1, rr) => { const pts = []; for (let i = 0; i <= 14; i++) { const a = lerp(a0, a1, i / 14); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, .85 + .3 * Math.sin(i / 14 * Math.PI)]); } return pts; };
  draw(L.ink, mk(arc(-1.75, 1.62, r + 16), { w: 30, tone: .8, side: .85, darkDir: [1, 0], brWet: true, body: .5, dry: .42, wet: .75, prof: 'brush', seed: seed * 11 }));
  draw(L.ink, mk(arc(1.5, 4.62, r + 16), { w: 34, tone: .86, side: .85, darkDir: [-1, 0], brWet: true, body: .5, dry: .38, wet: .75, prof: 'brush', seed: seed * 13 }));
  draw(L.ink, mk(arc(-1.6, 4.5, r - 4), { w: 5, tone: .6, dry: .62, wet: .2, prof: 'even', seed: seed * 17, gapLen: 900 }), 1, .8);
  // 牆面：窗外一圈極淡的濕墨（牆的影子），只在左下
  mass(L.ink.wet, [[cx - r - 70, cy - r * .2], [cx - r - 20, cy + r * .9], [cx - r * .2, cy + r + 60], [cx + r * .4, cy + r + 40], [cx - r * .3, cy + r + 10], [cx - r - 10, cy + r * .3]], .07, 14, seed, [cx - r, cy, cx, cy + r, 1, .2]);
}

export function desk(L, y, seed = 5) {
  const R = mulberry(seed);
  // 桌緣：一條飽墨長筆（墨色在下側），前板淡墨往下散
  draw(L.ink, mk([[-60, y + 14, .8], [500, y + 6, 1], [1100, y - 2, 1.05], [1980, y - 12, .9]], { w: 24, tone: .86, side: .85, darkDir: [0, 1], brWet: true, body: .45, dry: .45, wet: .7, prof: 'even', seed: seed * 3, gapLen: 1400 }));
  draw(L.ink, mk([[-40, y + 40], [900, y + 30], [1960, y + 18]], { w: 9, tone: .55, dry: .7, wet: .2, prof: 'even', seed: seed * 7, gapLen: 1600 }), 1, .7);
  mass(L.ink.wet, [[-40, y + 22], [1960, y + 4], [1960, y + 200], [-40, y + 200]], .3, 10, seed, [0, y, 0, y + 190, 1, .05]);
  mass(L.ink.wet, [[-40, y + 70], [1960, y + 52], [1960, y + 120], [-40, y + 140]], .08, 16, seed + 9, [0, y + 60, 0, y + 140, 1, 0]);
}

export function inkstone(L, cx, cy, seed = 7) {
  const rx = 190, ry = 46, R = mulberry(seed);
  const ell = (a0, a1, n, kx = 1, ky = 1, dy = 0) => { const pts = []; for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); pts.push([cx + Math.cos(a) * rx * kx, cy + dy + Math.sin(a) * ry * ky, 1]); } return pts; };
  // 石側（厚度）：淡墨塊＋斧劈短皴
  mass(L.ink.wet, [...ell(0, Math.PI, 16).map(p => [p[0], p[1]]), ...ell(Math.PI, 0, 16, 1, 1, 38).map(p => [p[0], p[1]])].reverse(), .3, 3, seed, [cx, cy, cx, cy + ry + 40, .5, 1.1]);
  for (let i = 0; i < 3; i++) { const a = .5 + i * .9 + R() * .3; const x = cx + Math.cos(a) * rx * .9, y = cy + Math.sin(a) * ry + 12; draw(L.ink, mk([[x + 30, y + 2], [x, y + 8], [x - 40, y + 4]], { w: 6, tone: .5, dry: .7, wet: .2, prof: 'tip', seed: seed * 30 + i }), 1, .6); }
  draw(L.ink, mk(ell(.15, Math.PI - .1, 14, 1, 1, 38), { w: 10, tone: .7, dry: .6, wet: .3, prof: 'brush', seed: seed * 5 }), 1, .8);
  // 面：後緣、前緣兩筆
  draw(L.ink, mk(ell(Math.PI + .05, Math.PI * 2 + .1, 16), { w: 11, tone: .82, dry: .5, wet: .4, prof: 'brush', seed: seed * 7 }));
  draw(L.ink, mk(ell(-.05, Math.PI + .08, 16), { w: 16, tone: .9, side: .8, darkDir: [0, 1], brWet: true, body: .4, dry: .45, wet: .6, prof: 'brush', seed: seed * 9 }));
  // 墨池：濃濕墨，留一道反光
  mass(L.ink.wet, ell(0, Math.PI * 2, 20, .3, .52).map(p => [p[0] - rx * .62, p[1] + 2]), .82, 2.5, seed + 1);
  for (const c of [L.ink.wet]) { c.save(); c.globalCompositeOperation = 'destination-out'; blot(c, cx - rx * .66, cy - 6, 14, .85, -.15, .22, seed); c.restore(); }
  // 研磨面：一層半濕的墨
  mass(L.ink.wet, ell(0, Math.PI * 2, 20, .46, .5).map(p => [p[0] + rx * .28, p[1] + 3]), .2, 4, seed + 2);
}

export function brushOnDesk(L, x, y, seed = 9) {
  // 筆桿一筆（上緣淡、下緣濃），筆頭焦墨一筆，尾端一點
  draw(L.ink, mk([[x, y, .9], [x + 200, y - 14, 1], [x + 390, y - 30, 1]], { w: 11, tone: .72, side: .75, darkDir: [0, 1], dry: .35, wet: .35, prof: 'even', seed: seed * 3 }));
  draw(L.ink, mk([[x + 390, y - 30], [x + 410, y - 32]], { w: 13, tone: .92, dry: .3, prof: 'even', seed: seed * 4 }));
  draw(L.ink, mk([[x + 2, y, 1], [x - 50, y + 6, 1], [x - 96, y + 12, .3]], { w: 17, tone: .96, dry: .25, wet: .65, prof: 'nail', seed: seed * 5 }));
  mass(L.ink.wet, [[x - 100, y + 22], [x + 380, y - 8], [x + 400, y + 2], [x - 60, y + 30]], .06, 6, seed, [0, y, 0, y + 30, 1, 0]);
}

// 墨條（自己的一層，會動）：軸線從 b（研磨端）到 a（頂端）
export function inkStick(L, bx, by, ax, ay, w = 66, seed = 11) {
  const dx = ax - bx, dy = ay - by, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  const P = (s, o) => [bx + ux * s + nx * o, by + uy * s + ny * o];
  mass(L.ink.wet, [P(0, -w / 2 + 4), P(len, -w / 2), P(len, w / 2), P(0, w / 2 - 2)], .55, 2.2, seed, [...P(0, -w / 2), ...P(0, w / 2), .8, 1.15]);
  draw(L.ink, mk([P(len - 4, -w / 2 + 6), P(len * .5, -w / 2 + 4), P(6, -w / 2 + 6)], { w: 15, tone: .9, side: .85, darkDir: [nx * -1, ny * -1], brWet: true, body: .4, dry: .4, wet: .6, prof: 'even', seed: seed * 3 }));
  draw(L.ink, mk([P(len - 6, w / 2 - 4), P(len * .5, w / 2 - 3), P(10, w / 2 - 5)], { w: 10, tone: .78, side: .8, darkDir: [nx, ny], dry: .55, wet: .4, prof: 'even', seed: seed * 5 }));
  draw(L.ink, mk([P(len, -w / 2 + 2), P(len + 3, 0), P(len, w / 2 - 2)], { w: 9, tone: .85, dry: .4, wet: .4, prof: 'even', seed: seed * 7 }));
  // 框線紋飾（印記下方的長方框）
  draw(L.ink, mk([P(len - 140, -w / 2 + 14), P(70, -w / 2 + 14)], { w: 3.2, tone: .2, dry: .5, prof: 'even', seed: seed * 9 }), 1, .6);
  draw(L.ink, mk([P(len - 140, w / 2 - 14), P(70, w / 2 - 14)], { w: 3.2, tone: .2, dry: .5, prof: 'even', seed: seed * 10 }), 1, .6);
  // 研磨端：濕墨更濃
  mass(L.ink.wet, [P(0, -w / 2 + 2), P(26, -w / 2), P(30, w / 2), P(0, w / 2)], .5, 3, seed + 3);
  return { P, len, ux, uy, nx, ny };
}

// 朱紅白文印：方印＋挖白的「許」；c 是彩色層
let XU_P = null;
export function xuSeal(c, x, y, size, ang, am = 1, seed = 4) {
  if (am <= .01) return;
  if (!XU_P) XU_P = new Path2D(XU);
  c.save(); c.translate(x, y); c.rotate(ang);
  const S = size, jit = S * .025;
  c.beginPath();
  for (let i = 0; i < 28; i++) {
    const t = i / 28 * 4, sd = Math.floor(t), u = t - sd;
    let px, py; if (sd === 0) { px = u; py = 0; } else if (sd === 1) { px = 1; py = u; } else if (sd === 2) { px = 1 - u; py = 1; } else { px = 0; py = 1 - u; }
    px = (px - .5) * S + (vnoise(seed + i * 1.3) - .5) * jit * 2; py = (py - .5) * S + (vnoise(seed + 40 + i * 1.3) - .5) * jit * 2;
    i ? c.lineTo(px, py) : c.moveTo(px, py);
  }
  c.closePath(); c.fillStyle = `rgba(${VERM.join(',')},${clamp(am)})`; c.fill();
  c.globalCompositeOperation = 'destination-out';
  c.save(); c.translate(-S * .4, -S * .41); c.scale(S * .8, S * .82); c.fillStyle = '#000'; c.fill(XU_P); c.restore();
  c.lineWidth = S * .06; c.strokeStyle = '#000';
  c.beginPath(); c.rect(-S * .44, -S * .44, S * .88, S * .88); c.globalAlpha = .0; c.stroke(); c.globalAlpha = 1;
  for (let i = 0; i < 55; i++) { const a = vnoise(seed + i * 3.7) - .5, b = vnoise(seed + 91 + i * 2.9) - .5; c.globalAlpha = .4 + .6 * vnoise(i * 1.1); c.beginPath(); c.arc(a * S, b * S, S * (.006 + .016 * vnoise(i * 5.3)), 0, 7); c.fill(); }
  c.restore();
}

// ---------------- 寫信的人與草堂 ----------------
export function thatchRoof(L, x0, x1, peakX, peakY, eaveY0, eaveY1, seed = 21) {
  const R = mulberry(seed);
  mass(L.ink.wet, [[x0 - 30, eaveY0], [peakX, peakY], [x1 + 30, eaveY1], [x1 - 20, eaveY1 + 24], [x0 - 10, eaveY0 + 26]], .42, 8, seed, [0, peakY, 0, eaveY1 + 30, .5, 1.2]);
  // 屋簷：一條飽墨（下側濃）
  draw(L.ink, mk([[x0 - 34, eaveY0 + 10, .8], [(x0 + x1) / 2, (eaveY0 + eaveY1) / 2 + 26, 1.1], [x1 + 34, eaveY1 + 12, .8]], { w: 26, tone: .9, side: .85, darkDir: [0, 1], brWet: true, body: .45, dry: .42, wet: .7, prof: 'even', seed: seed * 3 }));
  // 茅草：順坡的乾筆
  for (let i = 0; i < 46; i++) {
    const u = R(), left = u < (peakX - x0) / (x1 - x0);
    const sx = lerp(x0, x1, u), sy = left ? lerp(eaveY0, peakY, (sx - x0) / (peakX - x0)) : lerp(peakY, eaveY1, (sx - peakX) / (x1 - peakX));
    const dx = left ? -1 : 1, L2 = (x1 - x0) * (.08 + R() * .12);
    const sl = left ? (eaveY0 - peakY) / (peakX - x0) : (eaveY1 - peakY) / (x1 - peakX);
    draw(L.ink, mk([[sx, sy + 6 + R() * 8], [sx + dx * L2 * .5, sy + 6 + L2 * .5 * sl + 3], [sx + dx * L2, sy + 6 + L2 * sl + 4]], { w: 6 + R() * 5, tone: .85, dry: .5, wet: .25, prof: 'tip', seed: seed * 40 + i }), 1, .75);
  }
  const rp = []; for (let i = 0; i <= 8; i++) { const u = i / 8; rp.push(u < .5 ? [lerp(x0 + 20, peakX, u * 2), lerp(peakY + (eaveY0 - peakY) * .9, peakY + 2, u * 2)] : [lerp(peakX, x1 - 20, u * 2 - 1), lerp(peakY + 2, peakY + (eaveY1 - peakY) * .9, u * 2 - 1)]); }
  draw(L.ink, mk(rp, { w: 10, tone: .88, dry: .5, wet: .3, prof: 'brush', seed: seed * 5, per: 3 }), 1, .9);
}
export function post(L, x, y0, y1, w = 12, seed = 1) {
  draw(L.ink, mk([[x, y0], [x + 2, (y0 + y1) / 2], [x - 1, y1]], { w, tone: .82, side: .7, darkDir: [1, 0], dry: .5, wet: .4, prof: 'even', seed }));
}
export function willow(L, x, y, h, seed = 31, flip = 1) {
  const R = mulberry(seed), T = (a, b) => [x + a * flip, y + b];
  const trunk = [T(0, 0), T(-14, -h * .3), T(10, -h * .6), T(-6, -h * .85), T(30, -h)];
  draw(L.ink, mk(trunk, { w: 22, tone: .8, side: .85, darkDir: [flip, 0], brWet: true, body: .35, dry: .6, wet: .75, prof: 'press', seed: seed * 3 }));
  const tips = [];
  for (let i = 0; i < 6; i++) { const b0 = trunk[2 + (i % 3)], ang = -.9 + (R() - .5) * 1.0, L2 = h * (.2 + R() * .22); const b1 = [b0[0] + Math.cos(ang) * L2 * flip * (i % 2 ? 1 : -1), b0[1] + Math.sin(ang) * L2]; draw(L.ink, mk([b0, [(b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2 - 10], b1], { w: 6, tone: .8, dry: .55, wet: .2, prof: 'tip', seed: seed * 10 + i })); tips.push(b1); }
  // 垂枝：長而細、順風微彎
  for (let i = 0; i < 44; i++) {
    const tp = tips[i % tips.length], sx = tp[0] + (R() - .5) * 80, sy = tp[1] + (R() - .3) * 30, L2 = h * (.35 + R() * .5);
    draw(L.ink, mk([[sx, sy], [sx - 8 + R() * 6, sy + L2 * .5], [sx - 22 - R() * 10, sy + L2]], { w: 2.2 + R() * 1.2, tone: .55 + R() * .3, dry: .5, wet: .25, prof: 'tip', seed: seed * 100 + i }), 1, .8);
    for (let k = 0; k < 4; k++) { const v = .3 + k * .17 + R() * .05; blot(L.ink.wet, sx - 6 * v - 14 * v * v, sy + L2 * v, 2 + R() * 2, .35, 1.2, .35, seed + i * 5 + k); }
  }
}

// 人形（寫意）：淡墨身體一塊＋兩筆飽墨＋焦墨頭髮與筆；回傳要依序畫的筆畫
export function writerStrokes(x, y, s = 1, seed = 41) {
  // 寫意人物（照 lemo hero.js）：淡墨身體一團＋兩筆飽墨衣褶（墨色在外側，筆自己帶出輪廓）；
  // 頭是清墨一筆、後腦淡墨、濃墨髮、焦墨髻；握筆的手臂一筆；臉不畫五官
  const T = (a, b) => [x + a * s, y + b * s];
  const LOAD = (w, tone, dark, o = {}) => ({ w: w * s, tone, darkDir: dark, side: o.side ?? .85, brWet: true, body: o.body ?? .45, dry: o.dry ?? .4, wet: .9, prof: o.prof || 'robe', seed: seed + (o.sd || 0) });
  const S = [];
  // 1 身體：清墨一團，上淡下略濃
  S.push({ mass: [T(-78, 2), T(-72, -84), T(-46, -142), T(-8, -164), T(26, -154), T(56, -116), T(100, -96), T(124, -62), T(152, -18), T(156, 2)], a: .34, jit: 6 * s, g: [...T(0, -170), ...T(0, 0), .65, 1.15] });
  // 2 背：飽墨長筆，墨在背側
  S.push(mk([T(-6, -164), T(-44, -140), T(-66, -88), T(-74, -36), T(-80, 0)], LOAD(30, .8, [-1, 0], { sd: 0 })));
  // 3 膝與衣擺：飽墨一筆，墨在下側
  S.push(mk([T(-46, -8), T(30, -26), T(100, -24), T(158, -2)], LOAD(17, .66, [0, 1], { dry: .48, sd: 3 })));
  // 4 衣褶：一筆乾的淡線
  S.push(mk([T(-24, -128), T(-4, -76), T(22, -34)], { w: 2.6 * s, tone: .6, dry: .72, prof: 'tip', seed: seed + 5 }));
  // 5 交領
  S.push(mk([T(-4, -168), T(14, -150), T(26, -126)], { w: 3.6 * s, tone: .82, dry: .45, prof: 'tip', seed: seed + 6 }));
  // 6 握筆的手臂（寫字時由動態層換成微動的版本）
  S.push({ mass: [T(2, -154), T(40, -126), T(86, -110), T(128, -104), T(128, -86), T(96, -80), T(60, -88), T(24, -112)], a: .2, jit: 3 * s });   // 袖子：清墨一塊
  S.armIdx = S.length;
  S.push(mk([T(4, -150), T(40, -118), T(84, -100), T(126, -94)], LOAD(22, .78, [0, 1], { prof: 'brush', dry: .42, sd: 1 })));
  // 7 袖口下垂：一小筆
  S.push(mk([T(42, -106), T(70, -88), T(98, -86)], LOAD(9, .6, [0, 1], { prof: 'tip', dry: .5, sd: 7 })));
  // 8 頭：清墨一筆（濕、不積邊）＋後腦一筆淡墨
  { const hp = [], hb = []; for (let i = 0; i < 14; i++) { const t = i / 14 * Math.PI * 2; hp.push(T(12 + Math.cos(t) * 19, -192 + Math.sin(t) * 22)); if (Math.cos(t) < .2) hb.push(T(8 + Math.cos(t) * 15, -192 + Math.sin(t) * 19)); }
    S.push({ mass: hp, a: .3, jit: 2.5 * s, g: [...T(30, -192), ...T(-8, -192), .7, 1.2] });   // 頭：淡墨一團（臉側較淡）
    S.push({ mass: hb, a: .28, jit: 2 * s }); }                                                  // 後腦再壓一層
  // 9 髮：濃墨飽筆蓋住頭頂與後腦
  S.push(mk([T(28, -208), T(10, -216), T(-8, -206), T(-12, -186)], LOAD(13, .9, [-1, -1], { prof: 'lens', dry: .3, sd: 2 })));
  // 10 髻：焦墨一點
  S.push({ bun: T(-6, -220), r: 9 * s });
  return S;
}
export function drawWriter(Lc, S, p) {
  // p ∈ [0,1]：照筆順畫進來（每筆分到一段時間）
  const n = S.length;
  S.forEach((st, i) => {
    const q = clamp(p * n - i);
    if (q <= 0) return;
    if (st.mass) mass(Lc.wet, st.mass, st.a * q, st.jit, 3, st.g);
    else if (st.head) { blot(Lc.wet, st.head[0], st.head[1], st.r, .16 * q, .3, 1.12, 5); blot(Lc.wet, st.head[0] + st.r * .15, st.head[1] + st.r * .2, st.r * .75, .08 * q, .3, 1.1, 6); }
    else if (st.bun) blot(Lc.wet, st.bun[0], st.bun[1], st.r, .92 * q, .4, .8, 7);
    else draw(Lc, st, q);
  });
}

// ---------------- 村落 ----------------
export function hut(L, x, y, w, h, seed = 51) {
  // 茅屋：矮牆（淡墨＋兩側濃墨直筆）、厚茅頂壓得低、門是一塊濃墨
  const R = mulberry(seed), ww = w * .78, top = y - h * .5;
  mass(L.ink.wet, [[x - ww / 2, top], [x + ww / 2, top + 2], [x + ww / 2 + 2, y], [x - ww / 2 - 2, y]], .2, 4, seed, [0, top, 0, y, 1.1, .55]);
  for (const sx of [-1, 1]) draw(L.ink, mk([[x + sx * ww / 2, top + 4, .9], [x + sx * ww / 2 + (R() - .5) * 3, y, 1]], { w: 6, tone: .85, dry: .5, wet: .4, prof: 'brush', seed: seed * 3 + sx }));
  mass(L.ink.wet, [[x + ww * .06, top + h * .12], [x + ww * .26, top + h * .12], [x + ww * .27, y], [x + ww * .05, y]], .55, 3, seed + 4);
  draw(L.ink, mk([[x - ww * .32, top + h * .16], [x - ww * .12, top + h * .16]], { w: 4, tone: .7, dry: .6, prof: 'even', seed: seed * 5 }), 1, .8);
  thatchRoof(L, x - w * .62, x + w * .62, x + (R() - .5) * w * .12, y - h * 1.02, top + h * .06, top + h * .1, seed);
  draw(L.ink, mk([[x - w * .75, y + 3], [x, y + 1], [x + w * .75, y - 1]], { w: 9, tone: .55, dry: .65, wet: .3, prof: 'tip', seed: seed * 4 }), 1, .8);
}
export function temple(L, x, y, s = 1, seed = 61) {
  const T = (a, b) => [x + a * s, y + b * s];
  const roof = (yy, hw, hh, sd) => {
    mass(L.ink.wet, [T(-hw, yy + 6), T(-hw * .6, yy - hh * .55), T(0, yy - hh), T(hw * .6, yy - hh * .55), T(hw, yy + 6), T(hw * .7, yy + 14), T(-hw * .7, yy + 14)], .5, 3 * s, sd, [...T(0, yy - hh), ...T(0, yy + 14), .8, 1.1]);
    draw(L.ink, mk([T(-hw - 18, yy - 14), T(-hw * .7, yy + 10), T(0, yy + 14), T(hw * .7, yy + 10), T(hw + 18, yy - 14)], { w: 13 * s, tone: .92, side: .8, darkDir: [0, 1], brWet: true, body: .4, dry: .4, wet: .6, prof: 'even', seed: sd }));
    draw(L.ink, mk([T(-hw * .5, yy - hh * .8), T(0, yy - hh - 4), T(hw * .5, yy - hh * .8)], { w: 6 * s, tone: .9, dry: .4, prof: 'tip', seed: sd + 3 }));
  };
  roof(-120, 120, 60, seed); roof(-38, 150, 46, seed + 7);
  for (const dx of [-110, -40, 40, 110]) post(L, x + dx * s, y - 30 * s, y, 8 * s, seed + dx);
  mass(L.ink.wet, [T(-120, -28), T(120, -28), T(120, 0), T(-120, 0)], .12, 3, seed, [...T(0, -28), ...T(0, 0), 1.5, .5]);
  for (let i = 0; i < 3; i++) draw(L.ink, mk([T(-150 - i * 14, 8 + i * 9), T(150 + i * 14, 8 + i * 9)], { w: 6 * s, tone: .6, dry: .6, prof: 'even', seed: seed * 9 + i }), 1, .8);
  // 旗桿與幡
  draw(L.ink, mk([T(190, 10), T(192, -230)], { w: 4 * s, tone: .85, dry: .4, prof: 'even', seed: seed * 11 }));
  draw(L.ink, mk([T(194, -220), T(208, -170), T(204, -110)], { w: 18 * s, tone: .45, dry: .5, wet: .6, prof: 'robe', seed: seed * 12 }), 1, .8);
}

// ---------------- 溪 ----------------
export const streamY = x => 905 + 26 * Math.sin(x * .0016 + 1.3) + 14 * Math.sin(x * .0047 + .4) - clamp((5200 - x) / 2400) * 40;
export const streamW = x => lerp(40, 190, clamp((9600 - x) / 5600)) + clamp((4200 - x) / 1400) * 260;
export function stream(L, x0, x1, seed = 71) {
  const R = mulberry(seed);
  // 兩岸：飽墨的岸線一段一段（墨色在岸那側），夾一點淡墨的坡
  for (let side = -1; side <= 1; side += 2) {
    let x = x1;
    let k = 0;
    while (x > x0) {
      const L2 = 220 + R() * 260, xe = Math.max(x0, x - L2), pts = [];
      for (let i = 0; i <= 6; i++) { const xx = lerp(x, xe, i / 6); pts.push([xx, streamY(xx) + side * streamW(xx) / 2 + (R() - .5) * 6, .75 + .4 * Math.sin(i / 6 * Math.PI)]); }
      draw(L.ink, mk(pts, { w: (side < 0 ? 15 : 18) + R() * 6, tone: side < 0 ? .7 : .8, side: .85, darkDir: [0, side], brWet: true, body: .3, dry: .55, wet: .7, prof: 'brush', seed: seed * 100 + k }), 1, .9);
      x = xe - 40 - R() * 120; k++;
    }
  }
  // 兩岸的淡墨坡：整條連成一塊（分段畫會在段落交界露出直邊）
  { const N = Math.ceil((x1 - x0) / 40), lo = [], up = [], upTop = [];
    for (let i = 0; i <= N; i++) { const xx = lerp(x0, x1, i / N); lo.push([xx, streamY(xx) + streamW(xx) / 2 + 4]); up.push([xx, streamY(xx) - streamW(xx) / 2 - 2]); upTop.push([xx, streamY(xx) - streamW(xx) / 2 - 60 - 50 * vnoise(xx * .006 + 3)]); }
    mass(L.ink.wet, [...lo, [x1, 1090], [x0, 1090]], .13, 6, seed + 1, [0, 900, 0, 1090, 1, .25]);
    mass(L.ink.wet, [...up, ...upTop.reverse()], .09, 10, seed + 2, [0, 900, 0, 800, 1, 0]); }
  // 水是留白：幾道順流的乾筆細紋
  for (let i = 0; i < (x1 - x0) / 120; i++) {
    const xx = lerp(x0, x1, R()), wv = streamW(xx), off = (R() - .5) * wv * .6, L2 = 60 + R() * 140;
    const pts = []; for (let j = 0; j <= 4; j++) { const x2 = xx - j / 4 * L2; pts.push([x2, streamY(x2) + off + Math.sin(j * 1.7) * 3]); }
    draw(L.ink, mk(pts, { w: 2.6, tone: .45, dry: .8, wet: 0, prof: 'tip', seed: seed * 300 + i }), 1, .6);
  }
}
export function rock(L, x, y, s, seed = 81) {
  const R = mulberry(seed), T = (a, b) => [x + a * s, y + b * s];
  const top = [T(-64, 2), T(-50, -16), T(-22, -30), T(6, -27), T(30, -20), T(52, -8), T(66, 4)];
  mass(L.ink.wet, [...top, T(56, 12), T(-54, 12)], .3, 3 * s, seed, [...T(0, -30), ...T(0, 12), .45, 1.25]);
  draw(L.ink, mk(top.slice(0, 5), { w: 8 * s, tone: .9, side: .8, darkDir: [0, -1], dry: .45, wet: .4, prof: 'brush', seed: seed * 3 }));
  draw(L.ink, mk(top.slice(4), { w: 6 * s, tone: .8, dry: .55, wet: .3, prof: 'tip', seed: seed * 4 }));
  for (let i = 0; i < 2; i++) { const p = T(-26 + i * 34 + R() * 10, -18 + R() * 6); draw(L.ink, mk([p, [p[0] + 14 * s, p[1] + 10 * s], [p[0] + 20 * s, p[1] + 24 * s]], { w: 9 * s, tone: .6, side: .7, darkDir: [1, 0], brWet: true, body: .3, dry: .6, wet: .6, prof: 'tip', seed: seed * 7 + i }), 1, .8); }
  for (let i = 0; i < 4; i++) { const p = T(-46 + R() * 90, -24 + R() * 8); blot(L.ink.wet, p[0], p[1], 1.8 * s, .9, R() * 3, .55, seed + i); }
}

// ---------------- 溪谷：老樹、荷、竹 ----------------
export function oldTree(L, x, y, s, seed = 91) {
  const R = mulberry(seed), T = (a, b) => [x + a * s, y + b * s];
  const trunk = [T(0, 0), T(-30, -120), T(-90, -260), T(-200, -380), T(-330, -440)];
  draw(L.ink, mk(trunk, { w: 40 * s, tone: .8, side: .85, darkDir: [1, 1], brWet: true, body: .35, dry: .55, wet: .8, prof: 'cone', seed: seed * 3 }));
  for (let i = 0; i < 8; i++) { const u = .1 + R() * .7, k = Math.floor(u * 4), f = u * 4 - k; const p = [lerp(trunk[k][0], trunk[k + 1][0], f), lerp(trunk[k][1], trunk[k + 1][1], f)]; draw(L.ink, mk([[p[0] - 8 * s, p[1]], [p[0] + 4 * s, p[1] + 5 * s]], { w: 3 * s, tone: .9, dry: .45, prof: 'lens', seed: seed * 90 + i })); }
  const br = [[3, -60, -40, 1], [3, 40, -70, .9], [2, -40, -100, .8], [2, 50, 20, .7], [1, 60, -60, .8]];
  br.forEach(([k, dx, dy, w], i) => { const b0 = trunk[k]; const b1 = [b0[0] + dx * s, b0[1] + dy * s], b2 = [b1[0] + dx * .7 * s + (R() - .5) * 30 * s, b1[1] + dy * .6 * s]; draw(L.ink, mk([b0, b1, b2], { w: 10 * w * s, tone: .85, dry: .55, wet: .3, prof: 'tip', seed: seed * 20 + i })); for (let j = 0; j < 3; j++) draw(L.ink, mk([b1, [b1[0] + (R() - .3) * 60 * s, b1[1] - R() * 50 * s]], { w: 3.5 * s, tone: .85, dry: .55, prof: 'tip', seed: seed * 40 + i * 3 + j })); });
  // 葉：疏疏的點葉
  for (let c = 0; c < 5; c++) { const b = trunk[2 + (c % 3)]; miDots(L, b[0] + (R() - .5) * 160 * s, b[1] - 60 * s, 160 * s, 50 * s, 10, .45, seed + c * 13); }
}
export function lotus(L, x, y, s, seed = 101) {
  const R = mulberry(seed);
  const leaf = (cx, cy, rx, ry, tone, sd) => {
    const pts = []; for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, rr = 1 + (vnoise(sd + i * .9) - .5) * .25; pts.push([cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr]); }
    mass(L.ink.wet, pts, tone, 4, sd, [cx, cy - ry, cx, cy + ry, .6, 1.25]);
    // 一側飽墨（葉緣翻起）
    draw(L.ink, mk(qpts(cx - rx * .95, cy + ry * .1, cx, cy + ry * 1.25, cx + rx * .95, cy + ry * .05, 10), { w: ry * .55, tone: tone * 2, side: .85, darkDir: [0, 1], brWet: true, body: .35, dry: .5, wet: .8, prof: 'lens', seed: sd * 3 }), 1, .9);
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + .3; draw(L.ink, mk([[cx, cy], [cx + Math.cos(a) * rx * .85, cy + Math.sin(a) * ry * .85]], { w: 2.2, tone: tone * 1.6, dry: .6, prof: 'tip', seed: sd * 5 + k }), 1, .7); }
  };
  leaf(x, y, 150 * s, 44 * s, .3, seed); leaf(x + 230 * s, y + 30 * s, 110 * s, 30 * s, .26, seed + 1); leaf(x - 200 * s, y + 46 * s, 90 * s, 24 * s, .22, seed + 2);
  // 一枝半開的荷：花瓣兩三筆淡墨＋焦墨勾
  const fx = x + 90 * s, fy = y - 190 * s;
  draw(L.ink, mk([[x + 60 * s, y + 6], [x + 80 * s, y - 90 * s], [fx, fy + 20 * s]], { w: 5 * s, tone: .7, dry: .5, prof: 'even', seed: seed * 7 }));
  for (let k = 0; k < 6; k++) blot(L.ink.wet, x + 60 * s + (k + .5) * 4 * s, y - 20 * s - k * 30 * s, 1.6, .8, 0, .7, seed + k);
  for (const [a, l, tn] of [[-.5, 60, .22], [.45, 58, .2], [0, 70, .3]]) draw(L.ink, mk([[fx, fy + 18 * s], [fx + Math.sin(a) * l * .7 * s, fy - l * .5 * s], [fx + Math.sin(a) * l * s * .9, fy - l * s]], { w: 26 * s, tone: tn, side: .6, darkDir: [Math.sin(a), 0], brWet: true, body: .8, dry: .3, wet: .9, prof: 'lens', seed: seed * 11 + l }));
  draw(L.ink, mk([[fx - 22 * s, fy - 30 * s], [fx - 30 * s, fy - 52 * s], [fx - 22 * s, fy - 70 * s]], { w: 2.4 * s, tone: .9, dry: .4, prof: 'tip', seed: seed * 13 }));
  draw(L.ink, mk([[fx + 22 * s, fy - 30 * s], [fx + 30 * s, fy - 50 * s], [fx + 25 * s, fy - 66 * s]], { w: 2.4 * s, tone: .9, dry: .4, prof: 'tip', seed: seed * 14 }));
  // 幾根水草
  for (let i = 0; i < 4; i++) reed(L.ink, x - 300 * s + i * 40 * s, y + 70 * s, (90 + R() * 60) * s, s * .9, seed + i * 7, -.2 + R() * .3, .7);
}
export function bambooStalk(L, x, yb, yt, w, lean, tone, seed) {
  const R = mulberry(seed);
  let y = yb, k = 0;
  const X = yy => x + lean * (yb - yy) / (yb - yt) * (1 + .15 * Math.sin(yy * .01));
  while (y > yt) {
    const seg = 90 + R() * 70, y2 = Math.max(yt, y - seg);
    draw(L.ink, mk([[X(y - 4), y - 4, 1], [X((y + y2) / 2), (y + y2) / 2, .95], [X(y2 + 4), y2 + 4, 1]], { w, tone, side: .5, darkDir: [1, 0], dry: .3, wet: .35, prof: 'even', seed: seed * 50 + k }));
    // 節：兩筆焦墨短橫
    draw(L.ink, mk([[X(y2) - w * .55, y2 + 1], [X(y2), y2 - 3], [X(y2) + w * .55, y2 + 1]], { w: w * .3, tone: .95, dry: .3, prof: 'press', seed: seed * 60 + k }));
    y = y2 - 5; k++;
  }
}
// 竹葉一叢（「个」「介」字形）：葉＝釘頭鼠尾的焦墨
export function bambooLeaves(L, cx, cy, s, n, dir, tone, seed) {
  const R = mulberry(seed);
  const groups = Math.max(1, Math.round(n / 3));
  for (let g = 0; g < groups; g++) {
    const bx = cx + (R() - .5) * 60 * s, by = cy + (R() - .5) * 40 * s, m = 3 + Math.floor(R() * 2);
    const base = dir + (R() - .5) * .6;
    // 小枝
    draw(L.ink, mk([[bx - Math.cos(base) * 40 * s, by - Math.sin(base) * 30 * s - 10 * s], [bx, by]], { w: 3 * s, tone: .8, dry: .5, prof: 'tip', seed: seed * 7 + g }), 1, .7);
    for (let i = 0; i < m; i++) {
      const a = base + (i - (m - 1) / 2) * (.3 + R() * .14) + .25, L2 = (80 + R() * 60) * s;
      const ex = bx + Math.cos(a) * L2, ey = by + Math.sin(a) * L2 + L2 * .15, mx = (bx + ex) / 2 - Math.sin(a) * L2 * .07, my = (by + ey) / 2 + Math.cos(a) * L2 * .07;
      draw(L.ink, mk([[bx, by], [mx, my], [ex, ey]], { w: (6.5 + R() * 3.5) * s, tone: tone * (.4 + R() * .55), dry: .3 + R() * .25, wet: .5, prof: 'nail', seed: seed * 30 + g * 10 + i }));
    }
  }
}

// ---------------- 河口與海 ----------------
// 宋式平行浪線：越近岸越密越濃
export function seaWaves(L, x0, x1, y0, y1, seed = 121) {
  const R = mulberry(seed);
  const rows = 15;
  for (let r = 0; r < rows; r++) {
    const f = r / (rows - 1), y = lerp(y0, y1, Math.pow(f, 1.5)) + (R() - .5) * 14, amp = 3 + 9 * f, wl = .012 - f * .005;
    let x = x0 + R() * 300;
    while (x < x1) {
      const L2 = (90 + R() * 260) * (.6 + f * .8), pts = [];
      // 中間留一大片白：水面反光
      const blank = Math.exp(-Math.pow((x - lerp(x0, x1, .55)) / ((x1 - x0) * .2), 2)) * Math.exp(-Math.pow((f - .45) / .3, 2));
      if (R() < .25 + blank * .7) { x += L2 + 60 + R() * 200; continue; }
      for (let xx = x; xx <= Math.min(x1, x + L2); xx += 18) pts.push([xx, y + Math.sin(xx * wl + r * 1.7) * amp + Math.sin(xx * wl * 2.3 + r) * amp * .3]);
      if (pts.length > 2) draw(L.ink, mk(pts, { w: 2.2 + 4 * f, tone: .3 + .45 * f, dry: .65, wet: .3, prof: 'brush', seed: seed * 1000 + r * 50 + (x | 0) % 50 }), 1, .5 + .4 * f);
      // 浪頭小捲
      if (f > .5 && R() < .3) { const cx = x + R() * L2, cy = y + Math.sin(cx * wl + r * 1.7) * amp - 2, rr = 10 + 14 * f, cp = []; for (let i = 0; i <= 8; i++) { const a = Math.PI * 1.05 + i / 8 * Math.PI * .85; cp.push([cx + Math.cos(a) * rr * 1.6, cy + Math.sin(a) * rr * .7]); } draw(L.ink, mk(cp, { w: 2.5 + 2 * f, tone: .8, dry: .4, wet: .3, prof: 'brush', seed: seed * 77 + r * 13 + (cx | 0) % 13 })); }
      x += L2 + 80 + R() * 240;
    }
  }
}
export function sailboat(L, x, y, s, seed = 131) {
  draw(L.ink, mk([[x - 40 * s, y], [x, y + 8 * s], [x + 42 * s, y - 2]], { w: 7 * s, tone: .85, dry: .4, prof: 'lens', seed }));
  draw(L.ink, mk([[x, y], [x + 2 * s, y - 70 * s]], { w: 2 * s, tone: .85, dry: .4, prof: 'tip', seed: seed + 1 }));
  mass(L.ink.wet, [[x + 3 * s, y - 66 * s], [x + 30 * s, y - 20 * s], [x + 4 * s, y - 8 * s]], .25, 2, seed, [x, y - 66 * s, x, y, .6, 1]);
}

// ---------------- 深海 ----------------
export function seaBands(L, x0, x1, y0, y1, seed = 141) { for (const _ of seaBandsGen(L, x0, x1, y0, y1, seed)) { /* 一次畫完 */ } }
export function* seaBandsGen(L, x0, x1, y0, y1, seed = 141) {
  // 深海的水：逐像素算出連續的墨暈（STYLE.md：漸層用多邊形分帶會留下接縫 → 逐像素快取一層）
  // 濃淡 = 深度漸層 ＋ 被雜訊扭曲的一層層水紋 ＋ 雜訊雲斑 − 上段斜射的幾道光；邊緣全是連續函數，沒有直邊
  const c = L.ink.wet, W = c.canvas.width, H = c.canvas.height, img = c.createImageData(W, H), A = img.data;
  const fb = (x, y) => vn2(x, y) * .5 + vn2(x * 2.07 + 5.1, y * 2.07 + 1.3) * .3 + vn2(x * 4.3 + 9, y * 4.3 + 3) * .2;
  for (let py = 0; py < H; py++) {
    const y = L.y0 + py / L.s, depth = clamp((y - y0) / (y1 - y0));
    for (let px = 0; px < W; px++) {
      const x = L.x0 + px / L.s;
      const n1 = fb(x * .0011 + seed, y * .0016), n2 = fb(x * .004 + 3, y * .006 + seed);
      const strata = .5 + .5 * Math.sin((y + (n1 - .5) * 520) * .0105);         // 一層層的水，起伏不規則
      const beamU = x + (y - 1100) * .46 + (n2 - .5) * 120;                          // 斜射的光（往右上）
      const beam = Math.pow(.5 + .5 * Math.sin(beamU * .011 + n1 * 2.5), 5) * (1 - ss((y - 1080) / 1000)) * clamp((y - 1060) / 120);
      const fadeTop = ss((y - (y0 - 120)) / 260);                                    // 海面附近淡出
      const edgeX = ss((x - x0) / 260) * ss((x1 - x) / 260);
      let a = (.06 + .5 * Math.pow(depth, 1.3)) * (.75 + .45 * strata * (.6 + .4 * n1)) + (n2 - .5) * .08 - beam * .22;
      a = clamp(a * fadeTop * edgeX);
      A[(py * W + px) * 4 + 3] = a * 255;
    }
    if (py % 6 === 5) yield;
  }
  c.putImageData(img, 0, 0);
  yield;
  const R = mulberry(seed), n = 16;
  for (let i = 0; i < n; i += 2) {
    // 洋流：每條水層兩三筆短的乾筆，有提按、有飛白
    const f = i / (n - 1), y = lerp(y0, y1, f);
    for (let k = 0; k < 3; k++) {
      const xa = lerp(x0, x1, (k + .15 + R() * .6) / 3), len = 220 + R() * 320, pts = [];
      for (let j = 0; j <= 4; j++) { const x = xa + len * j / 4; pts.push([x, y + Math.sin(x * .0025 + i * 2.1) * 40 + (vn2(x * .004, i) - .5) * 60 + 12]); }
      draw(L.ink, mk(pts, { w: 6 + 7 * f + R() * 4, tone: .3 + .35 * f, dry: .85, wet: .2, prof: 'brush', side: .6, darkDir: [0, -1], seed: seed * 50 + i * 5 + k }), 1, .55);
    }
  }
}
export function seaweed(L, x, y, h, s, seed = 151) {
  const R = mulberry(seed);
  for (let i = 0; i < 6; i++) {
    const bx = x + (R() - .5) * 120 * s, hh = h * (.5 + R() * .6), pts = [];
    for (let k = 0; k <= 6; k++) pts.push([bx + Math.sin(k * .9 + i) * 26 * s * (k / 6), y - hh * k / 6]);
    draw(L.ink, mk(pts, { w: (9 + R() * 8) * s, tone: .6 + R() * .3, side: .6, darkDir: [1, 0], dry: .55, wet: .5, prof: 'tip', seed: seed * 10 + i }));
  }
}
export function whale(L, x, y, s, seed = 161) {
  // 寫意大鯨：一大團濃淡漸層的墨（背濃腹淡、邊緣融進水裡）＋兩筆飽墨（背脊一筆有筆壓、腹側一筆淡）；
  // 水平分岔的尾鰭往上揚、長胸鰭彎成弧形、眼睛一個小墨點；不勾完整輪廓。頭在左。
  const T = (a, b) => [x + a * s, y + b * s];
  const W = (pts, ps) => pts.map((p, i) => [p[0], p[1], ps[i]]);
  // 身體：淡墨一大團，往腹部淡出
  mass(L.ink.wet, [T(-610, 10), T(-570, -62), T(-430, -116), T(-160, -140), T(120, -122), T(360, -84), T(540, -62), T(650, -78), T(610, -24), T(460, 24), T(200, 80), T(-120, 104), T(-420, 84), T(-570, 46)], .34, 18 * s, seed, [...T(0, -140), ...T(0, 110), 1.2, .05]);
  // 背：濃墨一帶，從背脊往下漸淡（這就是背的「濃」，不是線）
  mass(L.ink.wet, [T(-590, -30), T(-450, -108), T(-160, -136), T(140, -118), T(400, -80), T(600, -70), T(470, -40), T(150, -58), T(-160, -66), T(-450, -36)], .62, 14 * s, seed + 1, [...T(0, -136), ...T(0, -30), 1, .05]);
  // 背脊：飽墨一筆，筆肚飽、有提按
  draw(L.ink, mk(W([T(-600, -24), T(-470, -104), T(-200, -138), T(100, -126), T(360, -86), T(570, -68), T(700, -104)], [.55, .95, 1.3, 1.15, .95, .7, .45]), { w: 46 * s, tone: .82, side: .55, darkDir: [0, -1], brWet: true, body: .75, dry: .58, wet: .9, prof: 'brush', seed: seed * 3, gapLen: 520 }));
  // 腹側：淡的飽墨一筆，散進水裡
  draw(L.ink, mk(W([T(-540, 46), T(-300, 92), T(0, 88), T(300, 46), T(480, 10)], [.6, 1, 1, .8, .5]), { w: 40 * s, tone: .4, side: .7, darkDir: [0, 1], brWet: true, body: .7, dry: .55, wet: 1, prof: 'robe', seed: seed * 5 }), 1, .7);
  // 尾柄往上揚；尾鰭是水平的兩葉，往兩側展開、尖端上翹（像潛水前舉起的鯨尾）
  draw(L.ink, mk(W([T(590, -64), T(690, -116), T(770, -178)], [1, .8, .55]), { w: 40 * s, tone: .86, side: .7, darkDir: [0, -1], brWet: true, body: .7, dry: .42, wet: .9, prof: 'brush', seed: seed * 7 }));
  draw(L.ink, mk(W([T(772, -176), T(850, -206), T(905, -262)], [1, .75, .3]), { w: 38 * s, tone: .86, side: .7, darkDir: [1, -1], brWet: true, body: .7, dry: .45, wet: .9, prof: 'nail', seed: seed * 13 }));
  draw(L.ink, mk(W([T(768, -178), T(706, -214), T(678, -272)], [1, .75, .3]), { w: 34 * s, tone: .74, side: .7, darkDir: [-1, -1], brWet: true, body: .7, dry: .5, wet: .9, prof: 'nail', seed: seed * 15 }));
  // 長胸鰭：一筆彎成弧，往後下方，由粗收細
  draw(L.ink, mk(W([T(-320, 40), T(-270, 112), T(-190, 170), T(-80, 196)], [1.2, 1, .75, .4]), { w: 48 * s, tone: .72, side: .8, darkDir: [-1, 1], brWet: true, body: .7, dry: .5, wet: .9, prof: 'nail', seed: seed * 11 }));
  // 喉褶：三筆極淡的乾筆，若有若無
  for (let i = 0; i < 3; i++) draw(L.ink, mk([T(-500 + i * 26, 34 + i * 14), T(-300 + i * 24, 66 + i * 10)], { w: 3 * s, tone: .4, dry: .85, prof: 'tip', seed: seed * 9 + i }), 1, .4);
  // 眼：一個小墨點
  blot(L.ink.wet, x - 480 * s, y - 34 * s, 6 * s, .95, 0, .8, seed);
}
// 彩色不規則點（朱紅印泥）：跟 blot 同形，但用指定顏色
export function colorBlot(c, x, y, r, a, rgb, rot = 0, sq = 1, seed = 0) {
  if (a <= .003 || r <= .05) return;
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(1, sq);
  c.globalAlpha = clamp(a); c.fillStyle = `rgb(${rgb.join(',')})`;
  c.beginPath();
  const N = 18, ph = seed * 7.13 + x * .01;
  for (let i = 0; i <= N; i++) { const t = i / N * Math.PI * 2, rr = r * (.78 + .44 * vnoise(ph + i * .9) + .12 * Math.sin(t * 3 + ph)); i ? c.lineTo(Math.cos(t) * rr, Math.sin(t) * rr) : c.moveTo(Math.cos(t) * rr, Math.sin(t) * rr); }
  c.fill(); c.restore(); c.globalAlpha = 1;
}

// ---------------- 直式畫面的延伸 ----------------
// 雲：幾道橫臥的淡墨（濕墨，烘的時候邊緣自己暈開），底下各勾一兩筆很淡的乾筆；遠處一行小鳥
export function clouds(L, x0, x1, y0, y1, seed = 38) {
  const R = mulberry(seed);
  for (let i = 0; i < 14; i++) {
    const cx = lerp(x0, x1, (i + .2 + R() * .6) / 14), cy = lerp(y0, y1, R()), w = 260 + R() * 420, h = 26 + R() * 34, pts = [];
    for (let k = 0; k <= 16; k++) { const a = k / 16 * Math.PI * 2, bump = 1 + .25 * Math.sin(a * 3 + i) + .2 * vnoise(seed + i * 7 + k * .8); pts.push([cx + Math.cos(a) * w / 2 * bump, cy + Math.sin(a) * h / 2 * (a > Math.PI ? 1.3 : .55) * bump]); }
    mass(L.ink.wet, pts, .12 + R() * .08, 14, seed + i, [cx, cy - h, cx, cy + h, .4, 1]);
    const by = cy + h * .3, pp = []; for (let k = 0; k <= 5; k++) { const xx = cx - w * .42 + k / 5 * w * .84; pp.push([xx, by + Math.sin(k * 1.3 + i) * 5]); }
    draw(L.ink, mk(pp, { w: 4 + R() * 3, tone: .38, dry: .75, wet: .2, prof: 'brush', seed: seed * 50 + i }), 1, .6);
  }
  // 海上一輪淡月：一圈淡墨烘出來（月是留白，周圍的天染淡墨）
  { const mx = lerp(x0, x1, .8), my = lerp(y0, y1, .5), r = 60;
    const ring = []; for (let k = 0; k <= 40; k++) { const a = k / 40 * Math.PI * 2; ring.push([mx + Math.cos(a) * r * 2.6, my + Math.sin(a) * r * 1.6]); }
    const hole = []; for (let k = 40; k >= 0; k--) { const a = k / 40 * Math.PI * 2, rr = r * (1 + .03 * Math.sin(a * 5)); hole.push([mx + Math.cos(a) * rr, my + Math.sin(a) * rr]); }
    const c = L.ink.wet; c.save(); c.beginPath(); ring.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); hole.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath();
    const g = c.createRadialGradient(mx, my, r, mx, my, r * 2.6); g.addColorStop(0, 'rgba(0,0,0,.16)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fill('evenodd'); c.restore(); }
  // 遠處一行雁
  const fx = lerp(x0, x1, .44), fy = lerp(y0, y1, .26);
  for (let i = 0; i < 9; i++) { const x = fx + i * 54 + R() * 16, y = fy + Math.abs(i - 3) * 16 + R() * 10, s = 1 + R() * .4;
    draw(L.ink, mk([[x - 9 * s, y - 3 * s], [x, y + 2 * s], [x + 9 * s, y - 4 * s]], { w: 2.6 * s, tone: .7, dry: .4, wet: .3, prof: 'tip', seed: seed * 9 + i }), 1, .7); }
}
// 近景水岸：一層往下淡出的淡墨坡，幾叢蘆葦、幾塊石頭、岸邊幾道水紋（只在直式畫面的下方看得到）
export function foreshore(L, x0, x1, y0, y1, seed = 39) { for (const _ of foreshoreGen(L, x0, x1, y0, y1, seed)) { /* 一次畫完 */ } }
export function* foreshoreGen(L, x0, x1, y0, y1, seed = 39) {
  const R = mulberry(seed), N = Math.ceil((x1 - x0) / 60), top = [];
  for (let i = 0; i <= N; i++) { const x = lerp(x0, x1, i / N); top.push([x, y0 + 40 + 50 * vnoise(x * .004 + seed) + 30 * vnoise(x * .013)]); }
  mass(L.ink.wet, [...top, [x1, y1], [x0, y1]], .16, 6, seed, [0, y0 + 40, 0, y1 - 60, 1, 0]);
  yield;
  for (let i = 0; i < (x1 - x0) / 90; i++) {
    if (i % 12 === 11) yield;   // 岸邊水紋：短的乾筆橫紋，靠岸密、往下稀
    const x = lerp(x0, x1, R()), y = y0 + 10 + Math.pow(R(), 1.8) * 90, l = 50 + R() * 120;
    draw(L.ink, mk([[x, y], [x - l * .5, y + 2], [x - l, y]], { w: 2.4 + R() * 1.6, tone: .45, dry: .78, wet: .1, prof: 'tip', seed: seed * 300 + i }), 1, .55);
  }
  for (let x = x0 + 160 + R() * 200; x < x1 - 120; x += 380 + R() * 420) {
    const yb = y0 + 110 + R() * 120;
    if (R() < .6) P_rock(L, x + (R() - .5) * 80, yb + 20, .8 + R() * .7, seed * 20 + (x | 0) % 97);
    const n = 3 + Math.floor(R() * 4);
    for (let j = 0; j < n; j++) reed(L.ink, x + 40 + j * (12 + R() * 14), yb + 30 + R() * 16, 150 + R() * 140, 1.1 + R() * .4, seed * 40 + j + (x | 0) % 131, (R() - .35) * .9, .55 + R() * .3);
    yield;
  }
  // 左端（河口那邊）往左淡出，不留直邊
  for (const c of [L.ink.wet, L.ink.dry]) { c.save(); c.globalCompositeOperation = 'destination-out'; const g = c.createLinearGradient(x0, 0, x0 + 500, 0); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(L.x0, L.y0, x0 + 500 - L.x0, L.h); c.restore(); }
}
const P_rock = (...a) => rock(...a);
