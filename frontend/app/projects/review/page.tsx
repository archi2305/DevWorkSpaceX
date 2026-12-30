'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { MainLayout } from '@/components/layout/main-layout'
import {
  Shield,
  Play,
  Award,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Activity,
  Save,
  Zap,
  RefreshCw,
  Layers,
  Plus,
  Clock,
  AlertCircle,
} from 'lucide-react'
import {
  generateReview,
  updateBlueprint,
  getBlueprintDetail,
  listBlueprints,
  BlueprintResponseSchema,
  ReviewResponse,
} from '@/services/ai'
import { DetailSkeleton } from '@/components/ui/Skeleton'
import { formatApiError } from '@/lib/error'

function toContextPayload(detail: BlueprintResponseSchema) {
  return {
    project_plan: detail.overview || {
      title: detail.title,
      description: detail.description || '',
      tech_stack: detail.tech_stack || { frontend: '', backend: '', database: '' },
      features: detail.features || [],
      milestones: [],
      tasks: [],
    },
    milestone_plan: detail.milestones || undefined,
    database_design: detail.database_design || undefined,
    api_design: detail.api_design || undefined,
    architecture: detail.architecture || undefined,
  }
}

export default function ReviewPage() {
  const router = useRouter()

  const [savedBlueprints, setSavedBlueprints] = useState<BlueprintResponseSchema[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [loadingBlueprint, setLoadingBlueprint] = useState(false)

  const [activeRecord, setActiveRecord] = useState<BlueprintResponseSchema | null>(null)
  const [blueprint, setBlueprint] = useState<any>(null)
  const [blueprintId, setBlueprintId] = useState<string | null>(null)
  const [blueprintVerified, setBlueprintVerified] = useState(false)
  const [missingNotice, setMissingNotice] = useState<string | null>(null)

  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [report, setReport] = useState<ReviewResponse | null>(null)
  const [activeCategoryIdx, setActiveCategoryIdx] = useState(0)

  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [savedToBlueprint, setSavedToBlueprint] = useState(false)
  const [scanTime, setScanTime] = useState<string | null>(null)

  const clearSelection = useCallback(() => {
    setActiveRecord(null)
    setBlueprint(null)
    setBlueprintId(null)
    setBlueprintVerified(false)
    setReport(null)
    setSavedToBlueprint(false)
    setScanTime(null)
    setActiveCategoryIdx(0)
    setError(null)
    setSaveError(null)
  }, [])

  const selectBlueprintById = useCallback(async (id: string, isInitial = false) => {
    setLoadingBlueprint(true)
    setError(null)
    setSaveError(null)
    setMissingNotice(null)
    // Always clear stale report/scores immediately when switching blueprints
    setReport(null)
    setSavedToBlueprint(false)
    setScanTime(null)
    setActiveCategoryIdx(0)
    setBlueprintVerified(false)

    try {
      const detail = await getBlueprintDetail(id)
      const context = toContextPayload(detail)
      setActiveRecord(detail)
      setBlueprintId(detail.id)
      setBlueprint(context)
      setBlueprintVerified(true)

      localStorage.setItem('devworkspace_active_blueprint_id', detail.id)
      localStorage.setItem('devworkspace_active_blueprint', JSON.stringify(context))

      if (detail.metadata_info?.audit_review) {
        setReport(detail.metadata_info.audit_review)
        setSavedToBlueprint(true)
        const savedAt = detail.metadata_info?.audit_review_saved_at || detail.updated_at
        if (savedAt) setScanTime(new Date(savedAt).toLocaleString())
      }
    } catch (err: any) {
      const status = err?.response?.status
      // Clear stale localStorage ID so future reloads do not keep hitting a missing record
      if (localStorage.getItem('devworkspace_active_blueprint_id') === id) {
        localStorage.removeItem('devworkspace_active_blueprint_id')
      }
      setActiveRecord(null)
      setBlueprint(null)
      setBlueprintId(null)
      setBlueprintVerified(false)
      if (status === 404 || status === 403) {
        setMissingNotice(
          isInitial
            ? 'The previously selected blueprint no longer exists or is inaccessible. Please select a saved blueprint below or create a new one.'
            : 'That blueprint could not be found. It may have been deleted or archived.'
        )
      } else {
        setError(formatApiError(err, 'Unable to load the selected blueprint from PostgreSQL.'))
      }
    } finally {
      setLoadingBlueprint(false)
    }
  }, [])

  // Authoritative hydration from PostgreSQL
  useEffect(() => {
    let cancelled = false
    const hydrate = async () => {
      setLoadingList(true)
      try {
        const list = await listBlueprints({ sort: 'recently_modified' })
        if (cancelled) return
        setSavedBlueprints(list)

        const params = new URLSearchParams(window.location.search)
        const queryId = params.get('blueprint_id')
        const storedId = localStorage.getItem('devworkspace_active_blueprint_id')

        const candidateId = queryId || storedId
        if (candidateId) {
          await selectBlueprintById(candidateId, true)
        } else if (list.length > 0) {
          await selectBlueprintById(list[0].id, true)
        } else {
          clearSelection()
          setMissingNotice('No saved blueprints found in your workspace yet. Create one in AI Architect to start auditing.')
        }
      } catch (err) {
        if (!cancelled) {
          setError(formatApiError(err, 'Failed to fetch saved blueprints from the server.'))
        }
      } finally {
        if (!cancelled) setLoadingList(false)
      }
    }
    hydrate()
    return () => {
      cancelled = true
    }
  }, [clearSelection, selectBlueprintById])

  const persistAuditReport = useCallback(
    async (targetId: string, reviewReport: ReviewResponse): Promise<boolean> => {
      setSaving(true)
      setSaveError(null)
      try {
        // Re-verify record exists & preserve existing metadata_info keys
        const latest = await getBlueprintDetail(targetId)
        const mergedMetadata = {
          ...(latest.metadata_info || {}),
          audit_review: reviewReport,
          audit_review_saved_at: new Date().toISOString(),
        }
        const updated = await updateBlueprint(targetId, { metadata_info: mergedMetadata })
        setActiveRecord(updated)
        setSavedToBlueprint(true)
        setSavedBlueprints((prev) => prev.map((bp) => (bp.id === updated.id ? updated : bp)))
        if (updated.metadata_info?.audit_review_saved_at) {
          setScanTime(new Date(updated.metadata_info.audit_review_saved_at).toLocaleString())
        }
        return true
      } catch (err: any) {
        const status = err?.response?.status
        setSavedToBlueprint(false)
        if (status === 404) {
          setSaveError(
            'Your audit report was generated below, but could not be saved because the target blueprint no longer exists in PostgreSQL. Select an existing blueprint or create a new one.'
          )
        } else {
          setSaveError(
            formatApiError(
              err,
              'Your audit report was generated below, but saving to PostgreSQL failed. Please click Save to Blueprint to retry.'
            )
          )
        }
        return false
      } finally {
        setSaving(false)
      }
    },
    []
  )

  const handleAudit = async () => {
    if (!blueprint || !blueprintId || !blueprintVerified) return
    setLoading(true)
    setError(null)
    setSaveError(null)
    setReport(null)
    setSavedToBlueprint(false)

    try {
      const res = await generateReview({ project_context: blueprint })
      setReport(res)
      setActiveCategoryIdx(0)
      setScanTime(new Date().toLocaleString())

      // Automatically persist against the verified PostgreSQL blueprint ID
      await persistAuditReport(blueprintId, res)
    } catch (err) {
      setError(formatApiError(err, 'Failed to generate AI architecture review. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  const handleSaveToBlueprint = async () => {
    if (!blueprintId || !blueprintVerified || !report) return
    await persistAuditReport(blueprintId, report)
  }

  const handleCopySnippet = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedIndex(idx)
      setTimeout(() => setCopiedIndex(null), 2000)
    } catch {
      // Ignore clipboard failures
    }
  }

  const handleDownloadMarkdown = () => {
    if (!report) return
    let md = `# Architecture & Code Quality Review Report\n\n`
    md += `**Blueprint**: ${activeRecord?.title || blueprint?.project_plan?.title || 'Untitled'}\n`
    md += `**Overall Score**: ${report.scores.overall}/100\n\n`
    md += `## Scores Summary\n`
    Object.entries(report.scores).forEach(([cat, val]) => {
      md += `- **${cat.toUpperCase()}**: ${val}/100\n`
    })
    md += `\n## Overall Summary\n${report.overall_summary}\n\n`

    report.categories.forEach((cat) => {
      md += `## ${cat.category}\n\n`
      md += `### Strengths\n`
      cat.strengths.forEach((s) => {
        md += `- ${s}\n`
      })
      md += `\n### Weaknesses\n`
      cat.weaknesses.forEach((w) => {
        md += `- ${w}\n`
      })
      md += `\n### Recommendations\n`
      cat.recommendations.forEach((r) => {
        md += `#### [${r.priority}] ${r.title}\n`
        md += `${r.description}\n`
        if (r.fix_snippet) {
          md += `\`\`\`\n${r.fix_snippet}\n\`\`\`\n`
        }
        md += `\n`
      })
    })

    const dataStr = 'data:text/plain;charset=utf-8,' + encodeURIComponent(md)
    const downloadAnchor = document.createElement('a')
    downloadAnchor.setAttribute('href', dataStr)
    const fileSlug = (activeRecord?.title || 'blueprint').toLowerCase().replace(/\s+/g, '_')
    downloadAnchor.setAttribute('download', `${fileSlug}_quality_review.md`)
    document.body.appendChild(downloadAnchor)
    downloadAnchor.click()
    downloadAnchor.remove()
  }

  // Use ONLY real scores returned by the backend AI review
  const scoreEntries = report?.scores ? Object.entries(report.scores).filter(([k]) => k !== 'overall') : []
  const overallVal = typeof report?.scores?.overall === 'number' ? report.scores.overall : 0

  const isHighScore = overallVal >= 85
  const isMedScore = overallVal >= 70
  const verdictLabel = isHighScore ? 'Excellent' : isMedScore ? 'Good' : 'Needs Work'
  const riskLabel = isHighScore ? 'Low Risk' : isMedScore ? 'Medium Risk' : 'High Risk'
  const riskColor = isHighScore
    ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    : isMedScore
    ? 'text-amber-700 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
    : 'text-red-700 dark:text-red-400 bg-red-500/10 border-red-500/20'

  const canAudit = Boolean(blueprint && blueprintId && blueprintVerified && !loading && !loadingBlueprint)
  const canSave = Boolean(report && blueprintId && blueprintVerified && !saving && !savedToBlueprint)

  return (
    <MainLayout>
      <div className="max-w-[1800px] w-full mx-auto space-y-8 text-left">
        {/* Hero Section */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 p-8 rounded-3xl border border-border bg-gradient-to-r from-primary/10 via-card to-elevated/40 shadow-[var(--card-shadow)] relative">
          <div className="space-y-3 max-w-3xl min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-primary uppercase tracking-wider">
              <Shield className="h-4 w-4" /> AI Audit Center
            </div>
            <h1 className="text-4xl font-extrabold text-foreground tracking-tight">
              AI Review &amp; Optimization Center
            </h1>
            <p className="text-base text-muted-foreground leading-relaxed">
              Run automated architectural assessments backed by PostgreSQL persistence. Select any saved blueprint to audit data models, API contracts, security, and scalability.
            </p>

            {/* Authoritative PostgreSQL Blueprint Selector */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 min-w-[260px] flex-1 max-w-md">
                <Layers className="h-4 w-4 text-primary shrink-0" />
                <select
                  aria-label="Select saved blueprint"
                  value={blueprintId || ''}
                  disabled={loadingList || loading || savedBlueprints.length === 0}
                  onChange={(e) => {
                    const nextId = e.target.value
                    if (nextId) selectBlueprintById(nextId)
                  }}
                  className="w-full rounded-xl border border-border bg-input px-3.5 py-2 text-xs font-semibold text-foreground outline-none focus:border-primary transition-colors cursor-pointer disabled:opacity-50"
                >
                  {loadingList ? (
                    <option value="">Loading saved blueprints...</option>
                  ) : savedBlueprints.length === 0 ? (
                    <option value="">No saved blueprints available</option>
                  ) : (
                    <>
                      {!blueprintId && <option value="">Select a saved blueprint...</option>}
                      {savedBlueprints.map((bp) => (
                        <option key={bp.id} value={bp.id}>
                          {bp.title} ({bp.status})
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>

              {activeRecord && blueprintVerified && (
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" /> Verified in DB
                  </span>
                  {scanTime && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> Last Scan: <strong className="text-foreground">{scanTime}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleAudit}
            disabled={!canAudit}
            className="flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-bold text-sm transition-all shadow-md disabled:opacity-50 shrink-0 cursor-pointer active:scale-95 whitespace-nowrap"
          >
            {loading ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                Auditing Blueprint...
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" /> Start Architecture &amp; Code Audit
              </>
            )}
          </button>
        </div>

        {/* Dedicated Error / Notice Banners (never nested inside buttons!) */}
        {missingNotice && (
          <div className="p-4 rounded-2xl border border-amber-500/25 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-amber-700 dark:text-amber-300 font-medium">
              <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
              <span>{missingNotice}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => router.push('/projects/blueprints')}
                className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs font-bold text-foreground hover:bg-elevated transition-colors cursor-pointer"
              >
                My Blueprints
              </button>
              <button
                type="button"
                onClick={() => router.push('/projects/ai-planner')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> New Blueprint
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-2xl border border-red-500/25 bg-red-500/10 flex items-start gap-2.5 text-sm text-red-700 dark:text-red-400 font-medium">
            <AlertTriangle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {saveError && (
          <div className="p-4 rounded-2xl border border-amber-500/25 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-amber-700 dark:text-amber-300 font-medium">
              <AlertTriangle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
            {report && blueprintVerified && (
              <button
                type="button"
                onClick={handleSaveToBlueprint}
                disabled={saving}
                className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Retry Save'}
              </button>
            )}
          </div>
        )}

        {loading || loadingBlueprint || loadingList ? (
          <DetailSkeleton />
        ) : report ? (
          /* Report Layout Dashboard */
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Header controls bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-bold text-foreground">Audit Review Report</h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                      savedToBlueprint
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
                        : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25'
                    }`}
                  >
                    {savedToBlueprint ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> Saved to Blueprint
                      </>
                    ) : (
                      <>
                        <AlertCircle className="h-3 w-3" /> Generated (Not Yet Saved)
                      </>
                    )}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Detailed findings and score assessment matrices for{' '}
                  <strong className="text-foreground">{activeRecord?.title}</strong>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveToBlueprint}
                  disabled={!canSave}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-card border border-border text-xs text-foreground hover:bg-elevated transition-all font-bold cursor-pointer disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />{' '}
                  {saving ? 'Saving...' : savedToBlueprint ? 'Saved to Blueprint' : 'Save to Blueprint'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMarkdown}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 text-xs font-bold transition-all active:scale-95 cursor-pointer"
                >
                  <Download className="h-4 w-4" /> Download Report
                </button>
              </div>
            </div>

            {/* AI Health Overview & Overall Score Card Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Overall Quality Hero Card (span 3) */}
              <div className="lg:col-span-3 p-6 rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/10 to-card flex flex-col items-center justify-between text-center min-h-[250px] shadow-[var(--card-shadow)] relative overflow-hidden glow-card">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold text-primary uppercase tracking-widest block">Overall Quality</span>
                  <h3 className="text-2xl font-black text-foreground">{verdictLabel}</h3>
                </div>

                <div className="relative flex items-center justify-center my-4">
                  <svg className="w-28 h-28 transform -rotate-90" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="42" className="stroke-secondary fill-transparent" strokeWidth="6" />
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      className="stroke-primary fill-transparent"
                      strokeWidth="6"
                      strokeDasharray={2 * Math.PI * 42}
                      strokeDashoffset={2 * Math.PI * 42 * (1 - overallVal / 100)}
                    />
                  </svg>
                  <span className="absolute text-2xl font-black text-foreground">{overallVal}%</span>
                </div>

                <div className="text-xs font-medium text-muted-foreground">
                  Generated by Groq AI from your blueprint
                </div>
              </div>

              {/* Category Score cards (span 9) */}
              <div className="lg:col-span-9 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {scoreEntries.map(([key, val]) => (
                  <div
                    key={key}
                    className="p-4 rounded-2xl border border-border bg-card flex flex-col items-center justify-between text-center space-y-3 hover:border-primary/30 transition-all glow-card"
                  >
                    <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                      {key.replace(/_/g, ' ')}
                    </span>
                    <div className="relative flex items-center justify-center">
                      <svg className="w-16 h-16 transform -rotate-90" viewBox="0 0 100 100">
                        <circle cx="50" cy="50" r="38" className="stroke-secondary fill-transparent" strokeWidth="5" />
                        <circle
                          cx="50"
                          cy="50"
                          r="38"
                          className="stroke-primary fill-transparent"
                          strokeWidth="5"
                          strokeDasharray={2 * Math.PI * 38}
                          strokeDashoffset={2 * Math.PI * 38 * (1 - (Number(val) || 0) / 100)}
                        />
                      </svg>
                      <span className="absolute text-xs font-bold text-foreground">{Number(val) || 0}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* AI Summary Card Callout */}
            <div className="p-6 rounded-3xl border border-border bg-card space-y-4 shadow-[var(--card-shadow)] relative overflow-hidden">
              <div className="flex items-center justify-between flex-wrap gap-4 border-b border-border pb-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5 uppercase tracking-wider">
                  <Award className="h-4.5 w-4.5 text-primary" /> Dynamic Project Audit Verdict
                </h3>
                <div className="flex items-center gap-3 text-xs font-bold">
                  <span className={`px-2.5 py-0.5 rounded-full border ${riskColor}`}>
                    {riskLabel}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full border border-border bg-elevated text-foreground">
                    Production Readiness: {overallVal > 80 ? 'HIGH' : 'MEDIUM'}
                  </span>
                </div>
              </div>
              <p className="text-sm text-foreground leading-relaxed font-medium">{report.overall_summary}</p>
            </div>

            {/* Interactive Navigator & Detailed Review Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-10 gap-8">
              {/* Review Navigator (30%) */}
              <div className="lg:col-span-3 space-y-4">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">Review Navigator</span>
                <div className="space-y-2">
                  {report.categories.map((cat, idx) => {
                    const isSel = activeCategoryIdx === idx
                    const scoreKey = cat.category.toLowerCase().replace(' review', '').replace(/\s+/g, '_')
                    const scoreVal = typeof report.scores?.[scoreKey] === 'number' ? report.scores[scoreKey] : null
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveCategoryIdx(idx)}
                        className={`w-full p-4 rounded-xl border flex items-center justify-between transition-all text-xs font-bold cursor-pointer text-left ${
                          isSel
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-card text-foreground hover:bg-elevated'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Activity className={`h-4 w-4 shrink-0 ${isSel ? 'text-primary' : 'text-muted-foreground'}`} />
                          <span className="truncate">{cat.category}</span>
                        </div>
                        {scoreVal !== null && (
                          <span className="shrink-0 bg-secondary border border-border px-2 py-0.5 rounded text-[10px] text-muted-foreground">
                            {scoreVal}/100
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Dynamic Review Panel (70%) */}
              <div className="lg:col-span-7 space-y-6">
                {report.categories[activeCategoryIdx] && (
                  <div className="p-6 rounded-3xl border border-border bg-card space-y-6 min-h-[500px] shadow-[var(--card-shadow)]">
                    <h3 className="text-base font-bold text-foreground border-b border-border pb-3">
                      {report.categories[activeCategoryIdx].category} Detailed Audit
                    </h3>

                    {/* Strengths & Weaknesses */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 space-y-2.5">
                        <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 uppercase tracking-wider">
                          <CheckCircle2 className="h-4 w-4" /> Strengths
                        </h4>
                        <ul className="space-y-1.5 text-xs text-foreground/85 font-medium leading-relaxed">
                          {report.categories[activeCategoryIdx].strengths.map((str, sIdx) => (
                            <li key={sIdx} className="flex items-start gap-1.5">
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold shrink-0">•</span>
                              <span>{str}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="p-4 rounded-2xl border border-red-500/20 bg-red-500/5 space-y-2.5">
                        <h4 className="text-xs font-bold text-red-700 dark:text-red-400 flex items-center gap-1.5 uppercase tracking-wider">
                          <AlertTriangle className="h-4 w-4" /> Weaknesses
                        </h4>
                        <ul className="space-y-1.5 text-xs text-foreground/85 font-medium leading-relaxed">
                          {report.categories[activeCategoryIdx].weaknesses.map((weak, wIdx) => (
                            <li key={wIdx} className="flex items-start gap-1.5">
                              <span className="text-red-700 dark:text-red-400 font-bold shrink-0">•</span>
                              <span>{weak}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* Recommendations */}
                    <div className="space-y-4 pt-4 border-t border-border">
                      <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">Actionable Recommendations</h4>
                      <div className="space-y-4">
                        {report.categories[activeCategoryIdx].recommendations.map((rec, rIdx) => {
                          const isHigh = rec.priority === 'HIGH'
                          const isMed = rec.priority === 'MEDIUM'
                          return (
                            <div
                              key={rIdx}
                              className="p-5 rounded-2xl border border-border bg-elevated/45 space-y-3 hover:border-primary/25 transition-colors text-left"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-2">
                                  <div className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0">
                                    <Zap className="h-4 w-4" />
                                  </div>
                                  <h5 className="text-xs font-bold text-foreground">{rec.title}</h5>
                                </div>
                                <span
                                  className={`text-[9px] font-bold uppercase rounded px-2.5 py-0.5 border shrink-0 ${
                                    isHigh
                                      ? 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20'
                                      : isMed
                                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20'
                                      : 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20'
                                  }`}
                                >
                                  {rec.priority} Priority
                                </span>
                              </div>
                              <p className="text-xs text-muted-foreground leading-relaxed font-medium">{rec.description}</p>

                              {rec.fix_snippet && (
                                <div className="rounded-lg border border-border bg-[var(--code-bg)] overflow-hidden flex flex-col">
                                  <div className="flex items-center justify-between px-3 py-1.5 bg-[var(--code-header)] border-b border-border">
                                    <span className="text-[9px] font-mono text-muted-foreground">Suggested Fix Code</span>
                                    <button
                                      type="button"
                                      onClick={() => handleCopySnippet(rec.fix_snippet!, rIdx)}
                                      className="p-1 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                    >
                                      {copiedIndex === rIdx ? (
                                        <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                  </div>
                                  <pre className="p-3.5 text-[11px] text-[var(--code-fg)] font-mono overflow-x-auto text-left leading-relaxed">
                                    {rec.fix_snippet}
                                  </pre>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Empty state */
          <div className="h-[380px] border border-dashed border-border bg-card/60 rounded-3xl flex flex-col items-center justify-center p-8 text-center space-y-4">
            <Shield className="h-12 w-12 text-muted-foreground" />
            <div className="space-y-1">
              <h3 className="text-base font-bold text-foreground">Project Blueprint Quality Audit</h3>
              <p className="text-sm text-muted-foreground max-w-md mt-1">
                {!blueprintVerified
                  ? 'Select an existing saved blueprint above or create a new one in AI Architect before running an audit.'
                  : 'Run an AI architecture review to evaluate security, scalability, API contracts, and database design — results are saved directly to PostgreSQL.'}
              </p>
            </div>
            {blueprintVerified ? (
              <button
                type="button"
                onClick={handleAudit}
                disabled={!canAudit}
                className="rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-bold px-5 py-2.5 text-xs cursor-pointer shadow-md transition-all active:scale-95 disabled:opacity-50"
              >
                Start Architecture Audit
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => router.push('/projects/blueprints')}
                  className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-foreground hover:bg-elevated cursor-pointer"
                >
                  Open My Blueprints
                </button>
                <button
                  type="button"
                  onClick={() => router.push('/projects/ai-planner')}
                  className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 cursor-pointer"
                >
                  Create New Blueprint
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </MainLayout>
  )
}
