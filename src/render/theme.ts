export type Theme = 'dark' | 'light'
type Palette = { paper: number; ink: number; accent: number; /** 快到拍點的音符 */ near: number; noteFill: number; dim: number }

export const THEMES: Record<Theme, Palette> = {
  dark: { paper: 0x141414, ink: 0xeeece8, accent: 0xf25840, near: 0xffc23d, noteFill: 0xeeece8, dim: 0x847e76 },
  light: { paper: 0xeeece8, ink: 0x141414, accent: 0xb83522, near: 0xd08a00, noteFill: 0x141414, dim: 0x878079 },
}
