'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { PremiumCard } from '../ui/premium-card'
import {
  Sparkles,
  ArrowRight,
  AlertTriangle,
  FolderPlus,
  ListTodo,
  Zap,
  Users,
  TrendingUp,
  Calendar,
} from 'lucide-react'
import { useDashboardData } from '@/hooks/useDashboardData'

function getSuggestionIcon(iconName: string) {
  switch (iconName) {
    case 'AlertTriangle':
      return <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
    case 'FolderPlus':
      return <FolderPlus className="h-4 w-4 text-primary" />
    case 'ListTodo':
      return <ListTodo className="h-4 w-4 text-blue-700 dark:text-blue-400" />
    case 'Zap':
      return <Zap className="h-4 w-4 text-amber-700 dark:text-amber-400" />
    case 'Users':
      return <Users className="h-4 w-4 text-blue-700 dark:text-sky-400" />
    case 'TrendingUp':
      return <TrendingUp className="h-4 w-4 text-primary" />
    case 'Calendar':
      return <Calendar className="h-4 w-4 text-primary" />
    default:
      return <Sparkles className="h-4 w-4 text-primary" />
  }
}

function getActionHref(action: string): string {
  const lower = action.toLowerCase()
  if (lower.includes('sprint')) return '/sprints'
  if (lower.includes('calendar')) return '/calendar'
  if (lower.includes('task')) return '/projects'
  if (lower.includes('project')) return '/projects'
  if (lower.includes('review')) return '/projects/review'
  return '/analytics'
}

export function AISuggestions() {
  const router = useRouter()
  const { data: dashboardData, isLoading, error } = useDashboardData()
  const suggestions = dashboardData?.aiSuggestions || []

  return (
    <PremiumCard className="relative overflow-hidden">
      {/* Animated background glow */}
      <div className="absolute inset-0 opacity-30 pointer-events-none">
        <div className="absolute top-0 right-0 w-40 h-40 bg-gradient-to-bl from-primary/20 to-transparent rounded-full blur-2xl" />
      </div>

      <div className="space-y-5 relative z-10">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.1 }}
          className="flex items-center gap-3"
        >
          <motion.div
            animate={{ rotate: [0, 10, -10, 0] }}
            transition={{ duration: 3, repeat: Infinity }}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary/20 to-primary/10 shadow-sm"
          >
            <Sparkles className="h-5 w-5 text-primary" />
          </motion.div>
          <div>
            <h2 className="text-lg font-semibold text-foreground text-left">AI Suggestions</h2>
            <p className="text-xs text-muted-foreground mt-0.5 text-left">Smart recommendations for your workspace</p>
          </div>
        </motion.div>

        {isLoading ? (
          // Skeleton Loader
          <div className="space-y-3">
            {[1, 2].map((placeholder) => (
              <div key={placeholder} className="h-16 rounded-xl border border-border/70 bg-secondary p-4 animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="text-sm text-red-700 dark:text-red-400 p-4 border border-red-500/10 bg-red-500/5 rounded-lg">
            Failed to load AI suggestions.
          </div>
        ) : suggestions.length === 0 ? (
          <div className="text-center py-6 text-xs text-muted-foreground border border-dashed border-border/70 rounded-xl bg-elevated/40">
            No Suggestions Available
          </div>
        ) : (
          <div className="space-y-3">
            {suggestions.map((suggestion, i) => (
              <motion.div
                key={suggestion.id}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.08, duration: 0.4 }}
                className="flex items-start justify-between rounded-xl border border-primary/20 bg-gradient-to-r from-primary/8 to-transparent p-4 hover:border-primary/40 hover:bg-gradient-to-r hover:from-primary/12 hover:to-transparent transition-all duration-200 group"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-foreground flex items-center gap-2 mb-1">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-secondary/80 shrink-0">
                      {getSuggestionIcon(suggestion.icon)}
                    </span>
                    <span className="truncate">{suggestion.title}</span>
                  </div>
                  <p className="text-sm text-muted-foreground leading-snug text-left">{suggestion.description}</p>
                </div>
                <motion.button
                  type="button"
                  whileHover={{ x: 4 }}
                  onClick={() => router.push(getActionHref(suggestion.action))}
                  className="ml-3 flex flex-shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-primary bg-primary/10 hover:bg-primary/20 transition-colors duration-200 whitespace-nowrap cursor-pointer"
                >
                  {suggestion.action}
                  <ArrowRight className="h-3 w-3" />
                </motion.button>
              </motion.div>
            ))}
          </div>
        )}

        <motion.button
          type="button"
          whileHover={{ scale: 1.01, y: -1 }}
          onClick={() => router.push('/analytics')}
          className="w-full rounded-xl border border-primary/30 bg-gradient-to-r from-primary/8 to-transparent px-4 py-3 text-sm font-semibold text-foreground hover:border-primary/50 hover:shadow-md hover:shadow-primary/10 transition-all duration-200 cursor-pointer"
        >
          View workspace analytics
        </motion.button>
      </div>
    </PremiumCard>
  )
}
