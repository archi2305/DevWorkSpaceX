import axios from 'axios'
import { clearStoredToken, getStoredToken } from '@/lib/auth-token'

// Resolve the backend URL dynamically or default to port 8000 for local development
const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '')

export const api = axios.create({
  baseURL: API_URL,
  timeout: 60000, // 60s default to accommodate Render free-tier cold starts
  headers: {
    'Content-Type': 'application/json',
  },
})

export const AI_REQUEST_TIMEOUT_MS = 120000 // 120s for multi-step/large Groq AI calls

// Request Interceptor: Inject valid JWT token into outgoing HTTP headers
api.interceptors.request.use(
  (config) => {
    if (typeof window !== 'undefined') {
      const token = getStoredToken()
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`
      }
    }
    return config
  },
  (error) => Promise.reject(error)
)

// Track whether a redirect is already underway to prevent duplicate navigation storms
let isRedirectingToLogin = false

// Response Interceptor: Handle genuine 401 errors gracefully without wiping valid sessions on race/network errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status
    const requestUrl: string = error.config?.url || ''
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/token') ||
      requestUrl.includes('/auth/logout')

    if (status === 401 && !isAuthEndpoint && typeof window !== 'undefined') {
      const sentAuth = error.config?.headers?.Authorization
      const currentToken = getStoredToken()

      // Only clear session if the failed request carried the CURRENT token (avoid stale request race conditions)
      const isStaleTokenMismatch =
        typeof sentAuth === 'string' && currentToken && sentAuth !== `Bearer ${currentToken}`

      if (!isStaleTokenMismatch) {
        clearStoredToken()
        const currentPath = window.location.pathname
        if (
          !isRedirectingToLogin &&
          !currentPath.startsWith('/login') &&
          !currentPath.startsWith('/register')
        ) {
          isRedirectingToLogin = true
          const nextParam = encodeURIComponent(currentPath + window.location.search)
          window.location.href = `/login?next=${nextParam}&reason=session_expired`
        }
      }
    }
    return Promise.reject(error)
  }
)
