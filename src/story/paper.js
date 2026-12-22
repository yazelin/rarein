// 宣紙合成器（WebGL2）。改寫自 Lemo-Opuscar 的 comp.js（MIT，見 CREDITS-lemo.txt）。
// 跟原版不同的地方：為了即時 60fps，筆觸先「烘」成墨濃度貼圖（暈染、積墨水痕、紙齒都在烘的時候算好）。
// 靜態的層只烘一次；會動的筆觸是「活的層」，照自己的節奏（24～30 fps）重畫、重烘，其餘幀只照鏡頭貼上去。
// 每張貼圖三個通道：R = 墨、G = 淡墨（深色紙上的胡粉色）、B = 朱紅。
// 紙：雜訊做的雲紋、三向纖維、紙漿點、顆粒，跟著世界座標走；往深海時紙色依世界 y 由暖宣紙漸暗。

const NOISE_GLSL = `
uniform sampler2D NZ;
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return texture(NZ, (i + f + .5) / 256.).r; }
float fbm(vec2 p){ float a = 0., w = .5; for(int i=0;i<4;i++){ a += w*vn(p); p = p*2.03 + 17.1; w *= .5; } return a / .9375; }
const vec2 PD[12] = vec2[](vec2(-.326,-.406), vec2(-.840,-.074), vec2(-.696,.457), vec2(-.203,.621), vec2(.962,-.195), vec2(.473,-.480),
  vec2(.519,.767), vec2(.185,-.893), vec2(.507,.064), vec2(.896,.412), vec2(-.322,-.933), vec2(-.792,-.598));
`;
// 濕墨暈染：雜訊位移＋12 點雙半徑取樣；邊緣 = 小模糊 − 大模糊 → 積墨水痕；顆粒
const WET_GLSL = `
uniform float taps;
float wetInk(sampler2D W, vec2 q0, vec2 res, vec2 p, float R, float rimK){
  vec2 disp = vec2(fbm(p*.012), fbm(p*.012 + 31.)) - .5;
  vec2 feather = vec2(vn(p*.21), vn(p*.21 + 7.)) - .5;
  vec2 q = q0 + disp * R * 1.1 + feather * R * .35;
  float a = 0., b = 0.;
  int n = int(taps); for (int i = 0; i < 12; i++) { if (i >= n) break; a += texture(W, (q + PD[i]*R*.5) / res).a; b += texture(W, (q + PD[i]*R*1.35) / res).a; }
  a /= taps; b /= taps;
  float s0 = texture(W, q / res).a;
  float edge = max(0., a - b);
  float g1 = vn(p*.35), g2 = fbm(p*.06);
  return mix(s0, a, .72) * (.84 + .26*g2) + edge * rimK * (.8 + .6*g1) + b * .10;
}
float dryInk(sampler2D D, vec2 q0, vec2 res, vec2 p){
  vec2 j = vec2(vn(p*.7), vn(p*.7 + 5.)) - .5;
  float d = texture(D, (q0 + j * 1.6) / res).a;
  float tooth = smoothstep(.6, .9, vn(p*.55 + 3.)) * .5;
  return d * (1. - tooth * (1. - d*.5));
}
`;

