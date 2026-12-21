/** 每拍一聲低鼓的循環音檔，練習與教學共用。 */
export function drumLoop(ctx: AudioContext, beat: number, bars: number) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, rate * beat * bars * 4, rate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    const t = (i / rate) % beat
    if (t < 0.1) data[i] = Math.sin(2 * Math.PI * 110 * t) * Math.exp(-65 * t)
  }
  return buffer
}
