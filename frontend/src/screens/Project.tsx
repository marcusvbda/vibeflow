import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import ActionMenu from '../components/ActionMenu'
import Button from '../components/Button'
import ConfirmDialog from '../components/ConfirmDialog'
import EmptyState from '../components/EmptyState'
import Icon, {
  checkCirclePath,
  nodesShapes,
  pencilPath,
  plusPath,
  searchShapes,
  trashPath,
} from '../components/Icon'
import Loading from '../components/Loading'
import NotFound from '../components/NotFound'
import PageShell from '../components/PageShell'
import PathChip from '../components/PathChip'
import SearchInput from '../components/SearchInput'
import Segmented from '../components/Segmented'
import TerminalButton from '../components/TerminalButton'
import { useBootstrap, type SavedProject } from '../services/bootstrap'
import { useFlows, type Flow } from '../services/flows'
import { useDeleteProject } from '../services/projects'
import { useActiveRuns } from '../services/run'
import { useToastStore } from '../stores/toast'
import ProjectDialog from './home/ProjectDialog'
import ContextBase from './project/ContextBase'
import DeleteFlowDialog from './project/DeleteFlowDialog'
import FlowCard from './project/FlowCard'
import FlowDialog from './project/FlowDialog'
import RunAction from './project/RunAction'

type Tab = 'open' | 'completed'

