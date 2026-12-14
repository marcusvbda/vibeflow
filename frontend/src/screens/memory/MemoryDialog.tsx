import { useId, useState } from 'react'
import Button from '../../components/Button'
import Icon from '../../components/Icon'
import MarkdownEditor from '../../components/MarkdownEditor'
import Modal from '../../components/Modal'
import TextField from '../../components/TextField'
import { saveImages } from '../../services/media'
import { useSaveMemory, type MemoryItem } from '../../services/memory'
import { useToastStore } from '../../stores/toast'

function MemoryForm({
  item,
  onSaved,
  onCancel,
}: {
  item: MemoryItem | null
  onSaved: () => void
  onCancel: () => void
}) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [content, setContent] = useState(item?.content ?? '')
  const [error, setError] = useState<string | null>(null)
  const save = useSaveMemory()
  const showToast = useToastStore((state) => state.show)
  const titleId = useId()
  const errorId = useId()

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!title.trim()) return setError('Enter a title for the note.')
    if (!content.trim()) return setError('Enter the content of the note.')
    // The images first: the text that is saved links them.
    try {
      await saveImages({ kind: 'memory' }, content)
    } catch (failure) {
      return setError(`The images could not be saved: ${(failure as Error).message}`)
    }
    save.mutate(
      { id: item?.id, fields: { title: title.trim(), content: content.trim() } },
      {
        onSuccess: () => {
          showToast({
            title: item ? 'Note updated' : 'Note created',
            description: `${title.trim()} was saved.`,
          })
          onSaved()
        },
        onError: (failure) => setError(failure.message),
      },
    )
  }

  return (
    <form onSubmit={submit} aria-describedby={errorId} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor={titleId} className="text-sm font-medium">
          Title
        </label>
        <TextField
          id={titleId}
          type="text"
          value={title}
          maxLength={80}
          autoFocus
          onChange={(event) => {
            setTitle(event.target.value)
            setError(null)
          }}
          placeholder="Coding conventions"
          className="w-full"
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Content</span>
        <MarkdownEditor
          label="Content"
          media={{ kind: 'memory' }}
          value={content}
          onChange={(value) => {
            setContent(value)
            setError(null)
          }}
          placeholder={
            'What should every run of every project know?\n\nYou can use **markdown**: lists, links, code...'
          }
        />
      </div>

      <p id={errorId} role="alert" className="text-sm text-red-300 empty:hidden">
        {error}
      </p>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button variant="secondary" onClick={onCancel} disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          <Icon>
            <path d="m5 12 5 5 9-10" />
          </Icon>
          {save.isPending ? 'Saving...' : item ? 'Save' : 'Create Note'}
        </Button>
      </div>
    </form>
  )
}

// Window to create a note of the memory, or to change one (null to create a new one). Saving
// closes it.
export default function MemoryDialog({
  open,
  item,
  onClose,
}: {
  open: boolean
  item: MemoryItem | null
  onClose: () => void
}) {
  return (
    <Modal open={open} wide title={item ? 'Edit note' : 'New note'} onClose={onClose}>
      <MemoryForm
        // "key": another note starts with its own fields.
        key={item?.id ?? 'new'}
        item={item}
        onSaved={onClose}
        onCancel={onClose}
      />
    </Modal>
  )
}
