'use client'

import { useState } from 'react'
import { Sidebar } from './sidebar'
import { TopNav } from './top-nav'
import { FloatingAIPanel } from '@/components/ai/floating-panel'
import { CommandPalette } from '@/components/search/command-palette'
import { NotificationCenter } from '@/components/notifications/notification-center'
import { GlobalModals } from '@/components/dashboard/global-modals'
import { InteractiveBackground } from '@/components/ui/InteractiveBackground'
import { useProjectStore } from '@/store/useProjectStore'
import { motion } from 'framer-motion'

interface MainLayoutProps {
  children: React.ReactNode
}

export function MainLayout({ children }: MainLayoutProps) {
  const [isNotificationOpen, setIsNotificationOpen] = useState(false)
  const { isSidebarCollapsed } = useProjectStore()

  return (
    <div className="min-h-screen bg-background relative overflow-x-hidden">
      <InteractiveBackground />
      <Sidebar />
      <TopNav onNotificationClick={() => setIsNotificationOpen(true)} />
      <main
        className={`mt-20 p-6 md:p-8 relative z-10 transition-all duration-300 ${
          isSidebarCollapsed ? 'ml-20' : 'ml-64'
        }`}
      >
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
        >
          {children}
        </motion.div>
      </main>
      <GlobalModals />
      <FloatingAIPanel />
      <CommandPalette />
      <NotificationCenter
        isOpen={isNotificationOpen}
        onClose={() => setIsNotificationOpen(false)}
      />
    </div>
  )
}
