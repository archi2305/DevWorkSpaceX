import { api } from './api'
import { ProjectResponse } from './project'
import { TaskResponse } from './task'

export interface DashboardSummaryResponse {
  active_projects: number
  completed_tasks: number
  pending_tasks: number
  notifications: number
  team_members: number
}

export interface SearchMemberResult {
  id: string
  full_name: string
  email: string
  profile_image?: string | null
}

export interface SearchDocumentResult {
  id: string
  title: string
  content?: string | null
}

export interface SearchCommentResult {
  id: string
  content: string
  project_id?: string | null
}

export interface SearchFileResult {
  id: string
  name: string
  size?: number
}

export interface SearchResultsResponse {
  projects: ProjectResponse[]
  tasks: TaskResponse[]
  members: SearchMemberResult[]
  documents: SearchDocumentResult[]
  comments: SearchCommentResult[]
  files: SearchFileResult[]
}

export const dashboardService = {
  /**
   * Fetch aggregate counts for dashboard metrics.
   */
  async getSummary(): Promise<DashboardSummaryResponse> {
    const response = await api.get<DashboardSummaryResponse>('/dashboard/summary')
    return response.data
  },

  /**
   * Execute global workspace query searches.
   */
  async searchWorkspace(query: string): Promise<SearchResultsResponse> {
    const response = await api.get<SearchResultsResponse>(`/search?q=${encodeURIComponent(query)}`)
    return response.data
  },
}
