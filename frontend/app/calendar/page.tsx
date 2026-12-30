'use client'

import React, { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { MainLayout } from '@/components/layout/main-layout'
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  Clock,
  AlertCircle,
  CheckCircle2,
  ListTodo,
  Loader,
  FolderOpen
} from 'lucide-react'
import { calendarService, CalendarEventResponse } from '@/services/calendar'
import { taskService } from '@/services/task'
import { projectService } from '@/services/project'
import { sprintService } from '@/services/sprint'

export default function CalendarPage() {
  const queryClient = useQueryClient()

  // Selected date & calendar configuration
  const [currentDate, setCurrentDate] = useState(new Date())
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'agenda' | 'timeline'>('month')
  const [selectedDate, setSelectedDate] = useState<Date>(new Date())

  // Timeline Configurations
  const [timelineType, setTimelineType] = useState<'project' | 'sprint'>('project')
  const [timelineProjectId, setTimelineProjectId] = useState('')

  // Drag and drop task update mutation
  const updateTaskMutation = useMutation({
    mutationFn: ({ id, due_date }: { id: string; due_date: string }) =>
      taskService.updateTask(id, { due_date }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['calendar-events'] })
    }
  })

  // Create Task dialog pre-fill properties
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskProjectId, setTaskProjectId] = useState('')
  const [taskPriority, setTaskPriority] = useState('Medium')
  const [taskStatus, setTaskStatus] = useState('Todo')
  const [taskDueDate, setTaskDueDate] = useState('')

  // Load unified calendar events
  const { data: events = [], isLoading } = useQuery({
    queryKey: ['calendar-events'],
    queryFn: () => calendarService.getCalendarEvents()
  })

  // Load projects list for dropdown selectors
  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectService.getProjects()
  })

  // Load sprints list for Gantt timeline
  const { data: sprints = [] } = useQuery({
    queryKey: ['sprints', timelineProjectId],
    queryFn: () => sprintService.getSprints(timelineProjectId),
    enabled: timelineType === 'sprint' && !!timelineProjectId
  })

  // Create task mutation
  const createTaskMutation = useMutation({
    mutationFn: taskService.createTask,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['calendar-events'] })
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['analytics'] })
      setShowCreateModal(false)
      setTaskTitle('')
      setTaskProjectId('')
    }
  })

  const handleDateClick = (date: Date) => {
    setSelectedDate(date)
    // Pre-fill task due date input box (local timezone date format yyyy-MM-dd)
    const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    setTaskDueDate(offsetDate.toISOString().split('T')[0])
    setShowCreateModal(true)
  }

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault()
    if (!taskTitle.trim()) return

    createTaskMutation.mutate({
      title: taskTitle,
      due_date: taskDueDate || undefined,
      project_id: taskProjectId || undefined,
      priority: taskPriority,
      status: taskStatus,
      completed: taskStatus === 'Done'
    })
  }

  // Monthly Calendar Math helpers
  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  
  const startOfMonth = new Date(year, month, 1)
  const endOfMonth = new Date(year, month + 1, 0)
  
  const firstDayIndex = (startOfMonth.getDay() + 6) % 7 // Monday base index (0 to 6)
  const daysInMonth = endOfMonth.getDate()

  // Generate 35 to 42 cells for calendar grid
  const calendarCells: (Date | null)[] = []
  for (let i = 0; i < firstDayIndex; i++) {
    calendarCells.push(null)
  }
  for (let i = 1; i <= daysInMonth; i++) {
    calendarCells.push(new Date(year, month, i))
  }
  while (calendarCells.length % 7 !== 0) {
    calendarCells.push(null)
  }

  // Week Grid helper mapping
  const getWeekDays = (baseDate: Date) => {
    const currentDay = baseDate.getDay()
    const distanceToMonday = currentDay === 0 ? -6 : 1 - currentDay
    const monday = new Date(baseDate)
    monday.setDate(baseDate.getDate() + distanceToMonday)
    
    return Array.from({ length: 7 }).map((_, idx) => {
      const day = new Date(monday)
      day.setDate(monday.getDate() + idx)
      return day
    })
  }
  const weekDays = getWeekDays(currentDate)

  // Navigation shifts
  const prevPeriod = () => {
    if (viewMode === 'month') {
      setCurrentDate(new Date(year, month - 1, 1))
    } else if (viewMode === 'week') {
      const shifted = new Date(currentDate)
      shifted.setDate(currentDate.getDate() - 7)
      setCurrentDate(shifted)
    } else {
      const shifted = new Date(currentDate)
      shifted.setDate(currentDate.getDate() - 1)
      setCurrentDate(shifted)
    }
  }

  const nextPeriod = () => {
    if (viewMode === 'month') {
      setCurrentDate(new Date(year, month + 1, 1))
    } else if (viewMode === 'week') {
      const shifted = new Date(currentDate)
      shifted.setDate(currentDate.getDate() + 7)
      setCurrentDate(shifted)
    } else {
      const shifted = new Date(currentDate)
      shifted.setDate(currentDate.getDate() + 1)
      setCurrentDate(shifted)
    }
  }

  // Filter events by selected date
  const isSameDay = (d1: Date, d2String: string) => {
    try {
      const d2 = new Date(d2String)
      return d1.getFullYear() === d2.getFullYear() &&
             d1.getMonth() === d2.getMonth() &&
             d1.getDate() === d2.getDate()
    } catch {
      return false
    }
  }

  const getEventsForDate = (date: Date) => {
    return events.filter(e => isSameDay(date, e.due_date))
  }

  // Due today events count
  const dueTodayEvents = events.filter(e => isSameDay(new Date(), e.due_date))

  // Overdue task counts
  const overdueEvents = events.filter(e => {
    const due = new Date(e.due_date)
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return due < today && !e.completed
  })

  // Upcoming within 7 days
  const upcomingEvents = events.filter(e => {
    const due = new Date(e.due_date)
    const today = new Date()
    const limit = new Date()
    limit.setDate(today.getDate() + 7)
    return due >= today && due <= limit
  })

  const getPriorityColor = (priority: string | null) => {
    if (priority === 'High' || priority === 'Urgent') return 'bg-destructive'
    if (priority === 'Medium') return 'bg-yellow-500'
    return 'bg-muted-foreground'
  }

  return (
    <MainLayout>
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-6">
        
        {/* Left main workspace */}
        <div className="flex-1 space-y-6">
          {/* Header Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
            <div className="text-left">
              <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
                <CalendarIcon className="h-6 w-6 text-primary" /> Calendar Planner
              </h1>
              <p className="text-xs text-muted-foreground mt-1">Track deadlines and schedule project deliverables.</p>
            </div>

            <div className="flex items-center gap-3">
              {/* Shift buttons */}
              <div className="flex items-center bg-card rounded-xl border border-border p-1">
                <button
                  onClick={prevPeriod}
                  className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-xs font-bold text-foreground px-3.5 min-w-[120px] text-center">
                  {viewMode === 'month'
                    ? currentDate.toLocaleString('default', { month: 'long', year: 'numeric' })
                    : viewMode === 'week'
                    ? `Week of ${weekDays[0].toLocaleDateString('default', { month: 'short', day: 'numeric' })}`
                    : currentDate.toLocaleDateString('default', { dateStyle: 'medium' })}
                </span>
                <button
                  onClick={nextPeriod}
                  className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* View Modes togglers */}
              <div className="flex rounded-xl bg-card p-1 border border-border">
                {(['month', 'week', 'agenda', 'timeline'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setViewMode(mode)}
                    className={`px-3 py-1.5 text-[10px] font-bold rounded-lg uppercase tracking-wider transition-all cursor-pointer ${
                      viewMode === mode ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="flex h-60 items-center justify-center">
              <Loader className="h-7 w-7 text-primary animate-spin" />
            </div>
          ) : (
            <>
              {/* View Grid rendering */}
              {viewMode === 'month' && (
                <div className="border border-border rounded-2xl overflow-hidden bg-card/40 backdrop-blur-sm shadow-xl">
                  {/* Weekday Labels */}
                  <div className="grid grid-cols-7 border-b border-border bg-card py-2 text-center text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                      <div key={day}>{day}</div>
                    ))}
                  </div>

                  {/* Days cells */}
                  <div className="grid grid-cols-7 auto-rows-[90px] bg-background/40">
                    {calendarCells.map((cell, idx) => {
                      const dayEvents = cell ? getEventsForDate(cell) : []
                      const isToday = cell && isSameDay(new Date(), cell.toISOString())
                      
                      return (
                        <div
                          key={idx}
                          onClick={() => cell && handleDateClick(cell)}
                          onDragOver={(e) => {
                            if (cell) e.preventDefault()
                          }}
                          onDrop={(e) => {
                            if (cell) {
                              e.preventDefault()
                              e.stopPropagation()
                              const taskId = e.dataTransfer.getData('text/plain')
                              if (taskId) {
                                const offsetDate = new Date(cell.getTime() - cell.getTimezoneOffset() * 60000)
                                const dateStr = offsetDate.toISOString().split('T')[0]
                                updateTaskMutation.mutate({ id: taskId, due_date: dateStr })
                              }
                            }
                          }}
                          className={`p-1.5 border-r border-b border-border text-left hover:bg-elevated/40 transition-colors flex flex-col justify-between cursor-pointer ${
                            isToday ? 'bg-primary/5' : ''
                          }`}
                        >
                          {cell ? (
                            <>
                              <div className="flex items-center justify-between">
                                <span
                                  className={`text-[10px] font-bold ${
                                    isToday
                                      ? 'bg-primary text-primary-foreground h-5 w-5 rounded-full flex items-center justify-center'
                                      : 'text-muted-foreground'
                                  }`}
                                >
                                  {cell.getDate()}
                                </span>
                                {dayEvents.length > 0 && (
                                  <span className="text-[8px] text-primary bg-primary/15 border border-primary/20 px-1 py-0.5 rounded-full font-bold">
                                    {dayEvents.length} Item{dayEvents.length > 1 ? 's' : ''}
                                  </span>
                                )}
                              </div>

                              <div className="flex-1 mt-1 space-y-0.5 overflow-y-auto max-h-[60px] scrollbar-none">
                                {dayEvents.slice(0, 3).map((event) => (
                                  <div
                                    key={event.id}
                                    draggable={event.type === 'task'}
                                    onDragStart={(e) => {
                                      if (event.type === 'task') {
                                        e.dataTransfer.setData('text/plain', event.id)
                                        e.dataTransfer.effectAllowed = 'move'
                                      }
                                    }}
                                    className={`px-1.5 py-0.5 rounded text-[8px] truncate font-medium border cursor-grab active:cursor-grabbing ${
                                      event.completed
                                        ? 'bg-primary/5 border-primary/20 text-primary/70 line-through'
                                        : event.type === 'project'
                                        ? 'bg-blue-500/10 border-blue-500/20 text-blue-700 dark:text-blue-400'
                                        : 'bg-elevated border-border/70 text-foreground'
                                    }`}
                                  >
                                    {event.type === 'project' ? '🚀 ' : ''}
                                    {event.title}
                                  </div>
                                ))}
                                {dayEvents.length > 3 && (
                                  <div className="text-[7px] text-muted-foreground italic text-center">
                                    +{dayEvents.length - 3} more
                                  </div>
                                )}
                              </div>
                            </>
                          ) : (
                            <div />
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Weekly View Grid */}
              {viewMode === 'week' && (
                <div className="grid grid-cols-7 gap-3">
                  {weekDays.map((day) => {
                    const dayEvents = getEventsForDate(day)
                    const isToday = isSameDay(new Date(), day.toISOString())

                    return (
                      <div
                        key={day.toISOString()}
                        onDragOver={(e) => {
                          e.preventDefault()
                        }}
                        onDrop={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          const taskId = e.dataTransfer.getData('text/plain')
                          if (taskId) {
                            const offsetDate = new Date(day.getTime() - day.getTimezoneOffset() * 60000)
                            const dateStr = offsetDate.toISOString().split('T')[0]
                            updateTaskMutation.mutate({ id: taskId, due_date: dateStr })
                          }
                        }}
                        className={`flex flex-col border rounded-2xl bg-card/40 min-h-[400px] overflow-hidden ${
                          isToday ? 'border-primary/30 bg-primary/5' : 'border-border'
                        }`}
                      >
                        {/* Day Card Header */}
                        <div
                          onClick={() => handleDateClick(day)}
                          className="p-3 border-b border-border bg-card text-center cursor-pointer hover:bg-elevated transition-colors"
                        >
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                            {day.toLocaleDateString('default', { weekday: 'short' })}
                          </p>
                          <p className={`text-base font-bold mt-1 ${isToday ? 'text-primary' : 'text-foreground'}`}>
                            {day.getDate()}
                          </p>
                        </div>

                        {/* List events */}
                        <div className="flex-1 p-2 space-y-2 overflow-y-auto">
                          {dayEvents.map((event) => (
                            <div
                              key={event.id}
                              draggable={event.type === 'task'}
                              onDragStart={(e) => {
                                if (event.type === 'task') {
                                  e.dataTransfer.setData('text/plain', event.id)
                                  e.dataTransfer.effectAllowed = 'move'
                                }
                              }}
                              className={`p-2.5 rounded-xl border flex flex-col justify-between text-left space-y-1.5 cursor-grab active:cursor-grabbing ${
                                event.completed
                                  ? 'bg-primary/5 border-primary/20 text-primary/70 line-through'
                                  : event.type === 'project'
                                  ? 'bg-blue-500/10 border-blue-500/20 text-blue-700 dark:text-blue-400'
                                  : 'bg-elevated border-border/70 text-foreground'
                              }`}
                            >
                              <p className="text-[10px] font-semibold leading-relaxed">
                                {event.type === 'project' && <span className="text-[8px] bg-blue-500/20 border border-blue-500/30 text-blue-700 dark:text-blue-400 rounded px-1 py-0.2 mr-1">Project</span>}
                                {event.title}
                              </p>
                              {event.priority && (
                                <div className="flex items-center gap-1">
                                  <span className={`h-1.5 w-1.5 rounded-full ${getPriorityColor(event.priority)}`} />
                                  <span className="text-[8px] text-muted-foreground font-bold uppercase">{event.priority}</span>
                                </div>
                              )}
                            </div>
                          ))}
                          {dayEvents.length === 0 && (
                            <div className="h-full flex items-center justify-center py-20">
                              <span className="text-[9px] text-muted-foreground italic">No items due</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Agenda agenda list */}
              {viewMode === 'agenda' && (
                <div className="border border-border rounded-2xl bg-card p-5 space-y-4 text-left">
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                    <ListTodo className="h-4.5 w-4.5 text-primary" /> Agenda for {selectedDate.toLocaleDateString(undefined, { dateStyle: 'long' })}
                  </h3>
                  
                  <div className="space-y-2.5">
                    {getEventsForDate(selectedDate).map((event) => (
                      <div
                        key={event.id}
                        className={`p-3.5 rounded-xl border flex items-center justify-between ${
                          event.completed
                            ? 'bg-primary/5 border-primary/20 text-primary/70 line-through'
                            : 'bg-elevated border-border/70 text-foreground'
                        }`}
                      >
                        <div className="space-y-1">
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase border ${
                            event.type === 'project' ? 'bg-blue-500/10 border-blue-500/20 text-blue-700 dark:text-blue-400' : 'bg-card border-border/70 text-muted-foreground'
                          }`}>
                            {event.type}
                          </span>
                          <p className="text-xs font-semibold mt-1.5">{event.title}</p>
                          {event.project_name && (
                            <span className="text-[10px] text-muted-foreground">Project: {event.project_name}</span>
                          )}
                        </div>
                        {event.priority && (
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${
                            event.priority === 'High' ? 'bg-destructive/15 text-destructive' : 'bg-muted-foreground/10 text-muted-foreground'
                          }`}>
                            {event.priority}
                          </span>
                        )}
                      </div>
                    ))}
                    {getEventsForDate(selectedDate).length === 0 && (
                      <div className="text-center py-10">
                        <p className="text-xs text-muted-foreground italic">No deliverables or tasks scheduled for this day.</p>
                        <button
                          onClick={() => handleDateClick(selectedDate)}
                          className="mt-3 inline-flex items-center gap-1 py-1.5 px-3 rounded-lg bg-primary/15 border border-primary/20 text-[10px] text-primary font-bold"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add Task
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Timeline (Gantt-chart view) */}
              {viewMode === 'timeline' && (
                <div className="border border-border rounded-2xl bg-card p-5 space-y-6 text-left shadow-xl">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                      <FolderOpen className="h-4.5 w-4.5 text-primary" /> Gantt Timeline Tracker
                    </h3>
                    <div className="flex items-center gap-3">
                      <select
                        value={timelineType}
                        onChange={(e) => setTimelineType(e.target.value as 'project' | 'sprint')}
                        className="px-3 py-1.5 border border-border bg-elevated text-xs text-foreground rounded-lg outline-none cursor-pointer focus:border-primary"
                      >
                        <option value="project">Project Timeline</option>
                        <option value="sprint">Sprint Timeline</option>
                      </select>

                      {timelineType === 'sprint' && (
                        <select
                          value={timelineProjectId}
                          onChange={(e) => setTimelineProjectId(e.target.value)}
                          className="px-3 py-1.5 border border-border bg-elevated text-xs text-foreground rounded-lg outline-none cursor-pointer focus:border-primary"
                        >
                          <option value="">Choose Project...</option>
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  {/* Timelines Bars Grid */}
                  <div className="space-y-6">
                    {/* Project timeline type */}
                    {timelineType === 'project' && (
                      <div className="space-y-4">
                        {projects.map((proj) => {
                          const start = new Date(proj.created_at || Date.now())
                          const end = proj.due_date ? new Date(proj.due_date) : new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000)
                          const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)))

                          return (
                            <div key={proj.id} className="space-y-2">
                              <div className="flex justify-between text-xs font-semibold text-foreground">
                                <span>{proj.name}</span>
                                <span className="text-[10px] text-muted-foreground">{days} Days duration</span>
                              </div>
                              <div className="h-6 w-full rounded-xl bg-elevated/40 overflow-hidden flex relative border border-border">
                                <div
                                  style={{
                                    marginLeft: '10%',
                                    width: `${Math.min(80, Math.max(15, days * 2))}%`
                                  }}
                                  className="h-full bg-blue-500/25 border-l-4 border-blue-500 rounded-r-lg flex items-center px-3 shadow-md"
                                >
                                  <span className="text-[10px] font-bold text-blue-700 dark:text-blue-400 truncate">
                                    Start: {start.toLocaleDateString()} - End: {proj.due_date ? new Date(proj.due_date).toLocaleDateString() : 'Continuous'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )
                        })}
                        {projects.length === 0 && (
                          <p className="text-xs text-muted-foreground italic text-center py-6">No workspace projects found.</p>
                        )}
                      </div>
                    )}

                    {/* Sprint timeline type */}
                    {timelineType === 'sprint' && (
                      <div className="space-y-4">
                        {!timelineProjectId ? (
                          <p className="text-xs text-muted-foreground italic text-center py-10">Select a project to review its sprint deliverables timelines.</p>
                        ) : (
                          <>
                            {sprints.map((sp) => {
                              const start = new Date(sp.start_date || Date.now())
                              const end = new Date(sp.end_date || Date.now())
                              const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)))

                              return (
                                <div key={sp.id} className="space-y-2">
                                  <div className="flex justify-between text-xs font-semibold text-foreground">
                                    <span className="flex items-center gap-1.5">
                                      <span className={`h-1.5 w-1.5 rounded-full ${sp.status === 'Active' ? 'bg-primary' : 'bg-muted-foreground'}`} />
                                      {sp.name}
                                    </span>
                                    <span className="text-[10px] text-muted-foreground">{days} Days ({sp.status})</span>
                                  </div>
                                  <div className="h-6 w-full rounded-xl bg-elevated/40 overflow-hidden flex relative border border-border">
                                    <div
                                      style={{
                                        marginLeft: '15%',
                                        width: `${Math.min(70, Math.max(20, days * 3.5))}%`
                                      }}
                                      className={`h-full border-l-4 rounded-r-lg flex items-center px-3 shadow-md ${
                                        sp.status === 'Active'
                                          ? 'bg-primary/20 border-primary'
                                          : 'bg-muted-foreground/20 border-muted-foreground'
                                      }`}
                                    >
                                      <span className={`text-[10px] font-bold truncate ${sp.status === 'Active' ? 'text-primary' : 'text-muted-foreground'}`}>
                                        Start: {start.toLocaleDateString()} - End: {end.toLocaleDateString()}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              )
                            })}
                            {sprints.length === 0 && (
                              <p className="text-xs text-muted-foreground italic text-center py-6">No sprints scheduled under this project.</p>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

        </div>

        {/* Right side: Widgets and filters */}
        <div className="w-full lg:w-72 space-y-6 text-left flex-shrink-0">
          
          {/* Overdue alerts */}
          {overdueEvents.length > 0 && (
            <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-4 space-y-3">
              <div className="flex items-center gap-1.5 text-destructive">
                <AlertCircle className="h-4 w-4" />
                <span className="text-xs font-bold uppercase tracking-wider">Overdue Deadlines ({overdueEvents.length})</span>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {overdueEvents.slice(0, 5).map((e) => (
                  <div key={e.id} className="p-2.5 bg-card border border-border rounded-xl text-left">
                    <p className="text-[10px] font-semibold text-foreground truncate">{e.title}</p>
                    <span className="text-[8px] text-destructive block mt-0.5">
                      Due {new Date(e.due_date).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Due Today */}
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-primary" /> Due Today ({dueTodayEvents.length})
            </h3>
            <div className="space-y-2">
              {dueTodayEvents.slice(0, 3).map((e) => (
                <div key={e.id} className="p-2.5 bg-elevated rounded-xl flex items-center justify-between">
                  <p className="text-[10px] font-semibold text-foreground truncate max-w-[150px]">{e.title}</p>
                  <span className={`h-1.5 w-1.5 rounded-full ${e.completed ? 'bg-primary' : 'bg-destructive'}`} />
                </div>
              ))}
              {dueTodayEvents.length === 0 && (
                <p className="text-[10px] text-muted-foreground italic">No items due today.</p>
              )}
            </div>
          </div>

          {/* Upcoming week summary */}
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" /> Next 7 Days ({upcomingEvents.length})
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {upcomingEvents.map((e) => (
                <div key={e.id} className="p-2.5 bg-elevated rounded-xl text-left">
                  <p className="text-[10px] font-semibold text-foreground truncate">{e.title}</p>
                  <p className="text-[8px] text-muted-foreground mt-0.5">
                    Due {new Date(e.due_date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                  </p>
                </div>
              ))}
              {upcomingEvents.length === 0 && (
                <p className="text-[10px] text-muted-foreground italic">No upcoming deadlines.</p>
              )}
            </div>
          </div>

        </div>

      </div>

      {/* Create Task Modal Overlay */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-input backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-border bg-elevated/40">
              <h3 className="text-sm font-bold text-foreground">Create Task for {new Date(taskDueDate + 'T12:00:00').toLocaleDateString()}</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg hover:bg-elevated/70 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="p-5 space-y-4 text-left">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Task Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Design Landing Page"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-elevated text-xs text-foreground placeholder-muted-foreground outline-none focus:border-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Associate Project (Optional)</label>
                <select
                  value={taskProjectId}
                  onChange={(e) => setTaskProjectId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-elevated text-xs text-foreground outline-none cursor-pointer focus:border-primary"
                >
                  <option value="">No Project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Priority</label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-elevated text-xs text-foreground outline-none cursor-pointer focus:border-primary"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Status</label>
                  <select
                    value={taskStatus}
                    onChange={(e) => setTaskStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-elevated text-xs text-foreground outline-none cursor-pointer focus:border-primary"
                  >
                    <option value="Todo">Todo</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Review">Review</option>
                    <option value="Done">Done</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={createTaskMutation.isPending}
                className="w-full py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-xs font-bold text-primary-foreground shadow-md transition-colors cursor-pointer disabled:opacity-50"
              >
                {createTaskMutation.isPending ? 'Saving...' : 'Create Task'}
              </button>
            </form>
          </div>
        </div>
      )}

    </MainLayout>
  )
}

function X({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
    </svg>
  )
}
