import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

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
        .then(({ data: { session } }) => {
          if (session?.user) {
            setUser(session.user)
            cargarPerfil(session.user.id)
            window.history.replaceState({}, '', window.location.pathname)
          } else setLoading(false)
        })
      return
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.user) cargarPerfil(session.user.id)
      else setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (session?.user) cargarPerfil(session.user.id)
      else { setPerfil(null); setLoading(false) }
    })

    return () => subscription.unsubscribe()
  }, [])

  async function cargarPerfil(userId) {
    // Cargar datos del usuario
    const { data: usuario } = await supabase
      .from('usuarios')
      .select('*')
      .eq('id', userId)
      .single()

    if (!usuario) { setLoading(false); return }

    // Leer rol específico para CostaLogistics
    const { data: unidad } = await supabase
      .from('usuario_unidades')
      .select('rol')
      .eq('usuario_id', userId)
      .eq('unidad_id', 'coastalogistics')
      .eq('activo', true)
      .single()

    // El rol de CostaLogistics tiene prioridad sobre el rol global
    setPerfil({
      ...usuario,
      rol: unidad?.rol || usuario.rol,
    })
    setLoading(false)
  }

  async function signOut() {
    await supabase.auth.signOut()
    window.location.href = 'https://costamarket-hub.vercel.app'
  }

  return (
    <AuthContext.Provider value={{ user, perfil, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
