export type Theme = 'dark' | 'light'
type Palette = { paper: number; ink: number; accent: number; noteFill: number; dim: number }

export const THEMES: Record<Theme, Palette> = {
  dark: { paper: 0x141414, ink: 0xeeece8, accent: 0xf25840, noteFill: 0xeeece8, dim: 0x847e76 },
  light: { paper: 0xeeece8, ink: 0x141414, accent: 0xb83522, noteFill: 0x141414, dim: 0x878079 },
}
