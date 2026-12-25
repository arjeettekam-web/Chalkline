/** Lets the app finish pending saves before it reloads itself for an update. */
const pending = new Set<() => Promise<void>>()

export function registerSave(flush: () => Promise<void>) {
  pending.add(flush)
  return () => void pending.delete(flush)
}

export const flushSaves = () => Promise.all([...pending].map((f) => f().catch(() => {}))).then(() => {})
