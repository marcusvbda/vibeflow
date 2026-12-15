import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useCommandPalette } from '../stores/palette'
import Icon, {
  boltPath,
  folderPath,
  gearShapes,
  memoryPath,
  searchShapes,
  terminalPath,
} from './Icon'
import { GlassLens } from './liquid-glass'
import Logo from './Logo'
import PrivacyNotice from './PrivacyNotice'
import ProvidersBar from './ProvidersBar'

// "also": other routes that belong to the item (a project is inside Projects).
const items: { to: string; label: string; icon: ReactNode; end?: boolean; also?: string }[] = [
  { to: '/', label: 'Projects', icon: <path d={folderPath} />, end: true, also: '/projects' },
  { to: '/prompts', label: 'Prompts', icon: <path d={boltPath} /> },
  { to: '/memory', label: 'Memory', icon: <path d={memoryPath} /> },
  { to: '/providers', label: 'AI Providers', icon: <path d={terminalPath} /> },
  { to: '/settings', label: 'Settings', icon: gearShapes },
]

function isAlso(prefix: string | undefined, pathname: string) {
  return prefix !== undefined && (pathname === prefix || pathname.startsWith(`${prefix}/`))
}

const isMac = navigator.userAgent.includes('Mac')

// Always visible: it stays in place while the screen next to it changes. The active item follows
// the current route, and a lens of glass travels to it when the route changes (GlassLens on our
// own markup: the items fill the width and read from the left, as a menu does).
// Below the nav: what the user glances at all day, whether the providers answer.
export default function Sidebar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const openPalette = useCommandPalette((state) => state.open)
  const active = items.find(
    (item) =>
      (item.end ? pathname === item.to : pathname.startsWith(item.to)) ||
      isAlso(item.also, pathname),
  )

  return (
    // On a narrow screen it is a bar with only the icons, so that the screen has room.
    <aside className="flex w-16 shrink-0 flex-col gap-6 border-r border-line px-2 pt-7 pb-3 [[data-mac-desktop]_&]:pt-14 sm:w-56 sm:px-3 lg:w-60">
      <div className="flex justify-center sm:block sm:px-2">
        <Logo />
      </div>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={openPalette}
          title={`Go to a project or a flow (${isMac ? '⌘' : 'Ctrl+'}K)`}
          className="flex h-9 w-full cursor-pointer items-center justify-center gap-2.5 rounded-lg border border-line bg-white/[0.03] text-sm text-muted transition-colors hover:border-line-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-brand sm:justify-start sm:px-2.5"
        >
          <Icon className="size-4 shrink-0">{searchShapes}</Icon>
          <span className="sr-only sm:not-sr-only sm:flex-1 sm:text-left">Go to…</span>
          <span className="kbd hidden sm:inline-flex">{isMac ? '⌘K' : 'Ctrl K'}</span>
        </button>

        <nav aria-label="Main">
          <div
            role="tablist"
            aria-orientation="vertical"
            aria-label="Main"
            data-glass-host=""
            className="relative isolate flex flex-col gap-0.5"
          >
            <GlassLens value={active?.to ?? null} orientation="vertical" />
            {items.map((item) => {
              const selected = item === active
              return (
                <button
                  key={item.to}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  title={item.label}
                  onClick={() => navigate(item.to)}
                  className={`group relative flex h-9 w-full cursor-pointer items-center justify-center gap-3 rounded-lg text-sm font-medium outline-none select-none focus-visible:ring-2 focus-visible:ring-brand sm:justify-start sm:px-2.5 ${
                    selected
                      ? 'text-ink [[data-glass-traveling]_&]:text-ink-2'
                      : 'text-ink-2 hover:bg-white/[0.04] hover:text-ink'
                  }`}
                >
                  {selected && (
                    <span
                      aria-hidden="true"
                      data-glass-highlight=""
                      className="absolute inset-0 rounded-lg bg-[#1f2328] [[data-glass-moving]_&]:opacity-0"
                    />
                  )}
                  <Icon
                    className={`relative z-20 size-[1.05rem] shrink-0 transition-colors ${selected ? 'text-brand-soft' : 'text-muted group-hover:text-ink-2'}`}
                  >
                    {item.icon}
                  </Icon>
                  {/* The name stays for screen readers when the bar has only the icons. */}
                  <span className="relative z-20 sr-only truncate sm:not-sr-only">
                    {item.label}
                  </span>
                </button>
              )
            })}
          </div>
        </nav>
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <ProvidersBar />
        <PrivacyNotice />
      </div>
    </aside>
  )
}
