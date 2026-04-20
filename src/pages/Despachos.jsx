import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useNavigate } from 'react-router-dom'

export default function Despachos() {
  const { perfil, signOut } = useAuth()
  const navigate = useNavigate()
  const [despachos, setDespachos] = useState([])
  const [loading, setLoading] = useState(true)
  const [aguajeActivo, setAguajeActivo] = useState(null)
  const [editando, setEditando] = useState(null)
  const [editValues, setEditValues] = useState({})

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
    const { data, error } = await supabaseCL
      .from('despachos')
      .select(`*, clientes(nombre), fincas(nombre), piscinas(numero), transportistas(placa, chofer_nombre, chofer_cedula, chofer_celular), gabarras(nombre)`)
      .eq('aguaje_id', aguajeId)
      .order('created_at', { ascending: false })
    if (error) console.error(error)
    setDespachos(data || [])
    setLoading(false)
  }

  function abrirEdicion(d) {
    setEditando(d.id)
    setEditValues({
      numero_guia: d.numero_guia || '',
      lbs_recibidas: d.lbs_recibidas ?? '',
      bins_reales: d.bins_reales ?? d.bins_programados ?? '',
    })
  }

  async function guardarEdicion(d) {
    const updates = {
      numero_guia: editValues.numero_guia || null,
      lbs_recibidas: editValues.lbs_recibidas !== '' ? parseFloat(editValues.lbs_recibidas) : null,
      bins_reales: editValues.bins_reales !== '' ? parseInt(editValues.bins_reales) : null,
    }
    const tieneGuia = !!updates.numero_guia
    const tieneLbs = updates.lbs_recibidas !== null
    updates.estado = tieneGuia && tieneLbs ? 'ejecutado' : (tieneGuia || tieneLbs ? 'incompleto' : 'programado')

    await supabaseCL.from('despachos').update(updates).eq('id', d.id)
    await supabaseCL.from('historial_cambios').insert([
      { tabla: 'despachos', registro_id: d.id, campo: 'numero_guia', valor_anterior: d.numero_guia, valor_nuevo: updates.numero_guia, modificado_por: perfil?.id },
      { tabla: 'despachos', registro_id: d.id, campo: 'lbs_recibidas', valor_anterior: String(d.lbs_recibidas ?? ''), valor_nuevo: String(updates.lbs_recibidas ?? ''), modificado_por: perfil?.id },
    ])
    setEditando(null)
    cargarDespachos(aguajeActivo.id)
  }

  async function borrarDespacho(d) {
    const tieneGuia = !!d.numero_guia
    const tieneLbs = d.lbs_recibidas !== null

    if (tieneGuia || tieneLbs) {
      alert('Este despacho tiene datos de llegada (guia o lbs recibidas). Requiere aprobacion del jefe para borrar.')
      return
    }

    const motivo = prompt('Motivo del borrado (obligatorio):')
    if (!motivo || !motivo.trim()) {
      alert('El motivo es obligatorio para borrar un despacho.')
      return
    }

    const confirmar = window.confirm(`Confirmas borrar el despacho de ${d.clientes?.nombre}? Esta accion queda registrada.`)
    if (!confirmar) return

    await supabaseCL.from('historial_cambios').insert({
      tabla: 'despachos', registro_id: d.id, campo: 'borrado',
      valor_anterior: 'activo', valor_nuevo: 'borrado',
      motivo: motivo.trim(), modificado_por: perfil?.id
    })
    await supabaseCL.from('despachos').delete().eq('id', d.id)
    cargarDespachos(aguajeActivo.id)
  }

  function difColor(prog, rec) {
    if (rec === null) return '#6b7280'
    const dif = rec - prog
    const pct = Math.abs(dif) / prog
    if (pct <= 0.02) return '#15803d'
    if (pct <= 0.1) return '#d97706'
    return '#dc2626'
  }

  function estadoColor(estado) {
    const e = {
      programado: { bg: '#E6F1FB', color: '#0C447C' },
      incompleto: { bg: '#FAEEDA', color: '#633806' },
      ejecutado: { bg: '#EAF3DE', color: '#27500A' }
    }
    return e[estado] || e.programado
  }

  function contarPendientes(d) {
    const p = []
    if (!d.numero_guia) p.push('guía')
    if (d.lbs_recibidas === null) p.push('lbs')
    if (!d.transportista_id) p.push('transp.')
    if (!d.gabarra_id) p.push('gabarra')
    return p
  }

  const totalPendientes = despachos.filter(d => contarPendientes(d).length > 0).length
  const inp = { border: '1px solid #d1d5db', borderRadius: '6px', padding: '4px 7px', fontSize: '12px', width: '90px', background: '#fff', color: '#111827' }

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
          <button onClick={signOut} style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>Salir</button>
        </div>
      </div>

      <div style={{ padding: '20px', maxWidth: '1400px', margin: '0 auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
          {[
            { label: 'Despachos', value: despachos.length },
            { label: 'Lbs programadas', value: despachos.reduce((s, d) => s + (d.lbs_programadas || 0), 0).toLocaleString() },
            { label: 'Lbs recibidas', value: despachos.reduce((s, d) => s + (d.lbs_recibidas || 0), 0).toLocaleString() },
            { label: 'Pendientes', value: totalPendientes, danger: totalPendientes > 0 },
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

        <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'auto' }}>
          {loading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Cargando...</div>
          ) : !aguajeActivo ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>No hay aguaje activo.</div>
          ) : despachos.length === 0 ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>No hay despachos en este aguaje todavia.</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#f9fafb' }}>
                  {['Guía', 'Cliente', 'Finca', 'GR', 'Gabarra', 'Placa', 'Lbs prog.', 'Lbs recib.', 'Dif.', 'Estado', 'Pendiente', ''].map(h => (
                    <th key={h} style={{ padding: '10px 10px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {despachos.map(d => {
                  const pendientes = contarPendientes(d)
                  const { bg, color } = estadoColor(d.estado)
                  const enEdicion = editando === d.id
                  const dif = d.lbs_recibidas !== null ? d.lbs_recibidas - d.lbs_programadas : null
                  return (
                    <tr key={d.id} style={{ borderBottom: '0.5px solid #f3f4f6', background: enEdicion ? '#f0f9ff' : 'transparent' }}>
                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                        {enEdicion
                          ? <input style={inp} value={editValues.numero_guia} onChange={e => setEditValues(v => ({ ...v, numero_guia: e.target.value }))} placeholder="guía" />
                          : <span style={{ color: d.numero_guia ? '#111827' : '#9ca3af', fontStyle: d.numero_guia ? 'normal' : 'italic', fontWeight: d.numero_guia ? '500' : '400' }}>{d.numero_guia || 'Sin guía'}</span>
                        }
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: '500' }}>{d.clientes?.nombre}</td>
                      <td style={{ padding: '8px 10px', color: '#374151' }}>
                        {d.fincas?.nombre}{d.piscinas?.numero ? ` P.${d.piscinas.numero}` : ''}
                      </td>
                      <td style={{ padding: '8px 10px', color: '#6b7280' }}>{d.gramaje || '—'}</td>
                      <td style={{ padding: '8px 10px' }}>
                        {d.gabarras?.nombre
                          ? <span style={{ background: d.gabarras.nombre === 'PACIFIC' ? '#EAF3DE' : '#E6F1FB', color: d.gabarras.nombre === 'PACIFIC' ? '#27500A' : '#0C447C', fontSize: '11px', padding: '2px 7px', borderRadius: '20px', whiteSpace: 'nowrap' }}>
                              {d.gabarras.nombre}
                            </span>
                          : <span style={{ color: '#9ca3af', fontSize: '11px' }}>Sin gabarra</span>
                        }
                      </td>
                      <td style={{ padding: '8px 10px', color: '#374151', fontFamily: 'monospace', fontSize: '11px' }}>
                        {d.transportistas?.placa || <span style={{ color: '#9ca3af' }}>—</span>}
                      </td>
                      <td style={{ padding: '8px 10px' }}>{d.lbs_programadas?.toLocaleString()}</td>
                      <td style={{ padding: '8px 10px' }}>
                        {enEdicion
                          ? <input style={inp} type="number" value={editValues.lbs_recibidas} onChange={e => setEditValues(v => ({ ...v, lbs_recibidas: e.target.value }))} placeholder="lbs" />
                          : <span style={{ color: d.lbs_recibidas === null ? '#9ca3af' : '#111827', fontStyle: d.lbs_recibidas === null ? 'italic' : 'normal' }}>
                              {d.lbs_recibidas !== null ? d.lbs_recibidas.toLocaleString() : 'Pendiente'}
                            </span>
                        }
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: '500', color: dif !== null ? difColor(d.lbs_programadas, d.lbs_recibidas) : '#9ca3af' }}>
                        {dif !== null ? (dif >= 0 ? '+' : '') + dif.toLocaleString() : '—'}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <span style={{ background: bg, color, display: 'inline-block', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', fontWeight: '500', whiteSpace: 'nowrap' }}>
                          {d.estado.charAt(0).toUpperCase() + d.estado.slice(1)}
                        </span>
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        {pendientes.length > 0
                          ? <span style={{ background: '#fef2f2', color: '#991b1b', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', whiteSpace: 'nowrap' }}>{pendientes.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' · ')}</span>
                          : '—'
                        }
                      </td>
                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                        {enEdicion ? (
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button onClick={() => guardarEdicion(d)} style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>Guardar</button>
                            <button onClick={() => setEditando(null)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button onClick={() => abrirEdicion(d)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>Editar</button>
                            <button onClick={() => borrarDespacho(d)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                          </div>
                        )}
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
