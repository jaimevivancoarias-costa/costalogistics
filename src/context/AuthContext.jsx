import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const HUB = 'https://costamarket-hub.vercel.app'
const AuthContext = createContext({})

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [perfil, setPerfil] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const accessToken = params.get('access_token')
    const refreshToken = params.get('refresh_token')

    if (accessToken && refreshToken) {
      supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
        .then(({ data: { session }, error }) => {
          if (error || !session?.user) {
            // Token del hub inválido o ya usado → pedir sesión fresca (una sola vez, sin bucle)
            volverAlHub()
            return
          }
          sessionStorage.removeItem('cl_reauth')
          setUser(session.user)
          cargarPerfil(session.user.id)
          window.history.replaceState({}, '', window.location.pathname)
        })
        .catch(() => volverAlHub())
      return
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.user) { sessionStorage.removeItem('cl_reauth'); cargarPerfil(session.user.id) }
      else setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // Si la sesión se cae sola (token venció / no se pudo renovar) y no fue un "Salir" manual,
      // intentamos re-autenticar desde el hub automáticamente (una sola vez).
      if ((event === 'SIGNED_OUT' || (event === 'TOKEN_REFRESHED' && !session)) && !window.__clSignOut) {
        volverAlHub()
        return
      }
      setUser(session?.user ?? null)
      if (session?.user) { sessionStorage.removeItem('cl_reauth'); cargarPerfil(session.user.id) }
      else { setPerfil(null); setLoading(false) }
    })

    // Al volver a la pestaña (Diego la deja abierta horas), renovamos el token si está por vencer.
    // Así evitamos el 403 intermitente de /auth/v1/user por token expirado.
    const onVisible = async () => {
      if (document.visibilityState !== 'visible' || window.__clSignOut) return
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const faltaMs = (session.expires_at * 1000) - Date.now()
      if (faltaMs < 5 * 60 * 1000) {
        const { error } = await supabase.auth.refreshSession()
        if (error && !window.__clSignOut) volverAlHub()
      }
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      subscription.unsubscribe()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  // Redirige al hub por una sesión fresca, con candado para no entrar en bucle infinito
  function volverAlHub() {
    if (sessionStorage.getItem('cl_reauth')) { setLoading(false); return }
    sessionStorage.setItem('cl_reauth', '1')
    window.location.href = HUB
  }

  async function cargarPerfil(userId) {
    const { data: usuario } = await supabase
      .from('usuarios')
      .select('*')
      .eq('id', userId)
      .single()

    if (!usuario) { setLoading(false); return }

    const { data: unidad } = await supabase
      .from('usuario_unidades')
      .select('rol')
      .eq('usuario_id', userId)
      .eq('unidad_id', 'coastalogistics')
      .eq('activo', true)
      .single()

    setPerfil({
      ...usuario,
      rol: unidad?.rol || usuario.rol,
    })
    setLoading(false)
  }

  async function signOut() {
    window.__clSignOut = true
    sessionStorage.removeItem('cl_reauth')
    await supabase.auth.signOut()
    window.location.href = HUB
  }

  return (
    <AuthContext.Provider value={{ user, perfil, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
