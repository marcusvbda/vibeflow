import { useState } from 'react'
import { Link } from 'react-router'
import Button from '../../components/Button'
import CollapsibleMarkdown from '../../components/CollapsibleMarkdown'
import ConfirmDialog from '../../components/ConfirmDialog'
import Icon, { boltPath, playPath, warningShapes } from '../../components/Icon'
import Select from '../../components/Select'
import Loading from '../../components/Loading'
import MarkdownEditor from '../../components/MarkdownEditor'
import Modal from '../../components/Modal'
import Spinner from '../../components/Spinner'
import { activeRunsWarning, fetchActiveRuns, type RunStatus } from '../../services/actions'
import type { SavedProject } from '../../services/bootstrap'
import { useActionRuns, useActiveRuns, useStartAction, useStopActionRun } from '../../services/run'
import { useSaveRunChoice, type RunChoice } from '../../services/runOptions'
import { useSavedActions } from '../../services/savedActions'
import NoProvider from '../flow/NoProvider'
import RunSettings from '../flow/RunSettings'
import TerminalPanel from '../flow/TerminalPanel'
import { useRunChoice } from '../flow/useRunChoice'
import { useWorkingProviders } from '../flow/useWorkingProviders'
import { actionText } from '../actions/actionText'

const outcomes: Record<RunStatus['status'], { label: string; dot: 'ok' | 'error' | 'running' }> = {
  running: { label: 'Running', dot: 'running' },
  done: { label: 'Finished', dot: 'ok' },
  failed: { label: 'Stopped with an error', dot: 'error' },
}

// The choice of the list that is not a saved action: a text written for this time. No action has
// an empty id.
const CUSTOM = ''

// What was chosen to run. It stays when the window is closed.
interface Draft {
  // The id of the action, CUSTOM, or null while nothing was chosen.
  selected: string | null
  // The text of "Custom".
  text: string
}

// The flow that the actions are run on, from its screen.
interface ActionFlow {
  id: string
  name: string
}

// Inside the window: what to run, with what, and the terminals of what was run.
function ActionRunner({
  project,
  flow,
  draft,
  onDraft,
}: {
  project: SavedProject
  flow?: ActionFlow
  draft: Draft
  onDraft: (draft: Draft) => void
}) {
  const { data: actions = [], isPending, error } = useSavedActions()
  const { data: runs = [] } = useActionRuns(project.id, flow?.id)
  const startAction = useStartAction(project.id, flow?.id)
  const stopRun = useStopActionRun(project.id, flow?.id)
  const { providers, working, checking, lastRun } = useWorkingProviders()
  const [picked, setPicked] = useState<RunChoice | null>(null)
  const saveRunChoice = useSaveRunChoice()
  const { choice, options, loading } = useRunChoice(picked ?? lastRun, working)
  // The first action, if nothing was chosen (or what was chosen is gone). With none, "Custom".
  const action =
    draft.selected === CUSTOM
      ? undefined
      : (actions.find((item) => item.id === draft.selected) ?? actions[0])
  const nothingToRun = !action && !draft.text.trim()
  // Running the provider can change the code and costs, so it is confirmed first.
  const [asking, setAsking] = useState<{ warning?: string } | null>(null)

  async function ask() {
    // If it cannot be known what is running, the question is asked all the same.
    setAsking({ warning: activeRunsWarning(await fetchActiveRuns().catch(() => [])) })
  }

  function confirmRun() {
    setAsking(null)
    const what = action ? { actionId: action.id } : { content: draft.text.trim() }
    startAction.mutate({ what, choice })
  }

  const labelOf = (value: string, list: { value: string; label: string }[] | undefined) =>
    list?.find((item) => item.value === value)?.label ?? 'default'
  const providerName = working.find((item) => item.id === choice.providerId)?.name ?? 'The provider'

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {isPending ? (
        <Loading className="py-6" />
      ) : error ? (
        <p role="alert" className="text-red-400">
          Could not load the prompts: {error.message}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <Select
              label="Prompt"
              value={action?.id ?? CUSTOM}
              onValueChange={(selected) => onDraft({ ...draft, selected: selected ?? CUSTOM })}
              options={[
                ...actions.map((item) => ({ value: item.id, label: item.name })),
                { value: CUSTOM, label: 'Custom' },
              ]}
              className="w-full"
            />
            {action ? (
              // What will be run. "key": another action starts collapsed.
              <CollapsibleMarkdown
                key={action.id}
                collapsedHeight={96}
                scrollClassName="max-h-[clamp(8rem,calc(100dvh-30rem),20rem)] pr-2"
                className={`rounded-2xl bg-well px-4 py-3 text-sm text-ink-2 ring-1 ring-line ${actionText}`}
              >
                {action.content}
              </CollapsibleMarkdown>
            ) : (
              <>
                <MarkdownEditor
                  label="Instructions"
                  value={draft.text}
                  onChange={(text) => onDraft({ selected: CUSTOM, text })}
                  previewClassName={actionText}
                  placeholder={
                    'What should the AI do?\n\nYou can use **markdown**: lists, links, code...'
                  }
                />
                <p className="text-sm text-muted">
                  Runs only this time. To use it again,{' '}
                  <Link to="/prompts" className="text-brand-soft hover:underline">
                    save it as a prompt
                  </Link>
                  .
                </p>
              </>
            )}
          </div>

          {checking ? (
            <Loading className="h-14" />
          ) : working.length === 0 ? (
            <NoProvider hasProviders={providers.length > 0} />
          ) : (
            <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
              <RunSettings
                providers={working}
                choice={choice}
                options={options}
                loading={loading}
                onChange={(next) => {
                  setPicked(next)
                  saveRunChoice.mutate(next)
                }}
              />
              <Button
                onClick={() => void ask()}
                disabled={startAction.isPending || nothingToRun}
                className="ml-auto"
              >
                <Icon className="size-4">
                  <path d={playPath} />
                </Icon>
                Run
              </Button>
            </div>
          )}
        </>
      )}

      {/* The newest first. */}
      {[...runs].reverse().map((run) =>
        run.terminal ? (
          <TerminalPanel
            key={run.id}
            title={`${run.title} · ${run.waiting ? 'Waiting for you' : outcomes[run.status].label}`}
            status={run.waiting ? 'attention' : outcomes[run.status].dot}
            projectId={project.id}
            flowId={flow?.id}
            runId={run.id}
            running={run.status === 'running'}
            onStop={() => stopRun.mutate(run.id)}
          />
        ) : (
          <div
            key={run.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3"
          >
            <p className="min-w-0 wrap-anywhere">
              {run.title} · {outcomes[run.status].label}
            </p>
            <Button variant="secondary" onClick={() => stopRun.mutate(run.id)}>
              {run.status === 'running' ? 'Stop' : 'Clear'}
            </Button>
          </div>
        ),
      )}

      <ConfirmDialog
        open={asking !== null}
        tone="primary"
        title={`Run ${action?.name ?? 'this custom prompt'}?`}
        description={`${providerName} will carry out this prompt on ${flow ? `${flow.name} of ${project.name}, with the flow and its tasks as context` : project.name}, and may change its code. It may ask for permission in the terminal. Model: ${labelOf(choice.model, options?.models)}. Effort: ${labelOf(choice.effort, options?.efforts)}.`}
        warning={asking?.warning}
        confirmLabel={asking?.warning ? 'Run anyway' : 'Run prompt'}
        onConfirm={confirmRun}
        onCancel={() => setAsking(null)}
      />
    </div>
  )
}

