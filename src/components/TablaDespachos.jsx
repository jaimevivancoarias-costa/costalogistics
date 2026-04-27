import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

function EditSeccion({ titulo, color, children }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <div style={{ border: '0.5px solid #e5e7eb', borderRadius: '10px', overflow: 'hidden', marginBottom: '12px' }}>
      <button onClick={() => setAbierto(a => !a)}
        style={{ width: '100%', padding: '12px 16px', background: '#f9fafb', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '10px', fontWeight: '600', color, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{titulo}</span>
        <span style={{ fontSize: '12px', color: '#9ca3af' }}>{abierto ? '▲ Cerrar' : '▼ Abrir'}</span>
      </button>
      {abierto && <div style={{ padding: '14px 16px', background: '#fff' }}>{children}</div>}
    </div>
  )
}

export default function TablaDespachos({ aguajeId, soloLectura = false }) {
  const { perfil } = useAuth()
  const [despachos, setDespachos] = useState([])
  const [loading, setLoading] = useState(true)
  const [expandido, setExpandido] = useState(null)
  const [editando, setEditando] = useState(null)
  const [editValues, setEditValues] = useState({})
  const [gabarras, setGabarras] = useState([])
  const [transportistas, setTransportistas] = useState([])
  const [clientes, setClientes] = useState([])

  useEffect(() => {
    if (aguajeId) { cargarDespachos(); cargarCatalogos() }
  }, [aguajeId])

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

  async function cargarDespachos() {
    const { data } = await supabaseCL
      .from('despachos')
      .select(`*, clientes(nombre), fincas(nombre), piscinas(numero), gabarras(nombre)`)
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
      cliente_id: d.cliente_id || '',
      gabarra_id: d.gabarra_id || '',
      gramaje: d.gramaje || '',
      lbs_programadas: d.lbs_programadas || '',
      bins_programados: d.bins_programados || '',
      sacos_hielo: d.sacos_hielo ?? 0,
      sellos_cable: d.sellos_cable ?? 0,
      sellos_plastico: d.sellos_plastico ?? 0,
      sello_botella_cantidad: d.sello_botella_cantidad ?? 0,
      faja_cantidad: d.faja_cantidad ?? 0,
      kavetas_caladas: d.kavetas_caladas ?? 0,
      kavetas_conicas: d.kavetas_conicas ?? 0,
      meta_entregado: d.meta_entregado ?? 0,
      sal_entregada: d.sal_entregada ?? 0,
      observacion: d.observacion || '',
    })
  }

  async function guardarEdicion(d) {
    const updates = {
      cliente_id: editValues.cliente_id || null,
      gabarra_id: editValues.gabarra_id || null,
      gramaje: editValues.gramaje || null,
      lbs_programadas: parseFloat(editValues.lbs_programadas) || 0,
      bins_programados: parseInt(editValues.bins_programados) || 0,
      sacos_hielo: parseInt(editValues.sacos_hielo) || 0,
      sellos_cable: parseInt(editValues.sellos_cable) || 0,
      sellos_plastico: parseInt(editValues.sellos_plastico) || 0,
      sello_botella_cantidad: parseInt(editValues.sello_botella_cantidad) || 0,
      faja_cantidad: parseInt(editValues.faja_cantidad) || 0,
      kavetas_caladas: parseInt(editValues.kavetas_caladas) || 0,
      kavetas_conicas: parseInt(editValues.kavetas_conicas) || 0,
      meta_entregado: parseFloat(editValues.meta_entregado) || 0,
      sal_entregada: parseFloat(editValues.sal_entregada) || 0,
      observacion: editValues.observacion || null,
    }
    await supabaseCL.from('despachos').update(updates).eq('id', d.id)
    await supabaseCL.from('historial_cambios').insert({
      tabla: 'despachos', registro_id: d.id, campo: 'edicion',
      valor_anterior: JSON.stringify({ lbs: d.lbs_programadas }),
      valor_nuevo: JSON.stringify({ lbs: updates.lbs_programadas }),
      modificado_por: perfil?.id
    })
    setEditando(null)
    setExpandido(null)
    cargarDespachos()
  }

  async function borrarDespacho(d) {
    const motivo = prompt('Motivo del borrado (obligatorio):')
    if (!motivo?.trim()) { alert('El motivo es obligatorio.'); return }
    if (!window.confirm(`Confirmas borrar el despacho de ${d.clientes?.nombre}?`)) return
    await supabaseCL.from('historial_cambios').insert({
      tabla: 'despachos', registro_id: d.id, campo: 'borrado',
      valor_anterior: 'activo', valor_nuevo: 'borrado',
      motivo: motivo.trim(), modificado_por: perfil?.id
    })
    await supabaseCL.from('despachos').delete().eq('id', d.id)
    cargarDespachos()
  }

  function estadoColor(estado) {
    const e = {
      planificado: { bg: '#E6F1FB', color: '#0C447C' },
      en_muelle: { bg: '#FAEEDA', color: '#633806' },
      liquidado: { bg: '#EAF3DE', color: '#27500A' }
    }
    return e[estado] || e.planificado
  }

  function contarPendientes(d) {
    const p = []
    if (!d.gabarra_id) p.push('Gabarra')
    if (!d.cliente_id) p.push('Cliente')
    return p
  }

  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }
  const lblG = { ...lbl, color: '#3B6D11' }

  if (loading) return <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Cargando despachos...</div>
  if (despachos.length === 0) return <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>No hay despachos en este aguaje todavia.</div>

  return (
    <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
        <thead>
          <tr style={{ background: '#f9fafb' }}>
            {['', 'Cliente', 'Finca / Piscina', 'Fecha', 'GR', 'Gabarra', 'Bins', 'Lbs prog.', 'Estado', 'Pendiente', ''].map((h, i) => (
              <th key={i} style={{ padding: '10px 10px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {despachos.map(d => {
            const pendientes = contarPendientes(d)
            const { bg, color } = estadoColor(d.estado)
            const abierto = expandido === d.id
            const enEdicion = editando === d.id

            return (
              <>
                <tr key={d.id}
                  style={{ borderBottom: abierto ? 'none' : '0.5px solid #f3f4f6', background: abierto ? '#f0f9ff' : 'transparent', cursor: 'pointer' }}
                  onClick={() => toggleExpandido(d.id)}>
                  <td style={{ padding: '8px 10px', color: '#9ca3af', fontSize: '11px' }}>{abierto ? '▼' : '▶'}</td>
                  <td style={{ padding: '8px 10px', fontWeight: '500' }}>{d.clientes?.nombre || <span style={{ color: '#9ca3af' }}>Sin cliente</span>}</td>
                  <td style={{ padding: '8px 10px', color: '#374151' }}>
                    {d.fincas?.nombre}{d.piscinas?.numero ? ` P.${d.piscinas.numero}` : ''}
                  </td>
                  <td style={{ padding: '8px 10px', color: '#6b7280' }}>{d.fecha}</td>
                  <td style={{ padding: '8px 10px', color: '#6b7280' }}>{d.gramaje || '—'}</td>
                  <td style={{ padding: '8px 10px' }}>
                    {d.gabarras?.nombre
                      ? <span style={{ background: d.gabarras.nombre === 'PACIFIC' ? '#EAF3DE' : '#E6F1FB', color: d.gabarras.nombre === 'PACIFIC' ? '#27500A' : '#0C447C', fontSize: '11px', padding: '2px 7px', borderRadius: '20px', whiteSpace: 'nowrap' }}>{d.gabarras.nombre}</span>
                      : <span style={{ color: '#9ca3af', fontSize: '11px' }}>Sin gabarra</span>}
                  </td>
                  <td style={{ padding: '8px 10px' }}>{d.bins_programados || '—'}</td>
                  <td style={{ padding: '8px 10px' }}>{d.lbs_programadas?.toLocaleString()}</td>
                  <td style={{ padding: '8px 10px' }}>
                    <span style={{ background: bg, color, display: 'inline-block', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', fontWeight: '500', whiteSpace: 'nowrap' }}>
                      {d.estado ? d.estado.charAt(0).toUpperCase() + d.estado.slice(1).replace('_', ' ') : 'Planificado'}
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    {pendientes.length > 0
                      ? <span style={{ background: '#fef2f2', color: '#991b1b', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', whiteSpace: 'nowrap' }}>{pendientes.join(' · ')}</span>
                      : '—'}
                  </td>
                  <td style={{ padding: '8px 10px' }} onClick={e => e.stopPropagation()}>
                    {!soloLectura && (
                      <button onClick={() => borrarDespacho(d)}
                        style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                    )}
                  </td>
                </tr>

                {abierto && (
                  <tr key={d.id + '-det'}>
                    <td colSpan={11} style={{ padding: '0', background: '#f8faff', borderBottom: '0.5px solid #e5e7eb' }}>
                      <div style={{ padding: '16px 20px' }}>
                        {!enEdicion ? (
                          <>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                              <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px' }}>
                                <div style={{ fontSize: '10px', fontWeight: '600', color: '#0D6CB0', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>Planificación</div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                  {[
                                    { label: 'Cliente', value: d.clientes?.nombre || '—' },
                                    { label: 'Fecha', value: d.fecha || '—' },
                                    { label: 'Lbs programadas', value: d.lbs_programadas?.toLocaleString() || '—' },
                                    { label: 'Bins', value: d.bins_programados || '—' },
                                    { label: 'Gramaje', value: d.gramaje || '—' },
                                    { label: 'Gabarra', value: d.gabarras?.nombre || '—' },
                                  ].map((item, i) => (
                                    <div key={i}>
                                      <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>{item.label}</div>
                                      <div style={{ fontSize: '13px', color: '#111827', fontWeight: '500' }}>{item.value}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px' }}>
                                <div style={{ fontSize: '10px', fontWeight: '600', color: '#3B6D11', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>Materiales</div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                  {[
                                    { label: 'Sacos hielo', value: d.sacos_hielo ?? 0 },
                                    { label: 'Sellos cable', value: d.sellos_cable ?? 0 },
                                    { label: 'Sellos plástico', value: d.sellos_plastico ?? 0 },
                                    { label: 'Sellos botella', value: d.sello_botella_cantidad ?? 0 },
                                    { label: 'Fajas', value: d.faja_cantidad ?? 0 },
                                    { label: 'Kavetas caladas', value: d.kavetas_caladas ?? 0 },
                                    { label: 'Kavetas cónicas', value: d.kavetas_conicas ?? 0 },
                                    { label: 'Meta (kg)', value: d.meta_entregado ?? 0 },
                                    { label: 'Sal (kg)', value: d.sal_entregada ?? 0 },
                                  ].map((item, i) => (
                                    <div key={i}>
                                      <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>{item.label}</div>
                                      <div style={{ fontSize: '13px', color: '#111827', fontWeight: '500' }}>{item.value}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px' }}>
                                <div style={{ fontSize: '10px', fontWeight: '600', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>Guías</div>
                                <div style={{ fontSize: '12px', color: '#9ca3af', fontStyle: 'italic' }}>
                                  Las guías se agregan en el Momento 2 — llegada a planta
                                </div>
                                {d.observacion && (
                                  <div style={{ marginTop: '10px' }}>
                                    <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>Observación</div>
                                    <div style={{ fontSize: '12px', color: '#374151' }}>{d.observacion}</div>
                                  </div>
                                )}
                              </div>
                            </div>

                            {!soloLectura && (
                              <button onClick={() => abrirEdicion(d)}
                                style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>
                                Editar planificación
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '16px', marginBottom: '12px' }}>
                              <div style={{ fontSize: '10px', fontWeight: '600', color: '#0D6CB0', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '14px' }}>Editar planificación</div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                                <div>
                                  <label style={lbl}>Cliente</label>
                                  <select style={inp} value={editValues.cliente_id} onChange={e => setEditValues(v => ({ ...v, cliente_id: e.target.value }))}>
                                    <option value="">Sin cliente</option>
                                    {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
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
                                  <label style={lbl}>Gramaje</label>
                                  <input type="number" style={inp} value={editValues.gramaje} onChange={e => setEditValues(v => ({ ...v, gramaje: e.target.value }))} />
                                </div>
                                <div>
                                  <label style={lbl}>Lbs programadas</label>
                                  <input type="number" inputMode="numeric" style={inp} value={editValues.lbs_programadas} onChange={e => setEditValues(v => ({ ...v, lbs_programadas: e.target.value }))} />
                                </div>
                                <div>
                                  <label style={lbl}>Bins</label>
                                  <input type="number" inputMode="numeric" style={inp} value={editValues.bins_programados} onChange={e => setEditValues(v => ({ ...v, bins_programados: e.target.value }))} />
                                </div>
                              </div>
                            </div>

                            <EditSeccion titulo="Materiales" color="#3B6D11">
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                                <div><label style={lblG}>Sacos hielo</label><input type="number" inputMode="numeric" style={inp} value={editValues.sacos_hielo} onChange={e => setEditValues(v => ({ ...v, sacos_hielo: e.target.value }))} /></div>
                                <div><label style={lblG}>Sellos cable</label><input type="number" inputMode="numeric" style={inp} value={editValues.sellos_cable} onChange={e => setEditValues(v => ({ ...v, sellos_cable: e.target.value }))} /></div>
                                <div><label style={lblG}>Sellos plástico</label><input type="number" inputMode="numeric" style={inp} value={editValues.sellos_plastico} onChange={e => setEditValues(v => ({ ...v, sellos_plastico: e.target.value }))} /></div>
                                <div><label style={lblG}>Sellos botella</label><input type="number" inputMode="numeric" style={inp} value={editValues.sello_botella_cantidad} onChange={e => setEditValues(v => ({ ...v, sello_botella_cantidad: e.target.value }))} /></div>
                                <div><label style={lblG}>Fajas</label><input type="number" inputMode="numeric" style={inp} value={editValues.faja_cantidad} onChange={e => setEditValues(v => ({ ...v, faja_cantidad: e.target.value }))} /></div>
                                <div><label style={lblG}>Kavetas caladas</label><input type="number" inputMode="numeric" style={inp} value={editValues.kavetas_caladas} onChange={e => setEditValues(v => ({ ...v, kavetas_caladas: e.target.value }))} /></div>
                                <div><label style={lblG}>Kavetas cónicas</label><input type="number" inputMode="numeric" style={inp} value={editValues.kavetas_conicas} onChange={e => setEditValues(v => ({ ...v, kavetas_conicas: e.target.value }))} /></div>
                                <div><label style={lblG}>Meta (kg)</label><input type="number" inputMode="numeric" style={inp} value={editValues.meta_entregado} onChange={e => setEditValues(v => ({ ...v, meta_entregado: e.target.value }))} /></div>
                                <div><label style={lblG}>Sal (kg)</label><input type="number" inputMode="numeric" style={inp} value={editValues.sal_entregada} onChange={e => setEditValues(v => ({ ...v, sal_entregada: e.target.value }))} /></div>
                              </div>
                              <div style={{ marginTop: '10px' }}>
                                <label style={lbl}>Observación</label>
                                <textarea style={{ ...inp, height: '60px', resize: 'vertical' }}
                                  value={editValues.observacion}
                                  onChange={e => setEditValues(v => ({ ...v, observacion: e.target.value }))} />
                              </div>
                            </EditSeccion>

                            <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                              <button onClick={() => guardarEdicion(d)}
                                style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                                Guardar cambios
                              </button>
                              <button onClick={() => setEditando(null)}
                                style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                                Cancelar
                              </button>
                            </div>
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
    </div>
  )
}
