import { afterEach, expect, it } from 'vitest'
import { getBest, listHistory, setRecordSource } from '../src/records'

afterEach(() => setRecordSource(null))

it('沒有資料來源時回傳空值', () => {
  expect(getBest('heichao', 'hard')).toBeNull()
  expect(listHistory()).toEqual([])
})

it('可以注入資料來源', () => {
  const best = { accuracy: 0.9, rank: 'you' as const, maxCombo: 10, clear: null, plays: 2, at: 1 }
  setRecordSource({ best: (id, level) => id === 'heichao' && level === 'hard' ? best : null, history: () => [] })
  expect(getBest('heichao', 'hard')).toEqual(best)
  expect(getBest('heichao', 'normal')).toBeNull()
})
