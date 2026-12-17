import { describe, expect, it } from 'vitest'
import {
  isViewerId,
  signSessionToken,
  verifySessionToken,
} from './session-token.server'

const SECRET = 'test-secret-not-used-in-production'
const VIEWER = '0123456789abcdef0123456789abcdef'

describe('signed anonymous session token', () => {
  it('round-trips a viewer id with the right secret', () => {
    const token = signSessionToken(VIEWER, SECRET)
    expect(token).not.toContain(SECRET)
    expect(verifySessionToken(token, SECRET)).toBe(VIEWER)
  })

  it('validates the 32-hex viewer id format', () => {
    expect(isViewerId(VIEWER)).toBe(true)
    expect(isViewerId(VIEWER.toUpperCase())).toBe(false)
    expect(isViewerId('short')).toBe(false)
    expect(isViewerId(`${VIEWER}0`)).toBe(false)
  })

  it('rejects tampered ids, tampered signatures, wrong secrets and malformed tokens', () => {
    const token = signSessionToken(VIEWER, SECRET)
    const [id, signature] = token.split('.')
    const otherId = 'ffffffffffffffffffffffffffffffff'
    expect(verifySessionToken(`${otherId}.${signature}`, SECRET)).toBeNull()
    expect(
      verifySessionToken(`${id}.${signature.slice(0, -1)}A`, SECRET),
    ).toBeNull()
    expect(verifySessionToken(`${id}.${signature}x`, SECRET)).toBeNull()
    expect(verifySessionToken(token, 'another-secret')).toBeNull()
    expect(verifySessionToken('', SECRET)).toBeNull()
    expect(verifySessionToken('nodot', SECRET)).toBeNull()
    expect(verifySessionToken(`short.${signature}`, SECRET)).toBeNull()
    expect(
      verifySessionToken(`${id.toUpperCase()}.${signature}`, SECRET),
    ).toBeNull()
  })
})
