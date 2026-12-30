'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  Home,
  Files,
  MessageSquare,
  Settings,
  Users,
  Zap,
  Briefcase,
  BookOpen,
  BarChart3,
  Archive,
  HelpCircle,
  LogOut,
  FolderOpen,
  Calendar,
  Activity,
  FileText,
  Shield,
  Sparkles,
  Terminal,
  Layers,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useCollaboration } from '@/hooks/use-collaboration'
import { useTheme } from 'next-themes'
import { useQueryClient } from '@tanstack/react-query'
import { useProjectStore } from '@/store/useProjectStore'
import { api } from '@/services/api'

const navGroups = [
  {
    title: 'Workspace',
    items: [
      { icon: Home, label: 'Home', href: '/' },
      { icon: Files, label: 'Projects', href: '/projects' },
      { icon: Briefcase, label: 'Sprints', href: '/sprints' },
      { icon: Calendar, label: 'Calendar', href: '/calendar' },
      { icon: FolderOpen, label: 'Files', href: '/files' },
      { icon: MessageSquare, label: 'Messages', href: '/messages' },
    ],
  },
  {
    title: 'AI Suite',
    items: [
      { icon: Sparkles, label: 'AI Architect', href: '/projects/ai-planner' },
      { icon: Layers, label: 'My Blueprints', href: '/projects/blueprints' },
      { icon: Terminal, label: 'Code Generator', href: '/projects/code-generator' },
      { icon: Shield, label: 'Review Center', href: '/projects/review' },
    ],
  },
  {
    title: 'Insights',
    items: [
      { icon: BarChart3, label: 'Analytics', href: '/analytics' },
      { icon: FileText, label: 'Reports', href: '/reports' },
      { icon: Activity, label: 'Activity Timeline', href: '/activities' },
      { icon: Shield, label: 'Audit Dashboard', href: '/audit' },
      { icon: BookOpen, label: 'Documentation', href: '/documentation' },
    ],
  },
  {
    title: 'System',
    items: [
      { icon: Zap, label: 'Quick Actions', href: '/quick-actions' },
      { icon: Users, label: 'Team', href: '/team' },
      { icon: Archive, label: 'Archives', href: '/archives' },
      { icon: Settings, label: 'Settings', href: '/settings' },
      { icon: HelpCircle, label: 'Help', href: '/help' },
    ],
  },
]

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const { isSidebarCollapsed, toggleSidebarCollapsed } = useProjectStore()
  const { user, logout } = useAuth()
  const { onlineUsers } = useCollaboration()
  const { theme, setTheme } = useTheme()
  const queryClient = useQueryClient()
  const [isMounted, setIsMounted] = useState(false)

  useEffect(() => {
    setIsMounted(true)
  }, [])

  const getInitials = (name: string) =>
    name
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)

  const userInitials = user?.full_name ? getInitials(user.full_name) : 'U'

  const handleThemeChange = async (newTheme: 'light' | 'dark') => {
    setTheme(newTheme)
    try {
      await api.patch('/workspace/settings', { theme: newTheme })
      queryClient.invalidateQueries({ queryKey: ['workspace-settings'] })
    } catch {
      // Preference already saved locally via next-themes
    }
  }

  return (
    <aside
      className={`
        fixed left-0 top-0 h-screen border-r border-sidebar-border bg-sidebar text-sidebar-foreground
        transition-all duration-300 z-40 backdrop-blur-sm flex flex-col justify-between
        ${isSidebarCollapsed ? 'w-20' : 'w-64'}
      `}
    >
      <div className="flex flex-col h-full overflow-hidden">
        {/* Logo Header */}
        <div className="flex items-center justify-between border-b border-sidebar-border/60 px-4 py-4 shrink-0">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary shrink-0">
              <Sparkles className="h-5 w-5" />
            </div>
            {!isSidebarCollapsed && (
              <span className="font-extrabold text-foreground text-sm tracking-tight truncate">
                DevWorkspace X
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-1.5 text-muted-foreground hover:text-foreground hover:bg-primary/10 transition-colors cursor-pointer shrink-0"
          >
            {isSidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              {!isSidebarCollapsed && (
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                  {group.title}
                </p>
              )}
              {group.items.map((item) => {
                const Icon = item.icon
                const isActive =
                  item.href === '/'
                    ? pathname === '/'
                    : pathname === item.href ||
                      (item.href !== '/projects' && pathname.startsWith(`${item.href}/`))

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={isSidebarCollapsed ? item.label : undefined}
                    className={`
                      group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold
                      transition-all duration-150
                      ${isSidebarCollapsed ? 'justify-center' : ''}
                      ${
                        isActive
                          ? 'bg-primary/15 text-primary border border-primary/20'
                          : 'text-sidebar-foreground/80 border border-transparent hover:bg-primary/10 hover:text-foreground'
                      }
                    `}
                  >
                    <Icon className="h-4 w-4 flex-shrink-0" />
                    {!isSidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>

        {/* Presence status section */}
        {!isSidebarCollapsed && onlineUsers.length > 0 && (
          <div className="px-4 py-2.5 border-t border-sidebar-border/60 space-y-2 text-left shrink-0">
            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
              Online ({onlineUsers.length})
            </span>
            <div className="flex flex-wrap gap-1.5 max-h-16 overflow-y-auto">
              {onlineUsers.map((ou) => (
                <div
                  key={ou.id}
                  title={`${ou.full_name} (${ou.email})`}
                  className="relative flex items-center justify-center h-6 w-6 rounded-full bg-secondary border border-border"
                >
                  <span className="text-[9px] font-bold text-foreground">
                    {getInitials(ou.full_name)}
                  </span>
                  <span className="absolute bottom-0 right-0 h-1.5 w-1.5 rounded-full bg-emerald-500 border border-sidebar" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Profile, Theme Switcher & Logout */}
        <div className="border-t border-sidebar-border/60 px-3 py-3 space-y-2.5 shrink-0">
          <button
            type="button"
            onClick={() => router.push('/profile')}
            className={`
              w-full flex items-center gap-3 rounded-lg px-2.5 py-2
              transition-all duration-150 hover:bg-primary/10 cursor-pointer
              ${isSidebarCollapsed ? 'justify-center' : ''}
            `}
            title="View Profile"
          >
            {user?.profile_image ? (
              <img
                src={user.profile_image}
                alt={user.full_name}
                className="h-8 w-8 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary shrink-0">
                {userInitials}
              </div>
            )}
            {!isSidebarCollapsed && user && (
              <div className="flex-1 text-left min-w-0">
                <p className="text-sm font-semibold text-sidebar-foreground truncate">{user.full_name}</p>
                <p className="text-xs text-muted-foreground truncate">{user.email}</p>
              </div>
            )}
          </button>

          {isMounted && !isSidebarCollapsed && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-background/60 border border-sidebar-border">
              <button
                type="button"
                onClick={() => handleThemeChange('light')}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  theme === 'light'
                    ? 'bg-card text-foreground shadow-sm border border-border'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Sun className="h-3.5 w-3.5" /> Light
              </button>
              <button
                type="button"
                onClick={() => handleThemeChange('dark')}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-card text-foreground shadow-sm border border-border'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Moon className="h-3.5 w-3.5" /> Dark
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={logout}
            className={`
              w-full flex items-center gap-3 rounded-lg px-3 py-2
              text-xs font-semibold transition-all duration-150 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 cursor-pointer
              ${isSidebarCollapsed ? 'justify-center' : 'text-muted-foreground'}
            `}
            title={isSidebarCollapsed ? 'Logout' : undefined}
          >
            <LogOut className="h-4 w-4 flex-shrink-0" />
            {!isSidebarCollapsed && <span>Logout</span>}
          </button>
        </div>
      </div>
    </aside>
  )
}
