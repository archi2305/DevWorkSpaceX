'use client'

import React, { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Search, Plus, Bell, Moon, Sun, Folder, CheckSquare, FileText, User as UserIcon, Sparkles } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useAuth } from '@/hooks/useAuth'
import { useQueryClient } from '@tanstack/react-query'
import { dashboardService, SearchResultsResponse } from '@/services/dashboard'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useProjectStore } from '@/store/useProjectStore'
import { api } from '@/services/api'
import { getStoredToken } from '@/lib/auth-token'

interface TopNavProps {
  onNotificationClick?: () => void
}

export function TopNav({ onNotificationClick }: TopNavProps) {
  const router = useRouter()
  const { theme, setTheme } = useTheme()
  const queryClient = useQueryClient()
  const { isSidebarCollapsed, setSearchQuery: setGlobalSearchQuery, setActiveModal, isCopilotOpen, toggleCopilot } = useProjectStore()

  const handleThemeChange = async (newTheme: string) => {
    setTheme(newTheme)
    try {
      await api.patch('/workspace/settings', { theme: newTheme })
      queryClient.invalidateQueries({ queryKey: ['workspace-settings'] })
    } catch {
      // Theme is already persisted locally via next-themes
    }
  }

  const [isMounted, setIsMounted] = useState(false)
  const { user } = useAuth()

  const { data: dashboardData } = useDashboardData()
  const notifications = dashboardData?.notifications || []
  const unreadCount = notifications.filter((n) => !n.is_read).length

  // Search states
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<SearchResultsResponse | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [showDropdown, setShowDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setIsMounted(true)

    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Connect real-time WebSockets for notifications
  useEffect(() => {
    if (typeof window === 'undefined' || !user) return
    const token = getStoredToken()
    if (!token) return

    const baseURL = api.defaults.baseURL || 'http://localhost:8000'
    const wsProtocol = baseURL.startsWith('https') ? 'wss:' : 'ws:'
    const wsHost = baseURL.replace(/^https?:\/\//, '').replace(/\/$/, '')
    const wsUrl = `${wsProtocol}//${wsHost}/notifications/ws?token=${encodeURIComponent(token)}`

    let socket: WebSocket | null = null
    try {
      socket = new WebSocket(wsUrl)
      socket.onmessage = () => {
        queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      }
    } catch {
      // Ignore WS connection issues silently (REST polling still works)
    }

    return () => {
      socket?.close()
    }
  }, [queryClient, user])

  // Debounced search logic
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults(null)
      setSearchError(null)
      setShowDropdown(false)
      setGlobalSearchQuery('')
      return
    }

    const delayDebounceFn = setTimeout(async () => {
      setSearching(true)
      setSearchError(null)
      setShowDropdown(true)
      setGlobalSearchQuery(searchQuery)
      try {
        const data = await dashboardService.searchWorkspace(searchQuery)
        setSearchResults(data)
      } catch {
        setSearchError('Search failed. Please try again.')
      } finally {
        setSearching(false)
      }
    }, 300)

    return () => clearTimeout(delayDebounceFn)
  }, [searchQuery, setGlobalSearchQuery])

  const getInitials = (name: string) =>
    name
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)

  const userInitials = user?.full_name ? getInitials(user.full_name) : 'U'

  const projects = searchResults?.projects || []
  const tasks = searchResults?.tasks || []
  const documents = searchResults?.documents || []
  const members = searchResults?.members || []
  const files = searchResults?.files || []

  const hasResults =
    projects.length > 0 ||
    tasks.length > 0 ||
    documents.length > 0 ||
    members.length > 0 ||
    files.length > 0

  const navigateTo = (href: string) => {
    setShowDropdown(false)
    setSearchQuery('')
    router.push(href)
  }

  return (
    <header
      className={`fixed right-0 top-0 z-30 border-b border-border bg-card/90 backdrop-blur-md transition-all duration-300 ${
        isSidebarCollapsed ? 'left-20' : 'left-64'
      }`}
    >
      <div className="flex items-center justify-between gap-4 px-6 py-3.5">
        {/* Search Bar & Dropdown */}
        <div ref={dropdownRef} className="flex-1 max-w-3xl relative">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => searchQuery.trim() && setShowDropdown(true)}
              placeholder="Search projects, tasks, docs... (⌘K)"
              className="w-full rounded-xl border border-border bg-secondary/70 pl-10 pr-16 py-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-all focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <span className="hidden sm:inline-flex absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
              ⌘K
            </span>
          </div>

          {/* Search Dropdown */}
          {showDropdown && (
            <div className="absolute left-0 right-0 top-full mt-2 max-h-[380px] overflow-y-auto rounded-xl border border-border bg-popover p-3 shadow-2xl z-50 space-y-3">
              {searching ? (
                <div className="flex items-center justify-center py-6 text-xs text-muted-foreground gap-2">
                  <div className="h-3.5 w-3.5 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
                  Searching workspace...
                </div>
              ) : searchError ? (
                <div className="text-center py-5 text-xs text-red-700 dark:text-red-400">{searchError}</div>
              ) : !hasResults ? (
                <div className="text-center py-6 text-xs text-muted-foreground">
                  No results found for &quot;{searchQuery}&quot;
                </div>
              ) : (
                <>
                  {projects.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 text-left">
                        Projects
                      </p>
                      {projects.map((project) => (
                        <button
                          key={project.id}
                          type="button"
                          onClick={() => navigateTo(`/projects/${project.id}`)}
                          className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-secondary text-left text-xs text-foreground transition-colors cursor-pointer"
                        >
                          <Folder className="h-4 w-4 text-primary flex-shrink-0" />
                          <span className="font-medium truncate">{project.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {tasks.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 text-left">
                        Tasks
                      </p>
                      {tasks.map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => navigateTo(task.project_id ? `/projects/${task.project_id}` : '/sprints')}
                          className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-secondary text-left text-xs text-foreground transition-colors cursor-pointer"
                        >
                          <CheckSquare className="h-4 w-4 text-blue-700 dark:text-blue-400 flex-shrink-0" />
                          <span className="font-medium truncate">{task.title}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {documents.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 text-left">
                        Documentation
                      </p>
                      {documents.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => navigateTo('/documentation')}
                          className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-secondary text-left text-xs text-foreground transition-colors cursor-pointer"
                        >
                          <FileText className="h-4 w-4 text-emerald-700 dark:text-emerald-400 flex-shrink-0" />
                          <span className="font-medium truncate">{doc.title}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {members.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 text-left">
                        Team Members
                      </p>
                      {members.map((member) => (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => navigateTo('/team')}
                          className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-secondary text-left text-xs text-foreground transition-colors cursor-pointer"
                        >
                          <UserIcon className="h-4 w-4 text-amber-700 dark:text-amber-400 flex-shrink-0" />
                          <span className="font-medium truncate">{member.full_name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {files.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 text-left">
                        Files
                      </p>
                      {files.map((file) => (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => navigateTo('/files')}
                          className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-secondary text-left text-xs text-foreground transition-colors cursor-pointer"
                        >
                          <FileText className="h-4 w-4 text-primary flex-shrink-0" />
                          <span className="font-medium truncate">{file.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveModal('project')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-sm font-semibold text-primary transition-all hover:bg-primary hover:text-primary-foreground cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New</span>
          </button>

          <button
            type="button"
            onClick={toggleCopilot}
            aria-label="Toggle AI Copilot"
            title="AI Copilot"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition-all cursor-pointer ${
              isCopilotOpen
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-secondary/70 text-foreground hover:border-primary/40 hover:text-primary'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span className="hidden md:inline">Copilot</span>
          </button>

          <button
            type="button"
            onClick={() => onNotificationClick?.()}
            aria-label="Open notifications"
            className="relative rounded-xl p-2.5 text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute right-1.5 top-1.5 min-w-[16px] h-4 px-1 rounded-full bg-primary flex items-center justify-center text-[10px] text-primary-foreground font-bold">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {isMounted && (
            <button
              type="button"
              onClick={() => handleThemeChange(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle theme"
              className="rounded-xl p-2.5 text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => router.push('/profile')}
            title={user?.full_name || 'Profile'}
            className="ml-1 cursor-pointer hover:scale-105 transition-transform"
          >
            {user?.profile_image ? (
              <img
                src={user.profile_image}
                alt={user.full_name}
                className="h-9 w-9 rounded-full object-cover border border-border"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                {userInitials}
              </div>
            )}
          </button>
        </div>
      </div>
    </header>
  )
}
