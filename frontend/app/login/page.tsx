'use client'

import React, { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import Link from 'next/link'
import { useAuth } from '@/hooks/useAuth'
import { formatApiError } from '@/lib/error'
import { Sparkles, CheckCircle2, Layers, ShieldCheck, Terminal } from 'lucide-react'

export default function LoginPage() {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)
  const [redirectTo, setRedirectTo] = useState<string>('/')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const next = params.get('next')
    if (next && next.startsWith('/')) {
      setRedirectTo(next)
    }
    if (params.get('reason') === 'session_expired') {
      setSessionNotice('Your session expired. Please sign in again to continue.')
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSessionNotice(null)
    setLoading(true)

    try {
      await login({ email: email.trim(), password }, redirectTo)
    } catch (err: any) {
      setError(formatApiError(err, 'Invalid email or password. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
      {/* Left Brand Showcase */}
      <div className="hidden lg:flex lg:col-span-6 flex-col justify-between p-12 border-r border-border bg-gradient-to-br from-sidebar via-background to-card relative overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-primary/10 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-secondary/40 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/15 border border-primary/30 text-primary">
            <Sparkles className="h-6 w-6" />
          </div>
          <span className="text-lg font-extrabold tracking-tight text-foreground">DevWorkspace X</span>
        </div>

        <div className="relative z-10 space-y-6 max-w-lg text-left">
          <h1 className="text-4xl font-black tracking-tight leading-tight text-foreground">
            Architect, ship, and review software from one unified workspace.
          </h1>
          <p className="text-base text-muted-foreground leading-relaxed">
            Combine AI-assisted system blueprints, Kanban sprint execution, real-time analytics, and code generation backed by PostgreSQL.
          </p>
          <div className="space-y-3 pt-2">
            {[
              { icon: Layers, text: 'AI Software Architect with validated JSON blueprints' },
              { icon: Terminal, text: 'Stack-aware code generator & architecture review center' },
              { icon: ShieldCheck, text: 'JWT-secured workspaces with isolated user data' },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.text} className="flex items-center gap-3 text-sm text-secondary-foreground">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
                    <Icon className="h-4 w-4" />
                  </div>
                  <span>{item.text}</span>
                </div>
              )
            })}
          </div>
        </div>

        <p className="relative z-10 text-xs text-muted-foreground">
          Built with Next.js, FastAPI, PostgreSQL &amp; Groq AI
        </p>
      </div>

      {/* Right Login Form */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="w-full max-w-[440px]"
        >
          <div className="rounded-3xl border border-border bg-card p-8 sm:p-10 shadow-2xl space-y-6">
            <div className="space-y-2 text-center">
              <div className="lg:hidden inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 border border-primary/25 text-primary mb-1">
                <Sparkles className="h-6 w-6" />
              </div>
              <p className="text-xs font-bold uppercase tracking-widest text-primary">DevWorkspace X</p>
              <h2 className="text-2xl font-bold tracking-tight text-foreground">Welcome back</h2>
              <p className="text-sm text-muted-foreground">
                Sign in to access your engineering workspace
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-left">
              {sessionNotice && !error && (
                <div className="p-3 text-xs font-medium rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300">
                  {sessionNotice}
                </div>
              )}

              {error && (
                <div className="p-3 text-xs font-medium rounded-xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-400">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="email" className="text-xs font-semibold text-foreground block">
                  Email Address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  disabled={loading}
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="password" className="text-xs font-semibold text-foreground block">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  disabled={loading}
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 inline-flex items-center justify-center rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-4 py-3 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-50 cursor-pointer shadow-md"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <span className="h-4 w-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                    Signing in...
                  </span>
                ) : (
                  'Sign In'
                )}
              </button>
            </form>

            <div className="text-center text-xs text-muted-foreground pt-3 border-t border-border">
              Don&apos;t have an account?{' '}
              <Link href="/register" className="text-primary hover:underline font-semibold">
                Create an account
              </Link>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
