import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@ui-sdk/react/popover'
import { useNavigate } from 'react-router'
import ProviderIcon from './ProviderIcon'
import StatusDot, { type Status } from './StatusDot'
import UsageCell from '../screens/providers/UsageCell'
import { aliasStatus, useAliasCheck } from '../services/aliasCheck'
import { useBootstrap, type SavedProvider } from '../services/bootstrap'

const labels: Record<Status, string> = {
  ok: 'Available',
  error: 'Unavailable',
  pending: 'Checking',
}

// One provider. It shows up right away and its dot gets the color when the check finishes. A click
// opens, beside it, how much of its plan is left.
function ProviderItem({ provider }: { provider: SavedProvider }) {
  const { data: works, isFetching } = useAliasCheck(provider.alias)
  const status = aliasStatus(works, isFetching)
  const navigate = useNavigate()

  return (
    <li>
      <Popover>
        <PopoverTrigger
          title={`${provider.name}: ${labels[status].toLowerCase()} (${provider.alias}). Click to see the usage.`}
          className="flex h-8 w-full cursor-pointer items-center justify-center gap-2.5 rounded-lg text-sm text-ink-2 transition-colors outline-none hover:bg-white/4 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand aria-expanded:bg-white/6 aria-expanded:text-ink sm:justify-start sm:px-2.5"
        >
          <span className="relative shrink-0">
            <ProviderIcon icon={provider.icon} className="size-4" />
            {/* On the narrow bar the dot sits on the icon: there is no room for the name. */}
            <span className="absolute -right-1 -bottom-1 sm:hidden">
              <StatusDot status={status} label={labels[status]} size="sm" />
            </span>
          </span>
          <span className="hidden min-w-0 flex-1 truncate text-left sm:block">{provider.name}</span>
          <span className="hidden sm:inline-flex">
            <StatusDot status={status} label={labels[status]} />
          </span>
        </PopoverTrigger>
        <PopoverContent
          side="right"
          align="end"
          sideOffset={10}
          collisionPadding={12}
          className="z-50 flex w-72 max-w-[calc(100vw-1.5rem)] origin-left flex-col gap-3 rounded-2xl border border-line-strong bg-raised p-3.5 text-sm text-ink shadow-[0_16px_48px_rgb(0_0_0/0.5)] outline-none transition-[opacity,scale] duration-150 ease-out-soft data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.96] data-[starting-style]:opacity-0 motion-reduce:transition-none"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <ProviderIcon icon={provider.icon} className="size-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <PopoverTitle className="truncate text-sm font-semibold text-ink">
                {provider.name}
              </PopoverTitle>
              <p className="truncate font-mono text-xs text-muted">{provider.alias}</p>
            </div>
            <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink-2">
              <StatusDot status={status} label={labels[status]} />
              {labels[status]}
            </span>
          </div>
          <div className="border-t border-line pt-3">
            <p className="mb-2 text-xs font-medium text-muted">Plan available</p>
            <UsageCell provider={provider} />
          </div>
          {/* It closes the popover too: the page changes under it. */}
          <PopoverClose
            onClick={() => navigate('/providers')}
            className="cursor-pointer self-start rounded-md text-xs font-medium text-brand-soft hover:underline focus-visible:outline-2 focus-visible:outline-brand"
          >
            Manage providers
          </PopoverClose>
        </PopoverContent>
      </Popover>
    </li>
  )
}

// The registered AI providers, and whether the terminal can run each one of them: at the bottom
// of the sidebar, in view on every screen, because nothing runs without them.
export default function ProvidersBar() {
  const { data } = useBootstrap()
  const providers = data?.providers ?? []
  if (providers.length === 0) return null

  return (
    <section aria-label="AI Providers" className="flex flex-col gap-0.5">
      <h2 className="hidden px-2.5 pb-1 text-xs font-medium text-muted sm:block">Providers</h2>
      <ul className="flex flex-col gap-0.5">
        {providers.map((provider) => (
          <ProviderItem key={provider.id} provider={provider} />
        ))}
      </ul>
    </section>
  )
}
