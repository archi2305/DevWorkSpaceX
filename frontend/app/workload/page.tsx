'use client'

import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { MainLayout } from '@/components/layout/main-layout'
import { workloadService, MemberWorkload, CalendarEvent } from '@/services/workload'
import { teamService } from '@/services/team'
import {
  Calendar as CalendarIcon,
  User,
  Users,
  AlertTriangle,
  Clock,
  Settings,
  Plus,
  Loader,
  TrendingUp,
  LayoutGrid,
  CheckCircle,
  Sparkles,
  Edit2
} from 'lucide-react'

export default function WorkloadPage() {
  const queryClient = useQueryClient()
  const workspaceId = "d72ac7f3-8d53-486b-bb65-71a694ce8237" // Current Workspace context

  // Capacity Edit States
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null)
  const [newCapacity, setNewCapacity] = useState<number>(40)

  // Load Workload Statistics
  const { data: workloads = [], isLoading: loadingWorkload, refetch: refetchWorkload } = useQuery({
    queryKey: ['workspace-workload', workspaceId],
    queryFn: () => workloadService.getWorkspaceWorkload(workspaceId),
    enabled: !!workspaceId
  })

  // Load Workload Calendar load events
  const { data: calendarEvents = [], isLoading: loadingCalendar } = useQuery({
    queryKey: ['workload-calendar', workspaceId],
    queryFn: () => workloadService.getWorkloadCalendar(workspaceId),
    enabled: !!workspaceId
  })

  // Update capacity mutation
  const updateCapacityMutation = useMutation({
    mutationFn: (data: { memberId: string; hours: number }) =>
      workloadService.updateMemberCapacity(data.memberId, data.hours),
    onSuccess: () => {
      setEditingMemberId(null)
      queryClient.invalidateQueries({ queryKey: ['workspace-workload', workspaceId] })
    }
  })

  const handleCapacitySubmit = (e: React.FormEvent, memberId: string) => {
    e.preventDefault()
    if (newCapacity <= 0) return
    updateCapacityMutation.mutate({ memberId, hours: newCapacity })
  }

  // Calculate metrics
  const totalAssigned = workloads.reduce((sum, w) => sum + w.assigned_hours, 0)
  const totalCapacity = workloads.reduce((sum, w) => sum + w.weekly_capacity_hours, 0)
  const overloadedMembers = workloads.filter(w => w.is_overloaded)
  const percentUtilization = totalCapacity > 0 ? Math.round((totalAssigned / totalCapacity) * 100) : 0

  return (
    <MainLayout>
      <div className="max-w-7xl mx-auto space-y-6 text-left">
        
        {/* Header Block */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <Users className="h-6 w-6 text-primary" /> Workload Planning
            </h1>
            <p className="text-xs text-muted-foreground mt-1">Audit capacity thresholds, balance task loads, and detect overloaded engineers.</p>
          </div>
        </div>

        {/* Stats Grid Overview */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-card border border-border rounded-2xl p-4.5 space-y-2">
            <span className="text-[10px] text-muted-foreground font-extrabold uppercase tracking-wider block">Total Allocated Hours</span>
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-primary" />
              <span className="text-2xl font-bold text-foreground">{totalAssigned} hrs</span>
            </div>
            <span className="text-[9px] text-muted-foreground block">Across all active project milestones & tasks</span>
          </div>

          <div className="bg-card border border-border rounded-2xl p-4.5 space-y-2">
            <span className="text-[10px] text-muted-foreground font-extrabold uppercase tracking-wider block">Workspace Capacity</span>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-primary" />
              <span className="text-2xl font-bold text-foreground">{totalCapacity} hrs</span>
            </div>
            <span className="text-[9px] text-muted-foreground block">Combined capacity of all developers</span>
          </div>

          <div className="bg-card border border-border rounded-2xl p-4.5 space-y-2">
            <span className="text-[10px] text-muted-foreground font-extrabold uppercase tracking-wider block">Utilization Percentage</span>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <span className={`text-2xl font-bold ${percentUtilization > 100 ? 'text-destructive' : 'text-foreground'}`}>{percentUtilization}%</span>
            </div>
            <span className="text-[9px] text-muted-foreground block">Optimal limit target: 70% - 90%</span>
          </div>

          <div className="bg-card border border-border rounded-2xl p-4.5 space-y-2">
            <span className="text-[10px] text-muted-foreground font-extrabold uppercase tracking-wider block">Overloaded Members</span>
            <div className="flex items-center gap-2">
              <AlertTriangle className={`h-5 w-5 ${overloadedMembers.length > 0 ? 'text-destructive' : 'text-muted-foreground/40'}`} />
              <span className="text-2xl font-bold text-foreground">{overloadedMembers.length} members</span>
            </div>
            <span className="text-[9px] text-muted-foreground block">Requires workload redistribution</span>
          </div>
        </div>

        {/* Content Section Split */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* Workload list & capacity dials */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-extrabold text-foreground uppercase tracking-wider flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" /> Developers Load allocation
              </h2>

              {loadingWorkload ? (
                <div className="flex justify-center py-6"><Loader className="h-6 w-6 text-primary animate-spin" /></div>
              ) : (
                <div className="space-y-4">
                  {workloads.map((wl) => {
                    const pct = wl.weekly_capacity_hours > 0 ? Math.round((wl.assigned_hours / wl.weekly_capacity_hours) * 100) : 0
                    
                    return (
                      <div key={wl.member_id} className="p-4 bg-elevated/80 border border-border rounded-xl hover:border-primary/40 transition-all flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <span className="h-8 w-8 bg-card border border-border text-primary rounded-full flex items-center justify-center font-bold text-xs uppercase">
                              {wl.full_name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                            </span>
                            <div className="text-left">
                              <h4 className="text-xs font-bold text-foreground">{wl.full_name}</h4>
                              <p className="text-[9px] text-muted-foreground">{wl.role}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {editingMemberId === wl.member_id ? (
                              <form onSubmit={(e) => handleCapacitySubmit(e, wl.member_id)} className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  value={newCapacity}
                                  onChange={(e) => setNewCapacity(Number(e.target.value))}
                                  className="w-16 px-2 py-1 bg-card border border-border rounded text-xs text-foreground outline-none"
                                />
                                <button type="submit" className="text-[10px] font-bold text-primary hover:underline">Save</button>
                                <button type="button" onClick={() => setEditingMemberId(null)} className="text-[10px] font-bold text-destructive hover:underline">Cancel</button>
                              </form>
                            ) : (
                              <button
                                onClick={() => {
                                  setEditingMemberId(wl.member_id)
                                  setNewCapacity(wl.weekly_capacity_hours)
                                }}
                                className="text-muted-foreground hover:text-primary p-1 rounded hover:bg-elevated/70"
                                title="Edit capacity"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Capacity Load Bar */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] text-muted-foreground font-semibold">
                            <span>Weekly Load Ratio ({wl.assigned_hours}/{wl.weekly_capacity_hours} hrs)</span>
                            <span className={wl.is_overloaded ? 'text-destructive' : 'text-primary'}>{pct}%</span>
                          </div>
                          <div className="w-full bg-card border border-border h-2 rounded-full overflow-hidden">
                            <div className={`h-2 rounded-full transition-all duration-300 ${
                              wl.is_overloaded ? 'bg-destructive' : 'bg-primary'
                            }`} style={{ width: `${Math.min(pct, 100)}%` }} />
                          </div>
                          <div className="flex justify-between text-[9px] text-muted-foreground">
                            <span>Capacity: {wl.weekly_capacity_hours} hrs/week</span>
                            <span>{wl.is_overloaded ? 'Overloaded' : `${wl.remaining_hours} hrs available`}</span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Availability Calendar grid mapping */}
            <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-extrabold text-foreground uppercase tracking-wider flex items-center gap-2">
                <CalendarIcon className="h-4 w-4 text-primary" /> Availability Calendar (Task Load distribution)
              </h2>

              <div className="bg-background/40 border border-border rounded-xl p-4.5 grid grid-cols-7 gap-2 text-center">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
                  <span key={day} className="text-[10px] font-extrabold text-muted-foreground uppercase">{day}</span>
                ))}

                {/* Draw 28 dummy day cells mapping estimated daily loads */}
                {Array.from({ length: 28 }).map((_, i) => {
                  const dayOffset = i + 1
                  // Sample allocations: highlight days with heavy estimated task load
                  const dayLoad = calendarEvents.filter(e => e.due_date && new Date(e.due_date).getDate() % 28 === dayOffset)
                  const dayHours = dayLoad.reduce((sum, e) => sum + (e.estimated_time || 0), 0)

                  return (
                    <div key={i} className="min-h-[50px] p-1 border border-border bg-card/80 rounded-lg flex flex-col justify-between items-start text-[10px]">
                      <span className="text-muted-foreground font-semibold">{dayOffset}</span>
                      {dayHours > 0 && (
                        <span className={`w-full text-center py-0.5 rounded text-[8px] font-bold ${
                          dayHours > 16 ? 'bg-destructive/15 text-destructive' : 'bg-primary/15 text-primary'
                        }`} title={`${dayLoad.length} tasks due`}>
                          {dayHours} hrs
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

          </div>

          {/* Right column: Overloaded Members list */}
          <div className="bg-card border border-border rounded-2xl p-5 space-y-4 h-fit">
            <div>
              <h2 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-destructive" /> Overloaded warnings
              </h2>
              <p className="text-[10px] text-muted-foreground mt-1">Detect developers who exceed their weekly capacity.</p>
            </div>

            <div className="space-y-3">
              {overloadedMembers.map((wl) => (
                <div key={wl.member_id} className="p-3 bg-destructive/5 border border-destructive/20 rounded-xl flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-destructive" />
                    <span className="text-xs font-bold text-foreground">{wl.full_name}</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Allocated workload: <strong className="text-destructive">{wl.assigned_hours} hrs</strong> (Capacity is {wl.weekly_capacity_hours} hrs)
                  </p>
                  <p className="text-[9px] text-muted-foreground">Exceeds capacity limit by {wl.assigned_hours - wl.weekly_capacity_hours} hours. Please redistribute blocker items.</p>
                </div>
              ))}
              {overloadedMembers.length === 0 && (
                <div className="p-4 border border-dashed border-border rounded-xl text-center space-y-1">
                  <CheckCircle className="h-6 w-6 text-primary mx-auto" />
                  <p className="text-xs font-bold text-foreground">Workload Balanced</p>
                  <p className="text-[9px] text-muted-foreground">No overloaded members detected in this workspace cycle.</p>
                </div>
              )}
            </div>
          </div>

        </div>

      </div>
    </MainLayout>
  )
}
