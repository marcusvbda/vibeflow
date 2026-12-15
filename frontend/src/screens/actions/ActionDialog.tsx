import { useId, useState } from 'react'
import Button from '../../components/Button'
import Icon from '../../components/Icon'
import MarkdownEditor from '../../components/MarkdownEditor'
import Modal from '../../components/Modal'
import { useSaveAction, type SavedAction } from '../../services/savedActions'
import { useToastStore } from '../../stores/toast'
import { actionText } from './actionText'
import TextField from '../../components/TextField'

function ActionForm({
  action,
  onSaved,
  onCancel,
}: {
  action: SavedAction | null
  onSaved: () => void
  onCancel: () => void
}) {
  const [name, setName] = useState(action?.name ?? '')
  const [content, setContent] = useState(action?.content ?? '')
  const [error, setError] = useState<string | null>(null)
  const save = useSaveAction()
  const showToast = useToastStore((state) => state.show)
  const nameId = useId()
  const errorId = useId()

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) return setError('Enter a name for the prompt.')
    if (!content.trim()) return setError('Enter what the prompt should do.')
    save.mutate(
      { id: action?.id, fields: { name: name.trim(), content: content.trim() } },
      {
        onSuccess: () => {
          showToast({
            title: action ? 'Prompt updated' : 'Prompt created',
            description: `${name.trim()} was saved.`,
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
        <label htmlFor={nameId} className="text-sm font-medium">
          Name
        </label>
        <TextField
          id={nameId}
          type="text"
          value={name}
          maxLength={80}
          autoFocus
          onChange={(event) => {
            setName(event.target.value)
            setError(null)
          }}
          placeholder="Review my changes"
          className="w-full"
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Instructions</span>
        <MarkdownEditor
          label="Instructions"
          previewClassName={actionText}
          value={content}
          onChange={(value) => {
            setContent(value)
            setError(null)
          }}
          placeholder={'What should the AI do?\n\nYou can use **markdown**: lists, links, code...'}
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
          {save.isPending ? 'Saving...' : action ? 'Save' : 'Create Prompt'}
        </Button>
      </div>
    </form>
  )
}

// Window to create an action, or to change one (null to create a new one). Saving closes it.
export default function ActionDialog({
  open,
  action,
  onClose,
}: {
  open: boolean
  action: SavedAction | null
  onClose: () => void
}) {
  return (
    <Modal open={open} wide title={action ? 'Edit prompt' : 'New prompt'} onClose={onClose}>
      <ActionForm
        // "key": another action starts with its own fields.
        key={action?.id ?? 'new'}
        action={action}
        onSaved={onClose}
        onCancel={onClose}
      />
    </Modal>
  )
}
