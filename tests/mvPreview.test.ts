import { describe, expect, it } from 'vitest'
import { hasMvPreview } from '../src/ui/mvPreview'
import type { ListedSong } from '../src/songs'

const song = (extra: object) => ({ id: 'x', preview: { from: 1, to: 2 }, ...extra }) as unknown as ListedSong

describe('選歌頁 MV 預覽要不要放', () => {
  it('有影片檔：不論在不在 Larch 都放', () => {
    expect(hasMvPreview(song({ video: 'mv.mp4' }), true)).toBe(true)
    expect(hasMvPreview(song({ video: 'mv.mp4', youtube: 'K3iyoi9aNKs' }), false)).toBe(true)
  })
  it('只有 YouTube：Larch 的沙盒裡不能播，不放；一般網頁才放', () => {
    expect(hasMvPreview(song({ youtube: 'K3iyoi9aNKs' }), true)).toBe(false)
    expect(hasMvPreview(song({ youtube: 'K3iyoi9aNKs' }), false)).toBe(true)
  })
  it('兩者都沒有：不放', () => {
    expect(hasMvPreview(song({}), false)).toBe(false)
    expect(hasMvPreview(song({}), true)).toBe(false)
  })
})

describe('只有直式影片的歌（沒有橫式 video）', () => {
  it('選歌頁照樣放預覽（直式影片裁成橫的），Larch 內外都放', () => {
    expect(hasMvPreview(song({ videoPortrait: 'mvv.mp4' }), true)).toBe(true)
    expect(hasMvPreview(song({ videoPortrait: 'mvv.mp4' }), false)).toBe(true)
  })
})
