import { useState, type CSSProperties } from 'react'
import ActionMenu from '../components/ActionMenu'
import Button from '../components/Button'
import ConfirmDialog from '../components/ConfirmDialog'
import EmptyState from '../components/EmptyState'
import Icon, { memoryPath, pencilPath, plusPath, searchShapes, trashPath } from '../components/Icon'
import Loading from '../components/Loading'
import PageShell from '../components/PageShell'
import SearchInput from '../components/SearchInput'
import { useDeleteMemory, useMemory, type MemoryItem } from '../services/memory'
import { timeAgo } from '../services/time'
import { useToastStore } from '../stores/toast'
import MemoryDialog from './memory/MemoryDialog'
import { summary } from './project/summary'

// Notes that every run of every project reads (planning, replanning, tasks, validations and
// actions): the additional context of all the projects at once.
export default function Memory() {
  const { data: items = [], isPending, error } = useMemory()
  // The window to create or edit a note: closed (null), or open with the one to edit
  // (item: null to create a new one).
  const [dialog, setDialog] = useState<{ item: MemoryItem | null } | null>(null)
  const [deleting, setDeleting] = useState<MemoryItem | null>(null)
  const remove = useDeleteMemory()
  const showToast = useToastStore((state) => state.show)
  const [search, setSearch] = useState('')
  // The list is small and local: it is filtered on every key, with no wait.
  const query = search.trim().toLowerCase()
  const found = items.filter((item) =>
    `${item.title} ${item.content}`.toLowerCase().includes(query),
  )

  function confirmDelete() {
    if (!deleting) return
    remove.mutate(deleting.id, {
      onSuccess: () => {
        showToast({ title: 'Note deleted', description: `${deleting.title} was removed.` })
        setDeleting(null)
      },
    })
  }

  const newNote = (
    <Button onClick={() => setDialog({ item: null })}>
      <Icon>
        <path d={plusPath} />
      </Icon>
      New Note
    </Button>
  )

  return (
    <PageShell
      title="Memory"
      subtitle="Notes that every run of every project reads: planning, replanning, tasks and actions. Like the additional context of a project, for all of them."
      control={
        items.length > 0 && (
          <SearchInput value={search} onChange={setSearch} placeholder="Search memory" shortcut />
        )
      }
      actions={items.length > 0 && newNote}
    >
      {isPending ? (
        <Loading className="py-16" />
      ) : error ? (
        <p role="alert" className="py-10 text-center text-red-300">
          Could not load the memory: {error.message}
        </p>
      ) : items.length === 0 ? (
        <EmptyState icon={<path d={memoryPath} />} title="No memory yet" action={newNote}>
          A note of the memory is something every run should know, in every project: your
          conventions, preferences, rules and how you like things done.
        </EmptyState>
      ) : found.length === 0 ? (
        <EmptyState
          icon={searchShapes}
          title={`No note matches “${search.trim()}”`}
          action={
            <Button variant="secondary" onClick={() => setSearch('')}>
              Clear search
            </Button>
          }
        >
          Try another title or a word of its content.
        </EmptyState>
      ) : (
        <ul className="stagger flex flex-col gap-2">
          {found.map((item, index) => (
            <li
              key={item.id}
              style={{ '--i': index } as CSSProperties}
              className="group relative flex items-center gap-4 rounded-xl border border-line bg-surface px-4 py-3.5 transition-colors duration-150 hover:border-line-strong hover:bg-surface-2 has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-brand"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-linear-to-b from-[#24282e] to-[#16181c] text-brand-soft">
                <Icon className="size-4">
                  <path d={memoryPath} />
                </Icon>
              </span>
              {/* Its "after" covers the whole row: a click anywhere on it opens the note. */}
              <button
                type="button"
                onClick={() => setDialog({ item })}
                aria-label={`Edit ${item.title}`}
                className="min-w-0 flex-1 cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-xl"
              >
                <span className="block truncate font-semibold text-ink">{item.title}</span>
                <span className="block truncate text-sm text-ink-2">{summary(item.content)}</span>
                <span className="mt-0.5 block text-xs text-muted">
                  Updated {timeAgo(item.updatedAt)}
                </span>
              </button>
              <div className="relative z-10">
                <ActionMenu
                  label={`More options for ${item.title}`}
                  items={[
                    {
                      label: 'Edit',
                      icon: <path d={pencilPath} />,
                      onSelect: () => setDialog({ item }),
                    },
                    {
                      label: 'Delete',
                      icon: <path d={trashPath} />,
                      onSelect: () => {
                        remove.reset()
                        setDeleting(item)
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

      <MemoryDialog
        open={dialog !== null}
        item={dialog?.item ?? null}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="Delete note?"
        description={`${deleting?.title ?? 'This note'} and its file will be deleted. Runs will not read it anymore. This cannot be undone.`}
        confirmLabel="Delete Note"
        pendingLabel="Deleting..."
        pending={remove.isPending}
        error={remove.error?.message}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </PageShell>
  )
}
