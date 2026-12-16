import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, apiJson } from './backend'
import { bootstrapKey } from './bootstrap'

export interface ProjectFields {
  name: string
  description: string
  path: string
}

// What waits for the user in a project.
export interface Pending {
  projectId: string
  // Providers that wait for an answer.
  attention: number
  // Flows whose plan, or whose finished work, waits to be approved.
  plans: number
  changes: number
  // Flows and actions with a run that stopped with an error.
  stopped: number
  // Its flows: those a provider works on now, those still open, and those completed.
  flowsRunning: number
  flowsPending: number
  flowsCompleted: number
  // Prompts running now, on the project or on any of its flows.
  promptsRunning: number
}

export function usePending() {
  return useQuery({
    queryKey: ['pending'],
    queryFn: () => api<Pending[]>('/api/projects/pending'),
    refetchInterval: 3000,
  })
}

// Every call answers with the new settings, which replace the ones in the cache, so every
// screen shows the change at once.
function useSettingsMutation<V>(fn: (variables: V) => Promise<unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (settings) => queryClient.setQueryData(bootstrapKey, settings),
  })
}

// Creates a project, or changes the one with "id".
export function useSaveProject() {
  return useSettingsMutation(({ id, fields }: { id?: string; fields: ProjectFields }) =>
    id
      ? apiJson(`/api/projects/${encodeURIComponent(id)}`, 'PUT', fields)
      : apiJson('/api/projects', 'POST', fields),
  )
}

// Removes the project from VibeFlow. Its folders stay on the disk.
export function useDeleteProject() {
  return useSettingsMutation((id: string) =>
    api(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  )
}
