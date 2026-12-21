import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Login from './pages/Login'
import Despachos from './pages/Despachos'
import NuevoDespacho from './pages/NuevoDespacho'
import Jefe from './pages/Jefe'
import Catalogos from './pages/Catalogos'
import Dashboard from './pages/Dashboard'
import Materiales from './pages/Materiales'
import ProgramaPesca from './pages/ProgramaPesca'

function RutaProtegida({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#6b7280' }}>Cargando...</div>
  if (!user) return <Navigate to="/login" />
  return children
}

function RutaRol() {
  const { perfil, loading } = useAuth()
  if (loading) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#6b7280' }}>Cargando...</div>
  if (perfil?.super_admin || perfil?.rol === 'jefe') return <Jefe />
  if (perfil?.rol === 'jefe_visor') return <Jefe soloLectura={true} />
  if (perfil?.rol === 'materiales') return <Jefe soloLectura={true} modoMateriales={true} />
  if (perfil?.rol === 'supervisor') return <Despachos />
  return <Despachos />
}

// Reportes en solo lectura (Liquidación + Detalle de costos), para quien tenga ver_reportes
function RutaReportes() {
  const { perfil, loading } = useAuth()
  if (loading) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#6b7280' }}>Cargando...</div>
  if (perfil?.ver_reportes || perfil?.super_admin || perfil?.rol === 'jefe' || perfil?.rol === 'jefe_visor') return <Jefe soloLectura={true} soloReportes={true} />
  return <Navigate to="/" />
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
          <Route path="/reportes" element={
            <RutaProtegida>
              <RutaReportes />
            </RutaProtegida>
          } />
          <Route path="/materiales" element={
            <RutaProtegida>
              <Materiales />
            </RutaProtegida>
          } />
          <Route path="/programa-pesca" element={
            <RutaProtegida>
              <ProgramaPesca />
            </RutaProtegida>
          } />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
