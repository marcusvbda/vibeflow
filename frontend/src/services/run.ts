import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useToastStore } from '../stores/toast'
import {
  actions,
  fetchActionRuns,
  fetchActiveRuns,
  fetchRuns,
  type ActionToRun,
  type RunKind,
  type RunStatus,
} from './actions'
import type { RunChoice } from './runOptions'

const runsKey = (projectId: string, flowId: string) => ['runs', projectId, flowId] as const

// How the runs of the flow are going. While a provider works it asks again every moment, so the
// screen notices when it moves on to the next task and when it ends.
export function useRuns(projectId: string, flowId: string) {
  return useQuery({
    queryKey: runsKey(projectId, flowId),
    queryFn: () => fetchRuns(projectId, flowId),
    refetchInterval: (query) =>
      query.state.data?.some((run) => run.status === 'running') ? 2000 : false,
  })
}

export interface RunOrder {
  kind: RunKind
  // The id of the wave or of the task. To plan, the one to replan: empty for all of it.
  target: string
  choice: RunChoice
  // What to change in the plan, to plan again.
  feedback?: string
}

export function useStartRun(projectId: string, flowId: string) {
  const queryClient = useQueryClient()
  const showToast = useToastStore((state) => state.show)
  return useMutation({
    mutationFn: ({ kind, target, choice, feedback }: RunOrder) =>
      kind === 'all'
        ? actions.runAll(projectId, flowId, choice)
        : kind === 'wave'
          ? actions.runWave(projectId, flowId, target, choice)
          : kind === 'task'
            ? actions.runTask(projectId, flowId, target, choice)
            : feedback
              ? actions.replan(projectId, flowId, target, choice, feedback)
              : actions.plan(projectId, flowId, choice),
    // The older runs that ended may be gone: the whole list is asked again.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: runsKey(projectId, flowId) }),
    onError: (error) =>
      showToast({ tone: 'error', title: 'Could not start', description: error.message }),
  })
}

// Stops a run, or clears how it ended.
export function useStopRun(projectId: string, flowId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (runId: string) => actions.stop(projectId, flowId, runId),
    onSuccess: (runs: RunStatus[]) => queryClient.setQueryData(runsKey(projectId, flowId), runs),
  })
}

// Stops a run after the task that it is doing.
export function useFinishRun(projectId: string, flowId: string) {
  const queryClient = useQueryClient()
  const showToast = useToastStore((state) => state.show)
  return useMutation({
    mutationFn: (runId: string) => actions.finish(projectId, flowId, runId),
    onSuccess: (runs: RunStatus[]) => queryClient.setQueryData(runsKey(projectId, flowId), runs),
    onError: (error) =>
      showToast({ tone: 'error', title: 'Could not stop', description: error.message }),
  })
}

// What is running now, in every flow and project.
export function useActiveRuns() {
  return useQuery({ queryKey: ['active-runs'], queryFn: fetchActiveRuns, refetchInterval: 3000 })
}

// The actions are run on the project, or on one of its flows ("flowId"). Those of a flow are
// among its other runs.
const actionRunsKey = (projectId: string, flowId: string) =>
  flowId ? runsKey(projectId, flowId) : (['action-runs', projectId] as const)

// How the actions that were run are going.
export function useActionRuns(projectId: string, flowId = '') {
  return useQuery({
    queryKey: actionRunsKey(projectId, flowId),
    queryFn: () => (flowId ? fetchRuns(projectId, flowId) : fetchActionRuns(projectId)),
    select: (runs: RunStatus[]) => runs.filter((run) => run.kind === 'action'),
    refetchInterval: (query) =>
      query.state.data?.some((run) => run.status === 'running') ? 2000 : false,
  })
}

export function useStartAction(projectId: string, flowId = '') {
  const queryClient = useQueryClient()
  const showToast = useToastStore((state) => state.show)
  return useMutation({
    mutationFn: ({ what, choice }: { what: ActionToRun; choice: RunChoice }) =>
      actions.runAction(projectId, flowId, what, choice),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['active-runs'] })
      void queryClient.invalidateQueries({ queryKey: ['pending'] })
      return queryClient.invalidateQueries({ queryKey: actionRunsKey(projectId, flowId) })
    },
    onError: (error) =>
      showToast({ tone: 'error', title: 'Could not start', description: error.message }),
  })
}

export function useStopActionRun(projectId: string, flowId = '') {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (runId: string) =>
      flowId ? actions.stop(projectId, flowId, runId) : actions.stopAction(projectId, runId),
    onSuccess: (runs: RunStatus[]) => {
      queryClient.setQueryData(actionRunsKey(projectId, flowId), runs)
      void queryClient.invalidateQueries({ queryKey: ['active-runs'] })
      void queryClient.invalidateQueries({ queryKey: ['pending'] })
    },
  })
}
