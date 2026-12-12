import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import Icon, { layersOutlineShapes, layersShapes, warningShapes } from '../../components/Icon'

// What a flow shows while it has no waves: it asks to plan the flow.
export default function EmptyWaves({
  onPlan,
  disabled = false,
  notice,
}: {
  onPlan: () => void
  // Planning needs a working provider.
  disabled?: boolean
  // How the last try ended, when it did not give a plan.
  notice?: string
}) {
  return (
    <EmptyState
      icon={layersShapes}
      title="This flow has no plan yet"
      action={
        <Button onClick={onPlan} disabled={disabled}>
          <Icon>{layersOutlineShapes}</Icon>
          Plan Flow
        </Button>
      }
    >
      <p>
        The provider reads the additional context, the memory and your code, then writes the waves
        and tasks. You approve the plan before anything runs.
      </p>
      {notice && (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl bg-red-400/10 px-3 py-2 text-left text-red-200"
        >
          <Icon className="mt-0.5 size-4 shrink-0 text-red-300">{warningShapes}</Icon>
          {notice}
        </p>
      )}
    </EmptyState>
  )
}
