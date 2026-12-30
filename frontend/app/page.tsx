'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { MainLayout } from '@/components/layout/main-layout'
import {
  Sparkles,
  Folder,
  ArrowRight,
  Activity,
  Plus,
  FileText,
  Users,
  CheckSquare,
  ChevronRight,
  Terminal,
  Shield,
  MessageSquare,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  Circle,
  Briefcase,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useProjectStore } from '@/store/useProjectStore'
import { taskService } from '@/services/task'
import { formatApiError } from '@/lib/error'

function formatRelativeTime(dateStr?: string | null) {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  if (Number.isNaN(date.getTime())) return ''
  const diffMs = Date.now() - date.getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function getPriorityStyles(priority?: string | null) {
  const p = (priority || 'Medium').toUpperCase()
  if (p === 'URGENT' || p === 'HIGH') return 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20'
  if (p === 'MEDIUM') return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20'
  return 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20'
}

function getStatusStyles(status?: string | null) {
  const s = (status || '').toLowerCase()
  if (s === 'completed' || s === 'done') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
  if (s === 'review') return 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20'
  if (s === 'in progress') return 'bg-primary/10 text-primary border-primary/20'
  return 'bg-secondary text-muted-foreground border-border'
}

export default function HomePage() {
  const { user } = useAuth()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { setActiveModal } = useProjectStore()
  const [commandQuery, setCommandQuery] = useState('')
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null)

  const { data, isLoading, isError, error, refetch } = useDashboardData()

  const currentHour = new Date().getHours()
  const greeting = currentHour < 12 ? 'Good morning' : currentHour < 18 ? 'Good afternoon' : 'Good evening'
  const firstName = user?.full_name?.trim().split(' ')[0] || 'there'

  const projects = data?.recentProjects || []
  const tasks = data?.recentTasks || []
  const activities = data?.recentActivities || []
  const sprint = data?.sprint || null
  const aiSuggestions = data?.aiSuggestions || []
  const metrics = data?.metrics || {
    active_projects: 0,
    completed_tasks: 0,
    pending_tasks: 0,
    registered_users: 0,
    workspace_completion: 0,
    completion_rate: 0,
  }

  const handlePromptSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const trimmed = commandQuery.trim()
    if (trimmed) {
      router.push(`/projects/ai-planner?prompt=${encodeURIComponent(trimmed)}`)
    } else {
      router.push('/projects/ai-planner')
    }
  }

  const handleToggleTaskComplete = async (taskId: string, currentCompleted: boolean) => {
    setTogglingTaskId(taskId)
    try {
      await taskService.updateTask(taskId, {
        completed: !currentCompleted,
        status: !currentCompleted ? 'Done' : 'Todo',
      })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      queryClient.invalidateQueries({ queryKey: ['analytics'] })
    } catch {
      // Keep UI synced with server state
      refetch()
    } finally {
      setTogglingTaskId(null)
    }
  }

  return (
    <MainLayout>
      <div className="max-w-[1800px] w-full mx-auto space-y-8 text-left relative z-10 font-sans">
        {/* Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-1">
          <div className="space-y-1.5">
            <h1 className="text-3xl md:text-4xl font-black text-foreground tracking-tight">
              {greeting}, {firstName}
            </h1>
            <p className="text-sm md:text-base text-muted-foreground">
              Real-time overview of your projects, tasks, sprints, and engineering activity.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveModal('task')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-card hover:bg-secondary text-sm font-semibold text-foreground transition-colors cursor-pointer"
            >
              <CheckSquare className="h-4 w-4 text-primary" /> New Task
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('project')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-sm font-bold text-primary-foreground transition-colors cursor-pointer shadow-sm"
            >
              <Plus className="h-4 w-4" /> New Project
            </button>
          </div>
        </div>

        {/* AI Command Bar */}
        <div className="space-y-3">
          <form
            onSubmit={handlePromptSubmit}
            className="rounded-2xl border border-border bg-card p-3 flex items-center gap-3 shadow-sm hover:border-primary/30 transition-all"
          >
            <Sparkles className="h-5 w-5 text-primary ml-2 shrink-0" />
            <input
              type="text"
              value={commandQuery}
              onChange={(e) => setCommandQuery(e.target.value)}
              placeholder="Describe a software idea to generate a full architecture blueprint with AI..."
              className="flex-1 bg-transparent text-sm md:text-base text-foreground placeholder:text-muted-foreground outline-none py-1.5"
            />
            <button
              type="submit"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground transition-all cursor-pointer shrink-0"
              aria-label="Open AI Architect with prompt"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
          </form>

          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            {[
              { label: 'Create new project', action: () => setActiveModal('project'), icon: Plus },
              { label: 'Open AI Architect', action: () => router.push('/projects/ai-planner'), icon: Sparkles },
              { label: 'Generate code', action: () => router.push('/projects/code-generator'), icon: Terminal },
              { label: 'Audit blueprint', action: () => router.push('/projects/review'), icon: Shield },
              { label: 'Manage sprints', action: () => router.push('/sprints'), icon: Briefcase },
            ].map((chip) => {
              const Icon = chip.icon
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={chip.action}
                  className="px-3.5 py-2 rounded-xl border border-border bg-card hover:bg-secondary hover:border-primary/30 text-foreground transition-all cursor-pointer inline-flex items-center gap-2"
                >
                  <Icon className="h-3.5 w-3.5 text-primary" />
                  <span>{chip.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Real Error Banner (never substitutes fake data) */}
        {isError && (
          <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-sm text-red-700 dark:text-red-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>{formatApiError(error, 'Failed to load workspace dashboard data from the server.')}</span>
            </div>
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-xs font-bold text-red-700 dark:text-red-300 cursor-pointer shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        )}

        {/* Workspace Health KPI Strip (Real DB values) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Active Projects', value: metrics.active_projects, sub: `${projects.length} total unarchived`, icon: Folder },
            { label: 'Completed Tasks', value: metrics.completed_tasks, sub: `${metrics.completion_rate}% completion rate`, icon: CheckSquare },
            { label: 'Pending Tasks', value: metrics.pending_tasks, sub: 'Open in your workspace', icon: Activity },
            { label: 'Collaborators', value: metrics.registered_users, sub: 'Members across your projects', icon: Users },
          ].map((stat) => {
            const Icon = stat.icon
            return (
              <div
                key={stat.label}
                className="p-5 rounded-2xl border border-border bg-card flex items-center gap-4 shadow-sm"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{stat.label}</p>
                  {isLoading ? (
                    <div className="h-7 w-14 rounded bg-secondary animate-pulse mt-1" />
                  ) : (
                    <p className="text-2xl font-black text-foreground">{stat.value}</p>
                  )}
                  <p className="text-xs text-muted-foreground mt-0.5 truncate">{stat.sub}</p>
                </div>
              </div>
            )
          })}
        </div>

        {/* Projects Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-foreground tracking-tight">Recent Projects</h2>
            <button
              type="button"
              onClick={() => router.push('/projects')}
              className="inline-flex items-center gap-1 text-sm text-primary font-semibold hover:underline cursor-pointer"
            >
              View all <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-48 rounded-2xl border border-border bg-card animate-pulse" />
              ))}
            </div>
          ) : projects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary mx-auto">
                <Folder className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-foreground">No projects yet</h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Create your first project or generate a software blueprint with the AI Software Architect to get started.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveModal('project')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Create Project
                </button>
                <button
                  type="button"
                  onClick={() => router.push('/projects/ai-planner')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-card hover:bg-secondary text-foreground text-sm font-semibold cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-primary" /> Generate Blueprint
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {projects.slice(0, 6).map((proj) => (
                <div
                  key={proj.id}
                  onClick={() => router.push(`/projects/${proj.id}`)}
                  className="p-6 rounded-2xl border border-border bg-card space-y-5 flex flex-col justify-between hover:border-primary/40 transition-all cursor-pointer shadow-sm"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-xl shrink-0">
                          {proj.icon || '🚀'}
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-base font-bold text-foreground leading-snug break-words">
                            {proj.name}
                          </h3>
                          <span className="text-xs text-muted-foreground block mt-0.5">
                            Updated {formatRelativeTime(proj.updated_at)}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase rounded-full px-2.5 py-1 border shrink-0 whitespace-nowrap ${getStatusStyles(proj.status)}`}
                      >
                        {proj.status}
                      </span>
                    </div>

                    {proj.description && (
                      <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                        {proj.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 pt-1">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-muted-foreground uppercase tracking-wider text-[11px]">Progress</span>
                        <span className="text-primary font-bold">{proj.progress}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-secondary overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, proj.progress))}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs">
                      <span className="text-muted-foreground font-medium">
                        {proj.priority} priority • {proj.visibility}
                      </span>
                      <span className="text-primary font-bold inline-flex items-center gap-1">
                        Open <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Main 2-Column Workspace Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column */}
          <div className="lg:col-span-6 space-y-6">
            {/* Upcoming Tasks */}
            <div className="p-6 rounded-2xl border border-border bg-card space-y-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-foreground">Upcoming Tasks</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Incomplete tasks across your workspace</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveModal('task')}
                  className="text-xs text-primary font-bold hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Task
                </button>
              </div>

              {isLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-14 rounded-xl bg-secondary animate-pulse" />
                  ))}
                </div>
              ) : tasks.length === 0 ? (
                <div className="py-8 text-center rounded-xl border border-dashed border-border space-y-2">
                  <CheckSquare className="h-7 w-7 text-muted-foreground mx-auto" />
                  <p className="text-sm font-semibold text-foreground">No pending tasks</p>
                  <p className="text-xs text-muted-foreground">Create a task to track work and sprint progress.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {tasks.slice(0, 6).map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-border bg-background/50 hover:border-primary/30 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          disabled={togglingTaskId === t.id}
                          onClick={() => handleToggleTaskComplete(t.id, t.completed)}
                          className="text-muted-foreground hover:text-primary transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                          title="Mark complete"
                        >
                          {t.completed ? (
                            <CheckCircle2 className="h-5 w-5 text-primary" />
                          ) : (
                            <Circle className="h-5 w-5" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-foreground truncate">{t.title}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {t.status}
                            {t.due_date ? ` • Due ${t.due_date.slice(0, 10)}` : ''}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase rounded-md px-2.5 py-1 border shrink-0 ${getPriorityStyles(t.priority)}`}
                      >
                        {t.priority}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Activity */}
            <div className="p-6 rounded-2xl border border-border bg-card space-y-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-foreground">Recent Activity</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Audit trail of your latest actions</p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/activities')}
                  className="text-xs text-primary font-semibold hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  View all <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {isLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-12 rounded-xl bg-secondary animate-pulse" />
                  ))}
                </div>
              ) : activities.length === 0 ? (
                <div className="py-8 text-center rounded-xl border border-dashed border-border space-y-2">
                  <Activity className="h-7 w-7 text-muted-foreground mx-auto" />
                  <p className="text-sm font-semibold text-foreground">No activity logged yet</p>
                  <p className="text-xs text-muted-foreground">
                    Actions like creating projects, tasks, and sprints will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {activities.map((act) => (
                    <div key={act.id} className="flex items-start gap-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary shrink-0 mt-0.5">
                        <Activity className="h-4 w-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-semibold text-foreground truncate">{act.action}</h4>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {formatRelativeTime(act.created_at)}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{act.details}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column */}
          <div className="lg:col-span-6 space-y-6">
            {/* Active Sprint Progress */}
            <div className="p-6 rounded-2xl border border-border bg-card space-y-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-foreground">Active Sprint</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Live story-point and task completion</p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/sprints')}
                  className="text-xs text-primary font-semibold hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  Manage Sprints <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {isLoading ? (
                <div className="h-36 rounded-xl bg-secondary animate-pulse" />
              ) : !sprint ? (
                <div className="py-8 text-center rounded-xl border border-dashed border-border space-y-2.5">
                  <Briefcase className="h-7 w-7 text-muted-foreground mx-auto" />
                  <p className="text-sm font-semibold text-foreground">No active sprint</p>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    Create and start a sprint inside Sprint Management to track velocity and burndown metrics.
                  </p>
                  <button
                    type="button"
                    onClick={() => router.push('/sprints')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary/10 text-primary border border-primary/20 text-xs font-bold hover:bg-primary/20 cursor-pointer"
                  >
                    Go to Sprints
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h4 className="text-lg font-extrabold text-foreground">{sprint.name}</h4>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {sprint.goal || 'No sprint goal set.'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-2xl font-black text-primary">{sprint.progress_percentage}%</span>
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Complete</p>
                    </div>
                  </div>

                  <div className="h-2.5 rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, sprint.progress_percentage))}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl border border-border bg-background/50">
                      <span className="text-[10px] font-bold text-muted-foreground uppercase block">Tasks</span>
                      <span className="text-lg font-black text-foreground">
                        {sprint.completed_tasks}
                        <span className="text-xs font-medium text-muted-foreground">/{sprint.total_tasks}</span>
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl border border-border bg-background/50">
                      <span className="text-[10px] font-bold text-muted-foreground uppercase block">Story Points</span>
                      <span className="text-lg font-black text-foreground">
                        {sprint.completed_story_points}
                        <span className="text-xs font-medium text-muted-foreground">/{sprint.total_story_points}</span>
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl border border-border bg-background/50">
                      <span className="text-[10px] font-bold text-muted-foreground uppercase block">Velocity</span>
                      <span className="text-lg font-black text-foreground">{sprint.velocity}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* AI Insights & Recommendations */}
            <div className="p-6 rounded-2xl border border-border bg-card space-y-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-foreground">AI Recommendations</h3>
                    <p className="text-xs text-muted-foreground">Generated from your real workspace data</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/analytics')}
                  className="text-xs text-primary font-semibold hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  AI Insights <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {aiSuggestions.length === 0 ? (
                <div className="py-8 text-center rounded-xl border border-dashed border-border space-y-2.5">
                  <Sparkles className="h-7 w-7 text-muted-foreground mx-auto" />
                  <p className="text-sm font-semibold text-foreground">No saved recommendations yet</p>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    Run live AI workspace insights on the Analytics page or audit your blueprint in the AI Review Center.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => router.push('/analytics')}
                      className="px-3.5 py-2 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-semibold text-foreground cursor-pointer"
                    >
                      Run Workspace Insights
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push('/projects/review')}
                      className="px-3.5 py-2 rounded-xl bg-primary/10 text-primary border border-primary/20 text-xs font-bold hover:bg-primary/20 cursor-pointer"
                    >
                      Audit Blueprint
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {aiSuggestions.map((s) => (
                    <div
                      key={s.id}
                      className="p-4 rounded-xl border border-border bg-background/50 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <h4 className="text-sm font-bold text-foreground">{s.title}</h4>
                        <p className="text-xs text-muted-foreground leading-relaxed">{s.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => router.push('/projects/review')}
                        className="px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-secondary text-xs font-semibold text-foreground shrink-0 cursor-pointer"
                      >
                        {s.action || 'View'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quick Actions Grid */}
        <div className="space-y-4">
          <h3 className="text-lg font-bold text-foreground">Quick Actions</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { title: 'New Project', desc: 'Create in Postgres', icon: Plus, action: () => setActiveModal('project') },
              { title: 'AI Architect', desc: 'Generate blueprint', icon: Sparkles, action: () => router.push('/projects/ai-planner') },
              { title: 'Code Generator', desc: 'Scaffold modules', icon: Terminal, action: () => router.push('/projects/code-generator') },
              { title: 'Review Center', desc: 'Audit architecture', icon: Shield, action: () => router.push('/projects/review') },
              { title: 'Messages', desc: 'Workspace chat', icon: MessageSquare, action: () => router.push('/messages') },
              { title: 'Documentation', desc: 'Wiki & AI docs', icon: FileText, action: () => router.push('/documentation') },
            ].map((act) => {
              const Icon = act.icon
              return (
                <button
                  key={act.title}
                  type="button"
                  onClick={act.action}
                  className="p-5 rounded-2xl border border-border bg-card flex flex-col items-center text-center gap-2.5 hover:border-primary/40 transition-all cursor-pointer shadow-sm"
                >
                  <div className="p-3 rounded-xl bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-sm font-bold text-foreground block">{act.title}</span>
                    <span className="text-xs text-muted-foreground block">{act.desc}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </MainLayout>
  )
}
