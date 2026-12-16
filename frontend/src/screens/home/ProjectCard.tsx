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
import Monogram from '../../components/Monogram'
import PathChip from '../../components/PathChip'
import PendingTag from '../../components/PendingTag'
import Pill from '../../components/Pill'
import type { SavedProject } from '../../services/bootstrap'
import type { Pending } from '../../services/projects'

// A project in the list: the whole row opens it. What waits for the user in it is said on the
// row, so the list is also the place to see where to go next.
export default function ProjectCard({
  project,
  index,
  pending,
  onEdit,
  onDelete,
}: {
  project: SavedProject
  // Its place in the list, for the order in which the rows come in.
  index: number
  // What waits for the user in the project.
  pending?: Pending
  onEdit: () => void
  onDelete: () => void
}) {
  const { attention = 0, plans = 0, changes = 0, stopped = 0 } = pending ?? {}
  const { flowsRunning = 0, flowsPending = 0, flowsCompleted = 0 } = pending ?? {}
  const { promptsRunning = 0 } = pending ?? {}
  // Its flows in numbers: only what it has, in the order of the tabs of the project.
  const counts = [
    [flowsRunning, 'running'],
    [flowsPending, 'pending'],
    [flowsCompleted, 'completed'],
  ].filter(([count]) => count) as [number, string][]

  return (
    <li
      style={{ '--i': index } as CSSProperties}
      className="group relative flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-line bg-surface px-4 py-3.5 transition-colors duration-150 hover:border-line-strong hover:bg-surface-2 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-brand"
    >
      <Monogram name={project.name} />
      <div className="min-w-0 flex-1 basis-56">
        {/* Its "after" covers the whole row: a click anywhere on it opens the project. */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <Link
            to={`/projects/${project.id}`}
            className="min-w-0 truncate text-base font-semibold text-ink outline-none after:absolute after:inset-0 after:rounded-xl"
          >
            {project.name}
          </Link>
          {(flowsRunning > 0 || promptsRunning > 0) && (
            <Pill tone="brand" spinning role="status">
              {flowsRunning > 0
                ? 'Running'
                : promptsRunning === 1
                  ? 'Running prompt'
                  : 'Running prompts'}
            </Pill>
          )}
        </div>
        {project.description && (
          <p className="truncate text-sm text-muted">{project.description}</p>
        )}
        {/* Only the path: a click on it opens the project too (it is copied from the project). */}
        <div className="mt-1 max-w-full">
          <PathChip path={project.path} label={`${project.name} project folder`} copy={false} />
        </div>
        {pending && (
          <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted tabular-nums">
            {counts.length === 0 ? (
              <span>No flows yet</span>
            ) : (
              <>
                <span>
                  {flowsRunning + flowsPending + flowsCompleted}{' '}
                  {flowsRunning + flowsPending + flowsCompleted === 1 ? 'flow' : 'flows'}
                </span>
                {counts.map(([count, label]) => (
                  <span key={label}>
                    {count} {label}
                  </span>
                ))}
              </>
            )}
          </p>
        )}
      </div>

      {attention + plans + changes + stopped > 0 && (
        <div className="flex flex-wrap justify-end gap-1.5">
          {attention > 0 && (
            <PendingTag tone="urgent" icon={warningShapes}>
              Needs you{attention > 1 && ` (${attention})`}
            </PendingTag>
          )}
          {stopped > 0 && (
            <PendingTag tone="error" icon={warningShapes}>
              Stopped with an error{stopped > 1 && ` (${stopped})`}
            </PendingTag>
          )}
          {plans > 0 && (
            <PendingTag icon={warningShapes}>
              {plans === 1 ? 'Plan to approve' : `${plans} plans to approve`}
            </PendingTag>
          )}
          {changes > 0 && (
            <PendingTag icon={clockShapes}>
              {changes === 1 ? 'Changes to review' : `${changes} flows to review`}
            </PendingTag>
          )}
        </div>
      )}

      {/* Only the menu is above the link's cover: the arrow beside it opens the project too. */}
      <div className="flex items-center gap-1">
        <div className="relative z-10">
          <ActionMenu
            label={`More options for ${project.name}`}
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
