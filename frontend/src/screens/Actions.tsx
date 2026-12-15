import { useState, type CSSProperties } from 'react'
import ActionMenu from '../components/ActionMenu'
import Button from '../components/Button'
import ConfirmDialog from '../components/ConfirmDialog'
import EmptyState from '../components/EmptyState'
import Icon, { boltPath, pencilPath, plusPath, searchShapes, trashPath } from '../components/Icon'
import Loading from '../components/Loading'
import PageShell from '../components/PageShell'
import SearchInput from '../components/SearchInput'
import { useDeleteAction, useSavedActions, type SavedAction } from '../services/savedActions'
import { timeAgo } from '../services/time'
import { useToastStore } from '../stores/toast'
import ActionDialog from './actions/ActionDialog'
import { summary } from './project/summary'

export default function Actions() {
  const { data: items = [], isPending, error } = useSavedActions()
  // The window to create or edit an action: closed (null), or open with the one to edit
  // (action: null to create a new one).
  const [dialog, setDialog] = useState<{ action: SavedAction | null } | null>(null)
  const [deleting, setDeleting] = useState<SavedAction | null>(null)
  const remove = useDeleteAction()
  const showToast = useToastStore((state) => state.show)
  const [search, setSearch] = useState('')
  // The list is small and local: it is filtered on every key, with no wait.
  const query = search.trim().toLowerCase()
  const found = items.filter((action) =>
    `${action.name} ${action.content}`.toLowerCase().includes(query),
  )

  function confirmDelete() {
    if (!deleting) return
    remove.mutate(deleting.id, {
      onSuccess: () => {
        showToast({ title: 'Prompt deleted', description: `${deleting.name} was removed.` })
        setDeleting(null)
      },
    })
  }

  const newAction = (
    <Button onClick={() => setDialog({ action: null })}>
      <Icon>
        <path d={plusPath} />
      </Icon>
      New Prompt
    </Button>
  )

  return (
    <PageShell
      title="Prompts"
      subtitle="Instructions you write once and run on any project or flow, from its Run Prompt button."
      control={
        items.length > 0 && (
          <SearchInput value={search} onChange={setSearch} placeholder="Search prompts" shortcut />
        )
      }
      actions={items.length > 0 && newAction}
    >
      {isPending ? (
        <Loading className="py-16" />
      ) : error ? (
        <p role="alert" className="py-10 text-center text-red-300">
          Could not load the prompts: {error.message}
        </p>
      ) : items.length === 0 ? (
        <EmptyState icon={<path d={boltPath} />} title="No prompts yet" action={newAction}>
          A prompt is an instruction that you write once, such as a review or release notes, and run
          on any project or flow.
        </EmptyState>
      ) : found.length === 0 ? (
        <EmptyState
          icon={searchShapes}
          title={`No prompt matches “${search.trim()}”`}
          action={
            <Button variant="secondary" onClick={() => setSearch('')}>
              Clear search
            </Button>
          }
        >
          Try another name or a word of its instructions.
        </EmptyState>
      ) : (
        <ul className="stagger flex flex-col gap-2">
          {found.map((action, index) => (
            <li
              key={action.id}
              style={{ '--i': index } as CSSProperties}
              className="group relative flex items-center gap-4 rounded-xl border border-line bg-surface px-4 py-3.5 transition-colors duration-150 hover:border-line-strong hover:bg-surface-2 has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-brand"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-linear-to-b from-[#24282e] to-[#16181c] text-brand-soft">
                <Icon className="size-4">
                  <path d={boltPath} />
                </Icon>
              </span>
              {/* Its "after" covers the whole row: a click anywhere on it opens the action. */}
              <button
                type="button"
                onClick={() => setDialog({ action })}
                aria-label={`Edit ${action.name}`}
                className="min-w-0 flex-1 cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-xl"
              >
                <span className="block truncate font-semibold text-ink">{action.name}</span>
                <span className="block truncate text-sm text-ink-2">{summary(action.content)}</span>
                <span className="mt-0.5 block text-xs text-muted">
                  Updated {timeAgo(action.updatedAt)}
                </span>
              </button>
              <div className="relative z-10">
                <ActionMenu
                  label={`More options for ${action.name}`}
                  items={[
                    {
                      label: 'Edit',
                      icon: <path d={pencilPath} />,
                      onSelect: () => setDialog({ action }),
                    },
                    {
                      label: 'Delete',
                      icon: <path d={trashPath} />,
                      onSelect: () => {
                        remove.reset()
                        setDeleting(action)
                      },
                      danger: true,
                    },
                  ]}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <ActionDialog
        open={dialog !== null}
        action={dialog?.action ?? null}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="Delete prompt?"
        description={`${deleting?.name ?? 'This prompt'} and its file will be deleted. This cannot be undone.`}
        confirmLabel="Delete Prompt"
        pendingLabel="Deleting..."
        pending={remove.isPending}
        error={remove.error?.message}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </PageShell>
  )
}
