import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

export default function Despachos() {
  const { perfil, signOut } = useAuth()
  const [despachos, setDespachos] = useState([])
  const [loading, setLoading] = useState(true)
  const [aguajeActivo, setAguajeActivo] = useState(null)

  useEffect(() => {
    cargarAguajeActivo()
  }, [])

  async function cargarAguajeActivo() {
    const { data } = await supabase
      .schema('costalogistics')
      .from('aguajes')
      .select('*')
      .in('estado', ['borrador', 'reabierto'])
      .order('created_at', { ascending: false })
      .limit(1)
      .single()
    setAguajeActivo(data)
    if (data) cargarDespachos(data.id)
    else setLoading(false)
  }

  async function cargarDespachos(aguajeId) {
    const { data } = await supabase
      .schema('costalogistics')
      .from('despachos')
      .select(`
        *,
        clientes(nombre),
        fincas(nombre),
        piscinas(numero),
        transportistas(placa, chofer_nombre)
      `)
      .eq('aguaje_id', aguajeId)
      .order('created_at', { ascending: false })
    setDespachos(data || [])
    setLoading(false)
  }

  function contarPendientes(d) {
    let p = []
    if (!d.numero_guia) p.push('guía')
    if (d.lbs_recibidas === null) p.push('lbs')
    if (!d.transportista_id) p.push('transp.')
    return p
  }

  function estadoPill(estado) {
    const estilos = {
      programado: { background: '#E6F1FB', color: '#0C447C' },
      incompleto: { background: '#FAEEDA', color: '#633806' },
      ejecutado: { background: '#EAF3DE', color: '#27500A' },
    }
    return estilos[estado] || estilos.programado
  }

  const totalPendientes = despachos.filter(d => contarPendientes(d).length > 0).length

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
          {aguajeActivo && (
            <span style={{ background: '#064979', color: '#B5D4F4', fontSize: '11px', padding: '4px 10px', borderRadius: '20px' }}>
              Aguaje #{aguajeActivo.numero} / {aguajeActivo.anio}
            </span>
          )}
          <button
            onClick={signOut}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}
          >
            Salir
          </button>
        </div>
      </div>

      <div style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto' }}>

        {/* Métricas */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
          {[
            { label: 'Despachos', value: despachos.length },
            { label: 'Lbs recibidas', value: despachos.reduce((s, d) => s + (d.lbs_recibidas || 0), 0).toLocaleString() },
            { label: 'Pendientes', value: totalPendientes, danger: totalPendientes > 0 },
            { label: 'Clientes', value: new Set(despachos.map(d => d.cliente_id)).size },
          ].map((m, i) => (
            <div key={i} style={{ background: '#fff', borderRadius: '10px', padding: '14px 16px', border: '0.5px solid #e5e7eb' }}>
              <div style={{ fontSize: '11px', color: '#6b7280', marginBottom: '4px' }}>{m.label}</div>
              <div style={{ fontSize: '22px', fontWeight: '500', color: m.danger ? '#dc2626' : '#111827' }}>{m.value}</div>
            </div>
          ))}
        </div>

        {/* Header tabla */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
          <div style={{ fontSize: '13px', fontWeight: '500', color: '#374151' }}>
            Despachos del aguaje
          </div>
          <button
            style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}
          >
            + Nuevo despacho
          </button>
        </div>

        {/* Tabla */}
        <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
          {loading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Cargando despachos...</div>
          ) : !aguajeActivo ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>
              No hay aguaje activo. Creá uno para comenzar.
            </div>
          ) : despachos.length === 0 ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>
              No hay despachos en este aguaje todavía.
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: '#f9fafb' }}>
                  {['Guía', 'Cliente', 'Finca / Piscina', 'Lbs prog.', 'Lbs recibidas', 'Bins', 'Estado', 'Pendiente'].map(h => (
                    <th key={h} style={{ padding: '10px 12px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {despachos.map(d => {
                  const pendientes = contarPendientes(d)
                  const pill = estadoPill(d.estado)
                  return (
                    <tr key={d.id} style={{ borderBottom: '0.5px solid #f3f4f6' }}>
                      <td style={{ padding: '10px 12px', fontWeight: pendientes.length === 0 ? '500' : '400', color: d.numero_guia ? '#111827' : '#9ca3af', fontStyle: d.numero_guia ? 'normal' : 'italic' }}>
                        {d.numero_guia || 'sin guía'}
                      </td>
                      <td style={{ padding: '10px 12px' }}>{d.clientes?.nombre}</td>
                      <td style={{ padding: '10px 12px', color: '#6b7280' }}>
                        {d.fincas?.nombre}{d.piscinas?.numero ? ` PISC. ${d.piscinas.numero}` : ''}
                      </td>
                      <td style={{ padding: '10px 12px' }}>{d.lbs_programadas?.toLocaleString()}</td>
                      <td style={{ padding: '10px 12px', color: d.lbs_recibidas === null ? '#9ca3af' : '#111827', fontStyle: d.lbs_recibidas === null ? 'italic' : 'normal' }}>
                        {d.lbs_recibidas !== null ? d.lbs_recibidas.toLocaleString() : 'pendiente'}
                      </td>
                      <td style={{ padding: '10px 12px' }}>{d.bins_reales ?? d.bins_programados}</td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{ ...pill, display: 'inline-block', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', fontWeight: '500' }}>
                          {d.estado}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {pendientes.length > 0 ? (
                          <span style={{ background: '#fef2f2', color: '#991b1b', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>
                            {pendientes.join(' · ')}
                          </span>
                        ) : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
