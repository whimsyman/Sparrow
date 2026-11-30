import { useSyncExternalStore } from 'react'
import type { ShellSession } from './session'

export function useShellState(session: ShellSession) {
  return useSyncExternalStore(session.subscribe, session.getState)
}
