import type { Task, Wave } from '../../services/flows'

export type WaveStatus = 'completed' | 'in-progress' | 'todo'

// Numbers shown for a wave or for a whole flow, derived from its tasks.
export function progressOf(tasks: Task[]) {
  const done = tasks.filter((task) => task.status === 'done').length
  const started = tasks.some((task) => task.status !== 'todo')
  const status: WaveStatus =
    tasks.length > 0 && done === tasks.length ? 'completed' : started ? 'in-progress' : 'todo'
  // A task that is half done counts as half. Rounded down: 100 only when everything is done.
  const sum = tasks.reduce(
    (total, task) => total + (task.status === 'done' ? 100 : (task.progress ?? 0)),
    0,
  )
  return {
    done,
    total: tasks.length,
    percent: tasks.length ? Math.floor(sum / tasks.length) : 0,
    status,
  }
}

// "Wave 01", "Wave 02"... by the place of the wave in the flow.
export function waveCode(index: number) {
  return `Wave ${String(index + 1).padStart(2, '0')}`
}

// What the card of a flow shows: its waves, how many are completed and the progress of its tasks.
export function flowStats(waves: Wave[]) {
  const { percent, total } = progressOf(waves.flatMap((wave) => wave.tasks))
  const completed = waves.filter((wave) => progressOf(wave.tasks).status === 'completed').length
  return { waves: waves.length, completed, percent, finished: total > 0 && percent === 100 }
}

// The tasks that the task depends on and that are not done yet: until there are none, it cannot
// start.
export function waitingFor(task: Task, tasks: Task[]) {
  const done = new Set(tasks.filter((item) => item.status === 'done').map((item) => item.id))
  return task.dependsOn.filter((id) => !done.has(id))
}

// "task 1.1", "tasks 1.1 and 1.2", "tasks 1.1, 1.2 and 1.3".
export function taskList(ids: string[]) {
  if (ids.length === 1) return `task ${ids[0]}`
  return `tasks ${ids.slice(0, -1).join(', ')} and ${ids.at(-1)}`
}

// What is happening to a task in the run of the flow.
export type TaskRun = 'running' | 'queued' | 'stopped' | undefined
