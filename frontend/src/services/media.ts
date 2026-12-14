import { useQuery } from '@tanstack/react-query'
import { useBackendStore } from '../stores/backend'
import { api } from './backend'

// Where the images of a markdown text are kept: in the "media" folder beside the text, which
// links them as "media/<name>". A flow that is being created has no folder yet ("flowId" is
// empty): its images are sent once it is saved, to the flow that was created.
export type MediaTarget =
  | { kind: 'flow'; projectId: string; flowId?: string }
  | { kind: 'context'; projectId: string }
  | { kind: 'memory' }

const types: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
}

// A link to an image of the media folder, as the editor writes it: media/<name>.
const LINK = /\]\(\s*<?media\/([\w.-]+)>?\s*\)/g
export const MEDIA_PREFIX = 'media/'

// The images that were pasted and are not saved yet, by name. They live in this page only:
// saving the text sends those that it links.
const pending = new Map<string, { blob: Blob; url: string }>()

function folderUrl(target: MediaTarget): string | null {
  if (target.kind === 'memory') return '/api/memory/media'
  const project = `/api/projects/${encodeURIComponent(target.projectId)}`
  if (target.kind === 'context') return `${project}/context/media`
  return target.flowId ? `${project}/flows/${encodeURIComponent(target.flowId)}/media` : null
}

export function isImage(file: File | Blob): boolean {
  return file.type in types
}

// Keeps a pasted image until the text is saved. Returns the link to write in the text.
export function addPendingImage(blob: Blob): string {
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  const name = `image-${stamp}-${crypto.randomUUID().slice(0, 6)}.${types[blob.type]}`
  pending.set(name, { blob, url: URL.createObjectURL(blob) })
  return `${MEDIA_PREFIX}${name}`
}

// Sends to the media folder the pasted images that the text links. What it does not link (it was
// pasted and then erased) is not sent. Call it when the text is saved: for a new flow, once it is
// created, with its id.
export async function saveImages(target: MediaTarget, text: string): Promise<void> {
  const names = [...text.matchAll(LINK)].map((match) => match[1]).filter((n) => pending.has(n))
  if (names.length === 0) return
  const folder = folderUrl(target)
  if (!folder) throw new Error('the images have nowhere to go yet.')
  for (const name of new Set(names)) {
    const { blob } = pending.get(name)!
    await api(`${folder}/${encodeURIComponent(name)}`, {
      method: 'PUT',
      headers: { 'Content-Type': blob.type },
      body: blob,
    })
    // It stays shown from memory until the page closes: the address of the saved one is the same.
  }
}

// What an <img> can show for a link of the text: the pasted image while it is not saved, or the
// saved one (read with the token, so it is fetched and given an address of this page). Null for
// a link that is not to the media folder, or while it loads.
export function useMediaSrc(target: MediaTarget | undefined, src: string | undefined) {
  const name = src?.startsWith(MEDIA_PREFIX) ? src.slice(MEDIA_PREFIX.length) : ''
  const local = pending.get(name)?.url
  const folder = target ? folderUrl(target) : null
  const { data, isError } = useQuery({
    queryKey: ['media', folder, name],
    queryFn: async () => {
      const { url, token } = useBackendStore.getState()
      const response = await fetch(`${url}${folder}/${encodeURIComponent(name)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!response.ok) throw new Error('not found')
      return URL.createObjectURL(await response.blob())
    },
    enabled: Boolean(name && folder && !local),
    staleTime: Infinity,
    retry: false,
  })
  return { isMedia: Boolean(name), src: local ?? data ?? null, missing: !local && isError }
}
