// @vitest-environment jsdom
import { expect, it } from 'vitest'
import type { Note } from '../src/core/chart'
import { Judge } from '../src/core/judge'
import { createHud } from '../src/ui/hud'
import { resultView } from '../src/ui/result'
import { clearKind, liveAchievement, rankOf, judgedCount } from '../src/ui/stats'

const song = { id: 't', title: '測試曲', artist: '作者', bpm: 120, offset: 0, audio: 'a.mp3', duration: 100, levels: { hard: 7 }, lines: [], sections: [] }
const notes: Note[] = [0, 1, 2, 3, 4].map(i => ({ t: 1 + i, lane: i, type: 'tap', kind: 'inst' }))

function play() {
  const judge = new Judge(notes)
  judge.press(0, 1)            // 完美
  judge.press(1, 2 + 0.07)     // 良好
  judge.press(2, 3 + 0.12)     // 可
  judge.tick(10)               // 其餘兩個失誤
  return judge.score()
}

it('即時達成率在全部判定完後等於 Judge 的準確率', () => {
  const score = play()
  expect(judgedCount(score.grades)).toBe(5)
  expect(liveAchievement(score.grades)).toBeCloseTo(score.accuracy, 12)
  expect(score.grades).toEqual({ perfect: 1, great: 1, good: 1, miss: 2 })
})

it('評級與全連判斷', () => {
  expect(rankOf(1).name).toBe('神品')
  expect(rankOf(1.005).name).toBe('逸品')
  expect(rankOf(0.99).name).toBe('妙品')
  expect(rankOf(0.9899).name).toBe('能品')
  expect(rankOf(0.97).name).toBe('能品')
  expect(rankOf(0.94).name).toBe('佳作')
  expect(rankOf(0.9399).name).toBe('及格')
  expect(rankOf(0.8).name).toBe('及格')
  expect(rankOf(0.7999).name).toBe('未及')
  expect(clearKind({ perfect: 5, great: 0, good: 0, miss: 0 })).toBe('allPerfect')
  expect(clearKind({ perfect: 4, great: 1, good: 0, miss: 0 })).toBe('fullCombo')
  expect(clearKind({ perfect: 4, great: 0, good: 0, miss: 1 })).toBeNull()
})

it('HUD 的連段、達成率與判定數來自 Judge', () => {
  const judge = new Judge(notes)
  const hud = createHud(song, 'hard')
  judge.press(0, 1)
  judge.press(1, 2)
  let s = judge.score()
  hud.update(2, s.grades, s.combo)
  const text = (sel: string) => hud.el.querySelector(sel)!.textContent
  expect(text('[data-role=combo]')).toBe('2')
  expect(text('[data-role=score]')).toBe('101.00')
  expect(text('[data-grade=perfect] strong')).toBe('2')
  judge.tick(10)
  s = judge.score()
  hud.update(10, s.grades, s.combo)
  expect(text('[data-role=combo]')).toBe('0')
  expect(text('[data-grade=miss] strong')).toBe('3')
  expect(text('[data-role=score]')).toBe(((2.02 / 5) * 100).toFixed(2))
})

it('結算畫面的數字與評級來自 Judge，並依先前最佳顯示新紀錄', () => {
  const score = play()
  const view = resultView(song, 'hard', score, notes.length, null)
  const b = (cls: string) => view.querySelector(`.${cls} b`)!.textContent
  expect([b('perfect'), b('great'), b('good'), b('miss')]).toEqual(['1', '1', '1', '2'])
  expect(view.querySelector('.score b')!.textContent).toBe(String(score.maxCombo))
  expect(view.querySelector('.r-seal')!.getAttribute('data-rank')).toBe(rankOf(score.accuracy).id)
  expect(view.querySelector('.r-record')?.textContent).toContain('新紀錄')
  const best = { accuracy: score.accuracy - 0.1, rank: 'jia' as const, maxCombo: 1, clear: null, plays: 3, at: 1 }
  const withBest = resultView(song, 'hard', score, notes.length, best)
  expect(withBest.querySelector('.r-record')!.getAttribute('data-state')).toBe('new')
  expect(withBest.querySelector('.r-record span')!.textContent).toBe('＋10.00％')
  const worse = resultView(song, 'hard', score, notes.length, { ...best, accuracy: score.accuracy + 0.1 })
  expect(worse.querySelector('.r-record')!.getAttribute('data-state')).toBe('same')
})

it('每個品第門檻與門檻下方',()=>{
  const names=['逸品','神品','妙品','能品','佳作','及格','未及']
  for(const [i,value] of [1.005,1,.99,.97,.94,.8].entries()){
    expect(rankOf(value).name).toBe(names[i])
    expect(rankOf(value-.000001).name).toBe(names[i+1])
  }
})

import { INK_TIERS, inkTier } from '../src/ui/stats'
it('墨階稱號依門檻晉階，進度與剩餘量一致', () => {
  expect(inkTier(0).tier.name).toBe('初墨')
  expect(inkTier(299).tier.name).toBe('初墨')
  expect(inkTier(300).tier.name).toBe('淡墨')
  const mid = inkTier(550)
  expect(mid.next?.name).toBe('清墨')
  expect(mid.progress).toBeCloseTo(0.5)
  expect(mid.remaining).toBe(250)
  const top = inkTier(99999)
  expect(top.tier).toBe(INK_TIERS[INK_TIERS.length - 1])
  expect(top.next).toBeNull()
  expect(top.progress).toBe(1)
})
