'use client'

import React, { createContext, useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { authService, UserLoginInput, UserResponse } from '../services/auth'
import {
  clearStoredToken,
  setStoredToken,
  syncCookieFromStorage,
} from '@/lib/auth-token'

export interface AuthContextType {
  user: UserResponse | null
  isAuthenticated: boolean
  isLoading: boolean
  login: (credentials: UserLoginInput, redirectTo?: string) => Promise<void>
  logout: () => Promise<void>
  refreshUser: () => Promise<UserResponse | null>
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const router = useRouter()
  const queryClient = useQueryClient()

  const refreshUser = useCallback(async (): Promise<UserResponse | null> => {
    try {
      const profile = await authService.getCurrentUser()
      setUser(profile)
      return profile
    } catch (error: any) {
      const status = error?.response?.status
      // ONLY clear session when the backend explicitly rejects the token (401/403 deactivated).
      // Do NOT log users out on transient network errors, Render cold starts, or 5xx responses.
      if (status === 401) {
        clearStoredToken()
        setUser(null)
      }
      return null
    }
  }, [])

  // Initialize session safely from localStorage/cookie on app boot
  useEffect(() => {
    let cancelled = false
    const initializeAuth = async () => {
      const token = syncCookieFromStorage()
      if (token) {
        await refreshUser()
      }
      if (!cancelled) {
        setIsLoading(false)
      }
    }
    initializeAuth()
    return () => {
      cancelled = true
    }
  }, [refreshUser])

  const login = async (credentials: UserLoginInput, redirectTo?: string) => {
    setIsLoading(true)
    try {
      const response = await authService.login(credentials)
      setStoredToken(response.access_token)
      const profile = await authService.getCurrentUser()
      setUser(profile)
      queryClient.clear()
      const safeTarget = redirectTo && redirectTo.startsWith('/') ? redirectTo : '/'
      router.push(safeTarget)
    } catch (error) {
      clearStoredToken()
      setUser(null)
      throw error
    } finally {
      setIsLoading(false)
    }
  }

  const logout = async () => {
    setIsLoading(true)
    try {
      await authService.logout()
    } catch {
      // Clear local session even if server is unavailable
    } finally {
      clearStoredToken()
      setUser(null)
      queryClient.clear()
      setIsLoading(false)
      router.push('/login')
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
