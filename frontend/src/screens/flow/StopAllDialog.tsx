import ConfirmDialog from '../../components/ConfirmDialog'
import type { RunStatus } from '../../services/actions'
import { taskList } from './progress'

// Stopping "Run All Waves" is always confirmed. While tasks are being done, the user chooses to
// stop now, or to let them end and start no other one.
export default function StopAllDialog({
  run,
  onStop,
  onFinish,
  onCancel,
}: {
  // The run to stop. Without one, the dialog is closed.
  run?: RunStatus
  onStop: () => void
  onFinish: () => void
  onCancel: () => void
}) {
  const doing = run?.doing ?? []
  const tasks = taskList(doing)
  const one = doing.length === 1
  return (
    <ConfirmDialog
      open={run !== undefined}
      title={run?.finishing ? 'Stop now?' : 'Stop all waves?'}
      description={
        doing.length === 0
          ? 'No other task will be started.'
          : run?.finishing
            ? `The run is going to stop when ${tasks} ${one ? 'ends' : 'end'}. Do you want to stop it now instead?`
            : `${tasks[0].toUpperCase()}${tasks.slice(1)} ${one ? 'is' : 'are'} running. Stop now, or let ${one ? 'it' : 'them'} finish and start no other task?`
      }
      warning={
        doing.length > 0
          ? `Stopping now closes the ${one ? 'terminal' : 'terminals'} of ${tasks}. What is not done goes back to To Do. What was already changed in the code stays.`
          : undefined
      }
      confirmLabel={doing.length > 0 ? 'Stop now' : 'Stop'}
      other={
        doing.length > 0 && !run?.finishing
          ? { label: one ? 'Finish current task' : 'Finish running tasks', onClick: onFinish }
          : undefined
      }
      onConfirm={onStop}
      onCancel={onCancel}
    />
  )
}
