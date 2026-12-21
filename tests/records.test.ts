import { afterEach, expect, it } from 'vitest'
import { getBest, listHistory, setRecordSource } from '../src/records'

afterEach(() => setRecordSource(null))

it('沒有資料來源時回傳空值', () => {
  expect(getBest('heichao', 'hard')).toBeNull()
  expect(listHistory()).toEqual([])
})

it('可以注入資料來源', () => {
  const best = { accuracy: 0.9, rank: 'jia' as const, maxCombo: 10, clear: null, plays: 2, at: 1 }
  setRecordSource({ best: (id, level) => id === 'heichao' && level === 'hard' ? best : null, history: () => [] })
  expect(getBest('heichao', 'hard')).toEqual(best)
  expect(getBest('heichao', 'normal')).toBeNull()
})

import { createBook, ink } from '../src/records'
it('儲存、遷移、最近五十次與換機', () => {
  let raw = ''
  const storage = { getItem: () => raw, setItem: (_: string, s: string) => { raw = s } }
  const b = createBook(storage)
  b.save('x','hard',1.01,10,'allPerfect',5)
  for(let i=0;i<50;i++) b.save('x','hard',.7,4,null,5)
  expect(b.history()).toHaveLength(50)
  expect(createBook(storage).best('x','hard')).toMatchObject({plays:51,accuracy:1.01,maxCombo:10,clear:'allPerfect'})
  const copy = createBook(storage)
  copy.restore(b.export())
  expect(copy.export()).toBe(b.export())
  copy.restore(JSON.stringify({version:1,history:b.history()}))
  expect(copy.best('x','hard')?.plays).toBe(50)
  expect(()=>copy.restore('{}')).toThrow()
  expect(ink(9,1.01)).toBe(909)
})
it('儲存被擋',()=>{
  const b=createBook({getItem(){throw Error()},setItem(){throw Error()}})
  b.save('x','normal',0,0,null,3)
  expect(b.temporary).toBe(true)
  expect(b.history()).toHaveLength(1)
})

it('只擋寫入時仍保留本次成績，匯入壞資料不影響紀錄',()=>{
  const b = createBook({getItem:()=>null,setItem(){throw Error()}})
  b.save('x','hard',.94,6,null,10)
  b.save('x','hard',.9,8,'fullCombo',10)
  expect(b.temporary).toBe(true)
  expect(b.best('x','hard')).toMatchObject({accuracy:.94,clear:'fullCombo',plays:2,maxCombo:8})
  expect(()=>b.restore('{"version":2}')).toThrow()
  expect(b.seconds).toBe(20)
  b.restore(JSON.stringify({...JSON.parse(b.export()),playerId:'lp_sample'}))
  expect(JSON.parse(b.export()).playerId).toBe('lp_sample')
})
