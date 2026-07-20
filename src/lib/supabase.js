import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    storageKey: 'sb-bzknjbxkjqmfebwfjpnk-auth-token',
  }
})

// Mismo cliente autenticado, solo apuntando al schema costalogistics.
// Así las lecturas/escrituras llevan el token de la persona logueada (authenticated), no anon.
export const supabaseCL = supabase.schema('costalogistics')

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: 'sb-bzknjbxkjqmfebwfjpnk-auth-token',
  }
})
