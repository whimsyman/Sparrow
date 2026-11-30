import { demoMode, supabase } from '../lib/supabase'
import type { AuthBackend, DataApi } from './api'
import { createSupabaseApi, createSupabaseAuth } from './supabaseBackend'

function unavailable(): never {
  throw new Error('UPLINK NOT CONFIGURED')
}

const offlineAuth: AuthBackend = {
  restore: async () => 'signed_out',
  signIn: async () => unavailable(),
  startEnroll: async () => unavailable(),
  finishEnroll: async () => unavailable(),
  verifyCipher: async () => unavailable(),
  whoami: async () => null,
  signOut: async () => {},
  record: async () => {},
  onSignedOut: () => () => {},
}

// Demo mode (dev server, no Supabase) loads its in-memory backend on first use,
// so the production bundle never carries the demo data.
const demo = () => import('./demoBackend')

function lazyBackend<T extends object>(pick: (m: Awaited<ReturnType<typeof demo>>) => T): T {
  return new Proxy({} as T, {
    get(_t, prop) {
      return (...args: unknown[]) =>
        demo().then((m) => (pick(m) as Record<string | symbol, (...a: unknown[]) => unknown>)[prop](...args))
    },
  })
}

const demoAuth: AuthBackend = {
  ...lazyBackend((m) => m.demoAuth),
  // Synchronous by contract: subscribe once the module is in, unsubscribe whenever.
  onSignedOut(cb) {
    let off: (() => void) | null = null
    let cancelled = false
    void demo().then((m) => {
      if (!cancelled) off = m.demoAuth.onSignedOut(cb)
    })
    return () => {
      cancelled = true
      off?.()
    }
  },
}
for (const k of ['restore', 'signIn', 'startEnroll', 'finishEnroll', 'verifyCipher', 'whoami', 'signOut', 'record'] as const)
  (demoAuth as unknown as Record<string, unknown>)[k] = (...a: unknown[]) =>
    demo().then((m) => (m.demoAuth[k] as (...x: unknown[]) => unknown)(...a))

export const auth: AuthBackend = supabase ? createSupabaseAuth(supabase) : demoMode ? demoAuth : offlineAuth
// watch() must return its unsubscribe synchronously, like onSignedOut.
function demoWatch(me: Parameters<DataApi['watch']>[0], onEvent: Parameters<DataApi['watch']>[1]) {
  let off: (() => void) | null = null
  let cancelled = false
  void demo().then((m) => {
    if (!cancelled) off = m.demoApi.watch(me, onEvent)
  })
  return () => {
    cancelled = true
    off?.()
  }
}
const lazyApi = lazyBackend<DataApi>((m) => m.demoApi)
const demoBackedApi = new Proxy(lazyApi, {
  get: (target, prop) => (prop === 'watch' ? demoWatch : (target as unknown as Record<string | symbol, unknown>)[prop]),
})

export const api: DataApi = supabase ? createSupabaseApi(supabase) : demoBackedApi
