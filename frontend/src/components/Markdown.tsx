import { useMemo, type ComponentProps } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useMediaSrc, type MediaTarget } from '../services/media'

// An image is not loaded: its address can be of any server, and nothing leaves this computer
// by opening a text. It is a link, to open if wanted.
function ImageLink({ src, alt }: { src?: string; alt?: string }) {
  return (
    <a
      className="text-brand-soft underline-offset-2 hover:underline"
      href={src}
      target="_blank"
      rel="noreferrer"
    >
      Image: {alt || 'open'}
    </a>
  )
}

const elements: ComponentProps<typeof ReactMarkdown>['components'] = {
  h1: (props) => <h1 className="mt-5 mb-2 text-2xl font-bold first:mt-0" {...props} />,
  h2: (props) => <h2 className="mt-5 mb-2 text-xl font-semibold first:mt-0" {...props} />,
  h3: (props) => <h3 className="mt-4 mb-2 text-lg font-semibold first:mt-0" {...props} />,
  h4: (props) => <h4 className="mt-4 mb-1 font-semibold first:mt-0" {...props} />,
  p: (props) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0" {...props} />,
  // A list of checkboxes needs no bullets.
  ul: ({ className = '', ...props }) => (
    <ul
      className={`my-2 space-y-1 ${className.includes('contains-task-list') ? 'list-none pl-1' : 'list-disc pl-6'}`}
      {...props}
    />
  ),
  ol: (props) => <ol className="my-2 list-decimal space-y-1 pl-6" {...props} />,
  blockquote: (props) => (
    <blockquote className="my-3 border-l-2 border-line-strong pl-4 text-ink-2" {...props} />
  ),
  a: (props) => (
    <a
      className="text-brand-soft underline-offset-2 hover:underline"
      target="_blank"
      rel="noreferrer"
      {...props}
    />
  ),
  img: ({ src, alt }) => <ImageLink src={typeof src === 'string' ? src : undefined} alt={alt} />,
  hr: () => <hr className="my-4 border-line" />,
  pre: (props) => (
    <pre
      className="my-3 rounded-lg border border-line bg-canvas p-3 text-sm whitespace-pre-wrap wrap-anywhere"
      {...props}
    />
  ),
  // Inside a block of code ("pre") it keeps the look of the block.
  code: ({ className, ...props }) => (
    <code
      className={
        className
          ? `font-mono ${className}`
          : 'rounded bg-white/7 px-1 py-px font-mono text-[0.85em] text-brand-soft'
      }
      {...props}
    />
  ),
  table: (props) => (
    <div className="my-3 wrap-anywhere">
      <table className="w-full border-collapse text-left" {...props} />
    </div>
  ),
  th: (props) => <th className="border border-line px-3 py-1.5 font-semibold" {...props} />,
  td: (props) => <td className="border border-line px-3 py-1.5" {...props} />,
  input: (props) => <input className="mr-2 accent-brand" {...props} />,
}

// An image of the media folder of the text (pasted in an editor): it is on this computer, so it
// is shown. Any other image stays a link.
function MediaImage({ media, src, alt }: { media: MediaTarget; src?: string; alt?: string }) {
  const image = useMediaSrc(media, src)
  if (!image.isMedia) return <ImageLink src={src} alt={alt} />
  if (image.missing) return <span className="text-sm text-muted">Image not found: {src}</span>
  if (!image.src) return <span className="text-sm text-muted">Loading image...</span>
  return (
    <a href={image.src} target="_blank" rel="noreferrer" className="my-2 block w-fit">
      <img
        src={image.src}
        alt={alt ?? ''}
        className="max-h-96 max-w-full rounded-lg border border-line object-contain"
      />
    </a>
  )
}

// Shows markdown. It never runs HTML that is inside the text. With "media", it shows the images
// that the text links in its media folder ("media/<name>").
export default function Markdown({
  children,
  className = '',
  media,
}: {
  children: string
  className?: string
  media?: MediaTarget
}) {
  const mediaKey = media ? JSON.stringify(media) : ''
  const components = useMemo<typeof elements>(
    () =>
      mediaKey
        ? {
            ...elements,
            img: ({ src, alt }) => (
              <MediaImage
                media={JSON.parse(mediaKey)}
                src={typeof src === 'string' ? src : undefined}
                alt={alt}
              />
            ),
          }
        : elements,
    [mediaKey],
  )
  return (
    <div className={`min-w-0 wrap-break-word ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  )
}
