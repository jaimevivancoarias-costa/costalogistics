import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useNavigate } from 'react-router-dom'

export default function Catalogos() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('transportistas')
  const [transportistas, setTransportistas] = useState([])
  const [gabarras, setGabarras] = useState([])
  const [loading, setLoading] = useState(true)

  // Forms
  const [formTransp, setFormTransp] = useState({ placa: '', chofer_nombre: '', chofer_cedula: '', chofer_celular: '', tipo: 'externo', activo: true })
  const [formGabarra, setFormGabarra] = useState({ nombre: '', entidad: 'CostaMarket', activa: true })
  const [editandoTransp, setEditandoTransp] = useState(null)
  const [editandoGabarra, setEditandoGabarra] = useState(null)
  const [mostrandoFormTransp, setMostrandoFormTransp] = useState(false)
  const [mostrandoFormGabarra, setMostrandoFormGabarra] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => { cargar() }, [])

  async function cargar() {
    setLoading(true)
    const [t, g] = await Promise.all([
      supabaseCL.from('transportistas').select('*').order('chofer_nombre'),
      supabaseCL.from('gabarras').select('*').order('nombre'),
    ])
    setTransportistas(t.data || [])
    setGabarras(g.data || [])
    setLoading(false)
  }

  async function guardarTransportista() {
    if (!formTransp.placa || !formTransp.chofer_nombre) { alert('Placa y nombre son obligatorios'); return }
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
    setFormTransp({ placa: '', chofer_nombre: '', chofer_cedula: '', chofer_celular: '', tipo: 'externo', activo: true })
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
        activa: formGabarra.activa,
      }).eq('id', editandoGabarra)
    } else {
      await supabaseCL.from('gabarras').insert({
        nombre: formGabarra.nombre.toUpperCase(),
        activa: true,
      })
    }
    setFormGabarra({ nombre: '', entidad: 'CostaMarket', activa: true })
    setEditandoGabarra(null)
    setMostrandoFormGabarra(false)
    setSaving(false)
    cargar()
  }

  function abrirEditarTransp(t) {
    setFormTransp({ placa: t.placa, chofer_nombre: t.chofer_nombre, chofer_cedula: t.chofer_cedula || '', chofer_celular: t.chofer_celular || '', tipo: t.tipo || 'externo', activo: t.activo })
    setEditandoTransp(t.id)
    setMostrandoFormTransp(true)
  }

  function abrirEditarGabarra(g) {
    setFormGabarra({ nombre: g.nombre, entidad: g.entidad || 'CostaMarket', activa: g.activa })
    setEditandoGabarra(g.id)
    setMostrandoFormGabarra(true)
  }

  async function toggleActivoTransp(t) {
    await supabaseCL.from('transportistas').update({ activo: !t.activo }).eq('id', t.id)
    cargar()
  }

  async function toggleActivaGabarra(g) {
    await supabaseCL.from('gabarras').update({ activa: !g.activa }).eq('id', g.id)
    cargar()
  }

  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '13px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }

  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      {/* Topbar */}
      <div style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" style={{ height: '32px', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>Catalogos</div>
            <div style={{ color: '#85B7EB', fontSize: '11px' }}>Transportistas y gabarras</div>
          </div>
        </div>
        <button onClick={() => navigate('/')}
          style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
          ← Volver
        </button>
      </div>

      <div style={{ padding: '20px', maxWidth: '900px', margin: '0 auto' }}>
        {/* Tabs */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
          {[
            { key: 'transportistas', label: `Transportistas (${transportistas.length})` },
            { key: 'gabarras', label: `Gabarras / botes (${gabarras.length})` },
          ].map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: '500', background: tab === t.key ? '#022847' : '#fff', color: tab === t.key ? '#fff' : '#374151', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
              {t.label}
            </button>
          ))}
        </div>

        {/* TRANSPORTISTAS */}
        {tab === 'transportistas' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
              <button onClick={() => { setFormTransp({ placa: '', chofer_nombre: '', chofer_cedula: '', chofer_celular: '', tipo: 'externo', activo: true }); setEditandoTransp(null); setMostrandoFormTransp(true) }}
                style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                + Nuevo transportista
              </button>
            </div>

            {mostrandoFormTransp && (
              <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '12px', padding: '16px', marginBottom: '16px' }}>
                <div style={{ fontSize: '12px', fontWeight: '600', color: '#022847', marginBottom: '14px', textTransform: 'uppercase' }}>
                  {editandoTransp ? 'Editar transportista' : 'Nuevo transportista'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                  <div><label style={lbl}>Placa *</label><input style={inp} value={formTransp.placa} onChange={e => setFormTransp(f => ({ ...f, placa: e.target.value }))} placeholder="ej. GBP-7533" /></div>
                  <div><label style={lbl}>Nombre chofer *</label><input style={inp} value={formTransp.chofer_nombre} onChange={e => setFormTransp(f => ({ ...f, chofer_nombre: e.target.value }))} placeholder="ej. JUAN PEREZ" /></div>
                  <div><label style={lbl}>Cedula</label><input style={inp} value={formTransp.chofer_cedula} onChange={e => setFormTransp(f => ({ ...f, chofer_cedula: e.target.value }))} placeholder="0912345678" /></div>
                  <div><label style={lbl}>Celular</label><input style={inp} value={formTransp.chofer_celular} onChange={e => setFormTransp(f => ({ ...f, chofer_celular: e.target.value }))} placeholder="0991234567" /></div>
                  <div>
                    <label style={lbl}>Tipo</label>
                    <select style={inp} value={formTransp.tipo} onChange={e => setFormTransp(f => ({ ...f, tipo: e.target.value }))}>
                      <option value="externo">Externo (se liquida)</option>
                      <option value="interno">Interno (CostaMarket)</option>
                    </select>
                  </div>
                  {editandoTransp && (
                    <div>
                      <label style={lbl}>Estado</label>
                      <select style={inp} value={formTransp.activo ? 'activo' : 'inactivo'} onChange={e => setFormTransp(f => ({ ...f, activo: e.target.value === 'activo' }))}>
                        <option value="activo">Activo</option>
                        <option value="inactivo">Inactivo</option>
                      </select>
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={guardarTransportista} disabled={saving}
                    style={{ background: saving ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '9px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                    {saving ? 'Guardando...' : 'Guardar'}
                  </button>
                  <button onClick={() => { setMostrandoFormTransp(false); setEditandoTransp(null) }}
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
                    {['Placa', 'Nombre', 'Cedula', 'Celular', 'Tipo', 'Estado', ''].map((h, i) => (
                      <th key={i} style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={7} style={{ padding: '30px', textAlign: 'center', color: '#9ca3af' }}>Cargando...</td></tr>
                  ) : transportistas.map(t => (
                    <tr key={t.id} style={{ borderBottom: '0.5px solid #f3f4f6', opacity: t.activo ? 1 : 0.5 }}>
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
                          <button onClick={() => abrirEditarTransp(t)}
                            style={{ background: 'none', border: '1px solid #d1d5db', color: '#374151', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                            Editar
                          </button>
                          <button onClick={() => toggleActivoTransp(t)}
                            style={{ background: 'none', border: `1px solid ${t.activo ? '#fca5a5' : '#86efac'}`, color: t.activo ? '#dc2626' : '#15803d', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                            {t.activo ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* GABARRAS */}
        {tab === 'gabarras' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
              <button onClick={() => { setFormGabarra({ nombre: '', entidad: 'CostaMarket', activa: true }); setEditandoGabarra(null); setMostrandoFormGabarra(true) }}
                style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                + Nueva gabarra
              </button>
            </div>

            {mostrandoFormGabarra && (
              <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '12px', padding: '16px', marginBottom: '16px' }}>
                <div style={{ fontSize: '12px', fontWeight: '600', color: '#022847', marginBottom: '14px', textTransform: 'uppercase' }}>
                  {editandoGabarra ? 'Editar gabarra' : 'Nueva gabarra'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                  <div><label style={lbl}>Nombre *</label><input style={inp} value={formGabarra.nombre} onChange={e => setFormGabarra(f => ({ ...f, nombre: e.target.value }))} placeholder="ej. BOTE COSTA BRAVA" /></div>
                  <div>
                    <label style={lbl}>Entidad</label>
                    <select style={inp} value={formGabarra.entidad} onChange={e => setFormGabarra(f => ({ ...f, entidad: e.target.value }))}>
                      <option value="CostaMarket">CostaMarket</option>
                      <option value="Pacific">Pacific</option>
                    </select>
                  </div>
                  {editandoGabarra && (
                    <div>
                      <label style={lbl}>Estado</label>
                      <select style={inp} value={formGabarra.activa ? 'activa' : 'inactiva'} onChange={e => setFormGabarra(f => ({ ...f, activa: e.target.value === 'activa' }))}>
                        <option value="activa">Activa</option>
                        <option value="inactiva">Inactiva</option>
                      </select>
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={guardarGabarra} disabled={saving}
                    style={{ background: saving ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '9px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                    {saving ? 'Guardando...' : 'Guardar'}
                  </button>
                  <button onClick={() => { setMostrandoFormGabarra(false); setEditandoGabarra(null) }}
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
                    <tr key={g.id} style={{ borderBottom: '0.5px solid #f3f4f6', opacity: g.activa ? 1 : 0.5 }}>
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
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button onClick={() => abrirEditarGabarra(g)}
                            style={{ background: 'none', border: '1px solid #d1d5db', color: '#374151', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                            Editar
                          </button>
                          <button onClick={() => toggleActivaGabarra(g)}
                            style={{ background: 'none', border: `1px solid ${g.activa ? '#fca5a5' : '#86efac'}`, color: g.activa ? '#dc2626' : '#15803d', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                            {g.activa ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
