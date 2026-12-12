import { useQueries } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useBootstrap } from '../services/bootstrap'
import { flowsQuery } from '../services/flows'
import { shortPath } from '../services/paths'
import { useCommandPalette } from '../stores/palette'
import Icon, {
  boltPath,
  checkCirclePath,
  folderPath,
  gearShapes,
  memoryPath,
  nodesShapes,
  searchShapes,
  terminalPath,
} from './Icon'

interface Entry {
  id: string
  group: 'Screens' | 'Projects' | 'Flows'
  label: string
  detail?: string
  icon: ReactNode
  to: string
  // Words that find it besides its label.
  keywords: string
  done?: boolean
}

const screens: Entry[] = [
  {
    id: 's/',
    group: 'Screens',
    label: 'Projects',
    icon: <path d={folderPath} />,
    to: '/',
    keywords: 'home',
  },
  {
    id: 's/actions',
    group: 'Screens',
    label: 'Actions',
    icon: <path d={boltPath} />,
    to: '/actions',
    keywords: 'instructions',
  },
  {
    id: 's/memory',
    group: 'Screens',
    label: 'Memory',
    icon: <path d={memoryPath} />,
    to: '/memory',
    keywords: 'context notes every project',
  },
  {
    id: 's/providers',
    group: 'Screens',
    label: 'AI Providers',
    icon: <path d={terminalPath} />,
    to: '/providers',
    keywords: 'claude codex alias usage',
  },
  {
    id: 's/settings',
    group: 'Screens',
    label: 'Settings',
    icon: gearShapes,
    to: '/settings',
    keywords: 'workspace folder reset',
  },
]

// Every word typed must be found, in any order.
function matches(entry: Entry, words: string[]) {
  const text = `${entry.label} ${entry.detail ?? ''} ${entry.keywords}`.toLowerCase()
  return words.every((word) => text.includes(word))
}

// ⌘K (Ctrl+K on Windows and Linux): go to any screen, project or flow by typing a few letters of
// its name, without the mouse. A native modal <dialog>: the page is inert behind it and Escape
// closes it.
export default function CommandPalette() {
  const { isOpen, close, toggle } = useCommandPalette()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (isOpen && !element.open) element.showModal()
    if (!isOpen && element.open) element.close()
  }, [isOpen])

  return (
    <dialog
      ref={dialog}
      aria-label="Go to"
      onClose={close}
      onClick={(event) => {
        // A click on the dim around the panel closes it.
        if (event.target === event.currentTarget) close()
      }}
      className="m-0 mx-auto mt-[12dvh] max-h-[70dvh] w-[min(38rem,calc(100%-2rem))] overflow-hidden rounded-2xl border border-line-strong bg-raised p-0 text-ink shadow-[0_24px_80px_rgb(0_0_0/0.55)] backdrop:bg-black/55 open:animate-rise"
    >
      {isOpen && <PaletteBody onDone={close} />}
    </dialog>
  )
}

function PaletteBody({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate()
  const { data } = useBootstrap()
  const projects = data?.projects ?? []
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const list = useRef<HTMLUListElement>(null)

  // The flows of every project, from the cache of their screens when it has them.
  const flowLists = useQueries({ queries: projects.map((project) => flowsQuery(project.id)) })

  const projectEntries: Entry[] = projects.map((project) => ({
    id: `p/${project.id}`,
    group: 'Projects',
    label: project.name,
    detail: shortPath(project.path),
    icon: <path d={folderPath} />,
    to: `/projects/${project.id}`,
    keywords: project.description,
  }))

  const flowEntries: Entry[] = projects
    .flatMap((project, index) => (flowLists[index]?.data ?? []).map((flow) => ({ project, flow })))
    // Open flows first, the ones touched last on top.
    .sort(
      (a, b) =>
        Number(a.flow.approved) - Number(b.flow.approved) ||
        b.flow.updatedAt.localeCompare(a.flow.updatedAt),
    )
    .map(({ project, flow }) => ({
      id: `f/${project.id}/${flow.id}`,
      group: 'Flows',
      label: flow.name,
      detail: project.name,
      icon: flow.approved ? <path d={checkCirclePath} /> : nodesShapes,
      to: `/projects/${project.id}/flows/${encodeURIComponent(flow.id)}`,
      keywords: flow.approved ? 'completed done' : 'open',
      done: flow.approved,
    }))

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  // Without a query: the screens, the projects and the flows that are open.
  const entries = words.length
    ? [...screens, ...projectEntries, ...flowEntries].filter((entry) => matches(entry, words))
    : [...screens, ...projectEntries, ...flowEntries.filter((entry) => !entry.done).slice(0, 8)]
  const active = Math.min(activeIndex, Math.max(entries.length - 1, 0))

  function go(entry: Entry | undefined) {
    if (!entry) return
    onDone()
    navigate(entry.to)
  }

  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <div className="flex max-h-[70dvh] flex-col">
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Icon className="size-[1.1rem] shrink-0 text-muted">{searchShapes}</Icon>
        <input
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActiveIndex((active + 1) % Math.max(entries.length, 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActiveIndex((active - 1 + entries.length) % Math.max(entries.length, 1))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              go(entries[active])
            }
          }}
          placeholder="Go to a project, a flow or a screen"
          aria-label="Go to a project, a flow or a screen"
          aria-controls="palette-list"
          aria-activedescendant={entries[active] ? `palette-${entries[active].id}` : undefined}
          role="combobox"
          aria-expanded="true"
          spellCheck={false}
          className="h-14 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted"
        />
        <span className="kbd">Esc</span>
      </div>

      {entries.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted">
          Nothing is called “{query.trim()}”. Try a word of a project or flow name.
        </p>
      ) : (
        <ul
          ref={list}
          id="palette-list"
          role="listbox"
          aria-label="Results"
          className="scroll-minimal min-h-0 flex-1 overflow-y-auto p-2"
        >
          {entries.map((entry, index) => (
            <li key={entry.id} role="presentation">
              {(index === 0 || entries[index - 1].group !== entry.group) && (
                <p className="px-2.5 pt-2.5 pb-1.5 text-xs font-medium text-muted">{entry.group}</p>
              )}
              <div
                id={`palette-${entry.id}`}
                role="option"
                aria-selected={index === active}
                data-index={index}
                onMouseMove={() => index !== active && setActiveIndex(index)}
                onClick={() => go(entry)}
                className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 ${
                  index === active ? 'bg-white/[0.07] text-ink' : 'text-ink-2'
                }`}
              >
                <Icon
                  className={`size-4 shrink-0 ${entry.done ? 'text-emerald-400' : index === active ? 'text-brand-soft' : 'text-muted'}`}
                >
                  {entry.icon}
                </Icon>
                <span className="min-w-0 flex-1 truncate text-sm">{entry.label}</span>
                {entry.detail && (
                  <span className="max-w-[45%] shrink-0 truncate text-xs text-muted">
                    {entry.detail}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="kbd">↑</span>
          <span className="kbd">↓</span>
          to move
        </span>
        <span className="flex items-center gap-1.5">
          <span className="kbd">↵</span>
          to open
        </span>
      </div>
    </div>
  )
}
