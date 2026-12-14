import type { ComponentProps } from 'react'
import Collapsible from './Collapsible'
import type { MediaTarget } from '../services/media'
import Markdown from './Markdown'

// Markdown that shows only its first lines when it is long, with a button to read the rest.
export default function CollapsibleMarkdown({
  children,
  media,
  ...props
}: Omit<ComponentProps<typeof Collapsible>, 'children'> & {
  children: string
  // Where the images that it links are (see Markdown).
  media?: MediaTarget
}) {
  return (
    <Collapsible {...props}>
      <Markdown media={media}>{children}</Markdown>
    </Collapsible>
  )
}
