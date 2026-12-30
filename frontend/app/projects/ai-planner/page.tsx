'use client'

import { useState, useEffect } from 'react'
import { MainLayout } from '@/components/layout/main-layout'
import { formatApiError } from '@/lib/error'
import {
  Sparkles,
  Download,
  FileText,
  RefreshCw,
  Zap,
  CheckCircle,
  HelpCircle,
  Database,
  Code,
  Terminal,
  Server,
  Layers,
  ArrowRight
} from 'lucide-react'
import {
  generateProjectPlan,
  generateMilestonePlan,
  generateDatabaseDesign,
  generateApiDesign,
  generateArchitecture,
  ProjectPlanResponse,
  MilestonePlanResponse,
  DatabaseDesignResponse,
  ApiDesignResponse,
  ArchitectureResponse,
  createBlueprint,
  updateBlueprint,
  getBlueprintDetail
} from '@/services/ai'

import { PlannerForm } from '@/components/ai/PlannerForm'
import { OverviewSection } from '@/components/ai/OverviewSection'
import { TechStackSection } from '@/components/ai/TechStackSection'
import { FeaturesSection } from '@/components/ai/FeaturesSection'
import { MilestoneSection } from '@/components/ai/MilestoneSection'
import { DatabaseSection } from '@/components/ai/DatabaseSection'
import { ApiSection } from '@/components/ai/ApiSection'
import { ArchitectureSection } from '@/components/ai/ArchitectureSection'
import { AIChatPanel } from '@/components/ai/AIChatPanel'

interface CompleteBlueprint {
  project_plan?: ProjectPlanResponse
  milestone_plan?: MilestonePlanResponse
  database_design?: DatabaseDesignResponse
  api_design?: ApiDesignResponse
  architecture?: ArchitectureResponse
}

type SectionStep = 'project-plan' | 'milestone' | 'database' | 'api' | 'architecture'
type GenerationStep = 'idle' | SectionStep | 'ready'

const STEP_LABELS: Record<SectionStep, string> = {
  'project-plan': 'Project Plan',
  milestone: 'Milestone Plan',
  database: 'Database Design',
  api: 'API Specification',
  architecture: 'System Architecture',
}

const STEP_TO_SUBTAB: Record<SectionStep, 'overview' | 'stack' | 'features' | 'database' | 'api' | 'architecture' | 'milestones'> = {
  'project-plan': 'overview',
  milestone: 'milestones',
  database: 'database',
  api: 'api',
  architecture: 'architecture',
}