function ProjectView({ project, workspaceDir }: { project: SavedProject; workspaceDir: string }) {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState<Tab>('open')
  // The window to create or edit a flow: closed (null), or open with the flow to edit
  // (flow: null to create a new one).
  const [dialog, setDialog] = useState<{ flow: Flow | null } | null>(null)
  // The flows that the delete window asks about.
  const [deleting, setDeleting] = useState<Flow[]>([])
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  const [editingProject, setEditingProject] = useState(false)
  const [deletingProject, setDeletingProject] = useState(false)
  const removeProject = useDeleteProject()
  const showToast = useToastStore((state) => state.show)
  const { data, isPending, error } = useFlows(project.id)

  // The list is small and local: it is filtered on every key, with no wait.
  const query = search.trim().toLowerCase()
  const found = (data ?? []).filter((flow) =>
    `${flow.name} ${flow.description}`.toLowerCase().includes(query),
  )
  // A flow is completed when the user approved what it changed, with all its tasks done. The
  // search applies to both tabs. The ones touched last come first.
  const byRecent = (a: Flow, b: Flow) => b.updatedAt.localeCompare(a.updatedAt)
  const byTab = {
    open: found.filter((flow) => !flow.approved).sort(byRecent),
    completed: found.filter((flow) => flow.approved).sort(byRecent),
  }
  const flows = byTab[tab]
  // Only what is on the screen counts as selected: a flow that the search hides is not deleted.
  const selected = flows.filter((flow) => checked.has(flow.id))
  const allSelected = selected.length > 0 && selected.length === flows.length

  function select(id: string, on: boolean) {
    const next = new Set(checked)
    if (on) next.add(id)
    else next.delete(id)
    setChecked(next)
  }
  // The tabs with a flow where something runs (a plan, tasks or a prompt). The search does not
  // hide it: what runs is still running.
  const { data: active = [] } = useActiveRuns()
  const busy = new Set(
    active.filter((run) => run.projectId === project.id).map((run) => run.flowId),
  )
  const runningIn = (completed: boolean) =>
    (data ?? []).some((flow) => flow.approved === completed && busy.has(flow.id))

  // Each tab has a selection of its own, which starts empty.
  function showTab(next: Tab) {
    if (next !== tab) setChecked(new Set())
    setTab(next)
  }

  function newFlow() {
    // A new flow is an open one: it is seen there when it is saved.
    showTab('open')
    setDialog({ flow: null })
  }

  return (
    <PageShell
      crumbs={[{ label: 'Projects', to: '/' }]}
      title={project.name}
      subtitle={project.description || undefined}
      control={
        (data?.length ?? 0) > 0 && (
          <SearchInput value={search} onChange={setSearch} placeholder="Search flows" shortcut />
        )
      }
      actions={
        <>
          <TerminalButton projectId={project.id} />
          <RunAction project={project} />
          <ActionMenu
            size="md"
            label={`More options for ${project.name}`}
            items={[
              {
                label: 'Edit project',
                icon: <path d={pencilPath} />,
                onSelect: () => setEditingProject(true),
              },
              {
                label: 'Delete project',
                icon: <path d={trashPath} />,
                danger: true,
                onSelect: () => {
                  removeProject.reset()
                  setDeletingProject(true)
                },
              },
            ]}
          />
          <Button onClick={newFlow}>
            <Icon>
              <path d={plusPath} />
            </Icon>
            New Flow
          </Button>
        </>
      }
    >
      <dl className="-mt-2 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-muted">
        <div className="flex min-w-0 items-center gap-1">
          <dt>Code</dt>
          <dd className="min-w-0">
            <PathChip path={project.path} label={`${project.name} project folder`} />
          </dd>
        </div>
        <div className="flex min-w-0 items-center gap-1">
          <dt>Flows</dt>
          <dd className="min-w-0">
            <PathChip
              path={`${workspaceDir}/projects/${project.id}/flows`}
              label={`${project.name} flows folder`}
            />
          </dd>
        </div>
      </dl>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-label="Flows" className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              label="Flows shown"
              value={tab}
              onChange={showTab}
              options={[
                {
                  value: 'open',
                  label: 'Open',
                  count: data ? byTab.open.length : undefined,
                  running: runningIn(false),
                },
                {
                  value: 'completed',
                  label: 'Completed',
                  count: data ? byTab.completed.length : undefined,
                  running: runningIn(true),
                },
              ]}
            />
          </div>

          {flows.length > 0 && (
            // As high with the button as without it, so that the list does not move.
            <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2 px-4">
              <label className="flex cursor-pointer items-center gap-4 text-sm text-ink-2">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(input) => {
                    if (input) input.indeterminate = selected.length > 0 && !allSelected
                  }}
                  onChange={() =>
                    setChecked(new Set(allSelected ? [] : flows.map((flow) => flow.id)))
                  }
                />
                {selected.length > 0 ? `${selected.length} selected` : 'Select all'}
              </label>
              {selected.length > 0 && (
                <Button
                  variant="dangerOutline"
                  size="sm"
                  className="ml-auto"
                  onClick={() => setDeleting(selected)}
                >
                  <Icon className="size-4">
                    <path d={trashPath} />
                  </Icon>
                  Delete selected
                </Button>
              )}
            </div>
          )}

          {isPending ? (
            <Loading className="py-12" />
          ) : error ? (
            <p role="alert" className="py-10 text-center text-red-300">
              Could not load the flows: {error.message}
            </p>
          ) : flows.length === 0 ? (
            query ? (
              <EmptyState
                icon={searchShapes}
                title={`No ${tab} flow matches “${search.trim()}”`}
                action={
                  <Button variant="secondary" onClick={() => setSearch('')}>
                    Clear search
                  </Button>
                }
              >
                Try another name, or look in the other tab.
              </EmptyState>
            ) : tab === 'completed' ? (
              <EmptyState icon={<path d={checkCirclePath} />} title="No completed flows yet">
                A flow is completed when all its tasks are done and you approve the changes.
              </EmptyState>
            ) : (
              <EmptyState
                icon={nodesShapes}
                title={data?.length ? 'Every flow is completed' : 'No flows yet'}
                action={
                  <Button onClick={newFlow}>
                    <Icon className="size-4">
                      <path d={plusPath} />
                    </Icon>
                    {data?.length ? 'Start the next flow' : 'Create your first flow'}
                  </Button>
                }
              >
                {data?.length
                  ? 'Nothing is open in this project. The finished ones are in Completed.'
                  : 'A flow is one thing you want built: describe it, let the AI plan it in waves of tasks, then run them.'}
              </EmptyState>
            )
          ) : (
            // "key": each tab is a list of its own, whose rows come in again when it is chosen.
            <ul key={tab} className="stagger flex flex-col gap-2">
              {flows.map((flow, index) => (
                <FlowCard
                  key={flow.id}
                  index={index}
                  selected={checked.has(flow.id)}
                  onSelect={(on) => select(flow.id, on)}
                  projectId={project.id}
                  flow={flow}
                  onEdit={() => setDialog({ flow })}
                  onDelete={() => setDeleting([flow])}
                />
              ))}
            </ul>
          )}
        </section>

        <aside className="min-w-0 lg:sticky lg:top-2">
          <ContextBase projectId={project.id} />
        </aside>
      </div>

      <FlowDialog
        open={dialog !== null}
        projectId={project.id}
        flow={dialog?.flow ?? null}
        onClose={() => setDialog(null)}
      />
      <DeleteFlowDialog projectId={project.id} flows={deleting} onClose={() => setDeleting([])} />

      <ProjectDialog
        open={editingProject}
        project={project}
        onClose={() => setEditingProject(false)}
      />
      <ConfirmDialog
        open={deletingProject}
        title={`Delete ${project.name}?`}
        description="The project is removed from VibeFlow. Your project folder and its flows stay on your disk."
        confirmLabel="Delete Project"
        pendingLabel="Deleting..."
        pending={removeProject.isPending}
        error={removeProject.isError ? removeProject.error.message : undefined}
        onConfirm={() =>
          removeProject.mutate(project.id, {
            onSuccess: () => {
              showToast({ title: 'Project deleted', description: `${project.name} was removed.` })
              navigate('/', { replace: true })
            },
          })
        }
        onCancel={() => setDeletingProject(false)}
      />
    </PageShell>
  )
}

export default function Project() {
  const { projectId } = useParams()
  const { data } = useBootstrap()
  const project = data?.projects?.find((item) => item.id === projectId)

  if (!project) {
    return <NotFound message="Project not found" />
  }

  // "key": opening another project starts with its own search and windows.
  return <ProjectView key={project.id} project={project} workspaceDir={data?.workspaceDir ?? ''} />
}
