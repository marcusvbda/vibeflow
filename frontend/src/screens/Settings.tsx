import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import Button from '../components/Button'
import ConfirmDialog from '../components/ConfirmDialog'
import PageShell from '../components/PageShell'
import PathChip from '../components/PathChip'
import { api } from '../services/backend'
import { bootstrapKey, useBootstrap } from '../services/bootstrap'

// One setting: what it is on the left, its value on the right.
function Row({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-2 px-5 py-4">
      <div className="min-w-0 flex-1 basis-64">
        <h3 className="font-medium text-ink">{title}</h3>
        <p className="mt-0.5 text-sm text-muted">{description}</p>
      </div>
      <div className="flex max-w-full min-w-0 justify-end">{children}</div>
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-sm font-medium text-ink-2">{title}</h2>
      <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {children}
      </div>
    </section>
  )
}

export default function Settings() {
  const queryClient = useQueryClient()
  const { data } = useBootstrap()
  const workspaceDir = data?.workspaceDir ?? ''
  const [confirmingReset, setConfirmingReset] = useState(false)

  // Erases the settings, so that the app shows the onboarding again.
  const reset = useMutation({
    mutationFn: () => api('/api/system/reset-settings', { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: bootstrapKey }),
  })

  return (
    <PageShell
      title="Settings"
      subtitle="Where VibeFlow keeps its files, chosen when you set it up."
    >
      {/* The folders are shown, not changed: moving them is not supported by the app yet, and a
          "Change" with nothing to save it would be a control that does nothing. */}
      <Group title="Folders">
        <Row
          title="Workspace"
          description="VibeFlow's own configuration: the app, your providers and your prompts."
        >
          <PathChip path={workspaceDir} label="workspace folder" />
        </Row>
        <Row
          title="Projects"
          description="Your projects' flows, plans and context notes, as Markdown files."
        >
          <PathChip path={`${workspaceDir}/projects`} label="projects folder" />
        </Row>
      </Group>

      <Group title="Start over">
        <Row
          title="Reset settings"
          description="Forgets the workspace and the providers and opens the setup again. Your projects' files stay on disk."
        >
          <Button variant="dangerOutline" size="sm" onClick={() => setConfirmingReset(true)}>
            Reset settings
          </Button>
        </Row>
      </Group>

      <ConfirmDialog
        open={confirmingReset}
        title="Reset all settings?"
        description="This erases your workspace and providers settings and takes you back to the setup. It cannot be undone."
        confirmLabel="Reset Settings"
        pendingLabel="Resetting..."
        pending={reset.isPending}
        error={reset.isError ? 'Could not reset the settings. Please try again.' : undefined}
        onConfirm={() => reset.mutate()}
        onCancel={() => {
          setConfirmingReset(false)
          reset.reset()
        }}
      />
    </PageShell>
  )
}
