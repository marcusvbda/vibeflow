import Button from '../../components/Button'
import Icon, {
  chevronRightPath,
  playPath,
  replanShapes,
  warningShapes,
} from '../../components/Icon'
import ProgressBar from '../../components/ProgressBar'
import type { TaskStatus, Wave } from '../../services/flows'
import { progressOf, type TaskRun } from './progress'
import TaskColumn from './TaskColumn'
import WaveStatusPill from './WaveStatusPill'

const statuses: TaskStatus[] = ['todo', 'doing', 'done']

// A wave: the header (always visible) and, when open, the board with its tasks. The board grows
// out of the header (DESIGN.md, Motion), so it is always there, inert while closed.
export default function WaveSection({
  wave,
  index,
  code,
  open,
  onToggleOpen,
  onOpenTask,
  runOf,
  waitingOf,
  waitsForOf,
  blockedBy,
  onRun,
  onStop,
  onDismiss,
  onReplan,
}: {
  wave: Wave
  // Its place in the flow: "W01" in the header, the flow's typographic voice.
  index: number
  // "Wave 01": its name in sentences and for screen readers.
  code: string
  open: boolean
  onToggleOpen: () => void
  onOpenTask: (taskId: string) => void
  runOf: (taskId: string) => TaskRun
  // Whether the provider of the task is waiting for the user.
  waitingOf: (taskId: string) => boolean
  // The tasks that the task depends on and that are not done yet.
  waitsForOf: (taskId: string) => string[]
  // Why the wave cannot be run now.
  blockedBy: string | undefined
  onRun: () => void
  // Stops what is running or waiting its turn in the wave.
  onStop: () => void
  // Clears the notice of a task whose run stopped.
  onDismiss: (taskId: string) => void
  // Opens the replan of the wave. None while the plan cannot be changed.
  onReplan?: () => void
}) {
  const { done, total, percent, status } = progressOf(wave.tasks)
  const name = `${code} · ${wave.title}`
  const bodyId = `${wave.id}-board`
  const running = wave.tasks.filter((task) => runOf(task.id) === 'running')
  const queued = wave.tasks.some((task) => runOf(task.id) === 'queued')
  const waiting = running.some((task) => waitingOf(task.id))
  // What a run of the wave would do now: not what is done, running or waiting its turn.
  const runnable = wave.tasks.some(
    (task) => task.status !== 'done' && !['running', 'queued'].includes(runOf(task.id) ?? ''),
  )
  const stopped = wave.tasks.find((task) => runOf(task.id) === 'stopped')
  const short = `W${String(index + 1).padStart(2, '0')}`

  return (
    <li
      className={`overflow-hidden rounded-2xl border bg-surface transition-colors duration-200 ${
        waiting ? 'border-amber-400/45' : running.length > 0 ? 'border-brand/40' : 'border-line'
      }`}
    >
      {/* A click anywhere in the header opens and closes the wave, except on its buttons. The
          keyboard does it with the button of the title. */}
      <div
        onClick={(event) => {
          if (!(event.target as Element).closest('button')) onToggleOpen()
        }}
        className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 transition-colors hover:bg-white/2 sm:px-4"
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={name}
          onClick={onToggleOpen}
          className="flex min-w-0 flex-1 basis-60 cursor-pointer items-center gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-brand"
        >
          <Icon
            className={`size-4 shrink-0 text-muted transition-transform duration-200 ease-out-soft ${open ? 'rotate-90' : ''}`}
          >
            <path d={chevronRightPath} />
          </Icon>
          <span
            className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-xs font-medium ${
              status === 'completed'
                ? 'bg-emerald-400/10 text-emerald-300'
                : 'bg-white/6 text-ink-2'
            }`}
          >
            {short}
          </span>
          <h2 className="min-w-0 truncate font-semibold text-ink" title={wave.title}>
            {wave.title}
          </h2>
        </button>

        <WaveStatusPill
          status={status}
          running={running.map((task) => task.id)}
          waiting={waiting}
        />

        {/* The progress is always the last thing, at the right edge, so that the bars of all the
            waves line up. The buttons come before it. */}
        <div className="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-2">
          {(running.length > 0 || queued) && (
            <Button variant="secondary" onClick={onStop} aria-label={`Stop ${name}`} size="sm">
              Stop
            </Button>
          )}
          {onReplan && (
            <Button variant="secondary" onClick={onReplan} aria-label={`Replan ${name}`} size="sm">
              <Icon className="size-3.5">{replanShapes}</Icon>
              Replan
            </Button>
          )}
          {runnable && (
            <Button
              variant="secondary"
              onClick={onRun}
              disabled={blockedBy !== undefined}
              aria-label={`Run ${name}`}
              title={blockedBy}
              size="sm"
            >
              <Icon className="size-3.5">
                <path d={playPath} />
              </Icon>
              Run wave
            </Button>
          )}
          <div className="flex items-center gap-3">
            <span className="w-10 text-right text-xs text-muted tabular-nums">
              {done}/{total}
            </span>
            <ProgressBar value={percent} label={false} className="w-24 sm:w-32" />
          </div>
        </div>
      </div>

      {stopped && (
        <div className="flex flex-wrap items-center gap-3 border-t border-red-400/15 bg-red-400/6 px-4 py-2 text-sm">
          <Icon className="size-4 shrink-0 text-red-300">{warningShapes}</Icon>
          <p role="alert" className="min-w-0 flex-1 text-red-200">
            Task {stopped.id} stopped before finishing. Open it to see its terminal.
          </p>
          <Button variant="secondary" size="sm" onClick={() => onDismiss(stopped.id)}>
            Dismiss
          </Button>
        </div>
      )}

      <div id={bodyId} className="grow-rows" data-open={open || undefined} inert={!open}>
        <div>
          <div className="grid items-start gap-3 border-t border-line p-3 lg:grid-cols-3">
            {statuses.map((taskStatus) => (
              <TaskColumn
                key={taskStatus}
                status={taskStatus}
                tasks={wave.tasks.filter((task) => task.status === taskStatus)}
                runOf={runOf}
                waitingOf={waitingOf}
                waitsForOf={waitsForOf}
                onOpen={onOpenTask}
              />
            ))}
          </div>
        </div>
      </div>
    </li>
  )
}
