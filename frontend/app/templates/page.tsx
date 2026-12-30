'use client'

import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { MainLayout } from '@/components/layout/main-layout'
import { projectService } from '@/services/project'
import {
  Copy,
  Layers,
  Loader,
  Plus,
  Trash2,
  FolderOpen,
  ArrowRight,
  Sparkles,
  Info,
  CheckCircle2,
  Save,
  Rocket
} from 'lucide-react'

export default function TemplatesPage() {
  const queryClient = useQueryClient()
  
  // Custom dialog inputs
  const [duplicateTargetId, setDuplicateTargetId] = useState<string | null>(null)
  const [newProjectName, setNewProjectName] = useState('')
  const [isTemplateSpawn, setIsTemplateSpawn] = useState(false)

  // Load Projects
  const { data: projects = [], isLoading: loadingProjects } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectService.getProjects()
  })

  // Load Templates
  const { data: templates = [], isLoading: loadingTemplates } = useQuery({
    queryKey: ['project-templates'],
    queryFn: () => projectService.getTemplates()
  })

  // Mutations
  const duplicateProjectMutation = useMutation({
    mutationFn: (data: { id: string; name: string }) =>
      projectService.duplicateProject(data.id, data.name),
    onSuccess: () => {
      setDuplicateTargetId(null)
      setNewProjectName('')
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      queryClient.invalidateQueries({ queryKey: ['project-templates'] })
      alert('Project duplicated successfully!')
    }
  })

  const toggleTemplateMutation = useMutation({
    mutationFn: (data: { id: string; isTemplate: boolean }) =>
      projectService.saveAsTemplate(data.id, data.isTemplate),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      queryClient.invalidateQueries({ queryKey: ['project-templates'] })
    }
  })

  const handleDuplicateSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!duplicateTargetId || !newProjectName.trim()) return
    duplicateProjectMutation.mutate({ id: duplicateTargetId, name: newProjectName })
  }

  const activeProjects = projects.filter(p => !p.is_template)

  return (
    <MainLayout>
      <div className="max-w-7xl mx-auto space-y-6 text-left">
        
        {/* Header Block */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <Copy className="h-6 w-6 text-primary" /> Project Templates & Duplication
            </h1>
            <p className="text-xs text-muted-foreground mt-1">Convert active workspaces into templates or clone them with Sprints, Releases, and Tasks.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          
          {/* Section A: Reusable Project Templates */}
          <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-extrabold text-foreground uppercase tracking-wider flex items-center gap-2">
                <Rocket className="h-4 w-4 text-primary" /> Reusable Templates ({templates.length})
              </h2>
              <p className="text-[10px] text-muted-foreground mt-1">Initialize projects rapidly using predefined sprint targets and schedules.</p>
            </div>

            {loadingTemplates ? (
              <div className="flex justify-center py-6"><Loader className="h-6 w-6 text-primary animate-spin" /></div>
            ) : templates.length === 0 ? (
              <div className="border border-dashed border-border rounded-xl p-8 text-center text-xs text-muted-foreground italic">
                No projects saved as templates yet. Mark an active project below as template.
              </div>
            ) : (
              <div className="space-y-3">
                {templates.map((tpl) => (
                  <div key={tpl.id} className="p-4 bg-elevated/80 border border-border rounded-xl hover:border-primary/40 transition-all flex items-center justify-between gap-3">
                    <div className="text-left space-y-1">
                      <h4 className="text-xs font-bold text-foreground">{tpl.name}</h4>
                      <p className="text-[10px] text-muted-foreground">{tpl.description || 'No template description'}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setDuplicateTargetId(tpl.id)
                          setNewProjectName(`${tpl.name} Instance`)
                          setIsTemplateSpawn(true)
                        }}
                        className="px-3 py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground font-extrabold rounded-lg text-[10px] transition-colors cursor-pointer"
                      >
                        Spawn Project
                      </button>
                      <button
                        onClick={() => toggleTemplateMutation.mutate({ id: tpl.id, isTemplate: false })}
                        className="p-1.5 rounded hover:bg-elevated/70 text-muted-foreground hover:text-destructive"
                        title="Remove Template Status"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section B: Active Projects List & Cloners */}
          <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-extrabold text-foreground uppercase tracking-wider flex items-center gap-2">
                <Layers className="h-4 w-4 text-primary" /> Active Workspaces
              </h2>
              <p className="text-[10px] text-muted-foreground mt-1">Duplicate project layouts or save them as reusable blueprint structures.</p>
            </div>

            {loadingProjects ? (
              <div className="flex justify-center py-6"><Loader className="h-6 w-6 text-primary animate-spin" /></div>
            ) : activeProjects.length === 0 ? (
              <div className="text-center text-xs text-muted-foreground italic">No active projects stored.</div>
            ) : (
              <div className="space-y-3">
                {activeProjects.map((proj) => (
                  <div key={proj.id} className="p-4 bg-elevated/80 border border-border rounded-xl hover:border-primary/40 transition-all flex items-center justify-between gap-3">
                    <div className="text-left">
                      <h4 className="text-xs font-bold text-foreground">{proj.name}</h4>
                      <p className="text-[10px] text-muted-foreground">Status: {proj.status} • Tasks: {proj.progress}%</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setDuplicateTargetId(proj.id)
                          setNewProjectName(`${proj.name} Copy`)
                          setIsTemplateSpawn(false)
                        }}
                        className="px-2.5 py-1.5 border border-border hover:bg-elevated text-foreground font-semibold rounded-lg text-[10px] flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Copy className="h-3 w-3" /> Duplicate
                      </button>
                      <button
                        onClick={() => toggleTemplateMutation.mutate({ id: proj.id, isTemplate: true })}
                        className="px-2.5 py-1.5 bg-primary/10 border border-primary/25 hover:bg-primary/20 text-primary font-semibold rounded-lg text-[10px] flex items-center gap-1 transition-colors cursor-pointer"
                        title="Save as Template"
                      >
                        <Save className="h-3 w-3" /> Save as Template
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

      </div>

      {/* Duplicate / Spawn Modal */}
      {duplicateTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 text-left">
          <div className="w-full max-w-md bg-card border border-border rounded-2xl p-6 relative">
            <h3 className="text-base font-bold text-foreground mb-2">
              {isTemplateSpawn ? 'Spawn Project from Template' : 'Duplicate Project'}
            </h3>
            <p className="text-[11px] text-muted-foreground mb-4">
              This will copy the project details, sprints, milestones, releases, and tasks recursively.
            </p>
            
            <form onSubmit={handleDuplicateSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-muted-foreground uppercase">New Project Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Q4 Sprint Spec instance"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  className="w-full px-3 py-2 border border-border bg-elevated rounded-xl text-xs text-foreground placeholder-muted-foreground focus:border-primary outline-none"
                />
              </div>

              <div className="flex gap-2 justify-end pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setDuplicateTargetId(null)}
                  className="px-4 py-2 border border-border hover:bg-secondary text-foreground font-bold rounded-xl text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={duplicateProjectMutation.isPending}
                  className="px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl text-xs cursor-pointer"
                >
                  {duplicateProjectMutation.isPending ? 'Duplicating...' : 'Duplicate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </MainLayout>
  )
}