const VS_FULL = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0, 1); }`;

// 烘焙：一層的畫布 → 濃度貼圖
const FS_BAKE = `#version 300 es
precision highp float; out vec4 o;
${NOISE_GLSL}${WET_GLSL}
uniform sampler2D W, D, LW, LD, C; uniform vec2 res; uniform vec3 org; uniform float R, rimK, LR; uniform vec3 has; // has: 淡墨, -, 朱紅
uniform sampler2D OCC; uniform float useOcc; // 16×16 一格的「有沒有墨」貼圖（r = 墨、g = 淡墨、b = 朱紅），只給活的層用
vec4 near(vec2 fc){
  vec4 a = vec4(0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) a += texture(OCC, (fc + vec2(i, j) * 16.) / res);
  return a;
}
void main(){
  vec2 fc = gl_FragCoord.xy;               // 與畫布同一套列序（不翻轉）
  vec4 nn = useOcc > .5 ? near(fc) : vec4(1);
  float nw = nn.r, nl = has.x > .5 ? nn.g : 0., nc = has.z > .5 ? nn.b : 0.;
  if (nw + nn.a + nl + nc < .0005) { o = vec4(0, 0, 0, 1); return; }
  vec2 p = org.xy + fc / org.z;            // 世界座標（給雜訊）
  float w = nw < .0005 ? 0. : wetInk(W, fc, res, p, R, rimK);
  float d = nn.a < .0005 ? 0. : dryInk(D, fc, res, p);
  float dd = clamp(1. - (1. - clamp(w,0.,1.)) * (1. - clamp(d,0.,1.)), 0., 1.);
  float ll = 0., cc = 0.;
  if (nl > .0005) {
    float lw = clamp(wetInk(LW, fc, res, p, LR, rimK * 1.1), 0., 1.);
    float ld = clamp(dryInk(LD, fc, res, p), 0., 1.);
    ll = 1. - (1. - lw) * (1. - ld);
  }
  if (nc > .0005) {     // 朱紅：印泥吃進紙，邊緣有一點毛
    vec2 jj = (vec2(vn(p*.35), vn(p*.35 + 9.)) - .5) * 3.;
    cc = texture(C, (fc + jj) / res).a * .5;
    for (int i = 0; i < 5; i++) cc += texture(C, (fc + jj + PD[i] * 1.8) / res).a * .1;
    cc *= smoothstep(.2, .45, vn(p*.8 + 11.)) * .3 + .7;
  }
  o = vec4(dd, ll, cc, 1);
}`;

// 有墨格：兩次 4×4 平均（雙線性四點），輸出 r = 墨（濕＋乾）、g = 淡墨、b = 朱紅
const FS_OCC = `#version 300 es
precision highp float; out vec4 o;
uniform sampler2D A, B, C2, D2, E; uniform vec2 sres; uniform float first;
vec4 avg(sampler2D T, vec2 b){ return (texture(T, (b + vec2(1, 1)) / sres) + texture(T, (b + vec2(3, 1)) / sres) + texture(T, (b + vec2(1, 3)) / sres) + texture(T, (b + vec2(3, 3)) / sres)) * .25; }
void main(){
  vec2 b = floor(gl_FragCoord.xy) * 4.;
  if (first > .5) o = vec4(avg(A, b).a * 8., max(avg(C2, b).a, avg(D2, b).a) * 8., avg(E, b).a * 8., avg(B, b).a * 8.);
  else o = avg(A, b) * 8.;
}`;

// 疊層：把烘好的貼圖照鏡頭畫成一塊四邊形，墨暈揭開＋前緣積墨
const VS_QUAD = `#version 300 es
in vec2 a; uniform vec4 rect; uniform vec3 cam; uniform vec3 view; uniform vec2 off; out vec2 uv; out vec2 wp;
void main(){
  uv = a; wp = rect.xy + a * rect.zw + off;
  vec2 px = (wp - cam.xy) * cam.z * view.x + view.yz * .5;
  gl_Position = vec4(px.x / view.y * 2. - 1., 1. - px.y / view.z * 2., 0, 1);
}`;
const FS_QUAD = `#version 300 es
precision highp float; out vec4 o; in vec2 uv; in vec2 wp;
${NOISE_GLSL}
uniform sampler2D T; uniform float alpha; uniform vec4 rev; uniform vec4 wipe;
void main(){
  vec3 d = texture(T, uv).rgb * alpha;
  if (rev.w > .5) {
    float dist = length(wp - rev.xy);
    float n = vn(wp*.0035 + 3.)*.55 + vn(wp*.014 + 7.)*.3 + vn(wp*.05)*.15;
    float dn = dist * (.62 + .8 * n);
    float m = clamp((rev.z - dn) / (rev.z * .06 + 10.), 0., 1.);
    float rim = exp(-pow((dn - rev.z * .985) / (rev.z * .025 + 6.), 2.));
    d = clamp(d * m + d * rim * 1.1, 0., 1.);
  }
  if (wipe.w > .5) {   // 沿方向畫進來（筆順感）：wipe.xy 方向、wipe.z 進度位置
    float s = dot(wp, wipe.xy) + (vn(wp*.02)-.5) * 60.;
    float m = clamp((wipe.z - s) / 40., 0., 1.);
    d *= wipe.w > 1.5 ? 1. - m : m;        // wipe.w = 2：反過來，邊界經過的地方消失
  }
  o = vec4(d, 1);
}`;

// 最後合成：紙＋墨＋淡墨＋朱紅
const FS_FINAL = `#version 300 es
precision highp float; out vec4 o;
${NOISE_GLSL}
uniform sampler2D vA, vB;
uniform vec2 res;
uniform vec3 camA, camB; uniform float S;
uniform vec4 trans; uniform vec4 deepA, deepB;
uniform vec3 paperCol, paperDark, paperDark2, paleInk, verm;
uniform float vig, warm, fade, grainK;
float fbm2(vec2 p){ return (vn(p) * .66 + vn(p*2.03 + 17.1) * .34); }
float fiber(vec2 p, float ang){ float c = cos(ang), s = sin(ang); vec2 q = vec2(c*p.x + s*p.y, -s*p.x + c*p.y);
  float n = vn(vec2(q.x*.018, q.y*.9)); return smoothstep(.74, .95, n); }
