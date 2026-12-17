import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { getCookie, setCookie } from '@tanstack/react-start/server'
import {
  isViewerId,
  signSessionToken,
  verifySessionToken,
} from './session-token.server'

const SESSION_COOKIE = 'ss_session'
const SESSION_MAX_AGE = 60 * 60 * 24 * 365
const dataDir = resolve(process.cwd(), '.data')

let cachedSecret: string | null = null

function getSigningSecret(): string {
  if (process.env.SURVEY_SHOWDOWN_SESSION_SECRET) {
    return process.env.SURVEY_SHOWDOWN_SESSION_SECRET
  }
  if (cachedSecret) return cachedSecret
  const secretPath = resolve(dataDir, 'session-secret')
  mkdirSync(dirname(secretPath), { recursive: true })
  try {
    cachedSecret = readFileSync(secretPath, 'utf8').trim()
  } catch {
    const generated = randomBytes(32).toString('hex')
    try {
      writeFileSync(secretPath, generated, { mode: 0o600, flag: 'wx' })
      cachedSecret = generated
    } catch {
      cachedSecret = readFileSync(secretPath, 'utf8').trim()
    }
  }
  if (!cachedSecret) throw new Error('Session signing secret is empty.')
  return cachedSecret
}

function writeSessionCookie(viewerId: string, secret: string): void {
  setCookie(SESSION_COOKIE, signSessionToken(viewerId, secret), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
    secure: process.env.SURVEY_SHOWDOWN_SECURE_COOKIE === 'true',
  })
}

/**
 * Reads the signed anonymous session, minting one on first visit.
 * The cookie holds no profile data, only a random viewer id.
 */
export function getOrCreateViewerId(): string {
  const secret = getSigningSecret()
  const token = getCookie(SESSION_COOKIE)
  if (token) {
    const existing = verifySessionToken(token, secret)
    if (existing) return existing
  }
  const viewerId = randomBytes(16).toString('hex')
  writeSessionCookie(viewerId, secret)
  return viewerId
}

/** Dev-only: re-issues this browser's anonymous session as a seeded demo seat. */
export function setViewerSession(viewerId: string): void {
  if (!isViewerId(viewerId)) throw new Error('Invalid viewer id.')
  writeSessionCookie(viewerId, getSigningSecret())
}
