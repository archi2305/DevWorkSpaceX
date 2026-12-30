'use client'

import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { useQueryClient, useQuery } from '@tanstack/react-query'
import { projectService } from '@/services/project'
import { taskService } from '@/services/task'
import { teamService } from '@/services/team'
import { useDashboardData } from '@/hooks/useDashboardData'
import { useProjectStore } from '@/store/useProjectStore'
import { formatApiError } from '@/lib/error'

const colors = ['blue', 'green', 'yellow', 'purple', 'red', 'indigo', 'pink', 'orange', 'teal']
const icons = ['🚀', '🎨', '💻', '🔒', '📊', '⚡', '🤖', '🌍', '🛠️']

const colorClasses: Record<string, string> = {
  blue: 'bg-blue-500',
  green: 'bg-emerald-500',
  yellow: 'bg-yellow-500',
  purple: 'bg-primary/15',
  red: 'bg-red-500',
  indigo: 'bg-indigo-500',
  pink: 'bg-pink-500',
  orange: 'bg-orange-500',
  teal: 'bg-teal-500',
}

export function GlobalModals() {
  const queryClient = useQueryClient()
  const { data: dashboardData } = useDashboardData()
  const projects = dashboardData?.recentProjects || []

  const { activeModal, setActiveModal } = useProjectStore()
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  // Project creation fields
  const [pName, setPName] = useState('')
  const [pDesc, setPDesc] = useState('')
  const [pColor, setPColor] = useState('green')
  const [pIcon, setPIcon] = useState('🚀')
  const [pVisibility, setPVisibility] = useState('Workspace')
  const [pPriority, setPPriority] = useState('Medium')
  const [pCoverImage, setPCoverImage] = useState('')
  const [pError, setPError] = useState<string | null>(null)
  const [pLoading, setPLoading] = useState(false)

  const { data: members = [] } = useQuery({
    queryKey: ['workspace-members'],
    queryFn: teamService.getWorkspaceMembers,
    enabled: activeModal === 'task',
  })

  // Task creation fields
  const [tTitle, setTTitle] = useState('')
  const [tDesc, setTDesc] = useState('')
  const [tStatus, setTStatus] = useState('Todo')
  const [tPriority, setTPriority] = useState('Medium')
  const [tDueDate, setTDueDate] = useState('')
  const [tAssigneeId, setTAssigneeId] = useState('')
  const [tProjectId, setTProjectId] = useState('')
  const [tError, setTError] = useState<string | null>(null)
  const [tLoading, setTLoading] = useState(false)

  const showToast = (msg: string) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(null), 3000)
  }

  const handleProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pName.trim()) return

    setPError(null)
    setPLoading(true)

    try {
      await projectService.createProject({
        name: pName.trim(),
        description: pDesc.trim() || undefined,
        color: pColor,
        icon: pIcon,
        status: 'In Progress',
        visibility: pVisibility,
        priority: pPriority,
        cover_image: pCoverImage.trim() || undefined,
      })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      queryClient.invalidateQueries({ queryKey: ['analytics'] })
      setActiveModal(null)
      showToast('Project created successfully!')
      setPName('')
      setPDesc('')
      setPColor('green')
      setPIcon('🚀')
      setPVisibility('Workspace')
      setPPriority('Medium')
      setPCoverImage('')
    } catch (err: any) {
      setPError(formatApiError(err, 'Failed to create project.'))
    } finally {
      setPLoading(false)
    }
  }

  const handleTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!tTitle.trim()) return

    setTError(null)
    setTLoading(true)

    try {
      await taskService.createTask({
        title: tTitle.trim(),
        description: tDesc.trim() || undefined,
        status: tStatus,
        priority: tPriority,
        due_date: tDueDate || undefined,
        assignee_id: tAssigneeId || undefined,
        project_id: tProjectId || undefined,
        completed: tStatus === 'Done',
      })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      queryClient.invalidateQueries({ queryKey: ['analytics'] })
      setActiveModal(null)
      showToast('Task created successfully!')
      setTTitle('')
      setTDesc('')
      setTStatus('Todo')
      setTPriority('Medium')
      setTDueDate('')
      setTProjectId('')
      setTAssigneeId('')
    } catch (err: any) {
      setTError(formatApiError(err, 'Failed to create task.'))
    } finally {
      setTLoading(false)
    }
  }

  return (
    <>
      <AnimatePresence>
        {activeModal === 'project' && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto"
            >
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-all cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <h3 className="text-lg font-bold text-foreground mb-1 text-left">Create New Project</h3>
              <p className="text-xs text-muted-foreground mb-5 text-left">
                Organize tasks, sprints, and architecture inside a new project.
              </p>

              <form onSubmit={handleProjectSubmit} className="space-y-4">
                {pError && (
                  <div className="p-3 text-xs font-medium rounded-xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-red-400 text-left">
                    {pError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="global-pname" className="text-xs font-semibold text-foreground block text-left">
                    Project Name
                  </label>
                  <input
                    id="global-pname"
                    type="text"
                    required
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="e.g. Realtime Collaboration Platform"
                    disabled={pLoading}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="global-pdesc" className="text-xs font-semibold text-foreground block text-left">
                    Description (Optional)
                  </label>
                  <textarea
                    id="global-pdesc"
                    value={pDesc}
                    onChange={(e) => setPDesc(e.target.value)}
                    placeholder="Brief scope and objectives for this project..."
                    disabled={pLoading}
                    rows={3}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50 resize-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground block text-left">Icon</label>
                  <div className="flex flex-wrap gap-2">
                    {icons.map((ico) => (
                      <button
                        key={ico}
                        type="button"
                        onClick={() => setPIcon(ico)}
                        className={`text-lg p-2 rounded-xl border transition-all cursor-pointer ${
                          pIcon === ico ? 'border-primary bg-primary/15' : 'border-border bg-background hover:bg-secondary'
                        }`}
                      >
                        {ico}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground block text-left">Color Accent</label>
                  <div className="flex flex-wrap gap-2.5">
                    {colors.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setPColor(col)}
                        className={`h-6 w-6 rounded-full border-2 transition-all cursor-pointer ${colorClasses[col]} ${
                          pColor === col ? 'border-foreground scale-110' : 'border-transparent opacity-60 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-left">
                  <div className="space-y-1.5">
                    <label htmlFor="global-pvis" className="text-xs font-semibold text-foreground block">
                      Visibility
                    </label>
                    <select
                      id="global-pvis"
                      value={pVisibility}
                      onChange={(e) => setPVisibility(e.target.value)}
                      disabled={pLoading}
                      className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground outline-none focus:border-primary"
                    >
                      <option value="Workspace">Workspace</option>
                      <option value="Private">Private</option>
                      <option value="Public">Public</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="global-pprio" className="text-xs font-semibold text-foreground block">
                      Priority
                    </label>
                    <select
                      id="global-pprio"
                      value={pPriority}
                      onChange={(e) => setPPriority(e.target.value)}
                      disabled={pLoading}
                      className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground outline-none focus:border-primary"
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-border">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    disabled={pLoading}
                    className="rounded-xl px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={pLoading}
                    className="rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-5 py-2 text-xs transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {pLoading ? 'Creating...' : 'Create Project'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {activeModal === 'task' && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto"
            >
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-all cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <h3 className="text-lg font-bold text-foreground mb-1 text-left">Create New Task</h3>
              <p className="text-xs text-muted-foreground mb-5 text-left">
                Add an actionable item and optionally assign it to a project or teammate.
              </p>

              <form onSubmit={handleTaskSubmit} className="space-y-4">
                {tError && (
                  <div className="p-3 text-xs font-medium rounded-xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-red-400 text-left">
                    {tError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="global-tname" className="text-xs font-semibold text-foreground block text-left">
                    Task Title
                  </label>
                  <input
                    id="global-tname"
                    type="text"
                    required
                    value={tTitle}
                    onChange={(e) => setTTitle(e.target.value)}
                    placeholder="e.g. Implement JWT refresh flow"
                    disabled={tLoading}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="global-tdesc" className="text-xs font-semibold text-foreground block text-left">
                    Description
                  </label>
                  <textarea
                    id="global-tdesc"
                    value={tDesc}
                    onChange={(e) => setTDesc(e.target.value)}
                    placeholder="Acceptance criteria or implementation notes..."
                    disabled={tLoading}
                    rows={2}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 text-left">
                  <div className="space-y-1.5">
                    <label htmlFor="global-tstatus" className="text-xs font-semibold text-foreground block">
                      Status
                    </label>
                    <select
                      id="global-tstatus"
                      value={tStatus}
                      onChange={(e) => setTStatus(e.target.value)}
                      disabled={tLoading}
                      className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground outline-none focus:border-primary"
                    >
                      <option value="Todo">Todo</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Review">Review</option>
                      <option value="Done">Done</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="global-tprio" className="text-xs font-semibold text-foreground block">
                      Priority
                    </label>
                    <select
                      id="global-tprio"
                      value={tPriority}
                      onChange={(e) => setTPriority(e.target.value)}
                      disabled={tLoading}
                      className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground outline-none focus:border-primary"
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-left">
                  <div className="space-y-1.5">
                    <label htmlFor="global-tdate" className="text-xs font-semibold text-foreground block">
                      Due Date (Optional)
                    </label>
                    <input
                      id="global-tdate"
                      type="date"
                      value={tDueDate}
                      onChange={(e) => setTDueDate(e.target.value)}
                      disabled={tLoading}
                      className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground outline-none focus:border-primary"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="global-tassignee" className="text-xs font-semibold text-foreground block">
                      Assignee (Optional)
                    </label>
                    <select
                      id="global-tassignee"
                      value={tAssigneeId}
                      onChange={(e) => setTAssigneeId(e.target.value)}
                      disabled={tLoading}
                      className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground outline-none focus:border-primary"
                    >
                      <option value="">Me (Default)</option>
                      {members.map((member) => (
                        <option key={member.user.id} value={member.user.id}>
                          {member.user.full_name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5 text-left">
                  <label htmlFor="global-tproj" className="text-xs font-semibold text-foreground block">
                    Project (Optional)
                  </label>
                  <select
                    id="global-tproj"
                    value={tProjectId}
                    onChange={(e) => setTProjectId(e.target.value)}
                    disabled={tLoading}
                    className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground outline-none focus:border-primary"
                  >
                    <option value="">No Project</option>
                    {projects.map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.icon || '🚀'} {proj.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-border">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    disabled={tLoading}
                    className="rounded-xl px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={tLoading}
                    className="rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-5 py-2 text-xs transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {tLoading ? 'Creating...' : 'Create Task'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] rounded-xl border border-primary/30 bg-card px-5 py-3 text-sm font-semibold text-foreground shadow-2xl flex items-center gap-2"
          >
            <span className="text-primary font-bold">✓</span> {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
