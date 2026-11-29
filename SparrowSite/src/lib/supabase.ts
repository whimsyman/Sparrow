import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const uplinkConfigured = Boolean(url && anonKey)

/** Demo mode: dev server with no Supabase project configured. Never active in a production build. */
export const demoMode = import.meta.env.DEV && !uplinkConfigured

export const supabase: SupabaseClient | null = uplinkConfigured
  ? createClient(url!, anonKey!, {
      auth: {
        persistSession: true,
        // session lives only as long as the tab
        storage: window.sessionStorage,
        storageKey: 'archon.terminal.session',
        detectSessionInUrl: false,
      },
    })
  : null

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error('UPLINK NOT CONFIGURED')
  return supabase
}
