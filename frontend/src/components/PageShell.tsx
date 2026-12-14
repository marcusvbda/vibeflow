import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import Breadcrumb, { type Crumb } from './Breadcrumb'
import { arrowLeftPath } from './Icon'
import IconButton from './IconButton'

// The layout of every screen: a top bar that never scrolls, and the content under it, which does.
//
// The top bar holds what places the user and what they act with: where they are (the crumbs and
// the title, always in view), the screen's main control (a search) and its actions. It sits
// outside the scrolling box on purpose: clear glass takes a picture of the page behind it again
// whenever a box around it scrolls, so the chrome's glass lives here and the content below uses
// tinted glass (DESIGN.md).
export default function PageShell({
  title,
  subtitle,
  crumbs,
  back,
  control,
  actions,
  toolbar,
  wide = false,
  children,
}: {
  title: string
  // One line under the title: what the screen is for, or a fact about what it shows.
  subtitle?: ReactNode
  // The way back to the screens above this one. The title is the current one, so it is not a crumb.
  crumbs?: Crumb[]
  // An arrow before the title, to the screen that this one came from (where it says "label").
  back?: { to: string; label: string }
  // The screen's main control, between the title and the actions (a search field).
  control?: ReactNode
  actions?: ReactNode
  // A second row of the bar, for the controls the whole screen works with (what a flow runs
  // with): in view while the content scrolls.
  toolbar?: ReactNode
  // Full width, for boards and code. The other screens keep a readable measure.
  wide?: boolean
  children: ReactNode
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const [scrolled, setScrolled] = useState(false)
  const measure = wide ? 'max-w-[110rem]' : 'max-w-6xl'

  useEffect(() => {
    const box = scroller.current
    if (!box) return
    // A line under the bar once something has gone under it.
    const onScroll = () => setScrolled(box.scrollTop > 2)
    box.addEventListener('scroll', onScroll, { passive: true })
    return () => box.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header
        className={`relative z-10 shrink-0 border-b px-4 pt-6 pb-4 transition-colors duration-200 sm:px-6 lg:px-8 [[data-mac-desktop]_&]:pt-11 ${
          scrolled ? 'border-line' : 'border-transparent'
        }`}
      >
        <div className={`mx-auto flex w-full ${measure} flex-wrap items-center gap-x-6 gap-y-3`}>
          {back && (
            <IconButton variant="glass" label={back.label} onClick={() => navigate(back.to)}>
              <path d={arrowLeftPath} />
            </IconButton>
          )}
          <div className="min-w-0 flex-1 basis-56">
            {crumbs && <Breadcrumb items={crumbs} />}
            <h1
              title={title}
              className="line-clamp-2 text-2xl leading-tight font-semibold tracking-tight wrap-break-word text-ink"
            >
              {title}
            </h1>
            {subtitle && <div className="mt-1 truncate text-sm text-muted">{subtitle}</div>}
          </div>
          {control && (
            <div className="order-last w-full sm:order-none sm:w-56 lg:w-64 xl:w-72">{control}</div>
          )}
          {actions && (
            <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
              {actions}
            </div>
          )}
        </div>
        {toolbar && <div className={`mx-auto mt-4 w-full ${measure}`}>{toolbar}</div>}
      </header>

      <div
        ref={scroller}
        className="scroll-minimal min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 sm:px-6 lg:px-8"
      >
        {/* The content rises into place once, as the screen opens; then the glass measures again
            where its buttons ended up. pt: room for the rim of a glass control on the first row. */}
        <div
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) window.dispatchEvent(new Event('resize'))
          }}
          className={`mx-auto flex w-full ${measure} animate-rise flex-col gap-6 pt-2 pb-12`}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
