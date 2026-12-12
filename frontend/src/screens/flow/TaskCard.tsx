import Icon, { boltPath, checkPath, clockShapes, warningShapes } from '../../components/Icon'
import ProgressBar from '../../components/ProgressBar'
import Spinner from '../../components/Spinner'
import type { Task } from '../../services/flows'
import { taskList, type TaskRun } from './progress'

// A task: clicking it opens all its details (and its terminal, while it runs). Its status is the one
// of the plan, which only the provider changes.
export default function TaskCard({
  task,
  run,
  waiting,
  waitsFor,
  onOpen,
}: {
  task: Task
  run: TaskRun
  // The tasks that it depends on and that are not done yet: it cannot start before them.
  waitsFor: string[]
  // The provider is waiting for the user, in the terminal of the task.
  waiting: boolean
  onOpen: () => void
}) {
  const done = task.status === 'done'
  const look = waiting
    ? 'border-amber-400/55 bg-amber-400/6'
    : run === 'running'
      ? 'border-brand/45 bg-brand/6'
      : run === 'stopped'
        ? 'border-red-400/35 bg-surface-2'
        : 'border-line bg-surface-2 hover:border-line-strong hover:bg-[#1d2026]'

  return (
    <li
      className={`relative rounded-lg border px-3 py-2.5 transition-colors duration-150 has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-brand ${look}`}
    >
      {/* Its "after" covers the whole card, so a click anywhere on it opens the details. */}
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className={`flex w-full cursor-pointer items-start gap-2 text-left text-sm leading-snug outline-none after:absolute after:inset-0 after:rounded-lg ${done ? 'text-ink-2' : 'text-ink'}`}
      >
        <span className="mt-px shrink-0 font-mono text-xs text-muted">{task.id}</span>
        <span className="min-w-0 wrap-break-word">{task.title}</span>
        {done && (
          <Icon className="mt-0.5 ml-auto size-3.5 shrink-0 text-emerald-400">
            <path d={checkPath} />
          </Icon>
        )}
      </button>

      {/* Whether it can run at the same time as other tasks, or what it waits for. */}
      {!done && (
        <p
          className={`mt-1.5 flex items-center gap-1.5 text-xs ${
            waitsFor.length > 0 && !run ? 'text-amber-200/90' : 'text-muted'
          }`}
        >
          <Icon className="size-3 shrink-0">
            {task.dependsOn.length === 0 ? <path d={boltPath} /> : clockShapes}
          </Icon>
          <span className="min-w-0 wrap-break-word">
            {task.dependsOn.length === 0
              ? 'Independent · can run in parallel'
              : waitsFor.length > 0
                ? `Waits for ${taskList(waitsFor)}`
                : `After ${taskList(task.dependsOn)} · ready`}
          </span>
        </p>
      )}

      {task.status === 'doing' && task.progress > 0 && task.progress < 100 && (
        <ProgressBar value={task.progress} className="mt-2" />
      )}

      {waiting && (
        <p
          role="status"
          className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-200"
        >
          <Icon className="size-3.5">{warningShapes}</Icon>
          Waiting for you · open to answer
        </p>
      )}
      {run === 'running' && !waiting && (
        <p role="status" className="mt-2 flex items-center gap-1.5 text-xs text-brand-soft">
          <Spinner className="size-3" />
          Running · open to watch
        </p>
      )}
      {run === 'queued' && <p className="mt-2 text-xs text-muted">Queued</p>}
      {run === 'stopped' && (
        <p className="mt-2 text-xs text-red-300">Stopped before finishing · open to see why</p>
      )}

      {task.tags.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1">
          {task.tags.map((tag) => (
            <li key={tag} className="rounded bg-white/6 px-1.5 py-px text-[0.65rem] text-ink-2">
              {tag}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
