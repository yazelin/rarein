export type KeyMap = string[]
export const DEFAULT_KEYS = [...'WEDCXZAQS'].map(c => 'Key' + c)
export const NUMPAD_KEYS = [...'896321475'].map(c => 'Numpad' + c)

export function rebind(map: KeyMap, lane: number, code: string): KeyMap {
  const next = [...map]
  const other = map.indexOf(code)
  if (other >= 0) next[other] = map[lane]
  next[lane] = code
  return next
}
