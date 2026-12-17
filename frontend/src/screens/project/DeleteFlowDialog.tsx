import { useQuery } from '@tanstack/react-query'
import ConfirmDialog from '../../components/ConfirmDialog'
import { fetchActiveRuns } from '../../services/actions'
import { useDeleteFlows, type Flow } from '../../services/flows'
import { useToastStore } from '../../stores/toast'

// Asks before deleting one flow or several, and says when that also stops work that is running in it.
export default function DeleteFlowDialog({
  projectId,
  flows,
  onClose,
  onDeleted,
}: {
  projectId: string
  // The flows to delete: with none, the window is closed.
  flows: Flow[]
  onClose: () => void
  onDeleted?: () => void
}) {
  const remove = useDeleteFlows(projectId)
  const showToast = useToastStore((state) => state.show)
  // Asked again each time the window opens: what is running changes.
  const { data: active = [] } = useQuery({
    queryKey: ['active-runs'],
    queryFn: fetchActiveRuns,
    enabled: flows.length > 0,
    staleTime: 0,
    gcTime: 0,
  })
  const running = active.some(
    (run) => run.projectId === projectId && flows.some((flow) => flow.id === run.flowId),
  )
  const several = flows.length > 1

  function close() {
    remove.reset()
    onClose()
  }

  function confirm() {
    remove.mutate(
      flows.map((flow) => flow.id),
      {
        onSuccess: (failed) => {
          const deleted = flows.length - failed.length
          if (failed.length > 0) {
            showToast({
              tone: 'error',
              title:
                failed.length === 1
                  ? `Could not delete ${failed[0].id}`
                  : `Could not delete ${failed.length} flows`,
              description: failed[0].message,
            })
          } else {
            showToast({
              title: deleted === 1 ? 'Flow deleted' : `${deleted} flows deleted`,
              description: deleted === 1 ? `${flows[0].name} was removed.` : 'They were removed.',
            })
          }
          close()
          if (failed.length === 0) onDeleted?.()
        },
      },
    )
  }

  return (
    <ConfirmDialog
      open={flows.length > 0}
      title={several ? `Delete ${flows.length} flows?` : 'Delete flow?'}
      description={
        several
          ? `The ${flows.length} selected flows and their folders will be deleted from the workspace. This cannot be undone.`
          : `${flows[0]?.name ?? 'This flow'} and its folder will be deleted from the workspace. This cannot be undone.`
      }
      warning={
        running
          ? `Something is running in ${several ? 'one of these flows' : 'this flow'}. Deleting stops that work.`
          : undefined
      }
      confirmLabel={running ? 'Stop and delete' : 'Delete'}
      pendingLabel="Deleting..."
      pending={remove.isPending}
      error={remove.error?.message}
      onConfirm={confirm}
      onCancel={close}
    />
  )
}
