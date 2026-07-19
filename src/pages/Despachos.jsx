import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useNavigate } from 'react-router-dom'
import TablaDespachos from '../components/TablaDespachos'
import CatalogosInline from '../components/CatalogosInline'
import Materiales from './Materiales'

export default function Despachos({ modoMateriales = false }) {
  const { perfil, signOut } = useAuth()
  const navigate = useNavigate()
  const [aguajeActivo, setAguajeActivo] = useState(null)
  const [aguajeViendo, setAguajeViendo] = useState(null)
  const [todosAguajes, setTodosAguajes] = useState([])
  const [loading, setLoading] = useState(true)
  const [despachos, setDespachos] = useState([])
  const [vista, setVista] = useState('despachos')
  const [nuevoNumero, setNuevoNumero] = useState('')
  const [creandoAguaje, setCreandoAguaje] = useState(false)
  const [mostrarFormNuevo, setMostrarFormNuevo] = useState(false)

  useEffect(() => { cargarInicial() }, [])

  async function cargarInicial() {
    const { data: ags } = await supabaseCL
      .from('aguajes').select('*')
      .order('anio', { ascending: false })
      .order('numero', { ascending: false })
    setTodosAguajes(ags || [])
    const activo = ags?.find(a => a.estado === 'borrador' || a.estado === 'reabierto')
    setAguajeActivo(activo || null)
    if (activo) await cargarDespachos(activo.id)
    else setLoading(false)
  }

  async function cargarDespachos(aguajeId) {
    setLoading(true)
    const { data } = await supabaseCL
      .from('despachos').select('*').eq('aguaje_id', aguajeId)
    setDespachos(data || [])
    setLoading(false)
  }

  async function crearNuevoAguaje() {
    if (!nuevoNumero) return
    setCreandoAguaje(true)
    const { data: nuevoAg } = await supabaseCL
      .from('aguajes')
      .insert({ numero: parseInt(nuevoNumero), anio: new Date().getFullYear(), estado: 'borrador' })
      .select().single()
    // Copiar tarifas del aguaje activo anterior
    if (aguajeActivo && nuevoAg) {
      const { data: tarifasAnt } = await supabaseCL
        .from('tarifas_cliente_aguaje').select('*').eq('aguaje_id', aguajeActivo.id)
      if (tarifasAnt?.length) {
        await supabaseCL.from('tarifas_cliente_aguaje').insert(
          tarifasAnt.map(t => ({
            aguaje_id: nuevoAg.id,
            cliente_id: t.cliente_id,
            tarifa_terrestre_usd_lb: t.tarifa_terrestre_usd_lb,
            tarifa_maritima_usd_lb: t.tarifa_maritima_usd_lb,
          }))
        )
      }
    }
    setMostrarFormNuevo(false)
    setNuevoNumero('')
    await cargarInicial()
    setCreandoAguaje(false)
  }

  const aguajeMostrado = aguajeViendo || aguajeActivo
  const esCerrado = aguajeViendo?.estado === 'cerrado'
  const totalLbs = despachos.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
  const totalBins = despachos.reduce((s, d) => s + (d.bins_programados || 0), 0)
  const pendientes = despachos.filter(d => d.estado === 'planificado').length

  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      {/* Topbar */}
      <div style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" style={{ height: '32px', width: 'auto', objectFit: 'contain', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>CostaLogistics</div>
            <div style={{ color: '#85B7EB', fontSize: '12px' }}>{perfil?.nombre}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {aguajeMostrado && (
            <span style={{ background: esCerrado ? '#27500A' : '#064979', color: '#B5D4F4', fontSize: '11px', padding: '4px 10px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              Aguaje #{aguajeMostrado.numero} / {aguajeMostrado.anio}
              {esCerrado && <span style={{ fontSize: '9px', background: '#EAF3DE', color: '#27500A', padding: '1px 5px', borderRadius: '8px' }}>cerrado</span>}
            </span>
          )}
          {perfil?.ver_reportes && !modoMateriales && (
            <button onClick={() => navigate('/reportes')}
              style={{ background: '#064979', border: 'none', color: '#fff', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>📄 Ver reportes</button>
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
            { id: 'aguajes', label: 'Aguajes' },
            { id: 'catalogos', label: 'Base de datos' },
            { id: 'materiales', label: '📦 Materiales' },
            { id: 'reportes', label: '📄 Reportes', link: true, soloVerReportes: true },
          ].filter(tab => {
            if (tab.soloVerReportes) return perfil?.ver_reportes
            return !modoMateriales || tab.id === 'despachos' || tab.id === 'materiales'
          }).map(tab => (
            <button key={tab.id} onClick={() => tab.link ? navigate('/reportes') : setVista(tab.id)}
              style={{ padding: '8px 16px', borderRadius: '8px', border: '0.5px solid #e5e7eb', fontSize: '13px', cursor: 'pointer', fontWeight: vista === tab.id ? '500' : '400', background: vista === tab.id ? '#022847' : '#fff', color: vista === tab.id ? '#fff' : '#374151' }}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── DESPACHOS ─────────────────────────────────────────────────────── */}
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
                Despachos — Aguaje {aguajeMostrado ? `#${aguajeMostrado.numero}` : ''}
                {esCerrado && <span style={{ marginLeft: '8px', fontSize: '11px', color: '#d97706' }}>Solo lectura</span>}
              </div>
              {modoMateriales && todosAguajes.length > 0 && (
                <select
                  value={aguajeMostrado?.id || ''}
                  onChange={e => {
                    const ag = todosAguajes.find(a => a.id === e.target.value)
                    if (!ag) return
                    const isActivo = ag.estado === 'borrador' || ag.estado === 'reabierto'
                    setAguajeViendo(isActivo ? null : ag)
                    if (isActivo) setAguajeActivo(ag)
                    cargarDespachos(ag.id)
                  }}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '13px', background: '#fff', cursor: 'pointer' }}>
                  {todosAguajes.map(a => (
                    <option key={a.id} value={a.id}>Aguaje #{a.numero} / {a.anio}{a.estado === 'borrador' || a.estado === 'reabierto' ? ' (activo)' : a.estado === 'cerrado' ? ' (cerrado)' : ''}</option>
                  ))}
                </select>
              )}
              {!esCerrado && !modoMateriales && aguajeMostrado && (
                <button onClick={() => navigate(`/nuevo-despacho?aguaje=${aguajeMostrado.id}`)}
                  style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                  + Nuevo despacho
                </button>
              )}
            </div>

            {loading ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Cargando...</div>
            ) : !aguajeMostrado ? (
              <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '60px', textAlign: 'center' }}>
                <div style={{ fontSize: '32px', marginBottom: '12px' }}>📦</div>
                <div style={{ fontSize: '16px', fontWeight: '600', color: '#022847', marginBottom: '8px' }}>No hay aguaje activo</div>
                <div style={{ fontSize: '13px', color: '#6b7280', marginBottom: '20px' }}>Creá un nuevo aguaje desde el tab Aguajes</div>
                <button onClick={() => setVista('aguajes')}
                  style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '10px 24px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                  Ir a Aguajes
                </button>
              </div>
            ) : (
              <TablaDespachos aguajeId={aguajeMostrado.id} soloLectura={modoMateriales ? true : esCerrado} modoMateriales={modoMateriales && !esCerrado} aguaje={aguajeMostrado} />
            )}
          </>
        )}

        {/* ── AGUAJES ───────────────────────────────────────────────────────── */}
        {vista === 'aguajes' && (
          <div>
            {/* Crear nuevo */}
            <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '20px', marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: mostrarFormNuevo ? '16px' : '0' }}>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: '600', color: '#022847' }}>Nuevo aguaje</div>
                  <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px' }}>Crear el siguiente período operacional</div>
                </div>
                {!mostrarFormNuevo && (
                  <button onClick={() => {
                      const ultimo = todosAguajes[0]?.numero || 0
                      setNuevoNumero(String(ultimo + 1))
                      setMostrarFormNuevo(true)
                    }}
                    style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                    + Nuevo aguaje
                  </button>
                )}
              </div>
              {mostrarFormNuevo && (
                <div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '12px', alignItems: 'end' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }}>Número de aguaje</label>
                      <input type="number" value={nuevoNumero} onChange={e => setNuevoNumero(e.target.value)}
                        style={{ width: '100%', padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '18px', fontWeight: '700', color: '#022847' }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }}>Año</label>
                      <div style={{ padding: '10px 12px', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: '8px', fontSize: '16px', fontWeight: '600', color: '#374151' }}>
                        {new Date().getFullYear()}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button onClick={crearNuevoAguaje} disabled={creandoAguaje || !nuevoNumero}
                        style={{ background: creandoAguaje || !nuevoNumero ? '#9ca3af' : '#0D6CB0', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '600', whiteSpace: 'nowrap' }}>
                        {creandoAguaje ? 'Creando...' : `🚀 Crear #${nuevoNumero}`}
                      </button>
                      <button onClick={() => setMostrarFormNuevo(false)}
                        style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>✕</button>
                    </div>
                  </div>
                  {aguajeActivo && (
                    <div style={{ marginTop: '10px', fontSize: '11px', color: '#0C447C', background: '#f0f9ff', padding: '8px 12px', borderRadius: '6px' }}>
                      💡 Las tarifas del aguaje #{aguajeActivo.numero} se copiarán automáticamente como punto de partida.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Historial */}
            <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
              <div style={{ padding: '14px 18px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                Historial — {todosAguajes.length} aguajes
              </div>
              {todosAguajes.map((ag, i) => {
                const isActivo = ag.estado === 'borrador' || ag.estado === 'reabierto'
                const isCerrado = ag.estado === 'cerrado'
                const isViendo = aguajeMostrado?.id === ag.id
                return (
                  <div key={i} style={{ borderBottom: '0.5px solid #f3f4f6' }}>
                    <div onClick={() => {
                        setAguajeViendo(isActivo ? null : ag)
                        if (isActivo) setAguajeActivo(ag)
                        cargarDespachos(ag.id)
                        setVista('despachos')
                      }}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', cursor: 'pointer', background: isViendo ? '#f0f9ff' : i % 2 === 0 ? '#fff' : '#f9fafb', borderLeft: `3px solid ${isViendo ? '#0D6CB0' : 'transparent'}` }}>
                      <div>
                        <div style={{ fontSize: '14px', fontWeight: '600', color: '#022847' }}>
                          Aguaje #{ag.numero} / {ag.anio}
                          {isViendo && <span style={{ marginLeft: '8px', fontSize: '10px', color: '#0D6CB0' }}>● viendo ahora</span>}
                        </div>
                        <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '2px' }}>
                          {isActivo ? 'En curso — clic para ver despachos' : isCerrado ? 'Cerrado — clic para ver en modo lectura' : ag.estado}
                        </div>
                      </div>
                      <span style={{ fontSize: '11px', padding: '4px 12px', borderRadius: '20px', fontWeight: '600',
                        background: isActivo ? '#E6F1FB' : isCerrado ? '#EAF3DE' : '#f3f4f6',
                        color: isActivo ? '#0C447C' : isCerrado ? '#27500A' : '#6b7280' }}>
                        {isActivo ? '● Activo' : isCerrado ? '✓ Cerrado' : ag.estado}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ── CATALOGOS ─────────────────────────────────────────────────────── */}
        {vista === 'catalogos' && <CatalogosInline />}

        {/* ── MATERIALES ────────────────────────────────────────────────────── */}
        {vista === 'materiales' && <Materiales embed />}
      </div>
    </div>
  )
}
