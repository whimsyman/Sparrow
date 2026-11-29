import { demoMode, supabase } from '../lib/supabase'
import type { AuthBackend, DataApi } from './api'
import { demoApi, demoAuth } from './demoBackend'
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

export const auth: AuthBackend = supabase ? createSupabaseAuth(supabase) : demoMode ? demoAuth : offlineAuth
export const api: DataApi = supabase ? createSupabaseApi(supabase) : demoApi
