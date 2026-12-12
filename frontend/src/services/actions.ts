import { api, apiJson } from './backend'
import type { RunChoice } from './runOptions'

export type RunKind = 'plan' | 'all' | 'wave' | 'task' | 'action'

// A run of a flow (the planning, or the tasks of a wave, or one task), or of an action on a
// project. There can be several.
export interface RunStatus {
  id: string
  status: 'running' | 'done' | 'failed'
  kind: RunKind
  // The wave or the task that was asked to run.
  target: string
  // The name of the action.
  title: string
  // The task that is being done (or where the run stopped), and all the tasks of the run. Of a
  // run of a wave or of all the waves: no task, and the tasks that wait to start.
  task: string
  queue: string[]
  // Of a run of a wave or of all the waves: the tasks that it is doing now, each in a run of its
  // own.
  doing: string[]
  // Of a task started by a run of a wave or of all the waves: that run.
  parent: string
  exitCode: number | null
  startedAt: string
  // The provider works in a terminal inside the app, which can be shown.
  terminal: boolean
  // The terminal is waiting for the user: to answer a question, or to allow something.
  waiting: boolean
  // The user asked to stop after the tasks that are being done.
  finishing: boolean
}

// A run that is going on now, in any flow or project.
export interface ActiveRun {
  projectId: string
  // Empty for an action.
  flowId: string
  kind: RunKind
  task: string
  title: string
  waiting: boolean
}

// A saved action, or a text written only for this time.
export type ActionToRun = { actionId: string } | { content: string }

const actionRunsUrl = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/runs`

const runsUrl = (projectId: string, flowId: string) =>
  `/api/projects/${encodeURIComponent(projectId)}/flows/${encodeURIComponent(flowId)}/runs`

const run = (
  projectId: string,
  flowId: string,
  kind: RunKind,
  target: string,
  choice: RunChoice,
  feedback = '',
) => apiJson<RunStatus>(runsUrl(projectId, flowId), 'POST', { kind, target, feedback, ...choice })

// What the buttons of the app call. The prompts are not here: the backend builds them from the
// files of the project, and the text of each one is in backend/prompts/.
export const actions = {
  // Opens a terminal that runs the provider with the model and the effort that were chosen. The
  // provider writes the plan of the flow (plan.md) and the terminal closes when it ends.
  plan: (projectId: string, flowId: string, choice: RunChoice) =>
    run(projectId, flowId, 'plan', '', choice),

  // Plans again: the provider changes the plan that is there as "feedback" says. All of it, or
  // only the wave or the task in "target".
  replan: (
    projectId: string,
    flowId: string,
    target: string,
    choice: RunChoice,
    feedback: string,
  ) => run(projectId, flowId, 'plan', target, choice, feedback),

  // Does the tasks of all the waves that are left. Those that do not depend on each other run at
  // the same time, each in a terminal of its own; the others start when what they depend on is
  // done.
  runAll: (projectId: string, flowId: string, choice: RunChoice) =>
    run(projectId, flowId, 'all', '', choice),

  // Does the tasks of the wave that are left, as "runAll" does.
  runWave: (projectId: string, flowId: string, waveId: string, choice: RunChoice) =>
    run(projectId, flowId, 'wave', waveId, choice),

  runTask: (projectId: string, flowId: string, taskId: string, choice: RunChoice) =>
    run(projectId, flowId, 'task', taskId, choice),

  // Carries out an action that the user wrote, on the project.
  // Without a flow, on the project. With one, its prompt also has the flow and its tasks.
  runAction: (projectId: string, flowId: string, what: ActionToRun, choice: RunChoice) =>
    apiJson<RunStatus>(
      flowId ? runsUrl(projectId, flowId).replace(/runs$/, 'actions') : actionRunsUrl(projectId),
      'POST',
      { ...what, ...choice },
    ),

  stopAction: (projectId: string, runId: string) =>
    api<RunStatus[]>(`${actionRunsUrl(projectId)}/${runId}`, { method: 'DELETE' }),

  // Lets the tasks that are being done end, and starts no other task after them.
  finish: (projectId: string, flowId: string, runId: string) =>
    api<RunStatus[]>(`${runsUrl(projectId, flowId)}/${runId}/finish`, { method: 'POST' }),

  // Stops a run, or forgets how it ended.
  stop: (projectId: string, flowId: string, runId: string) =>
    api<RunStatus[]>(`${runsUrl(projectId, flowId)}/${runId}`, { method: 'DELETE' }),
}

export function fetchRuns(projectId: string, flowId: string) {
  return api<RunStatus[]>(runsUrl(projectId, flowId))
}

export function fetchActionRuns(projectId: string) {
  return api<RunStatus[]>(actionRunsUrl(projectId))
}

// What to tell before one more provider starts, while others are working.
export function activeRunsWarning(active: ActiveRun[]) {
  if (active.length === 0) return undefined
  const listed = active
    .map((item) =>
      item.kind === 'action'
        ? `action ${item.title}`
        : `${item.task ? `task ${item.task}` : 'planning'} of ${item.flowId}`,
    )
    .join(', ')
  return `Already running in the background: ${listed}. Providers that work at the same time can change the same files and undo each other's work.`
}

export function fetchActiveRuns() {
  return api<ActiveRun[]>('/api/runs/active')
}