export default function AIArchitectPage() {
  const [prompt, setPrompt] = useState('Build a collaborative task management board with real-time sync')
  const [projectType, setProjectType] = useState('Web Application')
  const [difficulty, setDifficulty] = useState('Intermediate')
  const [timeline, setTimeline] = useState('1 Month')
  const [techStackInput, setTechStackInput] = useState('Next.js, FastAPI, PostgreSQL')

  const [step, setStep] = useState<GenerationStep>('idle')
  const [failedStep, setFailedStep] = useState<SectionStep | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saveWarning, setSaveWarning] = useState<string | null>(null)
  const [blueprint, setBlueprint] = useState<CompleteBlueprint | null>(null)
  
  const [activeTab, setActiveTab] = useState<'planner' | 'blueprint'>('planner')
  const [blueprintSubTab, setBlueprintSubTab] = useState<'overview' | 'stack' | 'features' | 'database' | 'api' | 'architecture' | 'milestones'>('overview')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const queryPrompt = params.get('prompt')
    if (queryPrompt && queryPrompt.trim()) {
      setPrompt(queryPrompt.trim())
      setActiveTab('planner')
      return
    }
    const queryBpId = params.get('blueprint_id')
    if (queryBpId) {
      getBlueprintDetail(queryBpId)
        .then((detail) => {
          const combined: CompleteBlueprint = {
            project_plan: detail.overview || undefined,
            milestone_plan: detail.milestones || undefined,
            database_design: detail.database_design || undefined,
            api_design: detail.api_design || undefined,
            architecture: detail.architecture || undefined,
          }
          localStorage.setItem('devworkspace_active_blueprint_id', detail.id)
          localStorage.setItem('devworkspace_active_blueprint', JSON.stringify(combined))
          setBlueprint(combined)
          setStep('ready')
          setActiveTab('blueprint')
        })
        .catch(() => {
          localStorage.removeItem('devworkspace_active_blueprint_id')
          setError('The requested blueprint could not be found. Create a new blueprint below.')
        })
      return
    }
    const saved = localStorage.getItem('devworkspace_active_blueprint')
    if (saved) {
      try {
        setBlueprint(JSON.parse(saved))
        setStep('ready')
        setActiveTab('blueprint')
      } catch {
        localStorage.removeItem('devworkspace_active_blueprint')
      }
    }
  }, [])

  const persistBlueprintState = async (draft: CompleteBlueprint, isComplete: boolean) => {
    localStorage.setItem('devworkspace_active_blueprint', JSON.stringify(draft))
    if (!draft.project_plan) return
    try {
      setSaveWarning(null)
      const savedId = localStorage.getItem('devworkspace_active_blueprint_id')
      const payload = {
        title: draft.project_plan.title,
        description: draft.project_plan.description,
        status: isComplete ? 'Completed' : 'Draft',
        overview: draft.project_plan,
        tech_stack: draft.project_plan.tech_stack,
        features: draft.project_plan.features,
        database_design: draft.database_design,
        api_design: draft.api_design,
        architecture: draft.architecture,
        milestones: draft.milestone_plan,
      }
      if (savedId) {
        await updateBlueprint(savedId, payload)
      } else {
        const res = await createBlueprint(payload)
        localStorage.setItem('devworkspace_active_blueprint_id', res.id)
      }
    } catch (saveErr) {
      console.error('Failed to auto-save blueprint', saveErr)
      setSaveWarning('Blueprint generated, but auto-saving to your workspace failed. Please retry saving.')
    }
  }

  const runPipelineFrom = async (startStep: SectionStep, existing: CompleteBlueprint = {}) => {
    const current: CompleteBlueprint = { ...existing }
    const order: SectionStep[] = ['project-plan', 'milestone', 'database', 'api', 'architecture']
    const startIdx = order.indexOf(startStep)

    setError(null)
    setFailedStep(null)
    setSaveWarning(null)

    let activeStep: SectionStep = startStep
    try {
      if (startIdx <= 0 || !current.project_plan) {
        activeStep = 'project-plan'
        setStep('project-plan')
        current.project_plan = await generateProjectPlan({
          idea: prompt,
          project_type: projectType,
          difficulty,
          timeline,
          preferred_stack: techStackInput || undefined,
        })
        setBlueprint({ ...current })
        localStorage.setItem('devworkspace_active_blueprint', JSON.stringify(current))
      }

      if (startIdx <= 1 || !current.milestone_plan) {
        activeStep = 'milestone'
        setStep('milestone')
        const firstMilestone = current.project_plan.milestones?.[0] || 'Initial Setup'
        current.milestone_plan = await generateMilestonePlan({
          project_title: current.project_plan.title,
          milestone: firstMilestone,
          preferred_stack: techStackInput || undefined,
        })
        setBlueprint({ ...current })
        localStorage.setItem('devworkspace_active_blueprint', JSON.stringify(current))
      }

      if (startIdx <= 2 || !current.database_design) {
        activeStep = 'database'
        setStep('database')
        current.database_design = await generateDatabaseDesign({
          project_title: current.project_plan.title,
          description: current.project_plan.description,
          preferred_database: current.project_plan.tech_stack?.database || techStackInput || undefined,
        })
        setBlueprint({ ...current })
        localStorage.setItem('devworkspace_active_blueprint', JSON.stringify(current))
      }

      if (startIdx <= 3 || !current.api_design) {
        activeStep = 'api'
        setStep('api')
        const tablesList = current.database_design.tables?.map((t) => t.name) || []
        current.api_design = await generateApiDesign({
          project_title: current.project_plan.title,
          description: current.project_plan.description,
          database_tables: tablesList,
        })
        setBlueprint({ ...current })
        localStorage.setItem('devworkspace_active_blueprint', JSON.stringify(current))
      }

      if (startIdx <= 4 || !current.architecture) {
        activeStep = 'architecture'
        setStep('architecture')
        const tablesList = current.database_design.tables?.map((t) => t.name) || []
        const resourceNames = current.api_design.resources?.map((r) => r.name) || []
        current.architecture = await generateArchitecture({
          project_title: current.project_plan.title,
          description: current.project_plan.description,
          tech_stack: current.project_plan.tech_stack,
          database_tables: tablesList,
          api_resources: resourceNames,
        })
        setBlueprint({ ...current })
      }

      await persistBlueprintState(current, true)
      setStep('ready')
      setActiveTab('blueprint')
    } catch (err: any) {
      // Preserve every successfully generated section instead of discarding the blueprint.
      const hasAnySection = Boolean(
        current.project_plan ||
          current.milestone_plan ||
          current.database_design ||
          current.api_design ||
          current.architecture
      )
      if (hasAnySection) {
        setBlueprint({ ...current })
        await persistBlueprintState(current, false)
        setActiveTab('blueprint')
        setBlueprintSubTab(STEP_TO_SUBTAB[activeStep])
      }
      setFailedStep(activeStep)
      setError(
        formatApiError(
          err,
          `${STEP_LABELS[activeStep]} could not be generated right now. Please retry this section.`
        )
      )
      setStep('idle')
    }
  }

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!prompt.trim()) return
    localStorage.removeItem('devworkspace_active_blueprint_id')
    setBlueprint(null)
    setActiveTab('planner')
    await runPipelineFrom('project-plan', {})
  }

  const handleRetrySection = async (targetStep: SectionStep) => {
    if (!blueprint && targetStep !== 'project-plan') return
    await runPipelineFrom(targetStep, blueprint || {})
  }

  const handleDownloadJson = () => {
    if (!blueprint) return
    const titleSlug = (blueprint.project_plan?.title || 'project').toLowerCase().replace(/\s+/g, '_')
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(blueprint, null, 2))
    const downloadAnchor = document.createElement('a')
    downloadAnchor.setAttribute('href', dataStr)
    downloadAnchor.setAttribute('download', `${titleSlug}_blueprint.json`)
    document.body.appendChild(downloadAnchor)
    downloadAnchor.click()
    downloadAnchor.remove()
  }

  const handleExportMarkdown = () => {
    if (!blueprint?.project_plan) return
    const dbTablesMd = blueprint.database_design?.tables
      ? blueprint.database_design.tables
          .map(
            (table) => `
#### Table: ${table.name}
*Description*: ${table.description}
*Columns*:
${table.columns.map((c) => `- \`${c.name}\` (${c.type}) ${c.primary_key ? '[PK]' : ''} ${c.nullable ? '[Null]' : '[Not Null]'} ${c.unique ? '[Unique]' : ''}`).join('\n')}
`
          )
          .join('\n')
      : '_Not generated yet._'

    const apiMd = blueprint.api_design
      ? `Base URL: \`${blueprint.api_design.base_url}\`
Authentication: ${blueprint.api_design.authentication.login.description} (${blueprint.api_design.authentication.login.method} ${blueprint.api_design.authentication.login.path})

### Endpoints
${blueprint.api_design.resources
  .map(
    (res) => `
