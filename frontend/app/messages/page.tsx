'use client'

import React, { useEffect, useState, useRef } from 'react'
import { MainLayout } from '@/components/layout/main-layout'
import { getStoredToken } from '@/lib/auth-token'
import { formatApiError } from '@/lib/error'
import { chatService, ChatChannelResponse, ChannelMessageResponse } from '@/services/chat'
import { useAuth } from '@/hooks/useAuth'
import { MessageSquare, Send, Plus, Hash, Wifi, WifiOff, AlertCircle } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

type WsStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected'

export default function MessagesPage() {
  const { user } = useAuth()
  const [channels, setChannels] = useState<ChatChannelResponse[]>([])
  const [selectedChannel, setSelectedChannel] = useState<ChatChannelResponse | null>(null)
  const [messages, setMessages] = useState<ChannelMessageResponse[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [newChannelName, setNewChannelName] = useState('')
  const [newChannelDesc, setNewChannelDesc] = useState('')
  const [error, setError] = useState('')
  const [chatError, setChatError] = useState('')
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected')

  const socketRef = useRef<WebSocket | null>(null)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reconnectAttemptRef = useRef(0)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  // 1. Fetch channels list
  const fetchChannels = async () => {
    try {
      setChatError('')
      const data = await chatService.getChannels()
      setChannels(data)
      if (data.length > 0 && !selectedChannel) {
        setSelectedChannel(data[0])
      }
    } catch (err) {
      setChatError(formatApiError(err, 'Failed to load chat channels.'))
    }
  }

  useEffect(() => {
    fetchChannels()
  }, [])

  // 2. Fetch messages and maintain reconnecting WebSocket when channel changes
  useEffect(() => {
    if (!selectedChannel) return

    let isCancelled = false

    const fetchMessages = async () => {
      try {
        setChatError('')
        const data = await chatService.getChannelMessages(selectedChannel.id)
        if (!isCancelled) {
          setMessages(data)
        }
      } catch (err) {
        if (!isCancelled) {
          setChatError(formatApiError(err, 'Failed to load channel messages.'))
        }
      }
    }

    fetchMessages()

    const token = getStoredToken()
    if (!token) {
      setWsStatus('disconnected')
      return
    }

    const apiBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '')
    const wsBase = apiBase.replace(/^http:\/\//, 'ws://').replace(/^https:\/\//, 'wss://')
    const wsUrl = `${wsBase}/collaboration/ws?token=${encodeURIComponent(token)}`

    const connectSocket = () => {
      if (isCancelled) return
      setWsStatus(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting')

      const ws = new WebSocket(wsUrl)
      socketRef.current = ws

      ws.onopen = () => {
        if (isCancelled) {
          ws.close()
          return
        }
        reconnectAttemptRef.current = 0
        setWsStatus('connected')
        setChatError('')
      }

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data)
          if (payload.type === 'chat_message' && payload.channel_id === selectedChannel.id) {
            setMessages((prev) => {
              if (payload.id && prev.some((m) => m.id === payload.id)) return prev
              return [...prev, payload]
            })
          }
        } catch {
          // Ignore malformed WS payloads
        }
      }

      ws.onerror = () => {
        if (!isCancelled) {
          setWsStatus('reconnecting')
        }
      }

      ws.onclose = () => {
        if (isCancelled) return
        setWsStatus('reconnecting')
        const attempt = reconnectAttemptRef.current
        const delayMs = Math.min(1000 * Math.pow(2, attempt), 15000)
        reconnectAttemptRef.current = attempt + 1
        reconnectTimerRef.current = setTimeout(connectSocket, delayMs)
      }
    }

    connectSocket()

    return () => {
      isCancelled = true
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current)
        reconnectTimerRef.current = null
      }
      if (socketRef.current) {
        socketRef.current.close()
        socketRef.current = null
      }
    }
  }, [selectedChannel])

  // Scroll to bottom when messages update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // 4. Send Message handler
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMessage.trim() || !selectedChannel) return

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(
        JSON.stringify({
          type: 'chat_message',
          channel_id: selectedChannel.id,
          content: newMessage.trim()
        })
      )
      setNewMessage('')
      setChatError('')
    } else {
      setChatError('Real-time connection is reconnecting. Please wait a moment and resend.')
    }
  }

  // 5. Create Channel handler
  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newChannelName.trim()) return

    try {
      setError('')
      const created = await chatService.createChannel({
        name: newChannelName,
        description: newChannelDesc
      })
      setNewChannelName('')
      setNewChannelDesc('')
      setShowCreateDialog(false)
      await fetchChannels()
      setSelectedChannel(created)
    } catch (err: any) {
      setError(formatApiError(err, 'Failed to create channel'))
    }
  }

  return (
    <MainLayout>
      <div className="flex h-[calc(100vh-8rem)] rounded-2xl border border-border bg-card overflow-hidden">
        {/* Channels Sidebar */}
        <div className="w-64 border-r border-border bg-sidebar flex flex-col">
          <div className="p-4 border-b border-border flex items-center justify-between">
            <h2 className="font-semibold text-foreground flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" /> Channels
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateDialog(true)}
              aria-label="Create channel"
              className="p-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {channels.map((chan) => (
              <button
                key={chan.id}
                type="button"
                onClick={() => setSelectedChannel(chan)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left transition-all cursor-pointer ${
                  selectedChannel?.id === chan.id
                    ? 'bg-primary/10 text-primary font-medium'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                }`}
              >
                <Hash className="h-4 w-4 shrink-0" />
                <span className="truncate">{chan.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Chat Feed */}
        <div className="flex-1 flex flex-col bg-transparent">
          {selectedChannel ? (
            <>
              {/* Feed Header */}
              <div className="p-4 border-b border-border bg-secondary/30 flex items-center justify-between gap-4">
                <div>
                  <h3 className="font-bold text-foreground flex items-center gap-1.5">
                    <Hash className="h-4 w-4 text-primary" /> {selectedChannel.name}
                  </h3>
                  {selectedChannel.description && (
                    <p className="text-xs text-muted-foreground mt-0.5">{selectedChannel.description}</p>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                    wsStatus === 'connected'
                      ? 'border-primary/30 bg-primary/10 text-primary'
                      : wsStatus === 'reconnecting' || wsStatus === 'connecting'
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                      : 'border-border bg-secondary text-muted-foreground'
                  }`}
                >
                  {wsStatus === 'connected' ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {wsStatus === 'connected'
                    ? 'Connected'
                    : wsStatus === 'connecting'
                    ? 'Connecting...'
                    : wsStatus === 'reconnecting'
                    ? 'Reconnecting...'
                    : 'Disconnected'}
                </span>
              </div>

              {chatError && (
                <div className="mx-4 mt-3 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-3.5 py-2 text-xs text-red-700 dark:text-red-400">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{chatError}</span>
                </div>
              )}

              {/* Messages Body */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center p-8">
                    <MessageSquare className="h-10 w-10 text-muted-foreground/30 mb-2" />
                    <p className="text-sm text-muted-foreground">This is the start of the #{selectedChannel.name} channel.</p>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div key={msg.id} className="flex gap-3 items-start">
                      <div className="h-8 w-8 rounded-full bg-primary/15 flex items-center justify-center text-primary font-bold text-xs uppercase shrink-0">
                        {msg.user?.full_name?.charAt(0) || 'U'}
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">{msg.user?.full_name}</span>
                          <span className="text-[10px] text-muted-foreground">
                            {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-sm text-foreground bg-elevated/40 border border-border/70 rounded-2xl rounded-tl-none px-4 py-2 max-w-lg">
                          {msg.content}
                        </p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSendMessage} className="p-4 border-t border-border bg-secondary/20 flex gap-2">
                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder={`Message #${selectedChannel.name}`}
                  className="flex-1 bg-background border border-border rounded-xl px-4 py-2.5 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary/50"
                />
                <button
                  type="submit"
                  disabled={!newMessage.trim() || wsStatus !== 'connected'}
                  aria-label="Send message"
                  className="px-4 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all flex items-center justify-center disabled:opacity-40 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <MessageSquare className="h-12 w-12 text-muted-foreground/30 mb-3 animate-pulse" />
              <p className="text-sm text-muted-foreground">Create a channel to get started.</p>
            </div>
          )}
        </div>
      </div>

      {/* Create Channel Dialog */}
      <AnimatePresence>
        {showCreateDialog && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-card border border-border rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl"
            >
              <h3 className="text-lg font-bold text-foreground">Create Channel</h3>
              
              <form onSubmit={handleCreateChannel} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">Channel Name</label>
                  <input
                    type="text"
                    value={newChannelName}
                    onChange={(e) => setNewChannelName(e.target.value)}
                    placeholder="e.g. backend-devs"
                    className="w-full bg-elevated/40 border border-border rounded-xl px-4 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary/50"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">Description (Optional)</label>
                  <input
                    type="text"
                    value={newChannelDesc}
                    onChange={(e) => setNewChannelDesc(e.target.value)}
                    placeholder="Brief details about the channel"
                    className="w-full bg-elevated/40 border border-border rounded-xl px-4 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary/50"
                  />
                </div>

                {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}

                <div className="flex gap-2 justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateDialog(false)}
                    className="px-4 py-2 rounded-xl border border-border text-sm font-semibold text-foreground hover:bg-elevated/70 transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all"
                  >
                    Create
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </MainLayout>
  )
}
