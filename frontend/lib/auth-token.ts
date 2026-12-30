/**
 * Centralized JWT token storage & cookie synchronization utilities.
 * Keeps localStorage and document.cookie strictly in sync with exact JWT expiry.
 */

const TOKEN_KEY = 'token'

export function decodeJwtExp(token: string): number | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const payload = JSON.parse(atob(padded))
    return typeof payload.exp === 'number' ? payload.exp : null
  } catch {
    return null
  }
}

export function isTokenExpired(token: string, skewSeconds = 10): boolean {
  const exp = decodeJwtExp(token)
  if (!exp) return false
  return exp <= Math.floor(Date.now() / 1000) + skewSeconds
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const token = localStorage.getItem(TOKEN_KEY)
    if (!token) return null
    if (isTokenExpired(token)) {
      clearStoredToken()
      return null
    }
    return token
  } catch {
    return null
  }
}

export function getCookieToken(): string | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(/(?:^|;\s*)token=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

function cookieSecurityAttr(): string {
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    return '; Secure'
  }
  return ''
}

export function setStoredToken(token: string): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(TOKEN_KEY, token)
  const exp = decodeJwtExp(token)
  const nowSec = Math.floor(Date.now() / 1000)
  const maxAge = exp ? Math.max(60, exp - nowSec) : 3600
  document.cookie = `token=${encodeURIComponent(token)}; path=/; max-age=${maxAge}; SameSite=Lax${cookieSecurityAttr()}`
}

export function syncCookieFromStorage(): string | null {
  if (typeof window === 'undefined') return null
  const localToken = getStoredToken()
  if (localToken) {
    const cookieToken = getCookieToken()
    if (cookieToken !== localToken) {
      setStoredToken(localToken)
    }
    return localToken
  }
  const cookieToken = getCookieToken()
  if (cookieToken && !isTokenExpired(cookieToken)) {
    localStorage.setItem(TOKEN_KEY, cookieToken)
    return cookieToken
  }
  if (cookieToken) {
    clearStoredToken()
  }
  return null
}

export function clearStoredToken(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore storage errors
  }
  document.cookie = `token=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax${cookieSecurityAttr()}`
}
