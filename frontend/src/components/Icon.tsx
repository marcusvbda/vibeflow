import type { ReactNode } from 'react'

// Outline icon: pass the SVG shapes (paths, circles) as children.
export default function Icon({
  children,
  className = 'size-5',
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      {children}
    </svg>
  )
}

export const folderPath =
  'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z'

export const layersShapes = (
  <>
    <path d="m12 3 9 4.5-9 4.5-9-4.5Z" fill="currentColor" />
    <path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5" />
  </>
)

export const searchShapes = (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>
)

export const plusPath = 'M12 5v14M5 12h14'

// A bookmark: the memory, what every run keeps in mind.
export const memoryPath = 'M6 3h12v18l-6-4-6 4Z'

export const arrowRightPath = 'M5 12h14m-6-6 6 6-6 6'

export const arrowLeftPath = 'M19 12H5m6-6-6 6 6 6'

export const chevronRightPath = 'm9 6 6 6-6 6'

export const terminalPath = 'm4 7 5 5-5 5M12 18h8'

export const codePath = 'm8 8-4 4 4 4m8-8 4 4-4 4M14 5l-4 14'

export const messagePath = 'M21 12a8 8 0 0 1-8 8H4l2.2-3A8 8 0 1 1 21 12Z'

export const checkPath = 'M5 12.5 10 17.5 19 7'

export const ellipsisShapes = (
  <>
    <circle cx="5" cy="12" r="1" fill="currentColor" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
    <circle cx="19" cy="12" r="1" fill="currentColor" />
  </>
)

// Three connected nodes: flows and providers.
export const nodesShapes = (
  <>
    <circle cx="12" cy="5" r="2.5" />
    <circle cx="5.5" cy="18" r="2.5" />
    <circle cx="18.5" cy="18" r="2.5" />
    <path d="M12 7.5v3m0 0-5.2 5.4m5.2-5.4 5.2 5.4M12 10.5" />
  </>
)

export const layersOutlineShapes = (
  <>
    <path d="m12 3 9 4.5-9 4.5-9-4.5Z" />
    <path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5" />
  </>
)

export const checkSquareShapes = (
  <>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="m8.5 12 2.5 2.5 4.5-5" />
  </>
)

export const gearShapes = (
  <>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </>
)

export const playPath = 'M7 4.5v15l12-7.5Z'

export const sortPath = 'm8 9 4-4 4 4M8 15l4 4 4-4'

export const pencilPath = 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'

export const trashPath = 'M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m5 5v6m4-6v6'

export const copyShapes = (
  <>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h8" />
  </>
)

export const barChartPath = 'M6 20V10m6 10V4m6 16v-7'

export const checkCirclePath = 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-4-9 3 3 5-6'

export const clockShapes = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </>
)

export const warningShapes = (
  <>
    <path d="M10.3 4.2 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
    <path d="M12 10v4m0 3h.01" />
  </>
)

export const circleShapes = <circle cx="12" cy="12" r="9" />

// A circle half filled: started, not finished. (An open arc read as a loading spinner.)
export const progressCircleShapes = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7a5 5 0 0 1 0 10Z" fill="currentColor" stroke="none" />
  </>
)

export const boltPath = 'M13 2 4 14h7l-1 8 9-12h-7z'

export const databaseShapes = (
  <>
    <ellipse cx="12" cy="5" rx="8" ry="3" />
    <path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
  </>
)

export const documentShapes = (
  <>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
    <path d="M14 3v5h5M9 13h6M9 17h6" />
  </>
)

export const chevronDownPath = 'm6 9 6 6 6-6'

export const expandPath = 'M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5'
export const collapsePath = 'M3 8h5V3M21 8h-5V3M16 21v-5h5M8 21v-5H3'

export const cubeShapes = (
  <>
    <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Z" />
    <path d="m4 7.5 8 4.5 8-4.5M12 12v9" />
  </>
)

// Two arrows turning: the plan is written again. (It was a sparkle, the stock "AI" glyph, which
// says nothing about what the button does.)
export const replanShapes = (
  <>
    <path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" />
    <path d="M4 3.5V8h4.5" />
    <path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" />
    <path d="M20 20.5V16h-4.5" />
  </>
)
