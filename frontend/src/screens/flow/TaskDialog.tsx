import { useState, type ReactNode } from 'react'
import Icon from '../../components/Icon'
import Markdown from '../../components/Markdown'
import Modal from '../../components/Modal'
import ProgressBar from '../../components/ProgressBar'
import type { Task } from '../../services/flows'
import type { MediaTarget } from '../../services/media'
import { readableGuidance } from './readableGuidance'
import { taskList } from './progress'
import { documentShapes } from '../../components/Icon'
import EmptyState from '../../components/EmptyState'
import Segmented from '../../components/Segmented'

const statuses = {
  todo: { label: 'To do', style: 'bg-white/6 text-ink-2' },
  doing: { label: 'Doing', style: 'bg-brand/15 text-brand-soft' },
  done: { label: 'Done', style: 'bg-emerald-400/12 text-emerald-300' },
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line pt-5">
      <h3 className="mb-3 text-sm font-semibold text-ink">{title}</h3>
      {children}
    </section>
  )
}

function Details({ task, media }: { task: Task; media: MediaTarget }) {
  return (
    // Only the text scrolls, so the title, the close button and the run stay in view.
    <div
      tabIndex={0}
      className="scroll-minimal relative min-h-24 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain pr-3 leading-7 text-ink-2 outline-none focus-visible:ring-1 focus-visible:ring-brand/60"
    >
      {/* Whole, not collapsed: the window is opened to read the task, and this part scrolls. */}
      <div>
        <div className="flex flex-col gap-6">
          {task.guidance && (
            <Section title="Guidance">
              <Markdown
                media={media}
                className="[&_li]:pl-1 [&_li]:leading-7 [&_li]:marker:text-brand [&_p]:leading-7 [&_ul]:space-y-3 [&_ul]:pl-5"
              >
                {readableGuidance(task.guidance)}
              </Markdown>
            </Section>
          )}
          {task.steps.length > 0 && (
            <Section title="Steps">
              <ul className="flex flex-col gap-2">
                {task.steps.map((step) => (
                  <li
                    key={step.text}
                    className="flex gap-3 rounded-lg border border-line bg-well px-3 py-2"
                  >
                    <span
                      aria-hidden="true"
                      // The same box as a checkbox of the app (index.css), as the plan shows it.
                      className={`mt-1 flex size-4 shrink-0 items-center justify-center rounded-[5px] ${step.done ? 'bg-brand text-on-brand' : 'bg-canvas ring-1 ring-white/20 ring-inset'}`}
                    >
                      {step.done && (
                        <Icon className="size-3 stroke-3">
                          <path d="M5 12.5 10 17.5 19 7" />
                        </Icon>
                      )}
                    </span>
                    <span className="sr-only">{step.done ? 'Done:' : 'To do:'}</span>
                    <Markdown>{step.text}</Markdown>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {task.doneWhen.length > 0 && (
            <Section title="Done when">
              <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-emerald-400">
                {task.doneWhen.map((condition) => (
                  <li key={condition} className="pl-1">
                    <Markdown>{condition}</Markdown>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {!task.guidance && task.steps.length === 0 && task.doneWhen.length === 0 && (
            <EmptyState compact icon={documentShapes} title="No details">
              The plan has no details for this task.
            </EmptyState>
          )}
        </div>
      </div>
    </div>
  )
}

// The terminal of the task, when it has one, and the details, one at a time.
function Body({ task, terminal, media }: { task: Task; terminal: ReactNode; media: MediaTarget }) {
  const [view, setView] = useState<'terminal' | 'details'>('terminal')
  const shown = terminal ? view : 'details'

  return (
    <div className="mt-5 flex min-h-0 flex-col">
      {terminal && (
        <div className="mb-3 shrink-0 self-start">
          <Segmented
            label="Show"
            value={shown}
            onChange={setView}
            options={[
              { value: 'terminal', label: 'Terminal' },
              { value: 'details', label: 'Details' },
            ]}
          />
        </div>
      )}
      {/* Hidden, not removed: it keeps its output while the details are read. */}
      {terminal && <div className={shown === 'terminal' ? '' : 'hidden'}>{terminal}</div>}
      {shown === 'details' && <Details task={task} media={media} />}
    </div>
  )
}

// Everything about a task: what the plan says, with room to read it, its terminal while it runs
// and, below, how to run it.
export default function TaskDialog({
  task,
  open,
  terminal,
  footer,
  media,
  onClose,
}: {
  task: Task
  // Where the images that its guidance links are: the media folder of the flow.
  media: MediaTarget
  open: boolean
  terminal?: ReactNode
  footer: ReactNode
  onClose: () => void
}) {
  const status = statuses[task.status]

  return (
    <Modal
      open={open}
      extraWide
      closeOnEscape
      title={`${task.id} · ${task.title}`}
      onClose={onClose}
    >
      <div className="flex shrink-0 items-center gap-4">
        <span
          className={`inline-flex h-6 shrink-0 items-center rounded-md px-2 text-xs font-medium ${status.style}`}
        >
          {status.label}
        </span>
        <ProgressBar value={task.progress} className="min-w-0 flex-1" />
      </div>
      {/* Whether it can run at the same time as other tasks, or what has to be done first. */}
      <p className="mt-3 shrink-0 text-sm text-ink-2">
        {task.dependsOn.length === 0
          ? 'Independent: it can run at the same time as other tasks.'
          : `Depends on ${taskList(task.dependsOn)}: it starts only when ${task.dependsOn.length === 1 ? 'it is' : 'they are'} done.`}
      </p>
      {task.tags.length > 0 && (
        <ul aria-label="About this task" className="mt-3 flex shrink-0 flex-wrap gap-1.5">
          {task.tags.map((tag) => (
            <li key={tag} className="rounded bg-white/6 px-1.5 py-0.5 text-xs text-ink-2">
              {tag}
            </li>
          ))}
        </ul>
      )}

      <Body key={task.id} task={task} terminal={terminal} media={media} />

      <div className="mt-5 shrink-0 border-t border-line pt-4">{footer}</div>
    </Modal>
  )
}
