import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import NotFound from '../components/NotFound'
import PageShell from '../components/PageShell'
import TerminalButton from '../components/TerminalButton'
import ActionMenu from '../components/ActionMenu'
import Button from '../components/Button'
import Icon, {
  checkCirclePath,
  codePath,
  pencilPath,
  playPath,
  replanShapes,
  trashPath,
  warningShapes,
} from '../components/Icon'
import Loading from '../components/Loading'
import CollapsibleMarkdown from '../components/CollapsibleMarkdown'
import ConfirmDialog from '../components/ConfirmDialog'
import ProgressBar from '../components/ProgressBar'
import Spinner from '../components/Spinner'
import { activeRunsWarning, fetchActiveRuns } from '../services/actions'
import { useUnviewed } from '../services/review'
import { useFinishRun, useRuns, useStartRun, useStopRun, type RunOrder } from '../services/run'
import { useSaveRunChoice, type RunChoice, type RunOptions } from '../services/runOptions'
import { useBootstrap, type SavedProject } from '../services/bootstrap'
import { useApprovePlan, useFlow, type Flow } from '../services/flows'
import RunAction from './project/RunAction'
import StopAllDialog from './flow/StopAllDialog'
import { progressOf, taskList, waitingFor, waveCode, type TaskRun } from './flow/progress'
import EmptyWaves from './flow/EmptyWaves'
import NoProvider from './flow/NoProvider'
import PlanningWaves from './flow/PlanningWaves'
import PlanReader from './flow/PlanReader'
import PlanReview from './flow/PlanReview'
import ReplanDialog from './flow/ReplanDialog'
import PlanTerminal from './flow/PlanTerminal'
import RunSettings from './flow/RunSettings'
import TaskDialog from './flow/TaskDialog'
import TerminalView, { runTerminalPath } from '../components/TerminalView'
import { useRunChoice } from './flow/useRunChoice'
import { useWorkingProviders } from './flow/useWorkingProviders'
import WaveSection from './flow/WaveSection'
import DeleteFlowDialog from './project/DeleteFlowDialog'
import FlowDialog from './project/FlowDialog'
import { saveImages } from '../services/media'
import { useToastStore } from '../stores/toast'

