import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import ActionMenu from '../../components/ActionMenu'
import Icon, {
  chevronRightPath,
  clockShapes,
  pencilPath,
  trashPath,
  warningShapes,
} from '../../components/Icon'
import Pill from '../../components/Pill'
import ProgressRing from '../../components/ProgressRing'
import type { Flow } from '../../services/flows'
import { useActiveRuns } from '../../services/run'
import { timeAgo } from '../../services/time'
import { flowStats } from '../flow/progress'
import { summary } from './summary'

// Where the flow is, in one label: the one thing to know before opening it.
function PlanStatus({
  flow,
  planning,
  running,
  prompting,
}: {
  flow: Flow
  planning: boolean
  running: boolean
  // A prompt is being run on the flow.
  prompting: boolean
}) {
  const finished = !flow.approved && flowStats(flow.waves).finished
  if (prompting && !running && !planning)
    return (
      <Pill tone="brand" spinning role="status">
        Running prompt
      </Pill>
    )
  if (running)
    return (
      <Pill tone="brand" spinning role="status">
        Running
      </Pill>
    )
  if (planning)
    return (
      <Pill tone="brand" spinning role="status">
        Planning
      </Pill>
    )
  if (finished)
    return (
      <Pill tone="warn" icon={clockShapes}>
        Review changes
      </Pill>
    )
  if (!flow.approved && flow.waves.length > 0 && !flow.planApproved) {
    return (
      <Pill tone="warn" icon={warningShapes}>
        Approve plan
      </Pill>
    )
  }
  // Completed says nothing here: the ring holds a check, and the tab is called Completed.
  if (flow.approved) return null
  if (flow.waves.length === 0) return <Pill>No plan yet</Pill>
  return null
}

// A flow in the list of a project: the whole row opens it.
export default function FlowCard({
  projectId,
  flow,
  index,
  selected,
  onSelect,
  onEdit,
  onDelete,
}: {
  projectId: string
  flow: Flow
  // Its place in the list, for the order in which the rows come in.
  index: number
  selected: boolean
  onSelect: (selected: boolean) => void
  onEdit: () => void
  onDelete: () => void
}) {
  const stats = flowStats(flow.waves)
  const tasks = flow.waves.flatMap((wave) => wave.tasks)
  const doneTasks = tasks.filter((task) => task.status === 'done').length
  const { data: active = [] } = useActiveRuns()
  const runs = active.filter((run) => run.projectId === projectId && run.flowId === flow.id)
  const description = flow.description.trim() ? summary(flow.description) : ''

  return (
    <li
      style={{ '--i': index } as CSSProperties}
      className={`group relative flex items-center gap-4 rounded-xl border bg-surface px-4 py-3 transition-colors duration-150 hover:bg-surface-2 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-brand ${
        selected ? 'border-brand/60' : 'border-line hover:border-line-strong'
      }`}
    >
      {/* Above the link's cover. The padding makes it easier to hit than the box alone. */}
      <label className="relative z-10 -m-2 flex shrink-0 cursor-pointer p-2">
        <input
          type="checkbox"
          checked={selected}
          onChange={(event) => onSelect(event.target.checked)}
          aria-label={`Select ${flow.name}`}
        />
      </label>

      <ProgressRing percent={stats.percent} done={flow.approved} />

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          {/* Its "after" covers the whole row: a click anywhere on it opens the flow. */}
          <Link
            to={`/projects/${projectId}/flows/${encodeURIComponent(flow.id)}`}
            className="min-w-0 truncate font-semibold text-ink outline-none after:absolute after:inset-0 after:rounded-xl"
          >
            {flow.name}
          </Link>
          {runs.some((run) => run.waiting) && (
            <Pill tone="urgent" icon={warningShapes}>
              Needs you
            </Pill>
          )}
          {flow.stoppedWithError && (
            <Pill tone="danger" icon={warningShapes}>
              Stopped with an error
            </Pill>
          )}
          {/* While a provider waits for the user, "Needs you" says it all. */}
          {!runs.some((run) => run.waiting) && (
            <PlanStatus
              flow={flow}
              planning={runs.some((run) => run.kind === 'plan')}
              running={runs.some((run) => run.kind !== 'plan' && run.kind !== 'action')}
              prompting={runs.some((run) => run.kind === 'action')}
            />
          )}
        </div>
        {description && <p className="mt-0.5 truncate text-sm text-ink-2">{description}</p>}
        <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted tabular-nums">
          {stats.waves > 0 ? (
            <>
              <span>
                {stats.waves} {stats.waves === 1 ? 'wave' : 'waves'}
              </span>
              <span>
                {doneTasks} of {tasks.length} tasks done
              </span>
            </>
          ) : null}
          <span>Updated {timeAgo(flow.updatedAt)}</span>
        </p>
      </div>

      {/* Only the menu is above the link's cover: the arrow beside it opens the flow too. */}
      <div className="flex shrink-0 items-center gap-1">
        <div className="relative z-10">
          <ActionMenu
            label={`More options for ${flow.name}`}
            items={[
              { label: 'Edit', icon: <path d={pencilPath} />, onSelect: onEdit },
              { label: 'Delete', icon: <path d={trashPath} />, onSelect: onDelete, danger: true },
            ]}
          />
        </div>
        <Icon className="size-4 text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-ink-2">
          <path d={chevronRightPath} />
        </Icon>
      </div>
    </li>
  )
}
