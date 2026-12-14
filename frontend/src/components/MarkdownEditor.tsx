import { useId, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { addPendingImage, isImage, type MediaTarget } from '../services/media'
import Markdown from './Markdown'

// A box to write markdown, with a tab to see how it looks. The box can be made taller by
// dragging its corner. With "media", an image can be pasted (or dropped) in it: it is linked in
// the text as "media/<name>", and it goes to that media folder when the text is saved (whoever
// saves calls saveImages).
export default function MarkdownEditor({
  value,
  onChange,
  placeholder,
  label,
  previewClassName,
  media,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  label: string
  // Styles of the preview, to look as where the text is read.
  previewClassName?: string
  // Where the images of the text are kept. Without it, images cannot be added.
  media?: MediaTarget
}) {
  const [preview, setPreview] = useState(false)
  const id = useId()
  const box = useRef<HTMLTextAreaElement>(null)

  // Writes a link for each image where the cursor is, each on a line of its own.
  function addImages(files: File[], event: ClipboardEvent | DragEvent) {
    const images = files.filter(isImage)
    if (!media || images.length === 0) return
    event.preventDefault()
    const textarea = box.current
    const start = textarea?.selectionStart ?? value.length
    const end = textarea?.selectionEnd ?? value.length
    const before = value.slice(0, start)
    const links = images.map((image) => `![image](${addPendingImage(image)})`).join('\n\n')
    const inserted = `${before && !before.endsWith('\n') ? '\n\n' : ''}${links}\n`
    onChange(before + inserted + value.slice(end))
    // The cursor goes after what was added, once the text has it.
    const caret = start + inserted.length
    requestAnimationFrame(() => textarea?.setSelectionRange(caret, caret))
  }
  const tabs = [
    { name: 'Write', selected: !preview, select: () => setPreview(false) },
    { name: 'Preview', selected: preview, select: () => setPreview(true) },
  ]

  return (
    <div className="overflow-hidden rounded-2xl bg-well ring-1 ring-line-strong transition-shadow focus-within:ring-2 focus-within:ring-brand/70">
      <div
        role="tablist"
        aria-label={`${label} editor`}
        className="flex flex-wrap items-center gap-0.5 border-b border-line p-1.5"
      >
        {tabs.map((tab) => (
          <button
            key={tab.name}
            type="button"
            role="tab"
            // Tab goes from field to field: these are for the mouse.
            tabIndex={-1}
            aria-selected={tab.selected}
            aria-controls={id}
            onClick={tab.select}
            className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand ${
              tab.selected ? 'bg-[#262a30] text-ink' : 'text-muted hover:text-ink'
            }`}
          >
            {tab.name}
          </button>
        ))}
        <span className="ml-auto self-center pr-2 text-xs text-muted">
          {media ? 'Markdown · paste images' : 'Markdown'}
        </span>
      </div>

      <div id={id} role="tabpanel">
        {preview ? (
          <div className="scroll-minimal h-[clamp(6rem,calc(100dvh-24rem),14rem)] overflow-y-auto px-4 py-3 text-ink-2">
            {value.trim() ? (
              <Markdown className={previewClassName} media={media}>
                {value}
              </Markdown>
            ) : (
              <p className="text-muted/70">Nothing to preview.</p>
            )}
          </div>
        ) : (
          <textarea
            ref={box}
            aria-label={label}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onPaste={(event) => addImages([...event.clipboardData.files], event)}
            onDrop={(event) => addImages([...event.dataTransfer.files], event)}
            placeholder={placeholder}
            spellCheck
            // The sans face: what is written here is prose (what a flow is for, what to change).
            className="scroll-minimal block h-[clamp(6rem,calc(100dvh-24rem),14rem)] w-full resize-y bg-transparent px-4 py-3 text-sm leading-relaxed text-ink outline-none placeholder:text-muted"
          />
        )}
      </div>
    </div>
  )
}
