import { useState } from 'react'
import { collapsePath, expandPath } from '../../components/Icon'
import IconButton from '../../components/IconButton'
import Markdown from '../../components/Markdown'
import Modal from '../../components/Modal'
import Spinner from '../../components/Spinner'
import { usePlanDocument, type Flow } from '../../services/flows'

// The whole plan, as a document to read: a narrow column of text, that can take the whole window.
export default function PlanReader({
  projectId,
  flow,
  open,
  onClose,
}: {
  projectId: string
  flow: Flow
  open: boolean
  onClose: () => void
}) {
  const [fullscreen, setFullscreen] = useState(false)
  const { data, error } = usePlanDocument(projectId, flow.id, flow.planUpdatedAt, open)

  return (
    <Modal
      open={open}
      title="Plan"
      extraWide
      fullscreen={fullscreen}
      closeOnEscape
      onClose={onClose}
      actions={
        <IconButton
          label={fullscreen ? 'Exit full screen' : 'Full screen'}
          onClick={() => setFullscreen(!fullscreen)}
        >
          <path d={fullscreen ? collapsePath : expandPath} />
        </IconButton>
      }
    >
      {/* Focused when it opens, so that the arrow keys scroll the text. */}
      <article
        data-autofocus
        tabIndex={-1}
        className="mx-auto w-full max-w-3xl pt-2 text-base leading-7 text-ink outline-none sm:px-4"
      >
        {error ? (
          <p role="alert" className="text-red-400">
            Could not read the plan: {error.message}
          </p>
        ) : data ? (
          // The whole plan: this window is opened to read it, and it scrolls.
          <Markdown
            media={{ kind: 'flow', projectId, flowId: flow.id }}
            className="[&_h2]:mt-8 [&_h2]:border-t [&_h2]:border-line [&_h2]:pt-6 [&_h3]:mt-6"
          >
            {data.markdown}
          </Markdown>
        ) : (
          <div role="status" className="flex items-center gap-3">
            <Spinner className="size-5" />
            Loading the plan...
          </div>
        )}
      </article>
    </Modal>
  )
}