// Runs one of the actions of the user on the project, or on one of its flows, from its screen.
// What is running goes on when the window is closed, and the button says so.
export default function RunAction({ project, flow }: { project: SavedProject; flow?: ActionFlow }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>({ selected: null, text: '' })
  // The prompts running now in what this screen is about: the flow, or the project itself
  // (no flow id). A prompt runs in the context it was started in, so only its screen tells it
  // here; the cards of the flow and of the project tell it from outside.
  const { data: active = [] } = useActiveRuns()
  const running = active.filter(
    (run) =>
      run.kind === 'action' && run.projectId === project.id && run.flowId === (flow?.id ?? ''),
  )
  const waiting = running.some((run) => run.waiting)
  const idle = running.length === 0

  return (
    <>
      {/* In the top bar of the project and of its flows: clear glass, like the bar's other tools.
          While an action waits for the user it turns amber, the colour of everything that waits. */}
      <Button
        variant={waiting ? 'attention' : 'glass'}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        title={idle ? 'Run Prompt' : undefined}
        // Idle, below xl, it shows its icon only (the name is the tooltip and is read out). What
        // is running or waiting keeps its words: the bar is where it is told.
        className={`max-w-full min-w-0 ${idle ? 'max-xl:w-10 max-xl:px-0!' : ''}`}
      >
        {waiting ? (
          <Icon className="size-4 shrink-0">{warningShapes}</Icon>
        ) : running.length > 0 ? (
          <Spinner className="size-4 shrink-0" />
        ) : (
          <Icon className="size-4 shrink-0">
            <path d={boltPath} />
          </Icon>
        )}
        <span className={`max-w-52 min-w-0 truncate ${idle ? 'max-xl:sr-only' : ''}`}>
          {waiting
            ? 'Prompt needs your attention'
            : running.length === 0
              ? 'Run Prompt'
              : running.length === 1
                ? `Running: ${running[0].title}`
                : `Running ${running.length} prompts`}
        </span>
      </Button>

      <Modal open={open} extraWide title="Run prompt" onClose={() => setOpen(false)}>
        <ActionRunner project={project} flow={flow} draft={draft} onDraft={setDraft} />
      </Modal>
    </>
  )
}
