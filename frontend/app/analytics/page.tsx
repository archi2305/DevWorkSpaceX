'use client'

import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MainLayout } from '@/components/layout/main-layout'
import {
  TrendingUp,
  BarChart4,
  Users,
  AlertOctagon,
  Calendar,
  FolderKanban,
  Zap,
  Activity,
  LineChart,
  RefreshCw,
  Loader,
  Award,
  Clock
} from 'lucide-react'
import { analyticsService } from '@/services/analytics'
import { projectService } from '@/services/project'
import { workspaceService } from '@/services/workspace'
import { timeLogService } from '@/services/time-log'
import { insightsService } from '@/services/insights'
import { MarkdownRenderer } from '@/components/ai/MarkdownRenderer'
import { formatApiError } from '@/lib/error'

export default function AnalyticsPage() {
  const [selectedProjectId, setSelectedProjectId] = useState<string>('')
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>('')
  const [startDate, setStartDate] = useState<string>('')
  const [endDate, setEndDate] = useState<string>('')

  // Query analytics dataset
  const { data: analytics, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['analytics', selectedProjectId, selectedWorkspaceId, startDate, endDate],
    queryFn: () => analyticsService.getAnalytics({
      project_id: selectedProjectId || undefined,
      workspace_id: selectedWorkspaceId || undefined,
      start_date: startDate || undefined,
      end_date: endDate || undefined
    })
  })

  // Load project list for dropdown filter
  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectService.getProjects()
  })

  // Load workspace details for scope filter
  const { data: workspaceSettings } = useQuery({
    queryKey: ['workspace-settings'],
    queryFn: () => workspaceService.getSettings()
  })

  // Load productivity report
  const { data: productivityReport } = useQuery({
    queryKey: ['productivity-report'],
    queryFn: () => timeLogService.getProductivityReport()
  })

  // Load workspace insights
  const {
    data: insightsData,
    isLoading: loadingInsights,
    isError: insightsError,
    error: insightsErrObj,
    refetch: refetchInsights,
  } = useQuery({
    queryKey: ['workspace-insights'],
    queryFn: () => insightsService.getWorkspaceInsights(),
    retry: false,
  })

  const getPercentage = (value: number, total: number) => {
    if (total === 0) return 0
    return Math.min(100, Math.round((value / total) * 100))
  }

  // Calculate highest count for scaling charts
  const getMaxCount = (list: { count?: number; completed?: number; remaining?: number }[], key: 'count' | 'completed' | 'remaining') => {
    const maxVal = Math.max(...list.map(item => Number(item[key] || 0)), 10)
    return maxVal
  }

  return (
    <MainLayout>
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Header Title & Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5 text-left">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <BarChart4 className="h-6 w-6 text-primary" /> Workspace Analytics
            </h1>
            <p className="text-xs text-muted-foreground mt-1">Real-time charts, burndown metrics, and workload trackers.</p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => refetch()}
              disabled={isLoading || isRefetching}
              className="p-2.5 rounded-xl border border-border bg-card hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${isRefetching ? 'animate-spin text-primary' : ''}`} />
            </button>

            {/* Filter selectors */}
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={selectedWorkspaceId}
                onChange={(e) => setSelectedWorkspaceId(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs text-foreground outline-none cursor-pointer hover:bg-secondary focus:border-primary"
              >
                <option value="">All Workspaces</option>
                {workspaceSettings && (
                  <option value={workspaceSettings.id}>
                    {workspaceSettings.name || 'My Workspace'}
                  </option>
                )}
              </select>

              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs text-foreground outline-none cursor-pointer hover:bg-secondary focus:border-primary"
              >
                <option value="">All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center bg-card border border-border rounded-xl px-2 py-1 gap-1">
                <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-transparent border-none text-[10px] text-foreground outline-none cursor-pointer w-24"
                />
                <span className="text-muted-foreground text-[10px]">-</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-transparent border-none text-[10px] text-foreground outline-none cursor-pointer w-24"
                />
              </div>
            </div>
          </div>
        </div>

        {/* AI Workspace Insights Widget */}
        <div className="bg-card border border-primary/20 rounded-2xl p-5 text-left relative overflow-hidden shadow-lg">
          <div className="absolute top-0 right-0 p-3 opacity-5 pointer-events-none">
            <Zap className="h-24 w-24 text-primary" />
          </div>
          
          <div className="flex items-center gap-2 mb-3">
            <Zap className="h-4 w-4 text-primary" />
            <h2 className="text-xs font-extrabold text-foreground uppercase tracking-wider">AI Executive Workspace Insights</h2>
            <button
              type="button"
              onClick={() => refetchInsights()}
              disabled={loadingInsights}
              className="ml-auto text-[11px] font-semibold text-primary hover:underline cursor-pointer disabled:opacity-50"
            >
              Refresh Insights
            </button>
          </div>

          {loadingInsights ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader className="h-4 w-4 text-primary animate-spin" />
              <span>Scanning project metrics and compiling risk analysis report...</span>
            </div>
          ) : insightsError ? (
            <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-400">
              {formatApiError(insightsErrObj, 'Unable to load AI workspace insights right now.')}
            </div>
          ) : insightsData?.insights ? (
            <MarkdownRenderer content={insightsData.insights} />
          ) : (
            <p className="text-sm text-muted-foreground py-2">
              No AI insights available yet. Create a project and tasks to generate workspace insights.
            </p>
          )}
        </div>

        {isLoading ? (
          <div className="flex h-80 items-center justify-center">
            <Loader className="h-7 w-7 text-primary animate-spin" />
          </div>
        ) : (
          analytics && (
            <>
              {/* Summary KPIs Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-left">
                
                {/* KPI 1: Active Projects */}
                <div className="p-5 rounded-2xl border border-border bg-card relative overflow-hidden">
                  <FolderKanban className="absolute right-4 top-4 h-9 w-9 text-blue-500/10" />
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Active Projects</p>
                  <p className="text-3xl font-extrabold text-foreground mt-2">{analytics.project_progress.length}</p>
                  <span className="text-[9px] text-primary mt-1.5 block">Aggregated in workspace</span>
                </div>

                {/* KPI 2: Active Tasks */}
                <div className="p-5 rounded-2xl border border-border bg-card relative overflow-hidden">
                  <Activity className="absolute right-4 top-4 h-9 w-9 text-indigo-500/10" />
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Active Tasks</p>
                  <p className="text-3xl font-extrabold text-foreground mt-2">{analytics.active_tasks_count ?? 0}</p>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">Currently in progress</span>
                </div>

                {/* KPI 3: Completed Tasks */}
                <div className="p-5 rounded-2xl border border-border bg-card relative overflow-hidden">
                  <TrendingUp className="absolute right-4 top-4 h-9 w-9 text-primary/10" />
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Completed Tasks</p>
                  <p className="text-3xl font-extrabold text-primary mt-2">{analytics.completed_tasks_count ?? 0}</p>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">Total completed items</span>
                </div>

                {/* KPI 4: Completion Rate */}
                <div className="p-5 rounded-2xl border border-border bg-card relative overflow-hidden">
                  <LineChart className="absolute right-4 top-4 h-9 w-9 text-primary/10" />
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Completion Rate</p>
                  <p className="text-3xl font-extrabold text-foreground mt-2">{(analytics.completion_rate ?? 0)}%</p>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">Completed vs active tasks</span>
                </div>

                {/* KPI 5: Current Velocity */}
                <div className="p-5 rounded-2xl border border-border bg-card relative overflow-hidden">
                  <Zap className="absolute right-4 top-4 h-9 w-9 text-yellow-500/10" />
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Current Velocity</p>
                  <p className="text-3xl font-extrabold text-yellow-500 mt-2">
                    {analytics.velocity.reduce((acc, curr) => acc + curr.completed, 0)} <span className="text-xs font-semibold text-muted-foreground">tasks / wk</span>
                  </p>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">Weekly completion rate</span>
                </div>

                {/* KPI 6: Overdue Alerts */}
                <div className={`p-5 rounded-2xl border relative overflow-hidden ${
                  analytics.overdue_count > 0 ? 'border-destructive/20 bg-destructive/5' : 'border-border bg-card'
                }`}>
                  <AlertOctagon className={`absolute right-4 top-4 h-9 w-9 ${analytics.overdue_count > 0 ? 'text-destructive/20' : 'text-muted-foreground/10'}`} />
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Overdue Alerts</p>
                  <p className={`text-3xl font-extrabold mt-2 ${analytics.overdue_count > 0 ? 'text-destructive' : 'text-foreground'}`}>
                    {analytics.overdue_count}
                  </p>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">Incomplete past deadlines</span>
                </div>

                {/* KPI 7: Productivity Score */}
                <div className="p-5 rounded-2xl border border-border bg-card relative overflow-hidden">
                  <TrendingUp className="absolute right-4 top-4 h-9 w-9 text-emerald-500/10" />
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Productivity Score</p>
                  <p className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-2">{(analytics.productivity_score ?? 100)} / 100</p>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">Weighted efficiency index</span>
                </div>

                {/* KPI 8: Weekly / Monthly Activity */}
                <div className="p-5 rounded-2xl border border-border bg-card relative overflow-hidden">
                  <Users className="absolute right-4 top-4 h-9 w-9 text-purple-500/10" />
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Workspace Activity</p>
                  <p className="text-3xl font-extrabold text-foreground mt-2">
                    {analytics.weekly_activity ?? 0} <span className="text-xs font-semibold text-muted-foreground">/ 7d</span>
                  </p>
                  <span className="text-[9px] text-muted-foreground mt-1.5 block">{analytics.monthly_activity ?? 0} actions / 30d</span>
                </div>
              </div>

              {/* Analytics main charts grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-left">
                
                {/* 1. Completed Tasks Trend Chart */}
                <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
                  <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <Activity className="h-4 w-4 text-primary" /> Completed Tasks Trend
                  </h3>
                  <div className="h-48 flex items-end justify-between pt-6 border-b border-border/70 px-2">
                    {analytics.completed_trend.map((day) => {
                      const maxVal = getMaxCount(analytics.completed_trend, 'count')
                      const heightPercent = getPercentage(day.count, maxVal)
                      return (
                        <div key={day.date} className="flex flex-col items-center group flex-1">
                          {/* Value tooltip */}
                          <span className="text-[8px] text-primary font-extrabold opacity-0 group-hover:opacity-100 transition-opacity mb-1 bg-elevated border border-primary/20 px-1 py-0.2 rounded">
                            {day.count}
                          </span>
                          <div
                            style={{ height: `${Math.max(4, heightPercent)}%` }}
                            className="w-8 bg-primary rounded-t-md hover:brightness-110 shadow-lg shadow-[#5BB98C]/10 transition-all cursor-pointer"
                          />
                          <span className="text-[8px] text-muted-foreground mt-2 block font-medium">
                            {new Date(day.date).toLocaleDateString(undefined, { weekday: 'short' })}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* 2. Burndown Chart */}
                <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
                  <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <LineChart className="h-4 w-4 text-blue-700 dark:text-blue-400" /> Sprint Burn-Down (10 Days)
                  </h3>
                  <div className="h-48 flex items-end justify-between pt-6 border-b border-border/70 px-2">
                    {analytics.burndown.map((point) => {
                      const maxVal = getMaxCount(analytics.burndown, 'remaining')
                      const heightPercent = getPercentage(point.remaining, maxVal)
                      const idealPercent = getPercentage(point.ideal, maxVal)

                      return (
                        <div key={point.day} className="flex flex-col items-center flex-1 relative group h-full justify-end">
                          {/* Remaining Bar */}
                          <div
                            style={{ height: `${Math.max(4, heightPercent)}%` }}
                            className="w-4 bg-blue-500 rounded-t-md opacity-85 hover:opacity-100 transition-all cursor-pointer z-10"
                            title={`Actual Remaining: ${point.remaining}`}
                          />
                          {/* Ideal Bar (ghost overlay) */}
                          <div
                            style={{ height: `${Math.max(2, idealPercent)}%` }}
                            className="w-4 bg-elevated/50 border border-border rounded-t-md absolute bottom-0 z-0"
                            title={`Ideal: ${point.ideal}`}
                          />
                          <span className="text-[8px] text-muted-foreground mt-2 block">
                            {point.day}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* 3. Team Workload chart */}
                <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
                  <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-primary" /> Workload Allocation per Member
                  </h3>
                  <div className="space-y-3.5 max-h-60 overflow-y-auto pr-1">
                    {analytics.workload.map((work) => {
                      const completePercent = getPercentage(work.completed, work.assigned)
                      return (
                        <div key={work.member_name} className="space-y-1 text-left">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-semibold text-foreground">{work.member_name}</span>
                            <span className="text-muted-foreground">
                              {work.completed}/{work.assigned} Tasks Done ({completePercent}%)
                            </span>
                          </div>
                          {/* Progress bar */}
                          <div className="h-2 w-full rounded-full bg-elevated/40 overflow-hidden flex">
                            <div
                              style={{ width: `${completePercent}%` }}
                              className="h-full bg-primary"
                            />
                            <div
                              style={{ width: `${100 - completePercent}%` }}
                              className="h-full bg-yellow-500/80"
                            />
                          </div>
                        </div>
                      )
                    })}
                    {analytics.workload.length === 0 && (
                      <p className="text-xs text-muted-foreground italic text-center py-10">No member workload data available.</p>
                    )}
                  </div>
                </div>

                {/* 4. Leaderboard & Overdue List */}
                <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
                  <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <TrendingUp className="h-4 w-4 text-primary" /> Most Active Members
                  </h3>
                  
                  <div className="space-y-3.5">
                    {analytics.most_active_members.map((member, idx) => (
                      <div key={member.name} className="flex items-center justify-between text-[11px]">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-muted-foreground font-bold">#{idx + 1}</span>
                          <span className="text-foreground font-semibold">{member.name}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          {/* Glow count indicator */}
                          <span className="text-xs font-extrabold text-primary bg-primary/15 border border-primary/20 px-2 py-0.5 rounded-full">
                            {member.actions} Actions
                          </span>
                        </div>
                      </div>
                    ))}
                    {analytics.most_active_members.length === 0 && (
                      <p className="text-xs text-muted-foreground italic text-center py-10">No activity logged.</p>
                    )}
                  </div>
                </div>

              </div>

              {/* Productivity & Time Tracking Reports */}
              {productivityReport && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-left mt-6">
                  <div className="lg:col-span-2 p-5 rounded-2xl border border-border bg-card space-y-4">
                    <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-primary" /> Daily Logged Time (7 Days)
                    </h3>
                    <div className="h-48 flex items-end justify-between pt-6 border-b border-border/70 px-2">
                      {productivityReport.daily_totals.map((day) => {
                        const maxVal = Math.max(...productivityReport.daily_totals.map(d => d.logged_seconds), 3600)
                        const heightPercent = getPercentage(day.logged_seconds, maxVal)
                        const hoursLogged = (day.logged_seconds / 3600).toFixed(1)
                        return (
                          <div key={day.date} className="flex flex-col items-center group flex-1">
                            <span className="text-[8px] text-primary font-extrabold opacity-0 group-hover:opacity-100 transition-opacity mb-1 bg-elevated border border-primary/20 px-1 py-0.2 rounded">
                              {hoursLogged}h
                            </span>
                            <div
                              style={{ height: `${Math.max(4, heightPercent)}%` }}
                              className="w-8 bg-primary rounded-t-md hover:brightness-110 shadow-lg shadow-[#5BB98C]/10 transition-all cursor-pointer"
                            />
                            <span className="text-[8px] text-muted-foreground mt-2 block font-medium">
                              {new Date(day.date).toLocaleDateString(undefined, { weekday: 'short' })}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl border border-border bg-card space-y-4 flex flex-col justify-between">
                    <div className="space-y-4">
                      <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                        <Award className="h-4 w-4 text-yellow-500" /> Productivity Evaluation
                      </h3>
                      <div className="space-y-2">
                        <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wide">Report Rating</p>
                        <p className={`text-2xl font-extrabold uppercase ${
                          productivityReport.productivity_rating === 'Elite' ? 'text-emerald-700 dark:text-emerald-400' :
                          productivityReport.productivity_rating === 'High' ? 'text-blue-700 dark:text-blue-400' :
                          productivityReport.productivity_rating === 'Moderate' ? 'text-yellow-500' : 'text-red-700 dark:text-red-400'
                        }`}>
                          {productivityReport.productivity_rating}
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-border pt-4">
                      <p className="text-[10px] text-muted-foreground">Total tracked hours this week</p>
                      <p className="text-3xl font-extrabold text-foreground mt-1">
                        {productivityReport.total_logged_hours.toFixed(1)} hrs
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Overdue Deadlines Breakdown List */}
              {analytics.overdue_tasks.length > 0 && (
                <div className="border border-destructive/20 bg-destructive/5 p-5 rounded-2xl space-y-3 text-left">
                  <h3 className="text-xs font-bold text-destructive uppercase tracking-wider flex items-center gap-1.5">
                    <AlertOctagon className="h-4.5 w-4.5" /> High Risk Overdue Task Deadlines ({analytics.overdue_count})
                  </h3>

                  <div className="space-y-2.5">
                    {analytics.overdue_tasks.map((task) => (
                      <div key={task.title} className="p-3.5 rounded-xl border border-destructive/20 bg-card flex items-center justify-between">
                        <div>
                          <p className="text-xs font-semibold text-foreground">{task.title}</p>
                          <span className="text-[10px] text-muted-foreground">Scheduled: {task.due_date}</span>
                        </div>
                        <span className="text-[9px] px-2 py-0.5 rounded-full font-bold uppercase bg-destructive/15 text-destructive">
                          {task.days_overdue} Days Overdue
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )
        )}

      </div>
    </MainLayout>
  )
}
