import { MAX_DISPLAY_NAME_LENGTH, MAX_GUESS_LENGTH } from './constants'

function hasControlCharacter(text: string): boolean {
  for (const character of text) {
    const code = character.codePointAt(0)
    if (code === undefined || code < 0x20 || code === 0x7f) return true
  }
  return false
}

function cleanText(raw: unknown, maxLength: number): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.trim().replace(/\s+/g, ' ')
  if (text.length === 0 || text.length > maxLength) return null
  if (hasControlCharacter(text)) return null
  return text
}

export function cleanDisplayName(raw: unknown): string | null {
  return cleanText(raw, MAX_DISPLAY_NAME_LENGTH)
}

export function cleanGuess(raw: unknown): string | null {
  return cleanText(raw, MAX_GUESS_LENGTH)
}

export function nameKey(name: string): string {
  return name.toLocaleLowerCase()
}
