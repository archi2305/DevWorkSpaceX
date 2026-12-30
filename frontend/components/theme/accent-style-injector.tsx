'use client'

import React, { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTheme } from 'next-themes'
import { api } from '@/services/api'

interface WorkspaceSettings {
  theme: string
  accent_color: string
}

// Default sage palette values handled directly by globals.css (light + dark tuned separately)
const DEFAULT_ACCENTS = new Set(['#5bb98c', '#75c69c', '#79c9a0', '#328461', '#2f8f64'])

export function AccentStyleInjector() {
  const { setTheme } = useTheme()

  const { data: settings } = useQuery<WorkspaceSettings>({
    queryKey: ['workspace-settings'],
    queryFn: async () => {
      const resp = await api.get('/workspace/settings')
      return resp.data
    },
    staleTime: 60_000,
    retry: false,
  })

  const hasSetInitialTheme = React.useRef(false)

  useEffect(() => {
    if (settings?.theme && !hasSetInitialTheme.current) {
      const localPref = localStorage.getItem('theme')
      if (!localPref) {
        setTheme(settings.theme || 'dark')
      }
      hasSetInitialTheme.current = true
    }
  }, [settings?.theme, setTheme])

  if (!settings?.accent_color) return null
  if (DEFAULT_ACCENTS.has(settings.accent_color.trim().toLowerCase())) return null

  const accent = settings.accent_color.trim()

  // Only override --primary and --ring for explicit custom user accents; never clobber --accent surface!
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: `
          :root, .dark {
            --primary: ${accent};
            --ring: ${accent};
          }
        `,
      }}
    />
  )
}
