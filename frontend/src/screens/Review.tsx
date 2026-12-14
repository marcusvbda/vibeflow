import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import Button from '../components/Button'
import ConfirmDialog from '../components/ConfirmDialog'
import Icon, {
  arrowLeftPath,
  checkCirclePath,
  checkPath,
  clockShapes,
  codePath,
  messagePath,
} from '../components/Icon'
import Loading from '../components/Loading'
import NotFound from '../components/NotFound'
import PageShell from '../components/PageShell'
import Pill from '../components/Pill'
import ProgressBar from '../components/ProgressBar'
import TerminalButton from '../components/TerminalButton'
import { useBootstrap, type SavedProject } from '../services/bootstrap'
import { useFlow, type Flow } from '../services/flows'
import { useApproveChanges, useMarkReviewed, useReview } from '../services/review'
import { useRuns } from '../services/run'
import { useChangesStore } from '../stores/changes'
import { useToastStore } from '../stores/toast'
import { flowStats } from './flow/progress'
import DiffView from './review/DiffView'
import FileTree from './review/FileTree'
import ChangeRequests, { emptyChange } from './review/ChangeRequests'
import RunAction from './project/RunAction'
import EmptyState from '../components/EmptyState'

function ReviewView({ project, flow }: { project: SavedProject; flow: Flow }) {
  const { data: review, isPending, error } = useReview(project.id, flow.id)
  const { data: runs = [] } = useRuns(project.id, flow.id)
  const markReviewed = useMarkReviewed(project.id, flow.id)
  const approve = useApproveChanges(project.id, flow.id)
  const [selected, setSelected] = useState('')
  const [approving, setApproving] = useState(false)
  // The window of change requests, and what is being written in it.
  const [requesting, setRequesting] = useState(false)
  const [form, setForm] = useState(emptyChange)
  const drafts = useChangesStore((state) => state.drafts[`${project.id}/${flow.id}`]?.length ?? 0)
  const navigate = useNavigate()
  const showToast = useToastStore((state) => state.show)
  const flowPath = `/projects/${project.id}/flows/${encodeURIComponent(flow.id)}`

  // While something runs, what it changes appears; and once more when it ends.
  const queryClient = useQueryClient()
  const running = runs.some((run) => run.status === 'running')
  useEffect(() => {
    if (!running) return
    const reload = () => {
      void queryClient.invalidateQueries({ queryKey: ['flows', project.id] })
      void queryClient.invalidateQueries({ queryKey: ['review', project.id, flow.id] })
    }
    reload()
    const timer = setInterval(reload, 3000)
    return () => {
      clearInterval(timer)
      reload()
    }
  }, [running, queryClient, project.id, flow.id])

  const stats = flowStats(flow.waves)
  const files = review?.files ?? []
  // Without a choice, the first that is still to be looked at: the list starts with those.
  const file =
    files.find((item) => item.path === selected) ?? files.find((item) => !item.reviewed) ?? files[0]
  const additions = files.reduce((total, item) => total + item.additions, 0)
  const deletions = files.reduce((total, item) => total + item.deletions, 0)
  const left = files.filter((item) => !item.reviewed).length
  const approved = flow.approved
  // Approving is for the end, with all the tasks done. Which files were viewed does not matter.
  const allowed = stats.finished && !approved && !running
  const blockedBy = approved
    ? undefined
    : !stats.finished
      ? 'Approving opens when all tasks are done.'
      : running
        ? 'Wait for what is running in this flow to finish.'
        : undefined
  const changesBlockedBy = !flow.planVersion
    ? 'This flow has no plan to add the changes to.'
    : running
      ? 'Wait for what is running in this flow to finish.'
      : undefined

  function requestChange(path?: string) {
    // A file is added to what is being written, not instead of it.
    if (path && !form.files.includes(path)) setForm({ ...form, files: [...form.files, path] })
    setRequesting(true)
  }

  return (
    <PageShell
      wide
      crumbs={[
        { label: 'Projects', to: '/' },
        { label: project.name, to: `/projects/${project.id}` },
        { label: flow.name, to: flowPath },
      ]}
      back={{ to: flowPath, label: 'Back to the waves' }}
      title="Code Review"
      subtitle={
        files.length > 0 ? (
          <span className="tabular-nums">
            {files.length} {files.length === 1 ? 'file' : 'files'} changed ·{' '}
            <span className="text-emerald-300">+{additions}</span>{' '}
            <span className="text-red-300">−{deletions}</span> ·{' '}
            {left === 0 ? 'all viewed' : `${files.length - left} of ${files.length} viewed`}
          </span>
        ) : (
          'What the tasks of this flow changed in the code.'
        )
      }
      actions={
        <>
          <TerminalButton projectId={project.id} />
          {/* Same as in the flow: the prompt carries the flow, its waves and where each task is. */}
          <RunAction project={project} flow={flow} />
          <Button
            variant="glass"
            onClick={() => requestChange()}
            aria-haspopup="dialog"
            title="Request changes"
            // Icon only below xl, so that the main action keeps its words and the bar one row.
            className="max-xl:w-10 max-xl:px-0!"
          >
            <Icon className="size-4">
              <path d={messagePath} />
            </Icon>
            <span className="max-xl:sr-only">Request changes</span>
            {drafts > 0 && (
              <span className="rounded-full bg-white/12 px-1.5 text-[0.65rem] leading-4 tabular-nums">
                {drafts}
              </span>
            )}
          </Button>
          {!approved && (
            <Button
              onClick={() => setApproving(true)}
              disabled={!allowed || !review || approve.isPending}
              title={blockedBy}
            >
              <Icon className="size-4">
                <path d={checkPath} />
              </Icon>
              Approve changes
            </Button>
          )}
        </>
      }
    >
      <div className="-mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <Pill
          tone={stats.finished ? 'done' : 'neutral'}
          icon={stats.finished ? <path d={checkCirclePath} /> : clockShapes}
        >
          {stats.finished ? 'Implementation complete' : 'Implementation in progress'}
        </Pill>
        <Pill
          tone={approved ? 'done' : 'warn'}
          icon={approved ? <path d={checkCirclePath} /> : clockShapes}
        >
          {approved ? 'Changes approved' : 'Review pending'}
        </Pill>
        <ProgressBar value={stats.percent} className="w-44" />
        {blockedBy && <p className="text-xs text-muted">{blockedBy}</p>}
      </div>

      {/* With nothing to list, the empty state says it. */}
      {review?.notice && files.length > 0 && (
        <p className="rounded-xl border border-line px-4 py-3 text-muted">{review.notice}</p>
      )}

      {isPending ? (
        <Loading className="py-10" />
      ) : error ? (
        <p role="alert" className="py-10 text-center text-red-400">
          Could not load the changes: {error.message}
        </p>
      ) : files.length === 0 ? (
        <EmptyState
          icon={<path d={codePath} />}
          title={review?.notice ? 'No changes to show' : 'No file changed yet'}
          action={
            <Button variant="secondary" onClick={() => navigate(flowPath)}>
              <Icon className="size-4">
                <path d={arrowLeftPath} />
              </Icon>
              Back to Flow
            </Button>
          }
        >
          {review?.notice ??
            (running
              ? 'What the tasks change shows up here while they work.'
              : stats.finished
                ? 'The tasks of this flow did not change any file.'
                : 'Run the tasks of this flow: what they change shows up here to be reviewed.')}
        </EmptyState>
      ) : (
        file && (
          <div className="@container min-w-0">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 @3xl:grid-cols-[18rem_minmax(0,1fr)] @4xl:grid-cols-[20rem_minmax(0,1fr)]">
              {/* Beside the diff, the list stays in view while a long file scrolls. */}
              <div className="flex min-w-0 flex-col @3xl:sticky @3xl:top-2 @3xl:max-h-[calc(100dvh-10rem-var(--dock-height,0px))]">
                <FileTree
                  files={files}
                  selected={file.path}
                  onSelect={setSelected}
                  readOnly={approved}
                  saving={markReviewed.isPending}
                  onMark={(marked, reviewed, done) => {
                    // It stays on the file that is open.
                    setSelected(file.path)
                    markReviewed.mutate({ files: marked, reviewed }, { onSuccess: done })
                  }}
                />
              </div>
              <DiffView
                key={file.path}
                projectId={project.id}
                flowId={flow.id}
                file={file}
                readOnly={approved}
                saving={markReviewed.isPending}
                onRequestChange={() => requestChange(file.path)}
                onReviewed={(reviewed) => {
                  // It stays on this file, also if it was the one shown by default.
                  setSelected(file.path)
                  markReviewed.mutate({ files: [file], reviewed })
                }}
              />
            </div>
          </div>
        )
      )}

      <ChangeRequests
        projectId={project.id}
        flowId={flow.id}
        open={requesting}
        form={form}
        onForm={setForm}
        files={files.map((item) => item.path)}
        blockedBy={changesBlockedBy}
        onClose={() => setRequesting(false)}
        onAdded={() => navigate(flowPath)}
      />

      <ConfirmDialog
        open={approving}
        tone="primary"
        title="Approve the changes?"
        description={`${files.length === 1 ? '1 file was' : `${files.length} files were`} changed by this flow. Approving marks the flow as completed.`}
        warning={
          [
            left > 0 && `${left} of ${files.length} files are not marked as viewed.`,
            drafts > 0 && 'Your change requests were not added to the plan.',
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
        confirmLabel="Approve changes"
        onConfirm={() => {
          setApproving(false)
          approve.mutate(undefined, {
            // Done: back to the waves of the flow, which now show it completed.
            onSuccess: () => {
              showToast({ title: 'Flow approved', description: flow.name })
              navigate(flowPath)
            },
          })
        }}
        onCancel={() => setApproving(false)}
      />
    </PageShell>
  )
}

export default function Review() {
  const { projectId = '', flowId = '' } = useParams()
  const { data } = useBootstrap()
  const project = data?.projects?.find((item) => item.id === projectId)
  const { data: flow, isPending } = useFlow(project ? projectId : '', flowId)

  if (!project) {
    return <NotFound message="Project not found" />
  }
  if (isPending) {
    return <Loading className="h-dvh" />
  }
  if (!flow) {
    return <NotFound message="Flow not found" />
  }

  // "key": opening another flow starts with its own state.
  return <ReviewView key={flow.id} project={project} flow={flow} />
}
