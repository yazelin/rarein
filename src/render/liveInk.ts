/*!
 * 活墨流體背景。流體模擬改寫自八相墨文（octaink）的 site/ink-fluid.js，
 * 其源頭為 Pavel Dobryakov 的 WebGL Fluid Simulation：
 * https://github.com/PavelDoGreat/WebGL-Fluid-Simulation
 * Copyright (c) 2017 Pavel Dobryakov，MIT License。
 *
 * 與原版的差別：程式驅動（注入墨與推力，不靠滑鼠）、不會沉澱成靜止字形、
 * 顏色與濃淡由呼叫端每幀指定，供背景隨音樂變化。
 */
const MAX = 12

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0, 1);
}`

const head = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 result;
uniform vec4 strokes[${MAX}];   // xy 位置，zw 推力（短邊單位每秒）
uniform vec3 deposits[${MAX}];  // 灰墨量、朱紅量、半徑
uniform int count;
uniform vec2 aspect;
uniform float dt;
vec2 backtrace(sampler2D velocity) {
  return uv - dt * texture(velocity, uv).xy / aspect;
}
`

const velocityShader = head + `
uniform sampler2D velocity;
uniform float drag;
void main() {
  vec2 flow = texture(velocity, backtrace(velocity)).xy * exp(-drag * dt);
  for (int i = 0; i < ${MAX}; ++i) {
    if (i >= count) break;
    vec2 p = (uv - strokes[i].xy) * aspect;
    vec2 direction = strokes[i].zw;
    float spread = deposits[i].z * 2.9;
    vec2 q = p / spread;
    vec2 normal = vec2(-direction.y, direction.x);
    flow += (direction - 2.0 * vec2(q.y, -q.x) * dot(q, normal)) * exp(-dot(q, q));
  }
  float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  result = vec4(clamp(flow, -1.9, 1.9) * smoothstep(0.0, 0.025, edge), 0, 1);
}`

const maskShader = `
uniform sampler2D mask;
uniform vec4 maskBox;
float glyphAt(vec2 point) {
  vec2 p = (point - maskBox.xy) / maskBox.zw;
  if (any(lessThan(p, vec2(0))) || any(greaterThan(p, vec2(1)))) return 0.0;
  return texture(mask, p).a;
}
`

const dyeShader = head + maskShader + `
uniform sampler2D dye;
uniform sampler2D velocity;
uniform float recovery;
uniform float diffusion;
uniform float fade;
uniform vec2 pixel;
void main() {
  float target = glyphAt(uv);
  vec2 source = backtrace(velocity);
  vec3 ink = texture(dye, source).rgb;
  vec2 h = vec2(pixel.x, 0.0), v = vec2(0.0, pixel.y);
  vec3 near = texture(dye, source + h).rgb + texture(dye, source - h).rgb
            + texture(dye, source + v).rgb + texture(dye, source - v).rgb;
  ink = mix(ink, near * 0.25, diffusion);
  // 灰墨與朱紅會蒸發；第一通道記得字形，慢慢聚回遮罩。
  ink.gb *= exp(-dt * vec2(fade, fade * 1.35));
  ink.r = mix(ink.r, target, recovery);
  for (int i = 0; i < ${MAX}; ++i) {
    if (i >= count) break;
    vec2 p = (uv - strokes[i].xy) * aspect / deposits[i].z;
    float shape = dot(p, p) * (1.0 + 0.15 * sin(p.x * 5.0 + p.y * 4.0));
    ink.gb += exp(-shape) * deposits[i].xy;
  }
  result = vec4(ink, 1);
}`

const displayShader = maskShader + `
uniform sampler2D dye;
uniform vec3 inkColor;
uniform vec3 accentColor;
uniform float ringAlpha;   // 字形（墨環）的濃度上限
uniform float washAlpha;   // 注入的墨暈濃度上限
uniform float redAlpha;    // 朱紅濃度上限
uniform float outline;     // 墨環永遠保留的底形
uniform vec3 clearZone;    // 舞台中央留白：xy 圓心（uv）、z 半徑（短邊單位）
uniform vec2 aspect;
void main() {
  vec3 ink = texture(dye, uv).rgb;
  float glyph = clamp(max(ink.r, outline * glyphAt(uv)), 0.0, 1.0);
  float wash = 1.0 - exp(-max(ink.g - 0.012, 0.0) * 1.65);
  float red = 1.0 - exp(-max(ink.b - 0.012, 0.0) * 1.7);
  float body = 1.0 - (1.0 - glyph * ringAlpha) * (1.0 - wash * washAlpha);
  float r = red * redAlpha;
  float alpha = 1.0 - (1.0 - body) * (1.0 - r);
  // 音符行進的舞台內部壓淡，只在環與環外留下墨。
  float d = length((uv - clearZone.xy) * aspect);
  alpha *= mix(0.22, 1.0, smoothstep(clearZone.z * 0.55, clearZone.z * 0.9, d));
  vec3 color = mix(inkColor, accentColor, r / max(alpha, 0.001));
  result = vec4(color * alpha, alpha);
}`

