import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Login from './pages/Login'
import Despachos from './pages/Despachos'
import NuevoDespacho from './pages/NuevoDespacho'
import Jefe from './pages/Jefe'
import Catalogos from './pages/Catalogos'
import Dashboard from './pages/Dashboard'

function RutaProtegida({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#6b7280' }}>Cargando...</div>
  if (!user) return <Navigate to="/login" />
  return children
}

function RutaRol() {
  const { perfil, loading } = useAuth()
  if (loading) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#6b7280' }}>Cargando...</div>
  if (perfil?.rol === 'jefe' || perfil?.super_admin) return <Jefe />
  return <Despachos />
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={
            <RutaProtegida>
              <RutaRol />
            </RutaProtegida>
          } />
          <Route path="/nuevo-despacho" element={
            <RutaProtegida>
              <NuevoDespacho />
            </RutaProtegida>
          } />
          <Route path="/catalogos" element={
            <RutaProtegida>
              <Catalogos />
            </RutaProtegida>
          } />
          <Route path="/dashboard" element={
            <RutaProtegida>
              <Dashboard />
            </RutaProtegida>
          } />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
