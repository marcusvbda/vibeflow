import { useId, useState } from 'react'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import Icon, { databaseShapes, documentShapes, plusPath } from '../../components/Icon'
import IconButton from '../../components/IconButton'
import Loading from '../../components/Loading'
import { useContextItems, useDeleteContextItem, type ContextItem } from '../../services/context'
import { useToastStore } from '../../stores/toast'
import ContextDialog from './ContextDialog'
import { summary } from './summary'

// What every flow of the project needs to know: information, references, decisions, guidelines.
// Each item is a markdown file in the context folder of the project. It sits beside the flows:
// it is read by them, not worked on every day.
export default function ContextBase({ projectId }: { projectId: string }) {
  const { data: items = [], isPending, error } = useContextItems(projectId)
  // The window to create or edit an item: closed (null), or open with the item to edit
  // (item: null to create a new one).
  const [dialog, setDialog] = useState<{ item: ContextItem | null } | null>(null)
  const [deleting, setDeleting] = useState<ContextItem | null>(null)
  const remove = useDeleteContextItem(projectId)
  const showToast = useToastStore((state) => state.show)
  const titleId = useId()

  function confirmDelete() {
    if (!deleting) return
    remove.mutate(deleting.id, {
      onSuccess: () => {
        showToast({ title: 'Item deleted', description: `${deleting.name} was removed.` })
        setDeleting(null)
        // The form of the item that is gone has nothing left to show.
        if (dialog?.item?.id === deleting.id) setDialog(null)
      },
    })
  }

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
    >
      <header className="flex items-start gap-3">
        <Icon className="mt-0.5 size-[1.1rem] shrink-0 text-brand-soft">{databaseShapes}</Icon>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="font-semibold text-ink">
            Additional Context
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            Notes every flow of this project reads: decisions, references, guidelines. Markdown
            files in the project's context folder. The Memory is read by every project.
          </p>
        </div>
        {items.length > 0 && (
          <IconButton label="New context item" size="sm" onClick={() => setDialog({ item: null })}>
            <path d={plusPath} />
          </IconButton>
        )}
      </header>

      {isPending ? (
        <Loading className="py-4" classSpinner="size-5" />
      ) : error ? (
        <p role="alert" className="text-sm text-red-300">
          Could not load the additional context: {error.message}
        </p>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-line-strong p-3">
          <p className="text-sm text-ink-2">
            Nothing yet. Add what the AI should know before it plans: conventions, where things are,
            decisions already made.
          </p>
          <Button variant="secondary" size="sm" onClick={() => setDialog({ item: null })}>
            <Icon className="size-3.5">
              <path d={plusPath} />
            </Icon>
            Add the first note
          </Button>
        </div>
      ) : (
        <ul className="-mx-1.5 flex flex-col">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setDialog({ item })}
                aria-label={`Edit ${item.name}`}
                className="flex w-full min-w-0 cursor-pointer items-start gap-2.5 rounded-lg px-1.5 py-2 text-left transition-colors hover:bg-white/4 focus-visible:outline-2 focus-visible:outline-brand"
              >
                <Icon className="mt-0.5 size-4 shrink-0 text-muted">{documentShapes}</Icon>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-ink">{item.name}</span>
                  <span className="block truncate text-xs text-muted">{summary(item.content)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ContextDialog
        open={dialog !== null}
        projectId={projectId}
        item={dialog?.item ?? null}
        onDelete={(item) => {
          remove.reset()
          setDeleting(item)
        }}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="Delete item?"
        description={`${deleting?.name ?? 'This item'} and its file will be deleted from the additional context. This cannot be undone.`}
        confirmLabel="Delete Item"
        pendingLabel="Deleting..."
        pending={remove.isPending}
        error={remove.error?.message}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </section>
  )
}
