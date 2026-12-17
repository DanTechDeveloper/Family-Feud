import { createHmac, timingSafeEqual } from 'node:crypto'

const VIEWER_ID_PATTERN = /^[a-f0-9]{32}$/

export function isViewerId(value: string): boolean {
  return VIEWER_ID_PATTERN.test(value)
}

function signature(viewerId: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(`viewer:${viewerId}`)
    .digest('base64url')
}

/** Anonymous identity tokens are signed so a visitor cannot impersonate another viewer id. */
export function signSessionToken(viewerId: string, secret: string): string {
  return `${viewerId}.${signature(viewerId, secret)}`
}

export function verifySessionToken(
  token: string,
  secret: string,
): string | null {
  const separator = token.indexOf('.')
  if (separator <= 0) return null
  const viewerId = token.slice(0, separator)
  const provided = token.slice(separator + 1)
  if (!isViewerId(viewerId)) return null
  const expected = signature(viewerId, secret)
  const providedBytes = Buffer.from(provided)
  const expectedBytes = Buffer.from(expected)
  if (providedBytes.length !== expectedBytes.length) return null
  return timingSafeEqual(providedBytes, expectedBytes) ? viewerId : null
}
