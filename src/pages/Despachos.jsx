import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useNavigate } from 'react-router-dom'

function EditSeccion({ titulo, color, children }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <div style={{ border: '0.5px solid #e5e7eb', borderRadius: '10px', overflow: 'hidden', marginBottom: '12px' }}>
      <button
        onClick={() => setAbierto(a => !a)}
        style={{ width: '100%', padding: '12px 16px', background: '#f9fafb', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '10px', fontWeight: '600', color, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{titulo}</span>
        <span style={{ fontSize: '12px', color: '#9ca3af' }}>{abierto ? '▲ Cerrar' : '▼ Abrir'}</span>
      </button>
      {abierto && <div style={{ padding: '14px 16px', background: '#fff' }}>{children}</div>}
    </div>
  )
}

export default function Despachos() {
  const { perfil, signOut } = useAuth()
  const navigate = useNavigate()
  const [despachos, setDespachos] = useState([])
  const [loading, setLoading] = useState(true)
  const [aguajeActivo, setAguajeActivo] = useState(null)
  const [expandido, setExpandido] = useState(null)
  const [editando, setEditando] = useState(null)
  const [editValues, setEditValues] = useState({})
  const [gabarras, setGabarras] = useState([])
  const [transportistas, setTransportistas] = useState([])
  const [clientes, setClientes] = useState([])

  useEffect(() => { cargarAguajeActivo() }, [])

  async function cargarAguajeActivo() {
    const { data } = await supabaseCL
      .from('aguajes').select('*')
      .in('estado', ['borrador', 'reabierto'])
      .order('created_at', { ascending: false }).limit(1)
    const aguaje = data?.[0] || null
    setAguajeActivo(aguaje)
    if (aguaje) { cargarDespachos(aguaje.id); cargarCatalogos() }
    else setLoading(false)
  }

  async function cargarCatalogos() {
    const [g, t, c] = await Promise.all([
      supabaseCL.from('gabarras').select('id, nombre').eq('activa', true).order('nombre'),
      supabaseCL.from('transportistas').select('id, placa, chofer_nombre, chofer_cedula, chofer_celular').eq('activo', true).order('chofer_nombre'),
      supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
    ])
    setGabarras(g.data || [])
    setTransportistas(t.data || [])
    setClientes(c.data || [])
  }

  async function cargarDespachos(aguajeId) {
    const { data } = await supabaseCL
      .from('despachos')
      .select(`*, clientes(nombre), fincas(nombre), piscinas(numero), transportistas(placa, chofer_nombre, chofer_cedula, chofer_celular), gabarras(nombre)`)
      .eq('aguaje_id', aguajeId)
      .order('created_at', { ascending: false })
    setDespachos(data || [])
    setLoading(false)
  }

  function toggleExpandido(id) {
    if (expandido === id) { setExpandido(null); setEditando(null) }
    else { setExpandido(id); setEditando(null) }
  }

  function abrirEdicion(d) {
    setEditando(d.id)
    setEditValues({
      numero_guia: d.numero_guia || '',
      lbs_recibidas: d.lbs_recibidas ?? '',
      bins_reales: d.bins_reales ?? d.bins_programados ?? '',
      bins_devueltos: d.bins_devueltos ?? 0,
      kavetas_caladas_devueltas: d.kavetas_caladas_devueltas ?? 0,
      kavetas_conicas_devueltas: d.kavetas_conicas_devueltas ?? 0,
      sellos_devueltos: d.sellos_devueltos ?? 0,
      fajas_devueltas: d.fajas_devueltas ?? 0,
      sacos_hielo_devueltos: d.sacos_hielo_devueltos ?? 0,
      cliente_id: d.cliente_id || '',
      gabarra_id: d.gabarra_id || '',
      transportista_id: d.transportista_id || '',
      gramaje: d.gramaje || '',
      sacos_hielo: d.sacos_hielo ?? 0,
      sello_tipo: d.sello_tipo || 'cable',
      sello_cantidad: d.sello_cantidad ?? 0,
      faja_cantidad: d.faja_cantidad ?? 0,
      kavetas_caladas: d.kavetas_caladas ?? 0,
      kavetas_conicas: d.kavetas_conicas ?? 0,
      meta_entregado: d.meta_entregado ?? 0,
      meta_devuelto: d.meta_devuelto ?? 0,
      sal_entregada: d.sal_entregada ?? 0,
      sal_devuelta: d.sal_devuelta ?? 0,
      observacion: d.observacion || '',
    })
  }

  async function guardarEdicion(d) {
    const updates = {
      numero_guia: editValues.numero_guia || null,
      lbs_recibidas: editValues.lbs_recibidas !== '' ? parseFloat(editValues.lbs_recibidas) : null,
      bins_reales: editValues.bins_reales !== '' ? parseInt(editValues.bins_reales) : null,
      bins_devueltos: parseInt(editValues.bins_devueltos) || 0,
      kavetas_caladas_devueltas: parseInt(editValues.kavetas_caladas_devueltas) || 0,
      kavetas_conicas_devueltas: parseInt(editValues.kavetas_conicas_devueltas) || 0,
      sellos_devueltos: parseInt(editValues.sellos_devueltos) || 0,
      fajas_devueltas: parseInt(editValues.fajas_devueltas) || 0,
      sacos_hielo_devueltos: parseInt(editValues.sacos_hielo_devueltos) || 0,
      cliente_id: editValues.cliente_id || null,
      gabarra_id: editValues.gabarra_id || null,
      transportista_id: editValues.transportista_id || null,
      gramaje: editValues.gramaje || null,
      sacos_hielo: parseInt(editValues.sacos_hielo) || 0,
      sello_tipo: editValues.sello_tipo || null,
      sello_cantidad: parseInt(editValues.sello_cantidad) || 0,
      faja_cantidad: parseInt(editValues.faja_cantidad) || 0,
      kavetas_caladas: parseInt(editValues.kavetas_caladas) || 0,
      kavetas_conicas: parseInt(editValues.kavetas_conicas) || 0,
      meta_entregado: parseFloat(editValues.meta_entregado) || 0,
      meta_devuelto: parseFloat(editValues.meta_devuelto) || 0,
      sal_entregada: parseFloat(editValues.sal_entregada) || 0,
      sal_devuelta: parseFloat(editValues.sal_devuelta) || 0,
      observacion: editValues.observacion || null,
    }
    const tieneGuia = !!updates.numero_guia
    const tieneLbs = updates.lbs_recibidas !== null
    updates.estado = tieneGuia && tieneLbs ? 'ejecutado' : (tieneGuia || tieneLbs ? 'incompleto' : 'programado')
    await supabaseCL.from('despachos').update(updates).eq('id', d.id)
    await supabaseCL.from('historial_cambios').insert({
      tabla: 'despachos', registro_id: d.id, campo: 'edicion_completa',
      valor_anterior: JSON.stringify({ guia: d.numero_guia, lbs: d.lbs_recibidas }),
      valor_nuevo: JSON.stringify({ guia: updates.numero_guia, lbs: updates.lbs_recibidas }),
      modificado_por: perfil?.id
    })
    setEditando(null)
    setExpandido(null)
    cargarDespachos(aguajeActivo.id)
  }

  async function borrarDespacho(d) {
    if (d.numero_guia || d.lbs_recibidas !== null) {
      alert('Este despacho tiene datos de llegada. Requiere aprobacion del jefe para borrar.')
      return
    }
    const motivo = prompt('Motivo del borrado (obligatorio):')
    if (!motivo?.trim()) { alert('El motivo es obligatorio.'); return }
    if (!window.confirm(`Confirmas borrar el despacho de ${d.clientes?.nombre}?`)) return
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
    const pct = Math.abs(rec - prog) / prog
    if (pct <= 0.02) return '#15803d'
    if (pct <= 0.1) return '#d97706'
    return '#dc2626'
  }

  function estadoColor(estado) {
    const e = { programado: { bg: '#E6F1FB', color: '#0C447C' }, incompleto: { bg: '#FAEEDA', color: '#633806' }, ejecutado: { bg: '#EAF3DE', color: '#27500A' } }
    return e[estado] || e.programado
  }

  function contarPendientes(d) {
    const p = []
    if (!d.numero_guia) p.push('Guía')
    if (d.lbs_recibidas === null) p.push('Lbs')
    if (!d.transportista_id) p.push('Transp.')
    if (!d.gabarra_id) p.push('Gabarra')
    return p
  }

  const totalPendientes = despachos.filter(d => contarPendientes(d).length > 0).length
  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }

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
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
            ← Hub
          </button>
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
          <div style={{ fontSize: '13px', fontWeight: '500', color: '#374151' }}>Despachos del aguaje {aguajeActivo ? `#${aguajeActivo.numero}` : ''}</div>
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
                  {['', 'Guía', 'Cliente', 'Finca', 'GR', 'Gabarra', 'Placa', 'Lbs prog.', 'Lbs recib.', 'Dif.', 'Estado', 'Pendiente', ''].map((h, i) => (
                    <th key={i} style={{ padding: '10px 10px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {despachos.map(d => {
                  const pendientes = contarPendientes(d)
                  const { bg, color } = estadoColor(d.estado)
                  const dif = d.lbs_recibidas !== null ? d.lbs_recibidas - d.lbs_programadas : null
                  const abierto = expandido === d.id
                  const enEdicion = editando === d.id

                  return (
                    <>
                      <tr key={d.id} style={{ borderBottom: abierto ? 'none' : '0.5px solid #f3f4f6', background: abierto ? '#f0f9ff' : 'transparent', cursor: 'pointer' }}
                        onClick={() => toggleExpandido(d.id)}>
                        <td style={{ padding: '8px 10px', color: '#9ca3af', fontSize: '11px' }}>{abierto ? '▼' : '▶'}</td>
                        <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                          <span style={{ color: d.numero_guia ? '#111827' : '#9ca3af', fontStyle: d.numero_guia ? 'normal' : 'italic', fontWeight: d.numero_guia ? '500' : '400' }}>
                            {d.numero_guia || 'Sin guía'}
                          </span>
                        </td>
                        <td style={{ padding: '8px 10px', fontWeight: '500' }}>{d.clientes?.nombre}</td>
                        <td style={{ padding: '8px 10px', color: '#374151' }}>{d.fincas?.nombre}{d.piscinas?.numero ? ` P.${d.piscinas.numero}` : ''}</td>
                        <td style={{ padding: '8px 10px', color: '#6b7280' }}>{d.gramaje || '—'}</td>
                        <td style={{ padding: '8px 10px' }}>
                          {d.gabarras?.nombre
                            ? <span style={{ background: d.gabarras.nombre === 'PACIFIC' ? '#EAF3DE' : '#E6F1FB', color: d.gabarras.nombre === 'PACIFIC' ? '#27500A' : '#0C447C', fontSize: '11px', padding: '2px 7px', borderRadius: '20px', whiteSpace: 'nowrap' }}>{d.gabarras.nombre}</span>
                            : <span style={{ color: '#9ca3af', fontSize: '11px' }}>Sin gabarra</span>}
                        </td>
                        <td style={{ padding: '8px 10px', color: '#374151', fontFamily: 'monospace', fontSize: '11px' }}>{d.transportistas?.placa || <span style={{ color: '#9ca3af' }}>—</span>}</td>
                        <td style={{ padding: '8px 10px' }}>{d.lbs_programadas?.toLocaleString()}</td>
                        <td style={{ padding: '8px 10px', color: d.lbs_recibidas === null ? '#9ca3af' : '#111827', fontStyle: d.lbs_recibidas === null ? 'italic' : 'normal' }}>
                          {d.lbs_recibidas !== null ? d.lbs_recibidas.toLocaleString() : 'Pendiente'}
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
                            ? <span style={{ background: '#fef2f2', color: '#991b1b', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', whiteSpace: 'nowrap' }}>{pendientes.join(' · ')}</span>
                            : '—'}
                        </td>
                        <td style={{ padding: '8px 10px' }} onClick={e => e.stopPropagation()}>
                          <button onClick={() => borrarDespacho(d)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                        </td>
                      </tr>

                      {abierto && (
                        <tr key={d.id + '-det'}>
                          <td colSpan={13} style={{ padding: '0', background: '#f8faff', borderBottom: '0.5px solid #e5e7eb' }}>
                            <div style={{ padding: '16px 20px' }}>
                              {!enEdicion ? (
                                <>
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                                    <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px' }}>
                                      <div style={{ fontSize: '10px', fontWeight: '600', color: '#0D6CB0', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>Llegada a planta</div>
                                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                        {[
                                          { label: 'Número de guía', value: d.numero_guia || 'Sin guía' },
                                          { label: 'Lbs recibidas', value: d.lbs_recibidas?.toLocaleString() || 'Pendiente' },
                                          { label: 'Bins reales', value: d.bins_reales ?? d.bins_programados },
                                          { label: 'Gramaje', value: d.gramaje || '—' },
                                        ].map((item, i) => (
                                          <div key={i}>
                                            <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>{item.label}</div>
                                            <div style={{ fontSize: '13px', color: '#111827', fontWeight: '500' }}>{item.value}</div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                    <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px' }}>
                                      <div style={{ fontSize: '10px', fontWeight: '600', color: '#0D6CB0', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>Transportista</div>
                                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                        {[
                                          { label: 'Nombre', value: d.transportistas?.chofer_nombre || '—' },
                                          { label: 'Placa', value: d.transportistas?.placa || '—' },
                                          { label: 'Cédula', value: d.transportistas?.chofer_cedula || '—' },
                                          { label: 'Celular', value: d.transportistas?.chofer_celular || '—' },
                                        ].map((item, i) => (
                                          <div key={i}>
                                            <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>{item.label}</div>
                                            <div style={{ fontSize: '13px', color: '#111827', fontWeight: '500' }}>{item.value}</div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                    <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px' }}>
                                      <div style={{ fontSize: '10px', fontWeight: '600', color: '#0D6CB0', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>Transporte marítimo</div>
                                      <div style={{ marginBottom: '8px' }}>
                                        <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>Gabarra</div>
                                        <div style={{ fontSize: '13px', color: '#111827', fontWeight: '500' }}>{d.gabarras?.nombre || '—'}</div>
                                      </div>
                                      {d.observacion && (
                                        <div>
                                          <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>Observación</div>
                                          <div style={{ fontSize: '12px', color: '#374151' }}>{d.observacion}</div>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px', marginBottom: '14px' }}>
                                    <div style={{ fontSize: '10px', fontWeight: '600', color: '#3B6D11', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>Materiales</div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0', borderTop: '0.5px solid #f3f4f6', borderLeft: '0.5px solid #f3f4f6' }}>
                                      {[
                                        { label: 'Sacos hielo', value: d.sacos_hielo ?? 0 },
                                        { label: 'Tipo sello', value: d.sello_tipo ? d.sello_tipo.charAt(0).toUpperCase() + d.sello_tipo.slice(1) : '—' },
                                        { label: 'Cant. sellos', value: d.sello_cantidad ?? 0 },
                                        { label: 'Fajas', value: d.faja_cantidad ?? 0 },
                                        { label: 'Kavetas caladas', value: d.kavetas_caladas ?? 0 },
                                        { label: 'Kavetas cónicas', value: d.kavetas_conicas ?? 0 },
                                        { label: 'Meta entregado', value: `${d.meta_entregado ?? 0} kg` },
                                        { label: 'Meta devuelto', value: `${d.meta_devuelto ?? 0} kg` },
                                        { label: 'Sal entregada', value: `${d.sal_entregada ?? 0} kg` },
                                        { label: 'Sal devuelta', value: `${d.sal_devuelta ?? 0} kg` },
                                      ].map((item, i) => (
                                        <div key={i} style={{ padding: '10px 14px', borderBottom: '0.5px solid #f3f4f6', borderRight: '0.5px solid #f3f4f6' }}>
                                          <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '3px' }}>{item.label}</div>
                                          <div style={{ fontSize: '13px', color: '#111827', fontWeight: '500' }}>{item.value}</div>
                                        </div>
                                      ))}
                                      {d.observacion && (
                                        <div style={{ padding: '10px 14px', borderBottom: '0.5px solid #f3f4f6', borderRight: '0.5px solid #f3f4f6', gridColumn: 'span 5' }}>
                                          <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '3px' }}>Observación</div>
                                          <div style={{ fontSize: '13px', color: '#111827' }}>{d.observacion}</div>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  <button onClick={() => abrirEdicion(d)}
                                    style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>
                                    Editar despacho
                                  </button>
                                </>
                              ) : (
                                <>
                                  <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '16px', marginBottom: '12px' }}>
                                    <div style={{ fontSize: '10px', fontWeight: '600', color: '#0D6CB0', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '14px' }}>Llegada a planta</div>
                                    <div style={{ fontSize: '11px', color: '#6b7280', marginBottom: '8px', fontWeight: '500' }}>Datos de llegada</div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                                      <div>
                                        <label style={{ ...lbl, fontSize: '12px', marginBottom: '6px' }}>Número de guía</label>
                                        <input style={{ ...inp, padding: '12px', fontSize: '16px', borderRadius: '10px' }}
                                          value={editValues.numero_guia}
                                          onChange={e => setEditValues(v => ({ ...v, numero_guia: e.target.value }))}
                                          placeholder="Ingresa el número de guía" />
                                      </div>
                                      <div>
                                        <label style={{ ...lbl, fontSize: '12px', marginBottom: '6px' }}>Lbs recibidas</label>
                                        <input type="number" inputMode="numeric" style={{ ...inp, padding: '12px', fontSize: '16px', borderRadius: '10px' }}
                                          value={editValues.lbs_recibidas}
                                          onChange={e => setEditValues(v => ({ ...v, lbs_recibidas: e.target.value }))}
                                          placeholder="0" />
                                      </div>
                                      <div>
                                        <label style={{ ...lbl, fontSize: '12px', marginBottom: '6px' }}>Bins reales</label>
                                        <input type="number" inputMode="numeric" style={{ ...inp, padding: '12px', fontSize: '16px', borderRadius: '10px' }}
                                          value={editValues.bins_reales}
                                          onChange={e => setEditValues(v => ({ ...v, bins_reales: e.target.value }))}
                                          placeholder="0" />
                                      </div>
                                    </div>

                                    <div style={{ fontSize: '11px', color: '#6b7280', marginBottom: '8px', fontWeight: '500' }}>Devoluciones</div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', marginBottom: '16px' }}>
                                      {[
                                        { label: 'Bins devueltos', field: 'bins_devueltos' },
                                        { label: 'Kavetas caladas dev.', field: 'kavetas_caladas_devueltas' },
                                        { label: 'Kavetas cónicas dev.', field: 'kavetas_conicas_devueltas' },
                                        { label: 'Sellos devueltos', field: 'sellos_devueltos' },
                                        { label: 'Fajas devueltas', field: 'fajas_devueltas' },
                                        { label: 'Sacos hielo dev.', field: 'sacos_hielo_devueltos' },
                                        { label: 'Meta devuelto (kg)', field: 'meta_devuelto' },
                                        { label: 'Sal devuelta (kg)', field: 'sal_devuelta' },
                                      ].map(({ label, field }) => (
                                        <div key={field}>
                                          <label style={lbl}>{label}</label>
                                          <input type="number" inputMode="numeric" style={{ ...inp, padding: '10px', fontSize: '14px' }}
                                            value={editValues[field]}
                                            onChange={e => setEditValues(v => ({ ...v, [field]: e.target.value }))}
                                            placeholder="0" />
                                        </div>
                                      ))}
                                    </div>

                                    <div style={{ display: 'flex', gap: '8px' }}>
                                      <button onClick={() => guardarEdicion(d)}
                                        style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '8px', fontSize: '14px', cursor: 'pointer', fontWeight: '500' }}>
                                        Guardar llegada
                                      </button>
                                      <button onClick={() => setEditando(null)}
                                        style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '12px 16px', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' }}>
                                        Cancelar
                                      </button>
                                    </div>
                                  </div>

                                  <EditSeccion titulo="Transportista y cliente" color="#6b7280">
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                                      <div>
                                        <label style={lbl}>Transportista</label>
                                        <select style={inp} value={editValues.transportista_id} onChange={e => setEditValues(v => ({ ...v, transportista_id: e.target.value }))}>
                                          <option value="">Sin transportista</option>
                                          {transportistas.map(t => <option key={t.id} value={t.id}>{t.chofer_nombre} — {t.placa}</option>)}
                                        </select>
                                      </div>
                                      <div>
                                        <label style={lbl}>Gabarra</label>
                                        <select style={inp} value={editValues.gabarra_id} onChange={e => setEditValues(v => ({ ...v, gabarra_id: e.target.value }))}>
                                          <option value="">Sin gabarra</option>
                                          {gabarras.map(g => <option key={g.id} value={g.id}>{g.nombre}</option>)}
                                        </select>
                                      </div>
                                      <div>
                                        <label style={lbl}>Cliente</label>
                                        <select style={inp} value={editValues.cliente_id} onChange={e => setEditValues(v => ({ ...v, cliente_id: e.target.value }))}>
                                          <option value="">Sin cliente</option>
                                          {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                                        </select>
                                      </div>
                                    </div>
                                    <div>
                                      <label style={lbl}>Observacion</label>
                                      <textarea style={{ ...inp, height: '60px', resize: 'vertical' }}
                                        value={editValues.observacion}
                                        onChange={e => setEditValues(v => ({ ...v, observacion: e.target.value }))} />
                                    </div>
                                    <button onClick={() => guardarEdicion(d)}
                                      style={{ marginTop: '12px', background: '#0D6CB0', color: '#fff', border: 'none', padding: '9px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                                      Guardar cambios
                                    </button>
                                  </EditSeccion>

                                  <EditSeccion titulo="Materiales y insumos" color="#3B6D11">
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                                      <div><label style={lbl}>Sacos hielo</label><input type="number" inputMode="numeric" style={inp} value={editValues.sacos_hielo} onChange={e => setEditValues(v => ({ ...v, sacos_hielo: e.target.value }))} /></div>
                                      <div><label style={lbl}>Tipo sello</label>
                                        <select style={inp} value={editValues.sello_tipo} onChange={e => setEditValues(v => ({ ...v, sello_tipo: e.target.value }))}>
                                          <option value="cable">Cable</option>
                                          <option value="plastico">Plastico</option>
                                          <option value="botella">Botella</option>
                                        </select>
                                      </div>
                                      <div><label style={lbl}>Cant. sellos</label><input type="number" inputMode="numeric" style={inp} value={editValues.sello_cantidad} onChange={e => setEditValues(v => ({ ...v, sello_cantidad: e.target.value }))} /></div>
                                      <div><label style={lbl}>Fajas</label><input type="number" inputMode="numeric" style={inp} value={editValues.faja_cantidad} onChange={e => setEditValues(v => ({ ...v, faja_cantidad: e.target.value }))} /></div>
                                      <div><label style={lbl}>Kavetas caladas</label><input type="number" inputMode="numeric" style={inp} value={editValues.kavetas_caladas} onChange={e => setEditValues(v => ({ ...v, kavetas_caladas: e.target.value }))} /></div>
                                      <div><label style={lbl}>Kavetas conicas</label><input type="number" inputMode="numeric" style={inp} value={editValues.kavetas_conicas} onChange={e => setEditValues(v => ({ ...v, kavetas_conicas: e.target.value }))} /></div>
                                      <div><label style={lbl}>Meta entregado (kg)</label><input type="number" inputMode="numeric" style={inp} value={editValues.meta_entregado} onChange={e => setEditValues(v => ({ ...v, meta_entregado: e.target.value }))} /></div>
                                      <div><label style={lbl}>Sal entregada (kg)</label><input type="number" inputMode="numeric" style={inp} value={editValues.sal_entregada} onChange={e => setEditValues(v => ({ ...v, sal_entregada: e.target.value }))} /></div>
                                    </div>
                                    <div style={{ marginTop: '12px' }}>
                                      <label style={lbl}>Observacion</label>
                                      <textarea style={{ ...inp, height: '60px', resize: 'vertical', width: '100%' }}
                                        value={editValues.observacion}
                                        onChange={e => setEditValues(v => ({ ...v, observacion: e.target.value }))}
                                        placeholder="Notas sobre materiales..." />
                                    </div>
                                    <button onClick={() => guardarEdicion(d)}
                                      style={{ marginTop: '12px', background: '#0D6CB0', color: '#fff', border: 'none', padding: '9px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                                      Guardar cambios
                                    </button>
                                  </EditSeccion>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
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