type Program = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation> }
type Target = { image: WebGLTexture; buffer: WebGLFramebuffer; width: number; height: number }

function createProgram(gl: WebGL2RenderingContext, source: string, isDisplay = false): Program {
  const compile = (type: number, code: string) => {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
    return shader
  }
  const vs = compile(gl.VERTEX_SHADER, vertex)
  const fs = compile(gl.FRAGMENT_SHADER, isDisplay ? head.split('uniform vec4 strokes')[0] + source : source)
  const program = gl.createProgram()!
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link')
  const uniforms: Record<string, WebGLUniformLocation> = {}
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i)!
    uniforms[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name)!
  }
  return { program, uniforms }
}

function texture(gl: WebGL2RenderingContext) {
  const image = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, image)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return image
}

function field(gl: WebGL2RenderingContext, width: number, height: number, format: number, channels: number) {
  const targets: Target[] = [0, 1].map(() => {
    const image = texture(gl)
    gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, channels, gl.HALF_FLOAT, null)
    const buffer = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer')
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return { image, buffer, width, height }
  })
  return {
    get read() { return targets[0].image },
    get write() { return targets[1] },
    swap() { targets.reverse() },
    dispose() {
      for (const { image, buffer } of targets) { gl.deleteTexture(image); gl.deleteFramebuffer(buffer) }
    },
  }
}

export type InkLook = {
  ink: [number, number, number]
  accent: [number, number, number]
  ringAlpha: number
  washAlpha: number
  redAlpha: number
  outline: number
  /** 字形聚回遮罩的速度（每秒）。 */
  recover: number
  /** 流速阻尼，越小流得越久。 */
  drag: number
  /** 灰墨蒸發速度。 */
  fade: number
}

export type LiveInk = {
  canvas: HTMLCanvasElement
  /** box 為遮罩在畫面上的位置與大小，單位是畫面寬高的比例，原點左上。 */
  setMask(source: TexImageSource, box: [number, number, number, number]): void
  setBox(box: [number, number, number, number]): void
  /** 舞台中央留白區：圓心（畫面比例，原點左上）與半徑（短邊單位）。 */
  setClear(x: number, y: number, radius: number): void
  /** 位置 0 到 1（原點左上）；推力單位為短邊每秒，向下為正；半徑單位為短邊。 */
  inject(x: number, y: number, vx: number, vy: number, gray: number, red: number, radius: number): void
  frame(dt: number, look: InkLook): void
  resize(width: number, height: number, quality: number): void
  dispose(): void
}

