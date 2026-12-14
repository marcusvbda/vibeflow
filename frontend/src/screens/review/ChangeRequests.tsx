import { useId, useState } from 'react'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import Icon, { pencilPath, plusPath, trashPath } from '../../components/Icon'
import IconButton from '../../components/IconButton'
import Markdown from '../../components/Markdown'
import MarkdownEditor from '../../components/MarkdownEditor'
import Modal from '../../components/Modal'
import { saveImages } from '../../services/media'
import { useAddChanges } from '../../services/review'
import { useChangesStore, type DraftChange } from '../../stores/changes'

const none: DraftChange[] = []

// What is being written in the window. "id" is of the request that is being edited.
export interface ChangeForm {
  id?: string
  text: string
  files: string[]
}

export const emptyChange: ChangeForm = { text: '', files: [] }

// The window where changes are asked for, each one about some files or about none. Sending them
// adds to the plan a wave with a task for each: the flow is not complete anymore.
export default function ChangeRequests({
  projectId,
  flowId,
  open,
  form,
  onForm,
  files,
  blockedBy,
  onClose,
  onAdded,
}: {
  projectId: string
  flowId: string
  open: boolean
  // Kept by the screen, so that it stays when the window is closed.
  form: ChangeForm
  onForm: (form: ChangeForm) => void
  // The files that the flow changed, to choose from.
  files: string[]
  // Why a wave cannot be added now.
  blockedBy: string | undefined
  onClose: () => void
  onAdded: () => void
}) {
  const key = `${projectId}/${flowId}`
  const drafts = useChangesStore((state) => state.drafts[key] ?? none)
  const setDrafts = useChangesStore((state) => state.set)
  const addChanges = useAddChanges(projectId, flowId)
  const [validation, setValidation] = useState(true)
  const [asking, setAsking] = useState(false)
  const filesId = useId()
  // The images pasted in the requests go to the flow, where its plan links them.
  const media = { kind: 'flow', projectId, flowId } as const
  const [imagesError, setImagesError] = useState('')

  const written = form.text.trim()
  // The list as it would be sent: what is still in the box goes too.
  const pending = !written
    ? drafts
    : form.id
      ? drafts.map((item) => (item.id === form.id ? { ...item, ...form, id: item.id } : item))
      : [...drafts, { id: 'new', text: written, files: form.files }]
  const count = pending.length
  // A file that was chosen and is not part of the changes anymore is still shown, to be removed.
  const choices = [...new Set([...files, ...form.files])]

  function keep() {
    if (!written) return
    setDrafts(
      key,
      pending.map((item) => (item.id === 'new' ? { ...item, id: crypto.randomUUID() } : item)),
    )
    onForm(emptyChange)
  }

  function remove(id: string) {
    setDrafts(
      key,
      drafts.filter((item) => item.id !== id),
    )
    if (form.id === id) onForm(emptyChange)
  }

  async function confirm() {
    setAsking(false)
    setImagesError('')
    try {
      await saveImages(media, pending.map((item) => item.text).join('\n'))
    } catch (failure) {
      return setImagesError(`The images could not be saved: ${(failure as Error).message}`)
    }
    addChanges.mutate(
      { requests: pending.map(({ text, files }) => ({ text, files })), validation },
      {
        onSuccess: () => {
          setDrafts(key, [])
          onForm(emptyChange)
          onClose()
          onAdded()
        },
      },
    )
  }

  return (
    <>
      <Modal open={open} extraWide title="Request changes" onClose={onClose}>
        <div className="flex min-w-0 flex-col gap-4">
          {drafts.length > 0 && (
            <ul aria-label="Change requests" className="flex flex-col gap-2">
              {drafts.map((draft, index) => (
                <li
                  key={draft.id}
                  className={`flex min-w-0 items-start gap-3 rounded-lg border px-3 py-2 ${form.id === draft.id ? 'border-brand' : 'border-line'}`}
                >
                  <span className="shrink-0 font-semibold text-muted">{index + 1}.</span>
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <Markdown media={media}>{draft.text}</Markdown>
                    {draft.files.length > 0 && (
                      <ul aria-label="Files" className="mt-1 flex flex-wrap gap-1.5">
                        {draft.files.map((file) => (
                          <li
                            key={file}
                            className="rounded-md bg-line/70 px-2 py-0.5 font-mono text-xs"
                          >
                            {file}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <span className="flex shrink-0 gap-1">
                    <IconButton label={`Edit change ${index + 1}`} onClick={() => onForm(draft)}>
                      <path d={pencilPath} />
                    </IconButton>
                    <IconButton
                      label={`Remove change ${index + 1}`}
                      onClick={() => remove(draft.id)}
                    >
                      <path d={trashPath} />
                    </IconButton>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <MarkdownEditor
            label="What should change"
            media={media}
            value={form.text}
            onChange={(text) => onForm({ ...form, text })}
            placeholder={
              'What should change?\n\nSay what you expected. One change in each request.'
            }
          />

          {choices.length > 0 && (
            <fieldset className="min-w-0">
              <legend id={filesId} className="mb-2 text-sm font-medium">
                Files <span className="font-normal text-muted">(optional)</span>
              </legend>
              <ul className="flex max-h-36 flex-col overflow-y-auto rounded-lg border border-line p-1">
                {choices.map((file) => (
                  <li key={file}>
                    <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1 text-sm hover:bg-line/60">
                      <input
                        type="checkbox"
                        checked={form.files.includes(file)}
                        onChange={(event) =>
                          onForm({
                            ...form,
                            files: event.target.checked
                              ? [...form.files, file]
                              : form.files.filter((item) => item !== file),
                          })
                        }
                        className="mt-0.5 size-4 shrink-0"
                      />
                      <span className="min-w-0 font-mono wrap-anywhere">{file}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}

          <div className="flex justify-end gap-3">
            {(form.id || written) && (
              <Button variant="secondary" onClick={() => onForm(emptyChange)}>
                Clear
              </Button>
            )}
            <Button variant="secondary" onClick={keep} disabled={!written}>
              <Icon className="size-4">
                <path d={plusPath} />
              </Icon>
              {form.id ? 'Save change' : 'Add another'}
            </Button>
          </div>

          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={validation}
                onChange={(event) => setValidation(event.target.checked)}
                className="size-4"
              />
              Validate the changes at the end
            </label>
            <Button
              onClick={() => setAsking(true)}
              disabled={count === 0 || blockedBy !== undefined || addChanges.isPending}
              className="ml-auto"
            >
              {addChanges.isPending ? 'Adding...' : 'Create adjustments wave'}
            </Button>
          </div>
          {blockedBy && <p className="text-right text-sm text-muted">{blockedBy}</p>}
          {imagesError && (
            <p role="alert" className="text-right text-sm text-red-300">
              {imagesError}
            </p>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={asking}
        tone="primary"
        title="Create the adjustments wave?"
        description={`A new wave is added to the plan with ${count === 1 ? 'a task for your request' : `${count} tasks, one for each request`}${validation ? ', and a task that validates them' : ''}. The flow is no longer complete until they are done and you approve the code again. Nothing runs yet: you start the wave in the flow.`}
        confirmLabel="Create wave"
        onConfirm={confirm}
        onCancel={() => setAsking(false)}
      />
    </>
  )
}
