'use client'

import React from 'react'
import { motion } from 'framer-motion'
import { Plus, CheckSquare, FileText, Sparkles } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useProjectStore } from '@/store/useProjectStore'

const actions = [
  { id: 1, icon: Plus, label: 'Create Project', description: 'Start a new project' },
  { id: 2, icon: CheckSquare, label: 'Create Task', description: 'Add a new task' },
  { id: 3, icon: FileText, label: 'Generate Docs', description: 'Open wiki & AI docs' },
  { id: 4, icon: Sparkles, label: 'Ask AI', description: 'Plan with AI Architect' },
]

export function QuickActions() {
  const router = useRouter()
  const { setActiveModal } = useProjectStore()

  const handleActionClick = (id: number) => {
    if (id === 1) setActiveModal('project')
    else if (id === 2) setActiveModal('task')
    else if (id === 3) router.push('/documentation')
    else if (id === 4) router.push('/projects/ai-planner')
  }

  return (
    <div>
      <h2 className="mb-4 text-lg font-bold text-foreground text-left">Quick Actions</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {actions.map((action, i) => {
          const Icon = action.icon
          return (
            <motion.button
              key={action.id}
              type="button"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => handleActionClick(action.id)}
              className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 transition-all hover:border-primary/40 hover:shadow-md cursor-pointer text-left"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 mb-3">
                <Icon className="h-5 w-5 text-primary" />
              </div>
              <p className="text-sm font-bold text-foreground">{action.label}</p>
              <p className="text-xs text-muted-foreground mt-1">{action.description}</p>
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}
