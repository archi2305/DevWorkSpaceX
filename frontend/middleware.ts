import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

function isExpiredJwt(token: string): boolean {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return true
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const payload = JSON.parse(atob(padded))
    if (typeof payload.exp !== 'number') return false
    return payload.exp <= Math.floor(Date.now() / 1000)
  } catch {
    return true
  }
}

export function middleware(request: NextRequest) {
  const rawToken = request.cookies.get('token')?.value
  const hasValidShapeToken = Boolean(rawToken && !isExpiredJwt(rawToken))
  const { pathname } = request.nextUrl

  const isAuthPage = pathname.startsWith('/login') || pathname.startsWith('/register')

  // Public auth pages: allow access whenever cookie is missing/expired.
  // If an expired cookie is present, clear it so the browser stops sending it.
  if (isAuthPage) {
    if (rawToken && !hasValidShapeToken) {
      const response = NextResponse.next()
      response.cookies.delete('token')
      return response
    }
    if (hasValidShapeToken) {
      const dashboardUrl = new URL('/', request.url)
      return NextResponse.redirect(dashboardUrl)
    }
    return NextResponse.next()
  }

  // Protected pages: require a non-expired token cookie
  if (!hasValidShapeToken) {
    const loginUrl = new URL('/login', request.url)
    if (pathname !== '/') {
      loginUrl.searchParams.set('next', pathname)
    }
    const response = NextResponse.redirect(loginUrl)
    if (rawToken) {
      response.cookies.delete('token')
    }
    return response
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