function FlowView({ project, flow }: { project: SavedProject; flow: Flow }) {
  const [editing, setEditing] = useState(false)
  const navigate = useNavigate()
  const { providers, working, checking, lastRun } = useWorkingProviders()

  // The last choice is kept in the settings. It is what plans the flow and runs a wave.
  const [picked, setPicked] = useState<RunChoice | null>(null)
  const saveRunChoice = useSaveRunChoice()
  const { choice: run, options, loading: loadingOptions } = useRunChoice(picked ?? lastRun, working)

  function chooseRun(choice: RunChoice) {
    setPicked(choice)
    saveRunChoice.mutate(choice)
  }

  const waves = flow.waves
  const tasks = waves.flatMap((wave) => wave.tasks)
  // The wave that is in progress starts open.
  const [openIds, setOpenIds] = useState(() => {
    const current = waves.find((wave) => progressOf(wave.tasks).status === 'in-progress')
    return new Set(current ? [current.id] : [])
  })

  // The dialog of a task. The task stays in it while it closes.
  const [dialog, setDialog] = useState({ taskId: '', open: false })
  const dialogTask = tasks.find((task) => task.id === dialog.taskId)
  // Each task can be run with its own provider, model and effort; it starts with the flow's.
  const [taskPicks, setTaskPicks] = useState<Record<string, RunChoice>>({})
  const taskRunChoice = useRunChoice(taskPicks[dialog.taskId] ?? run, working)

  const percent = progressOf(tasks).percent
  const reviewPath = `/projects/${project.id}/flows/${encodeURIComponent(flow.id)}/review`
  const name = flow.name

  // The provider works in a terminal. While it works the screen listens: the flow is loaded
  // again every moment, so the plan, the status and the progress that it writes appear.
  const queryClient = useQueryClient()
  const { data: runs = [] } = useRuns(project.id, flow.id)
  const startRun = useStartRun(project.id, flow.id)
  const showToast = useToastStore((state) => state.show)
  // Where the images of its texts are: its media folder.
  const media = { kind: 'flow', projectId: project.id, flowId: flow.id } as const
  const stopRun = useStopRun(project.id, flow.id)
  const finishRun = useFinishRun(project.id, flow.id)
  // The "Run All Waves" that the user is being asked about stopping.
  const [stoppingId, setStoppingId] = useState('')
  const stopping = runs.find((item) => item.id === stoppingId && item.status === 'running')
  const running = runs.some((item) => item.status === 'running')
  useEffect(() => {
    if (!running) return
    const reload = () => void queryClient.invalidateQueries({ queryKey: ['flows', project.id] })
    const timer = setInterval(reload, 2000)
    return () => {
      clearInterval(timer)
      reload()
      // What the last session changed.
      void queryClient.invalidateQueries({ queryKey: ['review', project.id, flow.id] })
    }
  }, [running, queryClient, project.id, flow.id])

  // Files that wait to be looked at: a dot on "Code Review", until the code is approved.
  const { data: unviewedCount = 0 } = useUnviewed(
    project.id,
    flow.id,
    waves.length > 0 && !flow.approved,
    running,
  )
  const unviewed = flow.approved ? 0 : unviewedCount

  // The oldest first: the last one is how the last try to plan went.
  const planRun = runs.filter((item) => item.kind === 'plan').at(-1)
  const planning = planRun?.status === 'running'
  // How the last try ended, when it did not give a plan.
  const planNotice =
    planRun?.status === 'failed'
      ? `The provider stopped with an error (exit code ${planRun.exitCode}). Try again.`
      : planRun?.status === 'done'
        ? 'The provider finished, but no plan was found. Try again.'
        : undefined

  const taskRuns = runs.filter((item) => item.kind !== 'plan' && item.kind !== 'action')
  // The run that is doing the task now.
  const runningRun = (taskId: string) =>
    taskRuns.find((item) => item.status === 'running' && item.task === taskId)
  // The last run that stopped at the task, while it is not done.
  function stoppedRun(taskId: string) {
    if (tasks.some((task) => task.id === taskId && task.status === 'done')) return undefined
    return taskRuns.filter((item) => item.status === 'failed' && item.task === taskId).at(-1)
  }

  // A plan has to be approved before anything of it runs. What is wrong with a rejected one is
  // kept while the plan is the same, so that a try that fails does not lose it.
  const approvePlan = useApprovePlan(project.id, flow.id)
  // What is being replanned: all the flow (empty), a wave or a task. The window keeps its target
  // while it closes.
  const [replan, setReplan] = useState({ target: '', open: false })
  const [reading, setReading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [notes, setNotes] = useState({ key: '', text: '' })
  const notesKey = `${flow.planVersion}:${replan.target}`
  const feedback = notes.key === notesKey ? notes.text : ''
  const [replanPick, setReplanPick] = useState<RunChoice | null>(null)
  const replanChoice = useRunChoice(replanPick ?? run, working)
  const replanning = planning && waves.length > 0
  const runBlockedBy = replanning
    ? 'The plan is being rewritten'
    : !flow.planApproved
      ? 'Approve the plan first'
      : run.providerId === ''
        ? 'No working provider'
        : undefined

  // Planning again changes the whole plan file, so nothing else can be running in the flow.
  // An action does not write the plan, so it does not hold it back.
  const replanBlocked =
    runs.some((item) => item.status === 'running' && item.kind !== 'action') || startRun.isPending
  // The tasks that a validation added and are still to be done.
  const findings = tasks.some((task) => task.result === 'rejected')
    ? tasks.filter((task) => task.origin && task.status !== 'done').length
    : 0

  function openReplan(target: string) {
    setDialog((current) => ({ ...current, open: false }))
    setReplan({ target, open: true })
  }

  // How the screen calls what is being replanned.
  const replanWave = waves.findIndex((wave) => wave.id === replan.target)
  const replanName = !replan.target
    ? 'this flow'
    : replanWave >= 0
      ? waveCode(replanWave)
      : `task ${replan.target}`

  // Whether the provider of the task is waiting for the user.
  const waitingOf = (taskId: string) => runningRun(taskId)?.waiting ?? false
  // The tasks that the task depends on and that are not done yet: it cannot start before them.
  function waitsForOf(taskId: string) {
    const task = tasks.find((item) => item.id === taskId)
    return task ? waitingFor(task, tasks) : []
  }

  // A wave with a task at work opens by itself (when the screen opens, or when the run starts):
  // what is running, and above all what waits for the user, is never hidden in a closed wave.
  const activeWaves = waves
    .filter((wave) => wave.tasks.some((task) => runningRun(task.id)))
    .map((wave) => wave.id)
    .join('\n')
  useEffect(() => {
    if (!activeWaves) return
    setOpenIds((current) => new Set([...current, ...activeWaves.split('\n')]))
  }, [activeWaves])

  // What the runs are doing to each task.
  function runOf(taskId: string): TaskRun {
    if (runningRun(taskId)) return 'running'
    // One that is done is skipped by the run, even if it was waiting its turn.
    if (tasks.some((task) => task.id === taskId && task.status === 'done')) return undefined
    const waiting = taskRuns.some(
      (item) =>
        item.status === 'running' && item.queue.indexOf(taskId) > item.queue.indexOf(item.task),
    )
    if (waiting) return 'queued'
    return stoppedRun(taskId) ? 'stopped' : undefined
  }

  function stopTask(taskId: string) {
    const target = runningRun(taskId) ?? stoppedRun(taskId)
    if (!target) return
    // Stopping "Run All Waves" is confirmed first, from wherever it is asked.
    if (target.kind === 'all' && target.status === 'running') setStoppingId(target.id)
    else stopRun.mutate(target.id)
  }

  // Stops what runs the wave: the run of the wave (or of all the waves, confirmed first) that
  // started its tasks, or the run of each task that was started by itself.
  function stopWave(waveId: string) {
    const wave = waves.find((item) => item.id === waveId)
    const targets = new Set<string>()
    for (const task of wave?.tasks ?? []) {
      const own = runningRun(task.id)
      const owner =
        runs.find((item) => item.status === 'running' && own?.parent && item.id === own.parent) ??
        taskRuns.find(
          (item) =>
            item.status === 'running' &&
            (item.kind === 'all' || item.kind === 'wave') &&
            item.queue.includes(task.id),
        )
      const target = owner ?? own
      if (target) targets.add(target.id)
    }
    for (const id of targets) {
      const target = runs.find((item) => item.id === id)
      if (target?.kind === 'all') setStoppingId(id)
      else stopRun.mutate(id)
    }
  }

  // Running the provider changes the code and costs, so it is confirmed first.
  const [asking, setAsking] = useState<
    | (RunOrder & { title: string; description: string; confirmLabel: string; warning?: string })
    | null
  >(null)

  // Says what is already running, in this flow or in another one, before one more starts.
  async function ask(order: NonNullable<typeof asking>) {
    // If it cannot be known, the question is asked all the same.
    const warning = activeRunsWarning(await fetchActiveRuns().catch(() => []))
    setAsking(warning ? { ...order, warning, confirmLabel: 'Run anyway' } : order)
  }

  function withLabels(choice: RunChoice, from: RunOptions | undefined) {
    const labelOf = (value: string, list: RunOptions['models'] | undefined) =>
      list?.find((item) => item.value === value)?.label ?? 'default'
    return {
      provider: working.find((item) => item.id === choice.providerId)?.name ?? 'The provider',
      setup: `Model: ${labelOf(choice.model, from?.models)}. Effort: ${labelOf(choice.effort, from?.efforts)}.`,
    }
  }

  function askPlan() {
    const { provider, setup } = withLabels(run, options)
    void ask({
      kind: 'plan',
      target: '',
      choice: run,
      title: 'Plan this flow?',
      description: `${provider} will read the additional context, the memory and your code, and write the waves and tasks of this flow. ${setup}`,
      confirmLabel: 'Start planning',
    })
  }

  // What a run of all the waves would do now: not what is done, running or waiting its turn.
  const leftToRun = tasks.filter(
    (task) => task.status !== 'done' && !['running', 'queued'].includes(runOf(task.id) ?? ''),
  )
  // The run of all the waves that is going on.
  const allRun = taskRuns.find((item) => item.status === 'running' && item.kind === 'all')

  function askAll() {
    const { provider, setup } = withLabels(run, options)
    const count = leftToRun.length
    void ask({
      kind: 'all',
      target: '',
      choice: run,
      title: 'Run all waves?',
      description: `${provider} will do ${count === 1 ? 'the task that is left' : `the ${count} tasks that are left`}, changing the code of your project. Tasks that do not depend on each other run at the same time, each in its own terminal; a task starts only when the tasks it depends on are done, and is skipped if one of them stops unfinished. It may ask for permission in the terminal of each task. ${setup}`,
      confirmLabel: 'Run all waves',
    })
  }

  function askWave(waveId: string, index: number) {
    const left = waves[index].tasks.filter(
      (task) => task.status !== 'done' && !['running', 'queued'].includes(runOf(task.id) ?? ''),
    ).length
    const { provider, setup } = withLabels(run, options)
    void ask({
      kind: 'wave',
      target: waveId,
      choice: run,
      title: `Run ${waveCode(index)}?`,
      description: `${provider} will do ${left === 1 ? 'its task,' : `its ${left} tasks,`} changing the code of your project. Tasks that do not depend on each other run at the same time; a task starts only when the tasks it depends on are done. It may ask for permission in the terminal of each task. ${setup}`,
      confirmLabel: 'Run wave',
    })
  }

  function askTask(taskId: string) {
    const { provider, setup } = withLabels(taskRunChoice.choice, taskRunChoice.options)
    void ask({
      kind: 'task',
      target: taskId,
      choice: taskRunChoice.choice,
      title: `Run task ${taskId}?`,
      description: `${provider} will do this task, changing the code of your project. It may ask for permission in the terminal. ${setup}`,
      confirmLabel: 'Run task',
    })
  }

  function askReplan() {
    const { provider, setup } = withLabels(replanChoice.choice, replanChoice.options)
    void ask({
      kind: 'plan',
      target: replan.target,
      choice: replanChoice.choice,
      feedback: feedback.trim(),
      title: `Replan ${replanName}?`,
      description: `${provider} will rewrite ${replan.target ? `${replanName} in the plan` : 'the plan'} following what you wrote. You approve the new plan before it runs. ${setup}`,
      confirmLabel: 'Replan',
    })
  }

  async function confirmRun() {
    if (!asking) return
    const { kind, target, choice, feedback: changes } = asking
    // The images pasted in what to replan go to the flow first: the provider opens them.
    try {
      await saveImages(media, changes ?? '')
    } catch (failure) {
      setAsking(null)
      showToast({
        tone: 'error',
        title: 'Could not replan',
        description: `The images could not be saved: ${(failure as Error).message}`,
      })
      return
    }
    setAsking(null)
    setReplan((current) => ({ ...current, open: false }))
    if (kind === 'wave') setOpenIds(new Set([...openIds, target]))
    // The wave where it starts is opened, so that it is seen working.
    const first =
      kind === 'all' && waves.find((wave) => wave.tasks.some((task) => leftToRun.includes(task)))
    if (first) setOpenIds(new Set([...openIds, first.id]))
    startRun.mutate({ kind, target, choice, feedback: changes })
  }

  function toggleOpen(id: string) {
    const next = new Set(openIds)
    if (!next.delete(id)) next.add(id)
    setOpenIds(next)
  }

  // The terminal of the task, while it runs or after its run stopped.
  function taskTerminal(taskId: string) {
    const shown = runningRun(taskId) ?? stoppedRun(taskId)
    if (!shown?.terminal) return undefined
    return (
      // A new key for each session.
      <TerminalView
        key={`${shown.id}:${shown.task}`}
        path={runTerminalPath(project.id, flow.id, shown.id)}
        className="h-[min(26rem,45dvh)] rounded-lg border border-line bg-[#0d0e13] p-2"
      />
    )
  }

  // Below the details of a task: how to run it, or how its run is going.
  function taskFooter(taskId: string) {
    const state = runOf(taskId)
    if (state === 'running') {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {waitingOf(taskId) ? (
            <p role="status" className="flex items-center gap-2 text-amber-300">
              <Icon className="size-4">{warningShapes}</Icon>
              Waiting for you: answer in the terminal.
            </p>
          ) : (
            <p role="status" className="flex items-center gap-2 text-brand-soft">
              <Spinner />
              Running
            </p>
          )}
          <Button variant="secondary" onClick={() => stopTask(taskId)}>
            Stop
          </Button>
        </div>
      )
    }
    if (state === 'queued') {
      const waits = waitsForOf(taskId)
      return (
        <p className="text-muted">
          {waits.length > 0
            ? `Queued: it starts when ${taskList(waits)} ${waits.length === 1 ? 'is' : 'are'} done.`
            : 'Queued: it starts as soon as a place is free.'}
        </p>
      )
    }
    // What is done is not planned again.
    if (tasks.some((task) => task.id === taskId && task.status === 'done')) {
      return <p className="text-emerald-300">This task is done.</p>
    }
    const replanButton = flow.planVersion && !replanBlocked && (
      <Button variant="secondary" onClick={() => openReplan(taskId)}>
        <Icon className="size-4">{replanShapes}</Icon>
        Replan task
      </Button>
    )
    if (!flow.planApproved) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-amber-200">Approve the plan to run this task.</p>
          {replanButton}
        </div>
      )
    }
    // A task that depends on others runs only after them.
    const waits = waitsForOf(taskId)
    if (waits.length > 0) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-amber-200">
            This task depends on {taskList(waits)}, which {waits.length === 1 ? 'is' : 'are'} not
            done yet. It can run when {waits.length === 1 ? 'it is' : 'they are'} done.
          </p>
          {replanButton}
        </div>
      )
    }
    return (
      <div className="flex min-w-0 flex-col gap-3">
        {state === 'stopped' && (
          <p role="alert" className="text-red-300">
            The run stopped before finishing this task.
          </p>
        )}
        {working.length === 0 ? (
          <NoProvider hasProviders={providers.length > 0} />
        ) : (
          <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
            <RunSettings
              providers={working}
              choice={taskRunChoice.choice}
              options={taskRunChoice.options}
              loading={taskRunChoice.loading}
              onChange={(choice) => setTaskPicks({ ...taskPicks, [taskId]: choice })}
            />
            <div className="ml-auto flex flex-wrap justify-end gap-3">
              {replanButton}
              <Button onClick={() => askTask(taskId)}>
                <Icon className="size-4">
                  <path d={playPath} />
                </Icon>
                Run Task
              </Button>
            </div>
          </div>
        )}
      </div>
    )
  }

  const doneTasks = tasks.filter((task) => task.status === 'done').length

  return (
    <PageShell
      wide
      crumbs={[
        { label: 'Projects', to: '/' },
        { label: project.name, to: `/projects/${project.id}` },
      ]}
      title={name}
      subtitle={
        waves.length > 0
          ? `${waves.length} ${waves.length === 1 ? 'wave' : 'waves'} · ${doneTasks} of ${tasks.length} tasks done${flow.approved ? ' · Completed' : ''}`
          : planning
            ? 'Planning the waves and tasks…'
            : 'Not planned yet'
      }
      actions={
        <>
          {waves.length > 0 && (
            <Button
              variant="glass"
              onClick={() => navigate(reviewPath)}
              title={
                unviewed > 0
                  ? `Code Review: ${unviewed} ${unviewed === 1 ? 'file' : 'files'} not viewed yet`
                  : 'Code Review'
              }
              // Below xl the bar's secondary tools show their icon only (the name is the tooltip
              // and is read out), so the title and the actions keep one row.
              className={`relative ${unviewed > 0 ? 'max-xl:px-3!' : 'max-xl:w-10 max-xl:px-0!'}`}
            >
              <Icon className="size-4">
                <path d={codePath} />
              </Icon>
              <span className="max-xl:sr-only">Code Review</span>
              {unviewed > 0 && (
                <>
                  <span
                    aria-hidden="true"
                    className="ml-0.5 rounded-full bg-amber-400 px-1.5 text-[0.65rem] leading-4 font-semibold text-canvas tabular-nums"
                  >
                    {unviewed}
                  </span>
                  <span className="sr-only">: {unviewed} files not viewed yet</span>
                </>
              )}
            </Button>
          )}
          <TerminalButton projectId={project.id} />
          <RunAction project={project} flow={flow} />
          <ActionMenu
            size="md"
            label={`More options for ${name}`}
            items={[
              {
                label: 'Edit flow',
                icon: <path d={pencilPath} />,
                onSelect: () => setEditing(true),
              },
              {
                label: 'Delete flow',
                icon: <path d={trashPath} />,
                danger: true,
                onSelect: () => setDeleting(true),
              },
            ]}
          />
        </>
      }
      // What the flow runs with, and its main action, stay in view while the waves scroll.
      toolbar={
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3">
          {checking ? (
            <Loading className="h-10 w-40" classSpinner="size-5" />
          ) : working.length === 0 ? (
            <NoProvider hasProviders={providers.length > 0} />
          ) : (
            <RunSettings
              compact
              providers={working}
              choice={run}
              options={options}
              loading={loadingOptions}
              onChange={chooseRun}
            />
          )}
          {waves.length > 0 && percent < 100 && (
            <div className="ml-auto flex min-w-0 items-center gap-4">
              <ProgressBar value={percent} className="hidden w-44 xl:flex" />
              {allRun ? (
                <Button
                  variant="glass"
                  onClick={() => setStoppingId(allRun.id)}
                  disabled={stopRun.isPending || finishRun.isPending}
                >
                  <Spinner />
                  {allRun.finishing ? 'Stopping after the running tasks' : 'Stop all waves'}
                </Button>
              ) : (
                percent < 100 && (
                  <Button
                    onClick={askAll}
                    disabled={
                      runBlockedBy !== undefined || leftToRun.length === 0 || startRun.isPending
                    }
                    title={runBlockedBy}
                  >
                    <Icon className="size-4">
                      <path d={playPath} />
                    </Icon>
                    Run All Waves
                  </Button>
                )
              )}
            </div>
          )}
        </div>
      }
    >
      {flow.description.trim() && (
        <CollapsibleMarkdown collapsedHeight={84} className="max-w-4xl text-ink-2" media={media}>
          {flow.description}
        </CollapsibleMarkdown>
      )}

      {waves.length > 0 && flow.planVersion && (
        <PlanReview
          approved={flow.planApproved}
          replanning={replanning}
          approving={approvePlan.isPending}
          onRead={() => setReading(true)}
          onApprove={() => approvePlan.mutate(flow.planVersion ?? '')}
          onReject={() => openReplan('')}
          replanBlocked={replanBlocked}
          findings={findings}
        />
      )}

      {/* With all the tasks done, the flow is completed only when its code is approved. */}
      {percent === 100 &&
        (flow.approved ? (
          <p role="status" className="flex items-center gap-2 text-sm text-emerald-300">
            <Icon className="size-4">
              <path d={checkCirclePath} />
            </Icon>
            Changes approved. This flow is completed.
          </p>
        ) : (
          <div className="flex animate-rise flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-amber-400/35 bg-amber-400/6 px-4 py-3.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
              <Icon className="size-[1.1rem]">
                <path d={codePath} />
              </Icon>
            </span>
            <div role="status" className="min-w-0 flex-1 basis-60">
              <p className="font-semibold text-ink">Every task is done</p>
              <p className="text-sm text-ink-2">
                Review what changed in the code to complete this flow.
              </p>
            </div>
            <Button onClick={() => navigate(reviewPath)} className="ml-auto">
              Review changes
            </Button>
          </div>
        ))}

      {waves.length === 0 ? (
        planning ? (
          <PlanningWaves onStop={() => stopRun.mutate(planRun.id)} stopping={stopRun.isPending} />
        ) : (
          <EmptyWaves
            onPlan={askPlan}
            disabled={run.providerId === '' || startRun.isPending}
            notice={planNotice}
          />
        )
      ) : (
        <ul className="stagger flex flex-col gap-2.5">
          {waves.map((wave, index) => (
            <WaveSection
              key={wave.id}
              wave={wave}
              index={index}
              code={waveCode(index)}
              open={openIds.has(wave.id)}
              onToggleOpen={() => toggleOpen(wave.id)}
              onOpenTask={(taskId) => setDialog({ taskId, open: true })}
              runOf={runOf}
              waitingOf={waitingOf}
              waitsForOf={waitsForOf}
              blockedBy={runBlockedBy}
              onRun={() => askWave(wave.id, index)}
              onStop={() => stopWave(wave.id)}
              onDismiss={stopTask}
              onReplan={
                flow.planVersion &&
                !replanBlocked &&
                wave.tasks.some((task) => task.status !== 'done')
                  ? () => openReplan(wave.id)
                  : undefined
              }
            />
          ))}
        </ul>
      )}

      {/* Sticks to the bottom of the screen while the page scrolls under it. */}
      {planRun?.terminal && (planning || planRun.status === 'failed') && (
        <div className="sticky bottom-4 z-10">
          <PlanTerminal
            key={planRun.id}
            projectId={project.id}
            flowId={flow.id}
            runId={planRun.id}
            running={planning}
            waiting={planRun.waiting}
            replanning={waves.length > 0}
            onStop={() => stopRun.mutate(planRun.id)}
          />
        </div>
      )}

      {dialogTask && (
        <TaskDialog
          task={dialogTask}
          media={media}
          open={dialog.open}
          terminal={taskTerminal(dialogTask.id)}
          footer={taskFooter(dialogTask.id)}
          onClose={() => setDialog((current) => ({ ...current, open: false }))}
        />
      )}

      <PlanReader
        projectId={project.id}
        flow={flow}
        open={reading}
        onClose={() => setReading(false)}
      />

      <ReplanDialog
        open={replan.open}
        title={`What should change in ${replanName}?`}
        feedback={feedback}
        onFeedback={(text) => setNotes({ key: notesKey, text })}
        media={media}
        settings={
          working.length === 0 ? (
            <NoProvider hasProviders={providers.length > 0} />
          ) : (
            <RunSettings
              providers={working}
              choice={replanChoice.choice}
              options={replanChoice.options}
              loading={replanChoice.loading}
              onChange={setReplanPick}
            />
          )
        }
        canReplan={replanChoice.choice.providerId !== '' && !startRun.isPending}
        onReplan={askReplan}
        onClose={() => setReplan((current) => ({ ...current, open: false }))}
      />

      <ConfirmDialog
        open={asking !== null}
        tone="primary"
        title={asking?.title ?? ''}
        description={asking?.description ?? ''}
        warning={asking?.warning}
        confirmLabel={asking?.confirmLabel ?? ''}
        onConfirm={confirmRun}
        onCancel={() => setAsking(null)}
      />

      <StopAllDialog
        run={stopping}
        onStop={() => {
          setStoppingId('')
          stopRun.mutate(stoppingId)
        }}
        onFinish={() => {
          setStoppingId('')
          finishRun.mutate(stoppingId)
        }}
        onCancel={() => setStoppingId('')}
      />

      <DeleteFlowDialog
        projectId={project.id}
        flows={deleting ? [flow] : []}
        onClose={() => setDeleting(false)}
        onDeleted={() => navigate(`/projects/${project.id}`, { replace: true })}
      />

      <FlowDialog
        open={editing}
        projectId={project.id}
        flow={flow}
        onSaved={(saved) => {
          if (saved.id !== flow.id) {
            navigate(`/projects/${project.id}/flows/${encodeURIComponent(saved.id)}`, {
              replace: true,
            })
          }
        }}
        onClose={() => setEditing(false)}
      />
    </PageShell>
  )
}

export default function Flow() {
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
  return <FlowView key={flow.id} project={project} flow={flow} />
}
