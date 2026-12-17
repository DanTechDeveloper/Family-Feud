import { describe, expect, it } from 'vitest'
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  isRoomCode,
  normalizeRoomCode,
} from './codes'

describe('room codes', () => {
  it('uses five unambiguous characters', () => {
    expect(ROOM_CODE_LENGTH).toBe(5)
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[IO01]/)
    const generated = new Set(ROOM_CODE_ALPHABET)
    expect(generated.size).toBe(ROOM_CODE_ALPHABET.length)
  })

  it('normalizes whitespace and lowercase input', () => {
    expect(normalizeRoomCode('  ab 2d ')).toBe('AB2D')
    expect(isRoomCode('ab2d9')).toBe(true)
  })

  it('rejects wrong lengths and ambiguous or unknown characters', () => {
    for (const value of [
      'ABCD',
      'ABCDEF',
      'ABCDI',
      'ABCDO',
      'ABCD0',
      'ABCD1',
      'AB-DE',
    ]) {
      expect(isRoomCode(value)).toBe(false)
    }
  })
})