/** 建立背景活墨層。環境不支援 WebGL2 或浮點材質時回傳 null，由呼叫端退回靜態畫面。 */
export function createLiveInk(parent: HTMLElement, onLost: () => void, onRestored: () => void = () => {}): LiveInk | null {
  const canvas = document.createElement('canvas')
  canvas.className = 'live-ink'
  canvas.setAttribute('aria-hidden', 'true')
  const context = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, depth: false, antialias: false })
  if (!context || !context.getExtension('EXT_color_buffer_float')) {
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return null
  }
  const gl: WebGL2RenderingContext = context
  let velocity: Program, dye: Program, display: Program
  try {
    velocity = createProgram(gl, velocityShader)
    dye = createProgram(gl, dyeShader)
    display = createProgram(gl, displayShader, true)
  } catch (error) {
    console.error(error)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return null
  }
  const mask = texture(gl)
  let flow: ReturnType<typeof field> | undefined
  let ink: ReturnType<typeof field> | undefined
  let box: [number, number, number, number] = [0, 0, 1, 1]
  let aspect: [number, number] = [1, 1]
  let hasMask = false
  let clearZone: [number, number, number] = [0.5, 0.5, 0.3]
  const strokes = new Float32Array(MAX * 4)
  const deposits = new Float32Array(MAX * 3)
  const queue: number[][] = []
  let lost = false

  const draw = (target: Target | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.buffer ?? null)
    gl.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const bind = (location: WebGLUniformLocation, image: WebGLTexture, unit: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, image)
    gl.uniform1i(location, unit)
  }
  // 遮罩的 y 軸向上，畫面比例的 y 軸向下。
  const uvBox = (): [number, number, number, number] => [box[0], 1 - box[1] - box[3], box[2], box[3]]

  function common(pass: Program, count: number, dt: number) {
    gl.useProgram(pass.program)
    const u = pass.uniforms
    gl.uniform4fv(u.strokes, strokes)
    gl.uniform3fv(u.deposits, deposits)
    gl.uniform2fv(u.aspect, aspect)
    gl.uniform1i(u.count, count)
    gl.uniform1f(u.dt, dt)
    return u
  }

  const onLostEvent = (event: Event) => {
    event.preventDefault()
    lost = true
    onLost()
  }
  const onRestoredEvent = () => onRestored()
  canvas.addEventListener('webglcontextlost', onLostEvent)
  canvas.addEventListener('webglcontextrestored', onRestoredEvent)
  parent.append(canvas)

  return {
    canvas,
    setMask(source, next) {
      box = next
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, mask)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
      hasMask = true
    },
    setBox(next) { box = next },
    setClear(x, y, radius) { clearZone = [x, 1 - y, radius] },
    inject(x, y, vx, vy, gray, red, radius) {
      if (queue.length < MAX * 2) queue.push([x, 1 - y, vx, -vy, gray, red, radius])
    },
    resize(width, height, quality) {
      const short = Math.min(width, height)
      aspect = [width / short, height / short]
      // 墨層長邊像素數：桌機 640，降級時最低 300；流動場另用較小的網格。
      const longest = Math.round(Math.max(300, 640 * quality))
      const scale = longest / Math.max(width, height)
      const w = Math.max(2, Math.round(width * scale)), h = Math.max(2, Math.round(height * scale))
      if (ink && canvas.width === w && canvas.height === h) return
      canvas.width = w
      canvas.height = h
      flow?.dispose()
      ink?.dispose()
      const sim = Math.round(96 + 32 * quality)
      const k = sim / short
      flow = field(gl, Math.max(2, Math.round(width * k)), Math.max(2, Math.round(height * k)), gl.RG16F, gl.RG)
      ink = field(gl, w, h, gl.RGBA16F, gl.RGBA)
    },
    frame(rawDt, look) {
      if (lost || !flow || !ink || !hasMask) { queue.length = 0; return }
      const dt = Math.min(rawDt, 0.045)
      const count = Math.min(queue.length, MAX)
      for (let i = 0; i < count; i++) {
        const [x, y, vx, vy, gray, red, radius] = queue[i]
        strokes.set([x, y, vx, vy], i * 4)
        deposits.set([gray, red, radius], i * 3)
      }
      queue.splice(0, count)
      const mb = uvBox()
      let u = common(velocity, count, dt)
      bind(u.velocity, flow.read, 0)
      gl.uniform1f(u.drag, look.drag)
      draw(flow.write)
      flow.swap()
      u = common(dye, count, dt)
      bind(u.velocity, flow.read, 0)
      bind(u.dye, ink.read, 1)
      bind(u.mask, mask, 2)
      gl.uniform2f(u.pixel, 1 / canvas.width, 1 / canvas.height)
      gl.uniform4fv(u.maskBox, mb)
      gl.uniform1f(u.recovery, 1 - Math.exp(-look.recover * dt))
      gl.uniform1f(u.diffusion, Math.min(dt * 5, 0.2))
      gl.uniform1f(u.fade, look.fade)
      draw(ink.write)
      ink.swap()
      gl.useProgram(display.program)
      const d = display.uniforms
      bind(d.dye, ink.read, 0)
      bind(d.mask, mask, 1)
      gl.uniform4fv(d.maskBox, mb)
      gl.uniform3fv(d.inkColor, look.ink)
      gl.uniform3fv(d.accentColor, look.accent)
      gl.uniform1f(d.ringAlpha, look.ringAlpha)
      gl.uniform1f(d.washAlpha, look.washAlpha)
      gl.uniform1f(d.redAlpha, look.redAlpha)
      gl.uniform1f(d.outline, look.outline)
      gl.uniform3fv(d.clearZone, clearZone)
      gl.uniform2fv(d.aspect, aspect)
      gl.clearColor(0, 0, 0, 0)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      draw(null)
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLostEvent)
      canvas.removeEventListener('webglcontextrestored', onRestoredEvent)
      flow?.dispose()
      ink?.dispose()
      canvas.remove()
      if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
