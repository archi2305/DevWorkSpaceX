import { create } from 'zustand'

interface ProjectState {
  searchQuery: string
  sortBy: string
  statusFilter: string
  viewArchived: boolean
  activeModal: 'project' | 'task' | null
  isSidebarCollapsed: boolean
  isCopilotOpen: boolean

  // Actions
  setSearchQuery: (query: string) => void
  setSortBy: (sort: string) => void
  setStatusFilter: (filter: string) => void
  setViewArchived: (archived: boolean) => void
  setActiveModal: (modal: 'project' | 'task' | null) => void
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleSidebarCollapsed: () => void
  setCopilotOpen: (open: boolean) => void
  toggleCopilot: () => void
}

export const useProjectStore = create<ProjectState>((set) => ({
  searchQuery: '',
  sortBy: 'newest',
  statusFilter: '',
  viewArchived: false,
  activeModal: null,
  isSidebarCollapsed: false,
  isCopilotOpen: false,

  setSearchQuery: (query) => set({ searchQuery: query }),
  setSortBy: (sort) => set({ sortBy: sort }),
  setStatusFilter: (filter) => set({ statusFilter: filter }),
  setViewArchived: (archived) => set({ viewArchived: archived }),
  setActiveModal: (modal) => set({ activeModal: modal }),
  setSidebarCollapsed: (collapsed) => set({ isSidebarCollapsed: collapsed }),
  toggleSidebarCollapsed: () => set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),
  setCopilotOpen: (open) => set({ isCopilotOpen: open }),
  toggleCopilot: () => set((state) => ({ isCopilotOpen: !state.isCopilotOpen })),
}))
