// Unambiguous alphabet: no I, O, 0, or 1.
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 5

export function normalizeRoomCode(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, '')
}

export function isRoomCode(value: string): boolean {
  const code = normalizeRoomCode(value)
  return (
    code.length === ROOM_CODE_LENGTH &&
    [...code].every((character) => ROOM_CODE_ALPHABET.includes(character))
  )
}
