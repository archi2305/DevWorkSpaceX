'use client'

import React, { useState } from 'react'
import { motion } from 'framer-motion'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { authService } from '@/services/auth'
import { formatApiError } from '@/lib/error'
import { Sparkles, CheckCircle2 } from 'lucide-react'

export default function RegisterPage() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [profileImage, setProfileImage] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.')
      return
    }
    setLoading(true)

    try {
      await authService.register({
        email: email.trim(),
        full_name: fullName.trim(),
        password,
        profile_image: profileImage.trim() || undefined,
      })
      router.push('/login')
    } catch (err: any) {
      setError(formatApiError(err, 'Registration failed. Please check your inputs and try again.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
      {/* Left Brand Showcase */}
      <div className="hidden lg:flex lg:col-span-6 flex-col justify-between p-12 border-r border-border bg-gradient-to-br from-sidebar via-background to-card relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-primary/10 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-secondary/40 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/15 border border-primary/30 text-primary">
            <Sparkles className="h-6 w-6" />
          </div>
          <span className="text-lg font-extrabold tracking-tight text-foreground">DevWorkspace X</span>
        </div>

        <div className="relative z-10 space-y-6 max-w-lg text-left">
          <h1 className="text-4xl font-black tracking-tight leading-tight text-foreground">
            Create your isolated engineering workspace in seconds.
          </h1>
          <p className="text-base text-muted-foreground leading-relaxed">
            Every account starts clean with real PostgreSQL persistence—no fake demo metrics, no shared workspace leaks.
          </p>
          <ul className="space-y-3 text-sm text-secondary-foreground">
            {[
              'Generate full architecture blueprints with Groq AI',
              'Manage projects, Kanban boards, sprints & milestones',
              'Export real PDF, Excel, and CSV workspace reports',
            ].map((point) => (
              <li key={point} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4.5 w-4.5 text-primary shrink-0" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-muted-foreground">
          Built with Next.js, FastAPI, PostgreSQL &amp; Groq AI
        </p>
      </div>

      {/* Right Register Form */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="w-full max-w-[440px]"
        >
          <div className="rounded-3xl border border-border bg-card p-8 sm:p-10 shadow-2xl space-y-5">
            <div className="space-y-2 text-center">
              <div className="lg:hidden inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 border border-primary/25 text-primary mb-1">
                <Sparkles className="h-6 w-6" />
              </div>
              <p className="text-xs font-bold uppercase tracking-widest text-primary">DevWorkspace X</p>
              <h2 className="text-2xl font-bold tracking-tight text-foreground">Create an account</h2>
              <p className="text-sm text-muted-foreground">
                Start planning, building, and reviewing software with AI
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-left">
              {error && (
                <div className="p-3 text-xs font-medium rounded-xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-400">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="fullName" className="text-xs font-semibold text-foreground block">
                  Full Name
                </label>
                <input
                  id="fullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  disabled={loading}
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
                />
              </div>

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
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 8 characters"
                  disabled={loading}
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
                />
                <p className="text-[11px] text-muted-foreground">Must be at least 8 characters long.</p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="profileImage" className="text-xs font-semibold text-foreground block">
                  Profile Image URL <span className="text-muted-foreground font-normal">(Optional)</span>
                </label>
                <input
                  id="profileImage"
                  type="url"
                  value={profileImage}
                  onChange={(e) => setProfileImage(e.target.value)}
                  placeholder="https://example.com/avatar.jpg"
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
                    Creating account...
                  </span>
                ) : (
                  'Create Account'
                )}
              </button>
            </form>

            <div className="text-center text-xs text-muted-foreground pt-3 border-t border-border">
              Already have an account?{' '}
              <Link href="/login" className="text-primary hover:underline font-semibold">
                Sign In
              </Link>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