#### Resource: ${res.name}
${res.endpoints.map((e) => `- **${e.method}** \`${e.path}\` : ${e.description}`).join('\n')}
`
  )
  .join('\n')}`
      : '_Not generated yet._'

    const archMd = blueprint.architecture
      ? `- **Style**: ${blueprint.architecture.architecture_style}
- **Core Modules**: ${blueprint.architecture.modules.join(', ')}
- **External Dependencies**: ${blueprint.architecture.external_services.join(', ') || 'None'}
- **Communication Flow**: ${blueprint.architecture.communication}`
      : '_Not generated yet._'

    const mdContent = `
# Software Engineering Blueprint: ${blueprint.project_plan.title}

## 1. Overview
${blueprint.project_plan.description}

- **Difficulty**: ${difficulty}
- **Timeline**: ${timeline}
- **Preferred Stack**: ${techStackInput || 'Not Specified'}

## 2. Tech Stack Recommendations
- **Frontend**: ${blueprint.project_plan.tech_stack.frontend}
- **Backend**: ${blueprint.project_plan.tech_stack.backend}
- **Database**: ${blueprint.project_plan.tech_stack.database}

## 3. Database Design Details
Selected Database: ${blueprint.database_design?.database || 'Pending'}

### Tables
${dbTablesMd}

## 4. API Design Specs
${apiMd}

## 5. System Architecture Layout
${archMd}
    `
    const dataStr = 'data:text/markdown;charset=utf-8,' + encodeURIComponent(mdContent.trim())
    const downloadAnchor = document.createElement('a')
    downloadAnchor.setAttribute('href', dataStr)
    downloadAnchor.setAttribute('download', `${blueprint.project_plan.title.toLowerCase().replace(/\s+/g, '_')}_blueprint.md`)
    document.body.appendChild(downloadAnchor)
    downloadAnchor.click()
    downloadAnchor.remove()
  }

  const isGenerating = step !== 'idle' && step !== 'ready'

  return (
    <MainLayout>
      <div className="max-w-[1800px] w-full mx-auto flex gap-6 text-left relative">
        <div className="flex-1 space-y-6 min-w-0">
          {/* Header Banner */}
          <div className="rounded-2xl border border-border bg-gradient-to-r from-primary/10 via-card/50 to-primary/5 p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm">
            <div className="space-y-1.5 max-w-xl">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <Sparkles className="h-5 w-5" />
                </div>
                <h1 className="text-2xl font-black text-foreground">AI Software Architect</h1>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Translate product concepts into professional software specification architecture blueprints including databases, REST APIs, and micro-sprints.
              </p>
            </div>
            {blueprint && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handleDownloadJson}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-input border border-border text-xs text-muted-foreground hover:text-foreground transition-all cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> JSON
                </button>
                <button
                  onClick={handleExportMarkdown}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary/10 text-primary border border-primary/20 text-xs font-bold transition-all cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" /> Export Markdown
                </button>
              </div>
            )}
          </div>

          {/* Stepper Status Indicators */}
          {isGenerating && (
            <div className="p-4 rounded-xl border border-border bg-card grid grid-cols-5 gap-2 text-center text-xs">
              {[
                { label: 'Project Spec', id: 'project-plan' },
                { label: 'Milestones', id: 'milestone' },
                { label: 'Database Design', id: 'database' },
                { label: 'API Routing', id: 'api' },
                { label: 'Architecture', id: 'architecture' }
              ].map((s, index) => {
                const stepOrder = ['project-plan', 'milestone', 'database', 'api', 'architecture', 'ready']
                const currentIdx = stepOrder.indexOf(step)
                const thisIdx = stepOrder.indexOf(s.id)
                const isDone = thisIdx < currentIdx
                const isAct = s.id === step
                return (
                  <div key={s.id} className="space-y-1">
                    <div className="h-1 rounded-full bg-elevated/50 relative overflow-hidden">
                      {isDone && <div className="absolute inset-0 bg-primary" />}
                      {isAct && <div className="absolute inset-0 bg-primary animate-pulse" />}
                    </div>
                    <span className={`text-[10px] font-bold block ${isAct ? 'text-primary' : isDone ? 'text-foreground' : 'text-muted-foreground'}`}>
                      {index + 1}. {s.label}
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          {/* Tabs bar */}
          <div className="flex border-b border-border">
            <button
              onClick={() => setActiveTab('planner')}
              className={`px-6 py-3 text-xs font-bold transition-all border-b-2 cursor-pointer ${
                activeTab === 'planner'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              Planner Settings
            </button>
            <button
              onClick={() => setActiveTab('blueprint')}
              disabled={!blueprint}
              className={`px-6 py-3 text-xs font-bold transition-all border-b-2 disabled:opacity-40 cursor-pointer ${
                activeTab === 'blueprint'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              Architect Blueprint
            </button>
          </div>

          <div className="space-y-6">
            {error && (
              <div className="p-4 rounded-xl border border-red-500/20 bg-red-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-red-700 dark:text-red-400 font-medium">{error}</p>
                {failedStep && (
                  <button
                    type="button"
                    onClick={() => handleRetrySection(failedStep)}
                    disabled={isGenerating}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 px-3.5 py-2 text-xs font-bold text-red-200 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                    Retry {STEP_LABELS[failedStep]}
                  </button>
                )}
              </div>
            )}
            {saveWarning && (
              <div className="p-3.5 rounded-xl border border-amber-500/20 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300 font-medium">
                {saveWarning}
              </div>
            )}

            {activeTab === 'planner' ? (
              <div className="space-y-6">
                <PlannerForm
                  prompt={prompt}
                  setPrompt={setPrompt}
                  projectType={projectType}
                  setProjectType={setProjectType}
                  difficulty={difficulty}
                  setDifficulty={setDifficulty}
                  timeline={timeline}
                  setTimeline={setTimeline}
                  techStackInput={techStackInput}
                  setTechStackInput={setTechStackInput}
                  onSubmit={handleGenerate}
                  loading={isGenerating}
                />
                <div className="p-5 rounded-2xl border border-border bg-card space-y-3">
                  <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Example Templates</h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm text-foreground font-medium">
                    {[
                      'Real-time Chat with file sharing',
                      'SaaS Billing Payment service engine',
                      'Airtable clone with custom field filters'
                    ].map((tmpl, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPrompt(tmpl)}
                        disabled={isGenerating}
                        className="w-full p-3.5 rounded-xl border border-border bg-background/60 hover:bg-secondary hover:border-primary/40 text-left transition-all cursor-pointer"
                      >
                        {tmpl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              blueprint && (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  {/* Blueprint subtabs bar */}
                  <div className="flex flex-wrap gap-2 text-xs font-bold">
                    {[
                      { id: 'overview', label: 'Overview', ready: Boolean(blueprint.project_plan) },
                      { id: 'stack', label: 'Tech Stack', ready: Boolean(blueprint.project_plan?.tech_stack) },
                      { id: 'features', label: 'Features', ready: Boolean(blueprint.project_plan?.features) },
                      { id: 'database', label: 'Database Design', ready: Boolean(blueprint.database_design) },
                      { id: 'api', label: 'API Specs', ready: Boolean(blueprint.api_design) },
                      { id: 'architecture', label: 'Architecture', ready: Boolean(blueprint.architecture) },
                      { id: 'milestones', label: 'Milestones', ready: Boolean(blueprint.milestone_plan) },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setBlueprintSubTab(tab.id as any)}
                        className={`px-4 py-2 rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                          blueprintSubTab === tab.id
                            ? 'border-primary bg-primary/5 text-primary'
                            : 'border-border bg-card text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {tab.label}
                        {!tab.ready && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" title="Pending or failed" />}
                      </button>
                    ))}
                  </div>

                  {/* Render active subtab section */}
                  <div className="p-6 rounded-2xl border border-border bg-card">
                    {blueprintSubTab === 'overview' && blueprint.project_plan && (
                      <OverviewSection
                        title={blueprint.project_plan.title}
                        description={blueprint.project_plan.description}
                        projectType={projectType}
                        difficulty={difficulty}
                        timeline={timeline}
                        preferredStack={techStackInput}
                      />
                    )}
                    {blueprintSubTab === 'stack' && blueprint.project_plan?.tech_stack && (
                      <TechStackSection
                        frontend={blueprint.project_plan.tech_stack.frontend}
                        backend={blueprint.project_plan.tech_stack.backend}
                        database={blueprint.project_plan.tech_stack.database}
                      />
                    )}
                    {blueprintSubTab === 'features' && blueprint.project_plan && (
                      <FeaturesSection
                        features={blueprint.project_plan.features || []}
                      />
                    )}
                    {blueprintSubTab === 'database' && (
                      blueprint.database_design ? (
                        <DatabaseSection databaseDesign={blueprint.database_design} />
                      ) : (
                        <div className="py-10 text-center space-y-3">
                          <p className="text-sm text-muted-foreground">Database design has not been generated yet. Your other sections are safely preserved.</p>
                          <button
                            type="button"
                            onClick={() => handleRetrySection('database')}
                            disabled={isGenerating}
                            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                            Retry Database Design
                          </button>
                        </div>
                      )
                    )}
                    {blueprintSubTab === 'api' && (
                      blueprint.api_design ? (
                        <ApiSection apiDesign={blueprint.api_design} />
                      ) : (
                        <div className="py-10 text-center space-y-3">
                          <p className="text-sm text-muted-foreground">API specification has not been generated yet. Your completed sections are preserved.</p>
                          <button
                            type="button"
                            onClick={() => handleRetrySection(blueprint.database_design ? 'api' : 'database')}
                            disabled={isGenerating}
                            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                            Retry {blueprint.database_design ? 'API Specification' : 'Database Design'}
                          </button>
                        </div>
                      )
                    )}
                    {blueprintSubTab === 'architecture' && (
                      blueprint.architecture ? (
                        <ArchitectureSection architecture={blueprint.architecture} />
                      ) : (
                        <div className="py-10 text-center space-y-3">
                          <p className="text-sm text-muted-foreground">System architecture has not been generated yet. Your completed sections are preserved.</p>
                          <button
                            type="button"
                            onClick={() => handleRetrySection(blueprint.api_design ? 'architecture' : blueprint.database_design ? 'api' : 'database')}
                            disabled={isGenerating}
                            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                            Retry {blueprint.api_design ? 'System Architecture' : blueprint.database_design ? 'API Specification' : 'Database Design'}
                          </button>
                        </div>
                      )
                    )}
                    {blueprintSubTab === 'milestones' && (
                      blueprint.milestone_plan ? (
                        <MilestoneSection
                          milestones={blueprint.project_plan?.milestones || []}
                          milestonePlan={blueprint.milestone_plan}
                        />
                      ) : (
                        <div className="py-10 text-center space-y-3">
                          <p className="text-sm text-muted-foreground">Milestone plan has not been generated yet.</p>
                          <button
                            type="button"
                            onClick={() => handleRetrySection('milestone')}
                            disabled={isGenerating}
                            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                            Retry Milestone Plan
                          </button>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>

        {/* Right side companion AI Chat drawer */}
        <div className="w-[360px] shrink-0 hidden xl:block">
          <AIChatPanel
            blueprint={
              blueprint?.project_plan &&
              blueprint?.milestone_plan &&
              blueprint?.database_design &&
              blueprint?.api_design &&
              blueprint?.architecture
                ? blueprint
                : null
            }
          />
        </div>
      </div>
    </MainLayout>
  )
}
