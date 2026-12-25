import { Texture } from 'pixi.js'
import { brushBand, brushRing, inkBlob, inkDot } from './brush'
import { hex } from './rng'
import { THEMES, type Theme } from '../theme'

/** 一個主題用的全套程序墨跡貼圖。換主題時重建。 */
export interface InkSet {
  lyric: Texture[]
  lyricRed: Texture[]
  lyricIsland: Texture[]
  lyricIslandRed: Texture[]
  dot: Texture[]
  dotIsland: Texture[]
  dotIslandRed: Texture[]
  dotRed: Texture[]
  /** 快到拍點時疊上的金色音符，形狀跟原本同一張。 */
  lyricNear: Texture[]
  lyricIslandNear: Texture[]
  dotNear: Texture[]
  dotIslandNear: Texture[]
  ringNear: Texture[]
  drop: Texture[]
  ring: Texture[]
  ringRed: Texture[]
  /** 朱紅外框樣式：音符外的粗筆朱紅圈。 */
  noteRing: Texture[]
  target: Texture
  band: Texture[]
  bandRed: Texture[]
  splatInk: Texture[]
  splatRed: Texture[]
  paper: Texture
  vignette: Texture
  all: Texture[]
}

export function buildInkSet(theme: Theme, paper: HTMLCanvasElement, vignette: HTMLCanvasElement): InkSet {
  const { ink, accent, near } = THEMES[theme]
  const c = hex(ink), red = hex(accent), gold = hex(near)
  const tex = (canvas: HTMLCanvasElement) => Texture.from(canvas)
  const seeds = [11, 23, 37, 41]
  const set: InkSet = {
    lyric: seeds.map(s => tex(inkBlob(c, { seed: s, density: 0.55, splash: 1.1, size: 192 }))),
    lyricRed: seeds.map(s => tex(inkBlob(red, { seed: s, density: 0.55, splash: 1.1, size: 192 }))),
    lyricIsland: [51, 53].map(s => tex(inkBlob(c, { seed: s, density: 0.55, splash: 0.5, island: true, size: 192 }))),
    lyricIslandRed: [51, 53].map(s => tex(inkBlob(red, { seed: s, density: 0.55, splash: 0.5, island: true, size: 192 }))),
    dot: [61, 67, 71, 73, 79].map(s => tex(inkDot(c, s))),
    dotIsland: [83, 89].map(s => tex(inkBlob(c, { seed: s, splash: 0.6, island: true, jitter: 0.3, size: 96 }))),
    dotIslandRed: [83, 89].map(s => tex(inkBlob(red, { seed: s, splash: 0.6, island: true, jitter: 0.3, size: 96 }))),
    dotRed: [141, 143, 147].map(s => tex(inkDot(red, s))),
    lyricNear: seeds.map(s => tex(inkBlob(gold, { seed: s, density: 0.55, splash: 1.1, size: 192 }))),
    lyricIslandNear: [51, 53].map(s => tex(inkBlob(gold, { seed: s, density: 0.55, splash: 0.5, island: true, size: 192 }))),
    dotNear: [61, 67, 71, 73, 79].map(s => tex(inkDot(gold, s))),
    dotIslandNear: [83, 89].map(s => tex(inkBlob(gold, { seed: s, splash: 0.6, island: true, jitter: 0.3, size: 96 }))),
    ringNear: [5, 9, 14].map(s => tex(brushRing(gold, s, 256))),
    drop: [97, 101, 103].map(s => tex(inkBlob(c, { seed: s, density: 1, splash: 1.6, size: 128 }))),
    ring: [5, 9, 14].map(s => tex(brushRing(c, s, 256))),
    ringRed: [5, 9, 14].map(s => tex(brushRing(red, s, 256))),
    noteRing: [17, 19, 29].map(s => tex(brushRing(red, s, 160, 2.6))),
    target: tex(brushRing(red, 21, 256)),
    band: [3, 8, 13].map(s => tex(brushBand(c, s))),
    bandRed: [4, 9].map(s => tex(brushBand(red, s))),
    splatInk: [107, 109, 113].map(s => tex(inkBlob(c, { seed: s, splash: 0.3, size: 64 }))),
    splatRed: [127, 131, 137].map(s => tex(inkBlob(red, { seed: s, splash: 0.3, size: 64 }))),
    paper: tex(paper),
    vignette: tex(vignette),
    all: [],
  }
  set.all = [...set.lyric, ...set.lyricRed, ...set.lyricIsland, ...set.lyricIslandRed, ...set.dot, ...set.dotIsland, ...set.dotIslandRed, ...set.dotRed, ...set.lyricNear, ...set.lyricIslandNear, ...set.dotNear, ...set.dotIslandNear, ...set.ringNear, ...set.drop, ...set.ring, ...set.ringRed, ...set.noteRing,
    set.target, ...set.band, ...set.bandRed, ...set.splatInk, ...set.splatRed, set.paper, set.vignette]
  return set
}
