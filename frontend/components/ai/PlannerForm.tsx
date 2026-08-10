'use client'

import React from 'react'
import { Sparkles } from 'lucide-react'

interface PlannerFormProps {
  prompt: string
  setPrompt: (val: string) => void
  projectType: string
  setProjectType: (val: string) => void
  difficulty: string
  setDifficulty: (val: string) => void
  timeline: string
  setTimeline: (val: string) => void
  techStackInput: string
  setTechStackInput: (val: string) => void
  onSubmit: (e: React.FormEvent) => void
  loading: boolean
}

export function PlannerForm({
  prompt,
  setPrompt,
  projectType,
  setProjectType,
  difficulty,
  setDifficulty,
  timeline,
  setTimeline,
  techStackInput,
  setTechStackInput,
  onSubmit,
  loading
}: PlannerFormProps) {
  return (
    <div className="rounded-2xl border border-white/5 bg-card/20 p-6 backdrop-blur-xl">
      <form onSubmit={onSubmit} className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          
          {/* Left Column: Idea */}
          <div className="space-y-3 text-left flex flex-col justify-between">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
              Describe your project concept:
            </label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Build a project management platform like Jira with AI assistance"
              disabled={loading}
              className="w-full flex-1 h-44 px-4 py-3.5 rounded-xl border border-white/5 bg-white/[0.01] hover:bg-white/[0.02] focus:border-primary/50 text-sm text-white outline-none resize-none placeholder-[#52525b] transition-all disabled:opacity-50"
              required
            />
          </div>

          {/* Right Column: Settings */}
          <div className="space-y-5 text-left flex flex-col justify-between">
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                  Project Type
                </label>
                <select
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value)}
                  disabled={loading}
                  className="w-full px-4 py-3 rounded-xl border border-white/10 bg-[#09090b] text-sm text-white outline-none cursor-pointer hover:bg-white/[0.02] disabled:opacity-50 transition-colors"
                >
                  <option value="Web Application">Web Application</option>
                  <option value="Mobile Application">Mobile Application</option>
                  <option value="API Service">API Service</option>
                  <option value="Desktop Application">Desktop Application</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  disabled={loading}
                  className="w-full px-4 py-3 rounded-xl border border-white/10 bg-[#09090b] text-sm text-white outline-none cursor-pointer hover:bg-white/[0.02] disabled:opacity-50 transition-colors"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                  Timeline
                </label>
                <select
                  value={timeline}
                  onChange={(e) => setTimeline(e.target.value)}
                  disabled={loading}
                  className="w-full px-4 py-3 rounded-xl border border-white/10 bg-[#09090b] text-sm text-white outline-none cursor-pointer hover:bg-white/[0.02] disabled:opacity-50 transition-colors"
                >
                  <option value="1 Week">1 Week</option>
                  <option value="1 Month">1 Month</option>
                  <option value="3 Months">3 Months</option>
                  <option value="6 Months">6 Months</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                  Preferred Stack
                </label>
                <input
                  type="text"
                  value={techStackInput}
                  onChange={(e) => setTechStackInput(e.target.value)}
                  placeholder="e.g. Next.js, Go, MySQL"
                  disabled={loading}
                  className="w-full px-4 py-3 rounded-xl border border-white/10 bg-white/[0.01] text-sm text-white outline-none placeholder-[#52525b] disabled:opacity-50 transition-colors focus:border-primary/50"
                />
              </div>
            </div>

          </div>
        </div>

        {/* Action Button */}
        <div className="flex justify-end pt-4 border-t border-white/5">
          <button
            type="submit"
            disabled={loading}
            className="flex items-center justify-center gap-2 h-12 px-8 rounded-xl bg-primary hover:bg-primary/90 active:scale-95 focus:ring-2 focus:ring-primary/50 focus:outline-none text-black font-bold text-sm transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer shadow-lg shadow-primary/10"
          >
            {loading ? (
              <>
                <div className="h-4 w-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                Generating Complete Blueprint...
              </>
            ) : (
              <>
                <Sparkles className="h-4.5 w-4.5" /> Generate Blueprint
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  )
}
