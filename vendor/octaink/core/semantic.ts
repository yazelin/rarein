import entries from './semantic-dictionary.json'
import { gestureStack, isIntegerIn, isRecord, makeGlyph, octet } from './glyph'
import type { Glyph, Octet, Side, StackedSector, Terminal } from './types'

export type Language = 'zh-TW' | 'en'
export type Term = Record<Language, string>
export type Dictionary = Octet<Record<Side, Octet<Term>>>
export const DIMENSIONS: Octet<Term> = [
  { 'zh-TW': '時間', en: 'Time' }, { 'zh-TW': '空間', en: 'Space' },
  { 'zh-TW': '主體', en: 'Subject' }, { 'zh-TW': '客體', en: 'Object' },
  { 'zh-TW': '行為', en: 'Action' }, { 'zh-TW': '狀態', en: 'State' },
  { 'zh-TW': '因果', en: 'Causality' }, { 'zh-TW': '意識', en: 'Consciousness' },
]
export const DICTIONARY: Dictionary = octet(dimension => ({
  inner: octet(terminal => entries.find(entry => entry.dimension === dimension && entry.side === 'inner' && entry.terminal === terminal)!.term),
  outer: octet(terminal => entries.find(entry => entry.dimension === dimension && entry.side === 'outer' && entry.terminal === terminal)!.term),
}))

export function extendDictionary(additions: unknown): Dictionary {
  if (!Array.isArray(additions)) throw new Error('Expected a list of dictionary entries')
  const dictionary = structuredClone(DICTIONARY)
  for (const entry of additions as unknown[]) {
    if (!isRecord(entry) || !isIntegerIn(entry.dimension, 0, 7) || !isIntegerIn(entry.terminal, 0, 7)
      || (entry.side !== 'inner' && entry.side !== 'outer')
      || !isRecord(entry.term) || typeof entry.term['zh-TW'] !== 'string' || typeof entry.term.en !== 'string') {
      throw new Error('Invalid dictionary entry')
    }
    dictionary[entry.dimension as Terminal][entry.side][entry.terminal as Terminal] = { 'zh-TW': entry.term['zh-TW'], en: entry.term.en }
  }
  return dictionary
}

export function semanticTerms(index: Terminal, side: Side, gesture: Terminal | StackedSector[Side],
  language: Language, dictionary = DICTIONARY) {
  const stack = gestureStack(gesture)
  const words = dictionary[index][side]
  return { press: words[stack.press][language], reach: words[stack.reach][language] }
}

export function semanticSentence(glyph: Glyph, language: Language, dictionary = DICTIONARY): string {
  return glyph.sectors.flatMap(({ inner, outer, modifier }, index) => {
    const terms = (['inner', 'outer'] as const).flatMap(side => {
      const stack = gestureStack(side === 'inner' ? inner : outer)
      const words = semanticTerms(index as Terminal, side, stack, language, dictionary)
      const terms = (['press', 'reach'] as const).filter(kind => stack[kind] !== 0).map(kind => words[kind])
      return terms.length ? [terms.join('＋')] : []
    })
    if (!terms.length) return []
    const phrase = terms.join(language === 'zh-TW' ? '／' : ' / ')
    return [modifier?.negate ? (language === 'zh-TW' ? '不' : 'not ') + phrase : phrase]
  }).join(language === 'zh-TW' ? '、' : ' · ')
}

// A sequence supplies story order; each glyph speaks only the selected term.
export function semanticSequence(words: readonly string[]): Glyph[] {
  return words.map(word => {
    const entry = entries.find(entry => entry.terminal !== 0 && entry.term['zh-TW'] === word)
    if (!entry) throw new Error(`Unknown semantic term: ${word}`)
    return makeGlyph<StackedSector>(index => ({
      inner: gestureStack(index === entry.dimension && entry.side === 'inner' ? entry.terminal as Terminal : 0),
      outer: gestureStack(index === entry.dimension && entry.side === 'outer' ? entry.terminal as Terminal : 0),
    }))
  })
}

export const SEMANTIC_EXAMPLES = [
  { title: { 'zh-TW': '我們等待回應', en: 'We wait for a response' }, words: ['我們', '等待', '回應'] },
  { title: { 'zh-TW': '你們的墨沉下來，我們讀了', en: 'Your ink sank; we read it' }, words: ['你們', '墨', '沉下來', '我們', '讀'] },
] as const
