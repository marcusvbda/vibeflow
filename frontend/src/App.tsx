import { useState } from 'react'
import { Route, Routes } from 'react-router'
import Layout from './Layout'
import Actions from './screens/Actions'
import Memory from './screens/Memory'
import Home from './screens/Home'
import Flow from './screens/Flow'
import Project from './screens/Project'
import Review from './screens/Review'
import Providers from './screens/Providers'
import Settings from './screens/Settings'
import Onboarding from './screens/onboarding'
import Permissions from './screens/Permissions'
import { useBootstrap } from './services/bootstrap'
import { usePermissions } from './services/permissions'
import Loading from './components/Loading'
import BackendError from './components/BackendError'
import { GlassToaster } from './components/liquid-glass/glass-toast'
import { useDockHeight } from './hooks/useDockHeight'

export default function App() {
  const dockHeight = useDockHeight()
  const { isPending, isFetching, error, data, refetch } = useBootstrap()
  const permissions = usePermissions()

  // The permissions screen opens while something is not allowed, and stays until the user leaves
  // it with "Continue".
  const [asking, setAsking] = useState(false)
  if (!asking && permissions.data?.some((permission) => permission.status !== 'granted')) {
    setAsking(true)
  }

  const showOnboarding = Boolean(!data?.workspaceDir)

  // Not being able to read the settings is not the same as not having them.
  const readError =
    data === undefined && error ? error : permissions.data === undefined ? permissions.error : null

  const phase =
    isPending || permissions.isPending
      ? 'loading'
      : readError
        ? 'error'
        : asking
          ? 'permissions'
          : showOnboarding
            ? 'onboarding'
            : 'app'

  return (
    <>
      <div key={phase}>
        {phase === 'loading' ? (
          <Loading className="h-dvh" />
        ) : phase === 'error' ? (
          <BackendError
            message={readError?.message ?? ''}
            retrying={isFetching || permissions.isFetching}
            onRetry={() => {
              void refetch()
              void permissions.refetch()
            }}
          />
        ) : phase === 'permissions' ? (
          <Permissions permissions={permissions.data ?? []} onContinue={() => setAsking(false)} />
        ) : phase === 'onboarding' ? (
          <Onboarding />
        ) : (
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="projects/:projectId" element={<Project />} />
              <Route path="projects/:projectId/flows/:flowId" element={<Flow />} />
              <Route path="projects/:projectId/flows/:flowId/review" element={<Review />} />
              <Route path="actions" element={<Actions />} />
              <Route path="memory" element={<Memory />} />
              <Route path="providers" element={<Providers />} />
              <Route path="settings" element={<Settings />} />
            </Route>
          </Routes>
        )}
      </div>
      {/* At the bottom, in the middle, above the terminals: at the top right a toast covered the
          buttons of the top bar, the very ones the user had just pressed. */}
      <GlassToaster
        aria-label="Notifications"
        side="bottom"
        align="center"
        offset={dockHeight + 16}
      />
    </>
  )
}
