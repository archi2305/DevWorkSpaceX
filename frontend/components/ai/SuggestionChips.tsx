'use client'

import React from 'react'
import { Sparkles } from 'lucide-react'

interface SuggestionChipsProps {
  onSelect: (prompt: string) => void
}

const suggestions = [
  'Explain my architecture',
  'Review my database schema',
  'Improve my API design',
  'Generate JWT authentication',
  'Production deployment advice',
  'Security review checklist',
  'Explain this milestone',
  'Optimize this project',
]

export function SuggestionChips({ onSelect }: SuggestionChipsProps) {
  return (
    <div className="space-y-3 p-2 text-left">
      <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider select-none">
        <Sparkles className="h-3.5 w-3.5 text-primary" /> Suggested Prompts
      </div>
      <div className="grid grid-cols-1 gap-2">
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onSelect(s)}
            className="w-full text-left px-3.5 py-2.5 rounded-xl border border-border bg-background/60 hover:bg-secondary hover:border-primary/40 text-xs font-medium text-foreground transition-all cursor-pointer leading-snug whitespace-normal break-words"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  )
}
