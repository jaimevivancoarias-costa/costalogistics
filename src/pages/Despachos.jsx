import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useNavigate } from 'react-router-dom'
import TablaDespachos from '../components/TablaDespachos'

export default function Despachos() {
  const { perfil, signOut } = useAuth()
  const navigate = useNavigate()
  const [aguajeActivo, setAguajeActivo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [despachos, setDespachos] = useState([])
  const [vista, setVista] = useState('despachos')

  useEffect(() => { cargarAguajeActivo() }, [])

  async function cargarAguajeActivo() {
    const { data } = await supabaseCL
      .from('aguajes').select('*')
      .in('estado', ['borrador', 'reabierto'])
      .order('created_at', { ascending: false }).limit(1)
    const aguaje = data?.[0] || null
    setAguajeActivo(aguaje)
    if (aguaje) cargarDespachos(aguaje.id)
    else setLoading(false)
  }

  async function cargarDespachos(aguajeId) {
    const { data } = await supabaseCL
      .from('despachos').select('*').eq('aguaje_id', aguajeId)
    setDespachos(data || [])
    setLoading(false)
  }

  const totalLbs = despachos.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
  const totalBins = despachos.reduce((s, d) => s + (d.bins_programados || 0), 0)
  const pendientes = despachos.filter(d => d.estado === 'planificado').length

  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      <div style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" style={{ height: '32px', width: 'auto', objectFit: 'contain', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>CostaLogistics</div>
            <div style={{ color: '#85B7EB', fontSize: '12px' }}>{perfil?.nombre}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {aguajeActivo && (
            <span style={{ background: '#064979', color: '#B5D4F4', fontSize: '11px', padding: '4px 10px', borderRadius: '20px' }}>
              Aguaje #{aguajeActivo.numero} / {aguajeActivo.anio}
            </span>
          )}
          <button onClick={() => window.location.href = 'https://costamarket-hub.vercel.app/hub'}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>← Hub</button>
          <button onClick={signOut}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>Salir</button>
        </div>
      </div>

      <div style={{ padding: '20px', maxWidth: '1400px', margin: '0 auto' }}>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
          {[
            { id: 'despachos', label: 'Despachos' },
            { id: 'catalogos', label: 'Base de datos' },
          ].map(tab => (
            <button key={tab.id} onClick={() => setVista(tab.id)}
              style={{ padding: '8px 16px', borderRadius: '8px', border: '0.5px solid #e5e7eb', fontSize: '13px', cursor: 'pointer', fontWeight: vista === tab.id ? '500' : '400', background: vista === tab.id ? '#022847' : '#fff', color: vista === tab.id ? '#fff' : '#374151' }}>
              {tab.label}
            </button>
          ))}
        </div>

        {vista === 'despachos' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
              {[
                { label: 'Despachos', value: despachos.length },
                { label: 'Lbs programadas', value: totalLbs.toLocaleString() },
                { label: 'Bins programados', value: totalBins.toLocaleString() },
                { label: 'En muelle / pendientes', value: pendientes, danger: pendientes > 0 },
              ].map((m, i) => (
                <div key={i} style={{ background: '#fff', borderRadius: '10px', padding: '14px 16px', border: '0.5px solid #e5e7eb' }}>
                  <div style={{ fontSize: '11px', color: '#6b7280', marginBottom: '4px' }}>{m.label}</div>
                  <div style={{ fontSize: '22px', fontWeight: '500', color: m.danger ? '#dc2626' : '#111827' }}>{m.value}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <div style={{ fontSize: '13px', fontWeight: '500', color: '#374151' }}>
                Despachos del aguaje {aguajeActivo ? `#${aguajeActivo.numero}` : ''}
              </div>
              <button onClick={() => navigate(`/nuevo-despacho?aguaje=${aguajeActivo?.id}`)}
                style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                + Nuevo despacho
              </button>
            </div>

            {loading ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Cargando...</div>
            ) : !aguajeActivo ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>No hay aguaje activo.</div>
            ) : (
              <TablaDespachos aguajeId={aguajeActivo.id} />
            )}
          </>
        )}

        {vista === 'catalogos' && (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '40px' }}>
            <button onClick={() => navigate('/catalogos')}
              style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '10px', fontSize: '14px', cursor: 'pointer', fontWeight: '500' }}>
              Ir a Base de datos →
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
