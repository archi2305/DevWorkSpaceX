'use client'

import React from 'react'
import { motion } from 'framer-motion'
import { Sparkles, User } from 'lucide-react'
import { MarkdownRenderer } from './MarkdownRenderer'

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
}

interface MessageBubbleProps {
  message: Message
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'user'

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={`flex items-start gap-2.5 max-w-[92%] ${isUser ? 'ml-auto flex-row-reverse' : 'mr-auto'}`}
    >
      <div
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
          isUser ? 'bg-primary/20 text-primary' : 'bg-secondary text-foreground border border-border'
        }`}
      >
        {isUser ? <User className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5 text-primary" />}
      </div>
      <div
        className={`p-3.5 rounded-2xl text-xs text-left leading-relaxed ${
          isUser
            ? 'bg-primary/15 text-foreground rounded-tr-none border border-primary/25 font-medium'
            : 'bg-secondary/60 text-foreground rounded-tl-none border border-border w-full overflow-x-auto'
        }`}
      >
        {isUser ? (
          <p className="whitespace-pre-line text-sm">{message.content}</p>
        ) : (
          <MarkdownRenderer content={message.content} />
        )}
      </div>
    </motion.div>
  )
}
