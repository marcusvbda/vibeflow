import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, apiJson } from './backend'

// A note of the memory: what every run of every project reads, as additional context.
export interface MemoryItem {
  // The name of its file, without ".md". It is also its title.
  id: string
  title: string
  // Markdown.
  content: string
  updatedAt: string
}

export interface MemoryFields {
  title: string
  content: string
}

const key = ['memory'] as const
const url = '/api/memory'

export function useMemory() {
  return useQuery({ queryKey: key, queryFn: () => api<MemoryItem[]>(url) })
}

// Creates a note, or changes the one with "id". The list is loaded again, so it shows it.
export function useSaveMemory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, fields }: { id?: string; fields: MemoryFields }) =>
      id
        ? apiJson<MemoryItem>(`${url}/${encodeURIComponent(id)}`, 'PUT', fields)
        : apiJson<MemoryItem>(url, 'POST', fields),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}

export function useDeleteMemory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>(`${url}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}