vec2 toWorld(vec2 sp, vec3 cam){ return (sp - res*.5) / (S * cam.z) + cam.xy; }
vec3 paper(vec2 p, float z, vec4 deep, out float dk){
  float fine = clamp(z*1.2, 0., 1.);
  float cloud = fbm2(p*.0028) - .5, cloud2 = vn(p*.011 + 3.) - .5;
  float fb = fiber(p, .35) + fiber(p + 91., 2.1) * .8 + fiber(p*1.7 + 13., 1.2) * .6;
  float grain = vn(p*.9) - .5;
  dk = deep.z > .5 ? smoothstep(deep.x, deep.y, p.y + (vn(p*.004) - .5) * 300.) : 0.;
  vec3 base = mix(paperCol, mix(paperDark, paperDark2, smoothstep(.0, 1., (p.y - deep.y) / 900.)), dk);
  vec3 c = base * (1. + cloud*.08 + cloud2*.04*fine + grain*.05*fine*grainK);
  c += mix(vec3(.022,.019,.015), vec3(.012,.013,.016), dk) * fb * fine;
  c -= vec3(.012,.014,.018) * smoothstep(.65,.9, vn(p*.05 + 7.)) * fine * (1. - dk*.6);
  return c;
}
vec3 inkCol(float D){ return mix(vec3(.52,.55,.58), vec3(.075,.068,.062), smoothstep(.0, .85, D)); }
vec3 shade(vec3 pc, vec3 D, vec2 p){
  vec3 c = pc * mix(vec3(1.), inkCol(D.r), clamp(D.r*1.05, 0., 1.));
  float gr = .86 + .22 * vn(p*.8) + .1 * (vn(p*.05) - .5);
  c = mix(c, paleInk * gr, clamp(D.g * 1.05, 0., 1.));
  c = mix(c, verm * (.9 + .15 * vn(p*.3)), clamp(D.b, 0., 1.));
  return c;
}
void main(){
  vec2 g = gl_FragCoord.xy;
  vec2 sp = vec2(g.x, res.y - g.y);
  vec2 pA = toWorld(sp, camA);
  float dkA; vec3 pa = paper(pA, camA.z, deepA, dkA);
  vec3 c = shade(pa, texture(vA, g / res).rgb, pA);
  float dk = dkA;
  if (trans.w > .5) {
    vec2 pB = toWorld(sp, camB);
    float dkB; vec3 pb = paper(pB, camB.z, deepB, dkB);
    vec3 cb = shade(pb, texture(vB, g / res).rgb, pB);
    float d = length(sp - trans.xy);
    float n = fbm(sp*.0028 + 2.)*.7 + fbm(sp*.009 + 9.)*.2 + vn(sp*.06)*.1;
    float dn = d * (.72 + n);
    float m = 1. - smoothstep(trans.z*.9, trans.z, dn);
    float band = exp(-pow((dn - trans.z*.95)/(trans.z*.05 + 14.), 2.)) * .6;
    c = mix(c, cb, m);
    c *= 1. - band * .42 * smoothstep(0., 40., trans.z) * (1. - smoothstep(res.x*1.1, res.x*1.5, trans.z));
    dk = mix(dkA, dkB, m);
  }
  vec2 uv = g / res - .5;
  c *= 1. - vig * dot(uv*vec2(1.,.9), uv*vec2(1.,.9)) * 1.2;
  c = mix(c, c * vec3(1.02, .99, .94), warm * (1. - dk));
  c = mix(c, vec3(0.), fade);
  o = vec4(clamp(c, 0., 1.), 1.);
}`;

let MIPFAIL = 0;
export function makeEngine(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  // 著色器：先全部送出編譯，不馬上查結果（有 KHR_parallel_shader_compile 時驅動在背景編，pending() 查完成沒有，預載時就不會卡住畫面）
  const PAR = gl.getExtension('KHR_parallel_shader_compile');
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
  const progs = [];
  const prog = (vs, fs) => { const p = gl.createProgram(), v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, v); gl.attachShader(p, f); gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); progs.push([p, v, f]); const U = {}; return { p, u: n => (n in U ? U[n] : (U[n] = gl.getUniformLocation(p, n))) }; };
  let checked = false;
  const check = () => { if (checked) return; checked = true; for (const [p, v, f] of progs) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error((gl.getShaderInfoLog(v) || '') + (gl.getShaderInfoLog(f) || '') + gl.getProgramInfoLog(p)); };
  const pending = () => !checked && !!PAR && progs.some(([p]) => !gl.getProgramParameter(p, PAR.COMPLETION_STATUS_KHR));
  const P = { bake: prog(VS_FULL, FS_BAKE), quad: prog(VS_QUAD, FS_QUAD), fin: prog(VS_FULL, FS_FINAL), occ: prog(VS_FULL, FS_OCC) };
  const tri = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tri); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  const useBuf = b => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); };
  const mkTex = (filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t; };
  const NZ = mkTex(gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  { const d = new Uint8Array(256 * 256); let s = 1234567; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s & 255; } gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); }
  const bindNZ = pr => { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, NZ); gl.uniform1i(pr.u('NZ'), 7); };
  const fbo = (w, h, lv = 0) => { const t = mkTex(); if (lv) gl.texStorage2D(gl.TEXTURE_2D, lv, gl.RGBA8, w, h); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { t, f, w, h }; };
  const blank = mkTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));

  // 烘一層。靜態層烘完釋放畫布、做 mipmap；活的層保留貼圖與 FBO，下次重烘直接覆寫
  // L = {wet, dry, (lwet, ldry, col), x0, y0, s, w, h, live, used}
  function bake(L, bleedWorld = 5, rimK = .8, lightBleed = 4) {
    check();
    const W = L.wet.width, H = L.wet.height;
    if (!L._src) L._src = {};
    const up = (k, cv) => { let t = L._src[k]; if (!t) t = L._src[k] = mkTex(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); };
    const u = L.used || { wet: 1, dry: 1, light: 1, ldry: 1, col: 1 };
    if (u.wet) up('w', L.wet);
    if (u.dry) up('d', L.dry);
    const hasL = !!(L.lwet && (u.light || u.ldry)), hasC = !!(L.col && u.col);
    if (hasL) { if (u.light) up('lw', L.lwet); if (u.ldry) up('ld', L.ldry); }
    if (hasC) up('c', L.col);
    if (!L._out || L._out.w !== W || L._out.h !== H) { if (L._out) { gl.deleteTexture(L._out.t); gl.deleteFramebuffer(L._out.f); } L._out = fbo(W, H, L.live ? 0 : Math.floor(Math.log2(Math.max(W, H))) + 1); }
    const srcs = [u.wet ? L._src.w : blank, u.dry ? L._src.d : blank, hasL && u.light ? L._src.lw : blank, hasL && u.ldry ? L._src.ld : blank, hasC ? L._src.c : blank].map(t => t || blank);
    if (L.live) {   // 活的層：先算有墨格，烘的時候空白處直接跳過
      const w1 = Math.ceil(W / 4), h1 = Math.ceil(H / 4), w2 = Math.ceil(w1 / 4), h2 = Math.ceil(h1 / 4);
      if (!L._occ || L._occ[0].w !== w1 || L._occ[0].h !== h1) L._occ = [fbo(w1, h1), fbo(w2, h2)];
      const po = P.occ; gl.useProgram(po.p); useBuf(tri); gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, L._occ[0].f); gl.viewport(0, 0, w1, h1);
      ['A', 'B', 'C2', 'D2', 'E'].forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, srcs[i]); gl.uniform1i(po.u(n), i); });
      gl.uniform2f(po.u('sres'), W, H); gl.uniform1f(po.u('first'), 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, L._occ[1].f); gl.viewport(0, 0, w2, h2);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, L._occ[0].t);
      gl.uniform2f(po.u('sres'), w1, h1); gl.uniform1f(po.u('first'), 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, L._out.f); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND);
    const pr = P.bake; gl.useProgram(pr.p); bindNZ(pr);
    ['W', 'D', 'LW', 'LD', 'C'].map((n, i) => [n, srcs[i]]).forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(pr.u(n), i); });
    gl.uniform2f(pr.u('res'), W, H); gl.uniform3f(pr.u('org'), L.x0, L.y0, L.s);
    gl.uniform1f(pr.u('R'), bleedWorld * L.s); gl.uniform1f(pr.u('rimK'), rimK); gl.uniform1f(pr.u('LR'), lightBleed * L.s);
    gl.uniform3f(pr.u('has'), hasL ? 1 : 0, 0, hasC ? 1 : 0);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, L.live ? L._occ[1].t : blank); gl.uniform1i(pr.u('OCC'), 5); gl.uniform1f(pr.u('taps'), L.live ? 8 : 12); gl.uniform1f(pr.u('useOcc'), L.live ? 1 : 0);
    useBuf(tri); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    L.tex = L._out.t;
    if (!L.live) {
      const er = gl.getError(); if (er) console.warn('[paper] bake gl error', er, W, H);
      for (const k in L._src) gl.deleteTexture(L._src[k]); L._src = null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, L._out.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(L._out.f);
      gl.bindTexture(gl.TEXTURE_2D, L.tex); gl.getError(); gl.generateMipmap(gl.TEXTURE_2D);
      // 這顆內顯的驅動偶爾產生 mipmap 失敗；失敗就用線性取樣，免得整層變成不完整貼圖而消失
      if (gl.getError()) { gl.finish(); gl.generateMipmap(gl.TEXTURE_2D); }
      if (gl.getError()) { MIPFAIL++; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const k of ['wet', 'dry', 'lwet', 'ldry', 'col']) if (L[k]) { L[k].width = L[k].height = 1; }
    }
    return L;
  }

  let RW = 0, RH = 0, VA = null, VB = null;
  function resize(w, h) {
    canvas.width = RW = w; canvas.height = RH = h;
    for (const v of [VA, VB]) if (v) { gl.deleteTexture(v.t); gl.deleteFramebuffer(v.f); }
    VA = fbo(w, h); VB = fbo(w, h);
  }
  // 一個視圖：items = [{L, alpha, off, rev, wipe, screen}]
  function drawView(V, cam, S, items) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, V.f); gl.viewport(0, 0, RW, RH);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    const pr = P.quad; gl.useProgram(pr.p); bindNZ(pr); useBuf(quad);
    gl.uniform3f(pr.u('view'), S, RW, RH);
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(pr.u('T'), 0);
    for (const it of items) {
      const L = it.L; if (!L || !L.tex || (it.alpha ?? 1) <= .003) continue;
      const c = it.screen ? { x: 960, y: 540, z: 1 } : cam;
      const hw = RW / 2 / (S * c.z), hh = RH / 2 / (S * c.z);
      const ox = it.off ? it.off[0] : 0, oy = it.off ? it.off[1] : 0;
      if (L.x0 + ox > c.x + hw || L.x0 + L.w + ox < c.x - hw || L.y0 + oy > c.y + hh || L.y0 + L.h + oy < c.y - hh) continue;
      gl.uniform3f(pr.u('cam'), c.x, c.y, c.z);
      gl.bindTexture(gl.TEXTURE_2D, L.tex);
      gl.uniform4f(pr.u('rect'), L.x0, L.y0, L.w, L.h); gl.uniform2f(pr.u('off'), ox, oy);
      gl.uniform1f(pr.u('alpha'), it.alpha ?? 1);
      const r = it.rev || [0, 0, 0, 0]; gl.uniform4f(pr.u('rev'), r[0], r[1], r[2], r[3]);
      const wp = it.wipe || [0, 0, 0, 0]; gl.uniform4f(pr.u('wipe'), wp[0], wp[1], wp[2], wp[3]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
  }
  function frame(f) {
    check();
    drawView(VA, f.camA, f.S, f.itemsA);
    const tr = f.trans || [0, 0, 0, 0];
    if (tr[3] > .5) drawView(VB, f.camB, f.S, f.itemsB);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, RW, RH);
    const pr = P.fin; gl.useProgram(pr.p); bindNZ(pr); useBuf(tri);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, VA.t); gl.uniform1i(pr.u('vA'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, VB.t); gl.uniform1i(pr.u('vB'), 1);
    gl.uniform2f(pr.u('res'), RW, RH);
    gl.uniform3f(pr.u('camA'), f.camA.x, f.camA.y, f.camA.z);
    const cb = f.camB || f.camA; gl.uniform3f(pr.u('camB'), cb.x, cb.y, cb.z);
    gl.uniform1f(pr.u('S'), f.S);
    gl.uniform4f(pr.u('trans'), tr[0], tr[1], tr[2], tr[3]);
    const da = f.deepA || [0, 1, 0, 0], db = f.deepB || [0, 1, 0, 0];
    gl.uniform4f(pr.u('deepA'), da[0], da[1], da[2], 0); gl.uniform4f(pr.u('deepB'), db[0], db[1], db[2], 0);
    const pc = f.paperCol || [.95, .925, .87], pdk = f.paperDark || [.085, .095, .118], pdk2 = f.paperDark2 || [.062, .071, .09], pi = f.paleInk || [.87, .84, .79], vm = f.verm || [.69, .18, .13];
    gl.uniform3f(pr.u('paperCol'), pc[0], pc[1], pc[2]); gl.uniform3f(pr.u('paperDark'), pdk[0], pdk[1], pdk[2]); gl.uniform3f(pr.u('paperDark2'), pdk2[0], pdk2[1], pdk2[2]);
    gl.uniform3f(pr.u('paleInk'), pi[0], pi[1], pi[2]); gl.uniform3f(pr.u('verm'), vm[0], vm[1], vm[2]);
    gl.uniform1f(pr.u('vig'), f.vig ?? .22); gl.uniform1f(pr.u('warm'), f.warm ?? .5); gl.uniform1f(pr.u('fade'), f.fade ?? 0); gl.uniform1f(pr.u('grainK'), f.grainK ?? 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { gl, bake, resize, frame, pending, check, size: () => [RW, RH], mipFail: () => MIPFAIL };
}

// 一層：世界座標的矩形 + 解析度倍率；畫的時候 ctx 已經設好世界座標轉換
// extra = true 時多開淡墨（light、ldry）與朱紅（col）三張畫布；live = true 時用軟體畫布（重烘時上傳不用等 GPU）
export function layer(x0, y0, w, h, s = 1, extra = false, live = false) {
  const opt = undefined;  // GPU 畫布：上傳到 WebGL 是 GPU 內複製
  const mk = () => { const c = document.createElement('canvas'); c.width = Math.ceil(w * s); c.height = Math.ceil(h * s); return c; };
  const L = { x0, y0, w, h, s, live, wet: mk(), dry: mk() };
  L.ink = { wet: L.wet.getContext('2d', opt), dry: L.dry.getContext('2d', opt) };
  if (extra) { L.lwet = mk(); L.ldry = mk(); L.col = mk(); L.ink.light = L.lwet.getContext('2d', opt); L.ink.ldry = L.ldry.getContext('2d', opt); L.ink.col = L.col.getContext('2d', opt); }
  L.reset = (used) => { for (const [k, c] of Object.entries(L.ink)) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; if (!used || used[k]) c.clearRect(0, 0, c.canvas.width, c.canvas.height); c.setTransform(s, 0, 0, s, -x0 * s, -y0 * s); } };
  for (const c of Object.values(L.ink)) c.setTransform(s, 0, 0, s, -x0 * s, -y0 * s);
  return L;
}
