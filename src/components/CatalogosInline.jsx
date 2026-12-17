import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import CatalogoFincas from './CatalogoFincas'

export default function CatalogosInline({ soloLectura = false }) {
  const [tab, setTab] = useState('transportistas')
  const [transportistas, setTransportistas] = useState([])
  const [gabarras, setGabarras] = useState([])
  const [clientes, setClientes] = useState([])
  const [loading, setLoading] = useState(true)
  const [formTransp, setFormTransp] = useState({ placa: '', chofer_nombre: '', chofer_cedula: '', chofer_celular: '', tipo: 'interno', activo: true })
  const [formGabarra, setFormGabarra] = useState({ nombre: '', entidad: 'CostaMarket', activa: true })
  const [formCliente, setFormCliente] = useState({ nombre: '', grupo: 'Grupo Arias', activo: true, repone_meta_sal: false })
  const [editandoTransp, setEditandoTransp] = useState(null)
  const [editandoGabarra, setEditandoGabarra] = useState(null)
  const [editandoCliente, setEditandoCliente] = useState(null)
  const [mostrandoFormTransp, setMostrandoFormTransp] = useState(false)
  const [mostrandoFormGabarra, setMostrandoFormGabarra] = useState(false)
  const [mostrandoFormCliente, setMostrandoFormCliente] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => { cargar() }, [])

  async function cargar() {
    setLoading(true)
    const [t, g, c] = await Promise.all([
      supabaseCL.from('transportistas').select('*').order('chofer_nombre'),
      supabaseCL.from('gabarras').select('*').order('nombre'),
      supabaseCL.from('clientes').select('*').order('nombre'),
    ])
    setTransportistas(t.data || [])
    setGabarras(g.data || [])
    setClientes(c.data || [])
    setLoading(false)
  }

  async function guardarTransportista() {
    if (!formTransp.placa || !formTransp.chofer_nombre) { alert('Placa y nombre son obligatorios'); return }
    if (!editandoTransp) {
      const placa = formTransp.placa.toUpperCase()
      if (placa !== 'SIN-PLACA') {
        const { data: existe } = await supabaseCL.from('transportistas').select('id, chofer_nombre').eq('placa', placa)
        if (existe?.length > 0) {
          alert(`La placa ${placa} ya está registrada para: ${existe[0].chofer_nombre}.\n\nSi el vehículo cambió de chofer, editá el registro existente.`)
          return
        }
      }
    }
    setSaving(true)
    if (editandoTransp) {
      await supabaseCL.from('transportistas').update({
        placa: formTransp.placa.toUpperCase(),
        chofer_nombre: formTransp.chofer_nombre.toUpperCase(),
        chofer_cedula: formTransp.chofer_cedula || null,
        chofer_celular: formTransp.chofer_celular || null,
        tipo: formTransp.tipo,
        activo: formTransp.activo,
      }).eq('id', editandoTransp)
    } else {
      await supabaseCL.from('transportistas').insert({
        placa: formTransp.placa.toUpperCase(),
        chofer_nombre: formTransp.chofer_nombre.toUpperCase(),
        chofer_cedula: formTransp.chofer_cedula || null,
        chofer_celular: formTransp.chofer_celular || null,
        tipo: formTransp.tipo,
        activo: true,
      })
    }
    setFormTransp({ placa: '', chofer_nombre: '', chofer_cedula: '', chofer_celular: '', tipo: 'interno', activo: true })
    setEditandoTransp(null)
    setMostrandoFormTransp(false)
    setSaving(false)
    cargar()
  }

  async function guardarGabarra() {
    if (!formGabarra.nombre) { alert('Nombre es obligatorio'); return }
    setSaving(true)
    if (editandoGabarra) {
      await supabaseCL.from('gabarras').update({
        nombre: formGabarra.nombre.toUpperCase(),
        entidad: formGabarra.entidad,
        activa: formGabarra.activa,
      }).eq('id', editandoGabarra)
    } else {
      await supabaseCL.from('gabarras').insert({
        nombre: formGabarra.nombre.toUpperCase(),
        entidad: formGabarra.entidad,
        activa: true,
      })
    }
    setFormGabarra({ nombre: '', entidad: 'CostaMarket', activa: true })
    setEditandoGabarra(null)
    setMostrandoFormGabarra(false)
    setSaving(false)
    cargar()
  }

  async function guardarCliente() {
    if (!formCliente.nombre) { alert('Nombre es obligatorio'); return }
    console.log('guardando cliente:', editandoCliente, formCliente)
    setSaving(true)
    if (editandoCliente) {
      await supabaseCL.from('clientes').update({
        nombre: formCliente.nombre.toUpperCase(),
        grupo: formCliente.grupo,
        activo: formCliente.activo,
        repone_meta_sal: formCliente.repone_meta_sal ?? false,
      }).eq('id', editandoCliente)
    } else {
      await supabaseCL.from('clientes').insert({
        nombre: formCliente.nombre.toUpperCase(),
        grupo: formCliente.grupo,
        activo: true,
        repone_meta_sal: false,
      })
    }
    setFormCliente({ nombre: '', grupo: 'Grupo Arias', activo: true })
    setEditandoCliente(null)
    setMostrandoFormCliente(false)
    setSaving(false)
    cargar()
  }

  async function toggleActivoTransp(t) {
    await supabaseCL.from('transportistas').update({ activo: !t.activo }).eq('id', t.id)
    cargar()
  }

  async function toggleActivaGabarra(g) {
    await supabaseCL.from('gabarras').update({ activa: !g.activa }).eq('id', g.id)
    cargar()
  }

  async function eliminarCliente(id) {
    if (!confirm('¿Eliminar este cliente?')) return
    await supabaseCL.from('clientes').delete().eq('id', id)
    cargar()
  }

  function abrirEditarTransp(t) {
    setFormTransp({ placa: t.placa, chofer_nombre: t.chofer_nombre, chofer_cedula: t.chofer_cedula || '', chofer_celular: t.chofer_celular || '', tipo: t.tipo || 'interno', activo: t.activo })
    setEditandoTransp(t.id)
    setMostrandoFormTransp(false)
  }

  function abrirEditarGabarra(g) {
    setFormGabarra({ nombre: g.nombre, entidad: g.entidad || 'CostaMarket', activa: g.activa })
    setEditandoGabarra(g.id)
    setMostrandoFormGabarra(false)
  }

  function abrirEditarCliente(c) {
    setFormCliente({ nombre: c.nombre, grupo: c.grupo || 'Grupo Arias', activo: c.activo, repone_meta_sal: c.repone_meta_sal || false })
    setEditandoCliente(c.id)
    setMostrandoFormCliente(false)
  }

  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '13px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }

  const grupoColor = g => g === 'Grupo Arias'
    ? { bg: '#E6F1FB', color: '#0C447C' }
    : { bg: '#EAF3DE', color: '#27500A' }

  const clientesPorGrupo = {
    'Grupo Arias': clientes.filter(c => (c.grupo || 'Grupo Arias') === 'Grupo Arias'),
    'Externo': clientes.filter(c => c.grupo === 'Externo'),
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
        {[
          { key: 'transportistas', label: `Transportistas (${transportistas.length})` },
          { key: 'gabarras', label: `Gabarras / botes (${gabarras.length})` },
          { key: 'clientes', label: `Clientes (${clientes.length})` },
          { key: 'fincas', label: 'Fincas' },
        ].map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            style={{ padding: '7px 14px', borderRadius: '8px', border: '0.5px solid #e5e7eb', cursor: 'pointer', fontSize: '12px', fontWeight: '500', background: tab === t.key ? '#064979' : '#fff', color: tab === t.key ? '#fff' : '#374151' }}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'fincas' && <CatalogoFincas soloLectura={soloLectura} />}

      {/* TRANSPORTISTAS */}
      {tab === 'transportistas' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
            {!soloLectura && <button onClick={() => { setFormTransp({ placa: '', chofer_nombre: '', chofer_cedula: '', chofer_celular: '', tipo: 'interno', activo: true }); setEditandoTransp(null); setMostrandoFormTransp(true) }}
              style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>
              + Nuevo transportista
            </button>}
          </div>

          {mostrandoFormTransp && !editandoTransp && (
            <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '12px', padding: '16px', marginBottom: '16px' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', color: '#022847', marginBottom: '14px', textTransform: 'uppercase' }}>Nuevo transportista</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div><label style={lbl}>Placa *</label><input style={inp} value={formTransp.placa} onChange={e => setFormTransp(f => ({ ...f, placa: e.target.value }))} placeholder="ej. GBP-7533" /></div>
                <div><label style={lbl}>Nombre chofer *</label><input style={inp} value={formTransp.chofer_nombre} onChange={e => setFormTransp(f => ({ ...f, chofer_nombre: e.target.value }))} placeholder="ej. JUAN PEREZ" /></div>
                <div><label style={lbl}>Cedula</label><input style={inp} value={formTransp.chofer_cedula} onChange={e => setFormTransp(f => ({ ...f, chofer_cedula: e.target.value }))} placeholder="0912345678" /></div>
                <div><label style={lbl}>Celular</label><input style={inp} value={formTransp.chofer_celular} onChange={e => setFormTransp(f => ({ ...f, chofer_celular: e.target.value }))} placeholder="0991234567" /></div>
                <div>
                  <label style={lbl}>Tipo</label>
                  <select style={inp} value={formTransp.tipo} onChange={e => setFormTransp(f => ({ ...f, tipo: e.target.value }))}>
                    <option value="interno">Interno — CostaMarket (se liquida)</option>
                    <option value="externo">Externo — del cliente (no se liquida)</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={guardarTransportista} disabled={saving}
                  style={{ background: saving ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '9px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
                {!soloLectura && <button onClick={() => setMostrandoFormTransp(false)}
                  style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '9px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                  Cancelar
                </button>}
              </div>
            </div>
          )}

          <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: '#f9fafb' }}>
                  {['Placa', 'Nombre', 'Cedula', 'Celular', 'Tipo', 'Estado', ''].map((h, i) => (
                    <th key={i} style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} style={{ padding: '30px', textAlign: 'center', color: '#9ca3af' }}>Cargando...</td></tr>
                ) : transportistas.map(t => (
                  <>
                    <tr key={t.id} style={{ borderBottom: editandoTransp === t.id ? 'none' : '0.5px solid #f3f4f6', opacity: t.activo ? 1 : 0.5, background: editandoTransp === t.id ? '#f0f9ff' : 'transparent' }}>
                      <td style={{ padding: '10px 14px', fontFamily: 'monospace', fontWeight: '500', color: '#022847' }}>{t.placa}</td>
                      <td style={{ padding: '10px 14px', fontWeight: '500' }}>{t.chofer_nombre}</td>
                      <td style={{ padding: '10px 14px', color: '#6b7280' }}>{t.chofer_cedula || '—'}</td>
                      <td style={{ padding: '10px 14px', color: '#6b7280' }}>{t.chofer_celular || '—'}</td>
                      <td style={{ padding: '10px 14px' }}>
                        <span style={{ background: t.tipo === 'interno' ? '#E6F1FB' : '#EAF3DE', color: t.tipo === 'interno' ? '#0C447C' : '#27500A', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', fontWeight: '500' }}>
                          {t.tipo === 'interno' ? 'Interno' : 'Externo'}
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <span style={{ background: t.activo ? '#EAF3DE' : '#f3f4f6', color: t.activo ? '#27500A' : '#9ca3af', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>
                          {t.activo ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          {!soloLectura && <button onClick={() => editandoTransp === t.id ? setEditandoTransp(null) : abrirEditarTransp(t)}
                            style={{ background: editandoTransp === t.id ? '#022847' : 'none', color: editandoTransp === t.id ? '#fff' : '#374151', border: '1px solid #d1d5db', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                            {editandoTransp === t.id ? 'Cerrar' : 'Editar'}
                          </button>}
                          {!soloLectura && <button onClick={() => toggleActivoTransp(t)}
                            style={{ background: 'none', border: `1px solid ${t.activo ? '#fca5a5' : '#86efac'}`, color: t.activo ? '#dc2626' : '#15803d', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                            {t.activo ? 'Desactivar' : 'Activar'}
                          </button>}
                        </div>
                      </td>
                    </tr>
                    {editandoTransp === t.id && (
                      <tr key={t.id + '-edit'}>
                        <td colSpan={7} style={{ padding: '0', background: '#f0f9ff', borderBottom: '0.5px solid #bae6fd' }}>
                          <div style={{ padding: '16px' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                              <div><label style={lbl}>Placa *</label><input style={inp} value={formTransp.placa} onChange={e => setFormTransp(f => ({ ...f, placa: e.target.value }))} /></div>
                              <div><label style={lbl}>Nombre chofer *</label><input style={inp} value={formTransp.chofer_nombre} onChange={e => setFormTransp(f => ({ ...f, chofer_nombre: e.target.value }))} /></div>
                              <div><label style={lbl}>Cedula</label><input style={inp} value={formTransp.chofer_cedula} onChange={e => setFormTransp(f => ({ ...f, chofer_cedula: e.target.value }))} /></div>
                              <div><label style={lbl}>Celular</label><input style={inp} value={formTransp.chofer_celular} onChange={e => setFormTransp(f => ({ ...f, chofer_celular: e.target.value }))} /></div>
                              <div>
                                <label style={lbl}>Tipo</label>
                                <select style={inp} value={formTransp.tipo} onChange={e => setFormTransp(f => ({ ...f, tipo: e.target.value }))}>
                                  <option value="interno">Interno — CostaMarket (se liquida)</option>
                                  <option value="externo">Externo — del cliente (no se liquida)</option>
                                </select>
                              </div>
                              <div>
                                <label style={lbl}>Estado</label>
                                <select style={inp} value={formTransp.activo ? 'activo' : 'inactivo'} onChange={e => setFormTransp(f => ({ ...f, activo: e.target.value === 'activo' }))}>
                                  <option value="activo">Activo</option>
                                  <option value="inactivo">Inactivo</option>
                                </select>
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button onClick={guardarTransportista} disabled={saving}
                                style={{ background: saving ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                                {saving ? 'Guardando...' : 'Guardar'}
                              </button>
                              {!soloLectura && <button onClick={() => setEditandoTransp(null)}
                                style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '8px 14px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                                Cancelar
                              </button>}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* GABARRAS */}
      {tab === 'gabarras' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
            {!soloLectura && <button onClick={() => { setFormGabarra({ nombre: '', entidad: 'CostaMarket', activa: true }); setEditandoGabarra(null); setMostrandoFormGabarra(true) }}
              style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>
              + Nueva gabarra
            </button>}
          </div>

          {mostrandoFormGabarra && !editandoGabarra && (
            <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '12px', padding: '16px', marginBottom: '16px' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', color: '#022847', marginBottom: '14px', textTransform: 'uppercase' }}>Nueva gabarra</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div><label style={lbl}>Nombre *</label><input style={inp} value={formGabarra.nombre} onChange={e => setFormGabarra(f => ({ ...f, nombre: e.target.value }))} placeholder="ej. BOTE COSTA BRAVA" /></div>
                <div>
                  <label style={lbl}>Entidad</label>
                  <select style={inp} value={formGabarra.entidad} onChange={e => setFormGabarra(f => ({ ...f, entidad: e.target.value }))}>
                    <option value="CostaMarket">CostaMarket</option>
                    <option value="Pacific">Pacific</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={guardarGabarra} disabled={saving}
                  style={{ background: saving ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '9px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
                <button onClick={() => setMostrandoFormGabarra(false)}
                  style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '9px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                  Cancelar
                </button>
              </div>
            </div>
          )}

          <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: '#f9fafb' }}>
                  {['Nombre', 'Entidad', 'Estado', ''].map((h, i) => (
                    <th key={i} style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={4} style={{ padding: '30px', textAlign: 'center', color: '#9ca3af' }}>Cargando...</td></tr>
                ) : gabarras.map(g => (
                  <>
                    <tr key={g.id} style={{ borderBottom: editandoGabarra === g.id ? 'none' : '0.5px solid #f3f4f6', opacity: g.activa ? 1 : 0.5, background: editandoGabarra === g.id ? '#f0f9ff' : 'transparent' }}>
                      <td style={{ padding: '10px 14px', fontWeight: '500' }}>{g.nombre}</td>
                      <td style={{ padding: '10px 14px' }}>
                        <span style={{ background: g.entidad === 'Pacific' ? '#EAF3DE' : '#E6F1FB', color: g.entidad === 'Pacific' ? '#27500A' : '#0C447C', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', fontWeight: '500' }}>
                          {g.entidad || 'CostaMarket'}
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <span style={{ background: g.activa ? '#EAF3DE' : '#f3f4f6', color: g.activa ? '#27500A' : '#9ca3af', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>
                          {g.activa ? 'Activa' : 'Inactiva'}
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        {!soloLectura && <div style={{ display: 'flex', gap: '6px' }}>
                          <button onClick={() => editandoGabarra === g.id ? setEditandoGabarra(null) : abrirEditarGabarra(g)}
                            style={{ background: editandoGabarra === g.id ? '#022847' : 'none', color: editandoGabarra === g.id ? '#fff' : '#374151', border: '1px solid #d1d5db', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                            {editandoGabarra === g.id ? 'Cerrar' : 'Editar'}
                          </button>
                          <button onClick={() => toggleActivaGabarra(g)}
                            style={{ background: 'none', border: `1px solid ${g.activa ? '#fca5a5' : '#86efac'}`, color: g.activa ? '#dc2626' : '#15803d', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                            {g.activa ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>}
                      </td>
                    </tr>
                    {editandoGabarra === g.id && (
                      <tr key={g.id + '-edit'}>
                        <td colSpan={4} style={{ padding: '0', background: '#f0f9ff', borderBottom: '0.5px solid #bae6fd' }}>
                          <div style={{ padding: '16px' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                              <div><label style={lbl}>Nombre *</label><input style={inp} value={formGabarra.nombre} onChange={e => setFormGabarra(f => ({ ...f, nombre: e.target.value }))} /></div>
                              <div>
                                <label style={lbl}>Entidad</label>
                                <select style={inp} value={formGabarra.entidad} onChange={e => setFormGabarra(f => ({ ...f, entidad: e.target.value }))}>
                                  <option value="CostaMarket">CostaMarket</option>
                                  <option value="Pacific">Pacific</option>
                                </select>
                              </div>
                              <div>
                                <label style={lbl}>Estado</label>
                                <select style={inp} value={formGabarra.activa ? 'activa' : 'inactiva'} onChange={e => setFormGabarra(f => ({ ...f, activa: e.target.value === 'activa' }))}>
                                  <option value="activa">Activa</option>
                                  <option value="inactiva">Inactiva</option>
                                </select>
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button onClick={guardarGabarra} disabled={saving}
                                style={{ background: saving ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                                {saving ? 'Guardando...' : 'Guardar'}
                              </button>
                              <button onClick={() => setEditandoGabarra(null)}
                                style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '8px 14px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                                Cancelar
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CLIENTES */}
      {tab === 'clientes' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
            {!soloLectura && <button onClick={() => { setFormCliente({ nombre: '', grupo: 'Grupo Arias', activo: true }); setEditandoCliente(null); setMostrandoFormCliente(true) }}
              style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>
              + Nuevo cliente
            </button>}
          </div>

          {mostrandoFormCliente && !editandoCliente && (
            <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '12px', padding: '16px', marginBottom: '16px' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', color: '#022847', marginBottom: '14px', textTransform: 'uppercase' }}>Nuevo cliente</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div><label style={lbl}>Nombre *</label><input style={inp} value={formCliente.nombre} onChange={e => setFormCliente(f => ({ ...f, nombre: e.target.value }))} placeholder="ej. EXPALSA" /></div>
                <div>
                  <label style={lbl}>Grupo</label>
                  <select style={inp} value={formCliente.grupo} onChange={e => setFormCliente(f => ({ ...f, grupo: e.target.value }))}>
                    <option value="Grupo Arias">Grupo Arias</option>
                    <option value="Externo">Externo</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={guardarCliente} disabled={saving}
                  style={{ background: saving ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '9px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
                <button onClick={() => setMostrandoFormCliente(false)}
                  style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '9px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {['Grupo Arias', 'Externo'].map(grupo => (
            <div key={grupo} style={{ marginBottom: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                <span style={{ background: grupoColor(grupo).bg, color: grupoColor(grupo).color, fontSize: '11px', padding: '3px 10px', borderRadius: '20px', fontWeight: '600' }}>{grupo}</span>
                <span style={{ fontSize: '11px', color: '#9ca3af' }}>{clientesPorGrupo[grupo]?.length || 0} clientes</span>
              </div>
              <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#f9fafb' }}>
                      {['Nombre','Estado', ''].map((h, i) => (
                        <th key={i} style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan={4} style={{ padding: '30px', textAlign: 'center', color: '#9ca3af' }}>Cargando...</td></tr>
                    ) : clientesPorGrupo[grupo]?.length === 0 ? (
                      <tr><td colSpan={4} style={{ padding: '20px', textAlign: 'center', color: '#9ca3af', fontSize: '12px' }}>Sin clientes en este grupo</td></tr>
                    ) : clientesPorGrupo[grupo]?.map(c => (
                      <>
                        <tr key={c.id} style={{ borderBottom: editandoCliente === c.id ? 'none' : '0.5px solid #f3f4f6', opacity: c.activo ? 1 : 0.5, background: editandoCliente === c.id ? '#f0f9ff' : 'transparent' }}>
                          <td style={{ padding: '10px 14px', fontWeight: '500' }}>{c.nombre}</td>
                          <td style={{ padding: '10px 14px' }}>
                            <span style={{ background: c.activo ? '#EAF3DE' : '#f3f4f6', color: c.activo ? '#27500A' : '#9ca3af', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>
                              {c.activo ? 'Activo' : 'Inactivo'}
                            </span>
                          </td>
                          <td style={{ padding: '10px 14px' }}>
                            {!soloLectura && <div style={{ display: 'flex', gap: '6px' }}>
                              <button onClick={() => editandoCliente === c.id ? setEditandoCliente(null) : abrirEditarCliente(c)}
                                style={{ background: editandoCliente === c.id ? '#022847' : 'none', color: editandoCliente === c.id ? '#fff' : '#374151', border: '1px solid #d1d5db', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                                {editandoCliente === c.id ? 'Cerrar' : 'Editar'}
                              </button>
                              <button onClick={() => eliminarCliente(c.id)}
                                style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                                  Eliminar
                              </button>
                            </div>}
                          </td>
                        </tr>
                        {editandoCliente === c.id && (
                          <tr key={c.id + '-edit'}>
                            <td colSpan={3} style={{ padding: '0', background: '#f0f9ff', borderBottom: '0.5px solid #bae6fd' }}>
                              <div style={{ padding: '16px' }}>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                                  <div><label style={lbl}>Nombre *</label><input style={inp} value={formCliente.nombre} onChange={e => setFormCliente(f => ({ ...f, nombre: e.target.value }))} /></div>
                                  <div>
                                    <label style={lbl}>Grupo</label>
                                    <select style={inp} value={formCliente.grupo} onChange={e => setFormCliente(f => ({ ...f, grupo: e.target.value }))}>
                                      <option value="Grupo Arias">Grupo Arias</option>
                                      <option value="Externo">Externo</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label style={lbl}>Estado</label>
                                    <select style={inp} value={formCliente.activo ? 'activo' : 'inactivo'} onChange={e => setFormCliente(f => ({ ...f, activo: e.target.value === 'activo' }))}>
                                      <option value="activo">Activo</option>
                                      <option value="inactivo">Inactivo</option>
                                    </select>
                                  </div>
                                </div>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                  <button onClick={guardarCliente} disabled={saving}
                                    style={{ background: saving ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                                    {saving ? 'Guardando...' : 'Guardar'}
                                  </button>
                                  <button onClick={() => setEditandoCliente(null)}
                                    style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '8px 14px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                                    Cancelar
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
