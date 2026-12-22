import { moveLane, validateChart, type Chart, type Note, type Song } from '../src/core/chart'

const get = (selector: string) => document.querySelector<HTMLElement>(selector)!
const status = get('#status')
const canvas = document.querySelector('canvas')!
const ctx = canvas.getContext('2d')!
const zoom = document.querySelector('input')!
const query = new URLSearchParams(location.search)
const id = query.get('song') ?? 'heichao'
const level = query.get('level') ?? 'normal'

async function start() {
  if (!/^[a-z0-9-]+$/.test(id) || !['easy', 'normal', 'hard'].includes(level)) throw Error('曲目或難度錯誤。')
  const base = '/songs/' + id + '/'
  const song: Song = await (await fetch(base + 'song.json')).json()
  const chart: Chart = await (await fetch(base + level + '.json')).json()
  get('strong').textContent = song.title + ({ easy: '・簡單', normal: '・普通', hard: '・困難' }[level] ?? '')
  const audio = new AudioContext()
  const buffer = await audio.decodeAudioData(await (await fetch(base + song.audio)).arrayBuffer())
  const rate = 800
  const peaks = new Float32Array(Math.ceil(buffer.duration * rate))
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel)
    for (let i = 0; i < samples.length; i++) {
      const index = Math.floor((i * rate) / buffer.sampleRate)
      peaks[index] = Math.max(peaks[index], Math.abs(samples[i]))
    }
  }

  const beat = 60 / song.bpm
  const left = 64,
    top = 104
  const colors = { lyric: '#8cd2c5', ha: '#d8b6ff', drum: '#ff9979', inst: '#f2ce81' }
  let scale = +zoom.value,
    cursor = 0,
    lane = 0,
    row = 0,
    width = 0,
    height = 0
  let selected: Note | undefined
  let origin = Math.max(0, (chart.notes[0]?.t ?? 0) - 2)
  cursor = origin
  const x = (t: number) => left + (t - origin) * scale
  const time = (px: number) => Math.max(0, Math.min(song.duration, origin + (px - left) / scale))
  const span = () => (width - left) / scale
  const scroll = (t: number) => (origin = Math.max(0, Math.min(song.duration - span(), t)))
  const invalid = new Set<Note>()
  const boxes = new Map<Note, number>()
  function draw() {
    ctx.fillStyle = '#222a31'
    ctx.fillRect(0, 0, width, height)
    ctx.font = '14px system-ui'
    for (let i = 0; i < 9; i++) {
      const y = top + i * row
      ctx.fillStyle = i === lane ? '#38464e' : i % 2 ? '#252e35' : '#20272d'
      ctx.fillRect(0, y, width, row - 1)
      ctx.fillStyle = '#dedbd1'
      ctx.fillText(i === 8 ? '中央' : '角 ' + i, 14, y + row / 2 + 5)
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(left, 0, width - left, height)
    ctx.clip()
    for (let p = left; p < width; p++) {
      let peak = 0
      for (let j = Math.floor(time(p) * rate); j < time(p + 1) * rate; j++)
        peak = Math.max(peak, peaks[j])
      ctx.fillStyle = '#78aea9'
      ctx.fillRect(p, 44 - peak * 38, 1, peak * 76)
    }
    for (
      let i = Math.floor((origin - song.offset) / beat) * 4;
      (i * beat) / 4 + song.offset < origin + span();
      i++
    ) {
      ctx.fillStyle = i % 4 === 0 ? '#ffffff32' : i % 2 === 0 ? '#ffffff14' : '#ffffff08'
      ctx.fillRect(x(song.offset + (i * beat) / 4), top, 1, height)
    }
    ctx.fillStyle = '#ddd'
    for (let t = Math.ceil(origin); t <= origin + span(); t++) ctx.fillText(t + ' 秒', x(t), 96)
    boxes.clear()
    for (const n of chart.notes) {
      const px = x(n.t),
        y = top + n.lane * row + row / 2
      const w = Math.max(34, (n.len ?? 0) * scale, ctx.measureText(n.syl ?? '').width + 12)
      if (px + w < left || px > width) continue
      boxes.set(n, w)
      ctx.fillStyle = invalid.has(n) ? '#ff4949' : colors[n.kind]
      ctx.fillRect(px, y - 15, w, 30)
      if (n === selected) {
        ctx.strokeStyle = 'white'
        ctx.lineWidth = 2
        ctx.strokeRect(px - 2, y - 17, w + 4, 34)
      }
      ctx.fillStyle = '#14191f'
      ctx.fillText(n.syl ?? (n.kind === 'drum' ? '鼓' : '音'), px + 6, y + 5)
    }
    ctx.fillStyle = '#ff775b'
    ctx.fillRect(x(cursor), 0, 2, height)
    ctx.restore()
    get('output').textContent = cursor.toFixed(3) + ' 秒'
    get('#selection').textContent = selected
      ? '已選取第 ' + selected.lane + ' 軌，' + selected.t.toFixed(3) + ' 秒'
      : '目前在第 ' + lane + ' 軌'
  }

  function check() {
    chart.notes.sort((a, b) => a.t - b.t)
    invalid.clear()
    const errors = validateChart(chart, song)
    const list = get('#errors')
    list.textContent = errors.length ? '' : '檢查通過。'
    for (const error of errors) {
      const note = chart.notes[Number(error.match(/音符 (\d+)/)?.[1])]
      invalid.add(note)
      const button = document.createElement('button')
      button.textContent = error
      button.onclick = () => {
        selected = note
        lane = note.lane
        cursor = note.t
        scroll(cursor - span() / 2)
        draw()
      }
      list.append(button)
    }
    draw()
  }
  function change() {
    status.textContent = '尚未存檔'
    check()
  }
  new ResizeObserver(() => {
    width = canvas.clientWidth
    height = canvas.clientHeight
    row = (height - top) / 9
    canvas.width = width * devicePixelRatio
    canvas.height = height * devicePixelRatio
    ctx.scale(devicePixelRatio, devicePixelRatio)
    scroll(origin)
    draw()
  }).observe(canvas)
  zoom.oninput = () => {
    const anchor = Math.min(1, Math.max(0, (cursor - origin) / span()))
    scale = +zoom.value
    scroll(cursor - anchor * span())
    draw()
  }

  let source: AudioBufferSourceNode | undefined
  let started = 0
  function pause() {
    source?.stop()
    source = undefined
    get('#play').textContent = '播放'
  }
  async function play() {
    if (source) return pause()
    await audio.resume()
    if (cursor >= buffer.duration) cursor = 0
    source = audio.createBufferSource()
    source.buffer = buffer
    source.connect(audio.destination)
    started = audio.currentTime - cursor
    source.start(0, cursor)
    get('#play').textContent = '暫停'
    function tick() {
      if (!source) return
      cursor = Math.min(buffer.duration, audio.currentTime - started)
      if (cursor < origin || cursor >= origin + span()) scroll(cursor)
      draw()
      if (cursor >= buffer.duration) pause()
      else requestAnimationFrame(tick)
    }
    tick()
  }
  get('#play').onclick = play
  const track = (y: number) => Math.max(0, Math.min(8, Math.floor((y - top) / row)))
  canvas.onpointerdown = (e) => {
    pause()
    canvas.setPointerCapture(e.pointerId)
    const startX = e.offsetX,
      startY = e.offsetY,
      initial = origin
    lane = track(startY)
    selected = [...boxes.keys()]
      .reverse()
      .find(
        (n) =>
          Math.abs(startY - top - (n.lane + 0.5) * row) <= 15 &&
          startX >= x(n.t) &&
          startX <= x(n.t) + boxes.get(n)!,
      )
    const note = selected
    const originalTime = note?.t ?? time(startX)
    cursor = originalTime
    draw()
    canvas.onpointermove = (move) => {
      const dx = move.offsetX - startX
      if (!note) {
        scroll(initial - dx / scale)
        draw()
        return
      }
      const step = beat / (move.shiftKey ? 4 : 2)
      if (Math.abs(dx) > 2) {
        const grid = Math.round((originalTime + dx / scale - song.offset) / step)
        cursor = note.t = Math.max(0, Number((song.offset + grid * step).toFixed(6)))
      }
      moveLane(note, track(move.offsetY))
      lane = note.lane
      change()
    }
  }
  canvas.onlostpointercapture = () => (canvas.onpointermove = null)

  let saving = false
  async function save() {
    if (saving) return
    saving = true
    const body = JSON.stringify(chart)
    status.textContent = '存檔中…'
    try {
      const response = await fetch('/__save-chart?song=' + id + '&level=' + level, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      })
      status.textContent = response.ok
        ? body === JSON.stringify(chart)
          ? '已存檔'
          : '尚未存檔'
        : (await response.json()).errors[0]
    } catch {
      status.textContent = '存檔失敗，請檢查連線。'
    } finally {
      saving = false
    }
  }
  get('#save').onclick = save
  window.onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
      e.preventDefault()
      if (!e.repeat) void save()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'Space') {
      e.preventDefault()
      if (!e.repeat) void play()
      return
    }
    if (e.code === 'KeyN' && !e.repeat) {
      selected = { t: cursor, lane, type: 'tap', kind: 'inst' }
      chart.notes.push(selected)
    } else if (selected && e.code === 'Delete') {
      chart.notes.splice(chart.notes.indexOf(selected), 1)
      selected = undefined
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      e.preventDefault()
      lane = Math.max(0, Math.min(8, lane + (e.code === 'ArrowUp' ? -1 : 1)))
      if (!selected) return draw()
      moveLane(selected, lane)
      lane = selected.lane
    } else return
    change()
  }
  status.textContent = '已載入'
  check()
}
start().catch((error) => (status.textContent = '載入失敗。' + error.message))
