import Icon, { checkCirclePath, circleShapes, progressCircleShapes } from '../../components/Icon'
import type { Task, TaskStatus } from '../../services/flows'
import type { TaskRun } from './progress'
import TaskCard from './TaskCard'

// "Doing" is the accent: it is work in motion (DESIGN.md).
const columns = {
  todo: {
    label: 'To do',
    icon: circleShapes,
    iconClass: 'text-muted',
    empty: 'Nothing waits to start.',
  },
  doing: {
    label: 'Doing',
    icon: progressCircleShapes,
    iconClass: 'text-brand-soft',
    empty: 'Run a task, its wave or all waves.',
  },
  done: {
    label: 'Done',
    icon: <path d={checkCirclePath} />,
    iconClass: 'text-emerald-400',
    empty: 'Finished tasks show up here.',
  },
}

// One column of the board of a wave.
export default function TaskColumn({
  status,
  tasks,
  runOf,
  waitingOf,
  waitsForOf,
  onOpen,
}: {
  status: TaskStatus
  tasks: Task[]
  runOf: (taskId: string) => TaskRun
  waitingOf: (taskId: string) => boolean
  // The tasks that the task depends on and that are not done yet.
  waitsForOf: (taskId: string) => string[]
  onOpen: (taskId: string) => void
}) {
  const column = columns[status]

  return (
    <section
      aria-label={column.label}
      className={`flex min-h-32 min-w-0 flex-col gap-2 rounded-xl p-2 ${
        status === 'doing' && tasks.length > 0 ? 'bg-brand/6' : 'bg-well/70'
      }`}
    >
      <header className="flex items-center gap-2 px-1.5 pt-1">
        <Icon className={`size-4 ${column.iconClass}`}>{column.icon}</Icon>
        <h3 className="text-sm font-medium text-ink-2">{column.label}</h3>
        <span className="text-xs text-muted tabular-nums">{tasks.length}</span>
      </header>
      {tasks.length === 0 ? (
        <p className="flex flex-1 items-center justify-center px-3 py-4 text-center text-xs text-muted">
          {column.empty}
        </p>
      ) : (
        // A wave can have many tasks: the column scrolls by itself. The padding keeps the outlines.
        <ul className="scroll-minimal -m-1 flex max-h-[min(30rem,65dvh)] flex-col gap-1.5 overflow-x-hidden overflow-y-auto p-1 *:shrink-0">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              run={runOf(task.id)}
              waiting={waitingOf(task.id)}
              waitsFor={waitsForOf(task.id)}
              onOpen={() => onOpen(task.id)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
