import { createClient } from '@supabase/supabase-js'
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    storageKey: 'sb-bzknjbxkjqmfebwfjpnk-auth-token',
  }
})

export const supabaseCL = createClient(supabaseUrl, supabaseAnonKey, {
  db: { schema: 'costalogistics' },
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storageKey: 'sb-bzknjbxkjqmfebwfjpnk-auth-token',
  }
})
