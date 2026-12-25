import { lazy, Suspense, useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Dashboard } from './dashboard/Dashboard'
import { flushSaves } from './editor/saves'
import { Dialogs } from './ui/dialog'
import { toast, Toasts } from './ui/toast'

// The canvas is most of the download; the dashboard shows without waiting for it.
const Editor = lazy(() => import('./editor/Editor'))

const fileIdFromHash = () => /^#\/f\/([\w-]+)/.exec(location.hash)?.[1] ?? null
export const openFile = (id: string) => (location.hash = `#/f/${id}`)
export const openDashboard = () => (location.hash = '#/')

function useUpdates() {
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      // Pick up new releases in tabs that stay open for days.
      const check = () => navigator.onLine && registration.update().catch(() => {})
      setInterval(check, 60 * 60 * 1000)
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
    },
  })
  useEffect(() => {
    if (offlineReady) toast('Ready to work offline.')
  }, [offlineReady])
  useEffect(() => {
    if (!needRefresh) return
    toast('A new version of Boardwright is ready.', {
      sticky: true,
      action: { label: 'Reload', run: () => void flushSaves().then(() => updateServiceWorker(true)) },
    })
  }, [needRefresh, updateServiceWorker])
}

export function App() {
  const [fileId, setFileId] = useState(fileIdFromHash)
  useEffect(() => {
    const on = () => setFileId(fileIdFromHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  useUpdates()

  return (
    <>
      {fileId ? (
        <Suspense fallback={<div className="loading">Opening…</div>}>
          <Editor key={fileId} fileId={fileId} />
        </Suspense>
      ) : (
        <Dashboard />
      )}
      <Dialogs />
      <Toasts />
    </>
  )
}
