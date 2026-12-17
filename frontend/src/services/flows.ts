import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useToastStore } from '../stores/toast'
import { api, apiJson } from './backend'

export type TaskStatus = 'todo' | 'doing' | 'done'

export interface Step {
  text: string
  done: boolean
}

export interface Task {
  // Its place in the plan, such as "1.2" (the second task of the first wave).
  id: string
  title: string
  tags: string[]
  status: TaskStatus
  // How much of the task is done, from 0 to 100.
  progress: number
  // Markdown: what to do, with what is needed to do it.
  guidance: string
  steps: Step[]
  doneWhen: string[]
  // "validation", "change request" or empty.
  type: string
  // Of a task that a validation added: "new finding", or "rework of task 1.2".
  origin: string
  // What a validation found: "approved", "rejected" or empty.
  result: string
  // The tasks that must be done before this one can start. Empty: it is independent, and can
  // run at the same time as other tasks.
  dependsOn: string[]
}

export interface Wave {
  id: string
  title: string
  goal: string
  tasks: Task[]
}

export interface Flow {
  // Also the name of its folder inside the flows folder of the project.
  id: string
  name: string
  // Markdown.
  description: string
  waves: Wave[]
  // When the plan was written. A new value means that the waves changed.
  planUpdatedAt: string | null
  // Which plan this is, and whether the user approved it. Nothing runs before that.
  planVersion: string | null
  planApproved: boolean
  // The user approved the code that the flow changed: only then it is completed.
  approved: boolean
  // A run stopped with an error and nothing took it up again.
  stoppedWithError: boolean
  createdAt: string
  updatedAt: string
}

export interface FlowFields {
  name: string
  description: string
}

const flowsKey = (projectId: string) => ['flows', projectId] as const
const flowKey = (projectId: string, flowId: string) => ['flows', projectId, flowId] as const
const flowsUrl = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/flows`

// The flows of a project, in the same cache as the list of the project (the command palette
// reads the flows of every project with it).
export const flowsQuery = (projectId: string) => ({
  queryKey: flowsKey(projectId),
  queryFn: () => api<Flow[]>(flowsUrl(projectId)),
})

export function useFlows(projectId: string) {
  return useQuery({
    ...flowsQuery(projectId),
    // Runs go on while the list is open: the status of each card follows them.
    refetchInterval: 3000,
  })
}

export function useFlow(projectId: string, flowId: string) {
  return useQuery({
    queryKey: flowKey(projectId, flowId),
    queryFn: () => api<Flow>(`${flowsUrl(projectId)}/${encodeURIComponent(flowId)}`),
    enabled: projectId !== '',
    retry: false,
  })
}

// The plan as it is written. "updatedAt" is in the key, so that a new plan is read again.
export function usePlanDocument(
  projectId: string,
  flowId: string,
  updatedAt: string | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['plan', projectId, flowId, updatedAt],
    queryFn: () =>
      api<{ markdown: string }>(`${flowsUrl(projectId)}/${encodeURIComponent(flowId)}/plan`),
    enabled,
    placeholderData: keepPreviousData,
  })
}

// Creates a flow, or changes the one with "id". The list is loaded again, so it shows the change.
export function useSaveFlow(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, fields }: { id?: string; fields: FlowFields }) =>
      id
        ? apiJson<Flow>(`${flowsUrl(projectId)}/${encodeURIComponent(id)}`, 'PUT', fields)
        : apiJson<Flow>(flowsUrl(projectId), 'POST', fields),
    onSuccess: (flow, { id }) => {
      // The folder of a flow has its name, so a new name is a new id.
      if (id && id !== flow.id) queryClient.removeQueries({ queryKey: flowKey(projectId, id) })
      queryClient.setQueryData(flowKey(projectId, flow.id), flow)
      return queryClient.invalidateQueries({ queryKey: flowsKey(projectId), exact: true })
    },
  })
}

// Approves the plan that the user read: its waves and tasks can then run.
export function useApprovePlan(projectId: string, flowId: string) {
  const queryClient = useQueryClient()
  const showToast = useToastStore((state) => state.show)
  return useMutation({
    mutationFn: (version: string) =>
      apiJson<Flow>(`${flowsUrl(projectId)}/${encodeURIComponent(flowId)}/plan/approval`, 'POST', {
        version,
      }),
    onSuccess: (flow) => queryClient.setQueryData(flowKey(projectId, flowId), flow),
    onError: (error) => {
      showToast({ tone: 'error', title: 'Could not approve the plan', description: error.message })
      return queryClient.invalidateQueries({ queryKey: flowKey(projectId, flowId) })
    },
  })
}

// Deletes flows and their folders, one at a time. One that fails does not stop the others.
export function useDeleteFlows(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const failed: { id: string; message: string }[] = []
      for (const id of ids) {
        try {
          await api<void>(`${flowsUrl(projectId)}/${encodeURIComponent(id)}`, { method: 'DELETE' })
          queryClient.removeQueries({ queryKey: flowKey(projectId, id) })
        } catch (error) {
          failed.push({ id, message: (error as Error).message })
        }
      }
      return failed
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: flowsKey(projectId), exact: true }),
  })
}
