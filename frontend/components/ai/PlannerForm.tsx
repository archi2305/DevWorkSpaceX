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
  loading,
}: PlannerFormProps) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6 md:p-7 shadow-sm">
      <form onSubmit={onSubmit} className="space-y-6 text-left">
        {/* Concept Description (Full Width) */}
        <div className="space-y-2.5">
          <label
            htmlFor="planner-concept"
            className="text-xs font-bold text-muted-foreground uppercase tracking-wider block"
          >
            Describe Your Project Concept
          </label>
          <textarea
            id="planner-concept"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Build a collaborative task management platform with real-time updates, role-based access control, and sprint analytics"
            disabled={loading}
            rows={4}
            className="w-full px-4 py-3.5 rounded-xl border border-border bg-background hover:border-primary/40 focus:border-primary focus:ring-2 focus:ring-primary/20 text-sm text-foreground outline-none resize-y placeholder:text-muted-foreground transition-all disabled:opacity-50 leading-relaxed"
            required
          />
        </div>

        {/* Selectors Row (Spacious 3-Column Grid so labels & values never clip) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-2">
            <label
              htmlFor="planner-type"
              className="text-xs font-bold text-muted-foreground uppercase tracking-wider block"
            >
              Project Type
            </label>
            <select
              id="planner-type"
              value={projectType}
              onChange={(e) => setProjectType(e.target.value)}
              disabled={loading}
              className="w-full px-3.5 py-3 rounded-xl border border-border bg-background text-sm text-foreground outline-none cursor-pointer hover:border-primary/40 focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50 transition-colors"
            >
              <option value="Web Application">Web Application</option>
              <option value="Mobile Application">Mobile Application</option>
              <option value="API Service">API Service</option>
              <option value="Desktop Application">Desktop Application</option>
            </select>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="planner-difficulty"
              className="text-xs font-bold text-muted-foreground uppercase tracking-wider block"
            >
              Difficulty
            </label>
            <select
              id="planner-difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              disabled={loading}
              className="w-full px-3.5 py-3 rounded-xl border border-border bg-background text-sm text-foreground outline-none cursor-pointer hover:border-primary/40 focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50 transition-colors"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="planner-timeline"
              className="text-xs font-bold text-muted-foreground uppercase tracking-wider block"
            >
              Timeline
            </label>
            <select
              id="planner-timeline"
              value={timeline}
              onChange={(e) => setTimeline(e.target.value)}
              disabled={loading}
              className="w-full px-3.5 py-3 rounded-xl border border-border bg-background text-sm text-foreground outline-none cursor-pointer hover:border-primary/40 focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50 transition-colors"
            >
              <option value="1 Week">1 Week</option>
              <option value="1 Month">1 Month</option>
              <option value="3 Months">3 Months</option>
              <option value="6 Months">6 Months</option>
            </select>
          </div>
        </div>

        {/* Preferred Tech Stack (Full Width) */}
        <div className="space-y-2">
          <label
            htmlFor="planner-stack"
            className="text-xs font-bold text-muted-foreground uppercase tracking-wider block"
          >
            Preferred Technology Stack (Optional)
          </label>
          <input
            id="planner-stack"
            type="text"
            value={techStackInput}
            onChange={(e) => setTechStackInput(e.target.value)}
            placeholder="e.g. Next.js, FastAPI, PostgreSQL, Tailwind CSS"
            disabled={loading}
            className="w-full px-4 py-3 rounded-xl border border-border bg-background text-sm text-foreground outline-none placeholder:text-muted-foreground disabled:opacity-50 transition-colors hover:border-primary/40 focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </div>

        {/* Action Button */}
        <div className="flex justify-end pt-4 border-t border-border">
          <button
            type="submit"
            disabled={loading}
            className="flex items-center justify-center gap-2 h-12 px-8 rounded-xl bg-primary hover:bg-primary/90 active:scale-95 focus:ring-2 focus:ring-primary/40 focus:outline-none text-primary-foreground font-bold text-sm transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer shadow-md"
          >
            {loading ? (
              <>
                <div className="h-4 w-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
                Generating Complete Blueprint...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" /> Generate Blueprint
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  )
}
