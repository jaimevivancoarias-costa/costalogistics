import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useNavigate, useSearchParams } from 'react-router-dom'

export default function NuevoDespacho() {
  const { perfil } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const aguajeId = searchParams.get('aguaje')

  const [clientes, setClientes] = useState([])
  const [fincas, setFincas] = useState([])
  const [piscinas, setPiscinas] = useState([])
  const [gabarras, setGabarras] = useState([])
  const [transportistas, setTransportistas] = useState([])
  const [loading, setLoading] = useState(false)
  const [multiplicador, setMultiplicador] = useState(22)

  const [form, setForm] = useState({
    cliente_id: '',
    finca_id: '',
    piscina_id: '',
    gabarra_id: '',
    transportista_id: '',
    fecha: new Date().toISOString().split('T')[0],
    gramaje: '',
    lbs_programadas: '',
    bins_programados: '',
    sacos_hielo: '',
    sello_tipo: 'cable',
    sello_cantidad: '',
    faja_cantidad: 0,
    kavetas_caladas: 0,
    kavetas_conicas: 0,
    meta_entregado: 0,
    sal_entregada: 0,
    observacion: '',
  })

  const bins = form.bins_programados !== ''
    ? parseInt(form.bins_programados)
    : (form.lbs_programadas ? Math.ceil(parseFloat(form.lbs_programadas) / 1000) : 0)

  useEffect(() => { cargarCatalogos() }, [])

  useEffect(() => {
    const mes = new Date().getMonth() + 1
    setMultiplicador(mes >= 2 && mes <= 5 ? 24 : 22)
  }, [])

  useEffect(() => {
    if (form.finca_id) cargarPiscinas(form.finca_id)
    else setPiscinas([])
  }, [form.finca_id])

  useEffect(() => {
    if (form.lbs_programadas) {
      const b = Math.ceil(parseFloat(form.lbs_programadas) / 1000)
      setForm(f => ({
        ...f,
        sacos_hielo: f.bins_programados === '' ? b * multiplicador : f.sacos_hielo,
        sello_cantidad: f.bins_programados === '' ? b * 4 : f.sello_cantidad,
      }))
    }
  }, [form.lbs_programadas, multiplicador])

  async function cargarCatalogos() {
    const [c, f, g, t] = await Promise.all([
      supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
      supabaseCL.from('fincas').select('id, nombre').eq('activa', true).order('nombre'),
      supabaseCL.from('gabarras').select('id, nombre').eq('activa', true).order('nombre'),
      supabaseCL.from('transportistas').select('id, placa, chofer_nombre').eq('activo', true).order('placa'),
    ])
    setClientes(c.data || [])
    setFincas(f.data || [])
    setGabarras(g.data || [])
    setTransportistas(t.data || [])
  }

  async function cargarPiscinas(fincaId) {
    const { data } = await supabaseCL
      .from('piscinas').select('id, numero')
      .eq('finca_id', fincaId).eq('activa', true)
    const sorted = (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero))
    setPiscinas(sorted)
  }

  function set(field, value) {
    setForm(f => ({ ...f, [field]: value }))
  }

  async function guardar() {
    if (!form.cliente_id || !form.lbs_programadas || !form.fecha) {
      alert('Cliente, fecha y lbs programadas son obligatorios')
      return
    }
    setLoading(true)
    const { error } = await supabaseCL.from('despachos').insert({
      aguaje_id: aguajeId,
      cliente_id: form.cliente_id,
      finca_id: form.finca_id || null,
      piscina_id: form.piscina_id || null,
      gabarra_id: form.gabarra_id || null,
      transportista_id: form.transportista_id || null,
      fecha: form.fecha,
      gramaje: form.gramaje || null,
      lbs_programadas: parseFloat(form.lbs_programadas),
      bins_programados: bins,
      sacos_hielo: parseInt(form.sacos_hielo) || 0,
      sello_tipo: form.sello_tipo || null,
      sello_cantidad: parseInt(form.sello_cantidad) || 0,
      faja_cantidad: parseInt(form.faja_cantidad) || 0,
      kavetas_caladas: parseInt(form.kavetas_caladas) || 0,
      kavetas_conicas: parseInt(form.kavetas_conicas) || 0,
      meta_entregado: parseFloat(form.meta_entregado) || 0,
      sal_entregada: parseFloat(form.sal_entregada) || 0,
      observacion: form.observacion || null,
      ingresado_por: perfil?.id,
      estado: 'programado',
    })
    setLoading(false)
    if (error) { alert('Error al guardar: ' + error.message); return }
    navigate('/')
  }

  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '13px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }
  const lblG = { ...lbl, color: '#3B6D11' }

  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      <div style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" style={{ height: '32px', width: 'auto', objectFit: 'contain', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>Nuevo despacho</div>
            <div style={{ color: '#85B7EB', fontSize: '12px' }}>{perfil?.nombre}</div>
          </div>
        </div>
        <button onClick={() => navigate('/')} style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
          Cancelar
        </button>
      </div>

      <div style={{ padding: '20px', maxWidth: '800px', margin: '0 auto' }}>
        <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>

          <div style={{ background: '#064979', padding: '12px 16px' }}>
            <div style={{ color: '#fff', fontSize: '13px', fontWeight: '500' }}>Seccion A — Salida del camion</div>
            <div style={{ color: '#85B7EB', fontSize: '11px' }}>
              Obligatorios: cliente, fecha, lbs programadas · Temporada {multiplicador === 24 ? 'caliente' : 'fria'} — hielo x{multiplicador}
            </div>
          </div>

          <div style={{ padding: '16px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
            <div>
              <label style={lbl}>Cliente *</label>
              <select style={inp} value={form.cliente_id} onChange={e => set('cliente_id', e.target.value)}>
                <option value="">Seleccionar...</option>
                {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Fecha *</label>
              <input type="date" style={inp} value={form.fecha} onChange={e => set('fecha', e.target.value)} />
            </div>
            <div>
              <label style={lbl}>Gramaje (talla 15-50)</label>
              <input type="number" style={inp} min="15" max="50" value={form.gramaje} onChange={e => set('gramaje', e.target.value)} placeholder="ej. 30" />
            </div>

            <div>
              <label style={lbl}>Finca origen</label>
              <select style={inp} value={form.finca_id} onChange={e => { set('finca_id', e.target.value); set('piscina_id', '') }}>
                <option value="">Seleccionar...</option>
                {fincas.map(f => <option key={f.id} value={f.id}>{f.nombre}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Piscina</label>
              <select style={inp} value={form.piscina_id} onChange={e => set('piscina_id', e.target.value)} disabled={!form.finca_id}>
                <option value="">{form.finca_id ? 'Seleccionar...' : 'Seleccionar finca primero'}</option>
                {piscinas.map(p => <option key={p.id} value={p.id}>Piscina {p.numero}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Gabarra / bote</label>
              <select style={inp} value={form.gabarra_id} onChange={e => set('gabarra_id', e.target.value)}>
                <option value="">Seleccionar...</option>
                {gabarras.map(g => <option key={g.id} value={g.id}>{g.nombre}</option>)}
              </select>
            </div>

            <div>
              <label style={lbl}>Lbs programadas *</label>
              <input type="number" style={inp} value={form.lbs_programadas} onChange={e => set('lbs_programadas', e.target.value)} placeholder="ej. 10000" />
            </div>
            <div>
              <label style={lbl}>Bins (auto, corregible)</label>
              <input type="number" style={inp} value={bins || ''} onChange={e => set('bins_programados', e.target.value)} placeholder="calculado" />
            </div>
            <div>
              <label style={lbl}>Transportista</label>
              <select style={inp} value={form.transportista_id} onChange={e => set('transportista_id', e.target.value)}>
                <option value="">Completar despues</option>
                {transportistas.map(t => <option key={t.id} value={t.id}>{t.placa}{t.chofer_nombre ? ` — ${t.chofer_nombre}` : ''}</option>)}
              </select>
            </div>
          </div>

          <div style={{ margin: '0 16px 16px', background: '#EAF3DE', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', fontWeight: '500', color: '#27500A', marginBottom: '10px' }}>
              Materiales — calculados automaticamente, ajusta si es necesario
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '10px' }}>
              <div>
                <label style={lblG}>Sacos de hielo (x{multiplicador})</label>
                <input type="number" style={inp} value={form.sacos_hielo} onChange={e => set('sacos_hielo', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Tipo de sello</label>
                <select style={inp} value={form.sello_tipo} onChange={e => set('sello_tipo', e.target.value)}>
                  <option value="cable">Cable</option>
                  <option value="plastico">Plastico</option>
                  <option value="botella">Botella</option>
                </select>
              </div>
              <div>
                <label style={lblG}>Cantidad sellos (x4 bins)</label>
                <input type="number" style={inp} value={form.sello_cantidad} onChange={e => set('sello_cantidad', e.target.value)} placeholder="0" />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', marginBottom: '10px' }}>
              <div>
                <label style={lblG}>Fajas (opcional)</label>
                <input type="number" style={inp} value={form.faja_cantidad} onChange={e => set('faja_cantidad', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Kavetas caladas</label>
                <input type="number" style={inp} value={form.kavetas_caladas} onChange={e => set('kavetas_caladas', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Kavetas conicas</label>
                <input type="number" style={inp} value={form.kavetas_conicas} onChange={e => set('kavetas_conicas', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Meta entregado (kg)</label>
                <input type="number" style={inp} value={form.meta_entregado} onChange={e => set('meta_entregado', e.target.value)} placeholder="0" />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
              <div>
                <label style={lblG}>Sal entregada (kg)</label>
                <input type="number" style={inp} value={form.sal_entregada} onChange={e => set('sal_entregada', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lbl}>Observacion</label>
                <input type="text" style={inp} value={form.observacion} onChange={e => set('observacion', e.target.value)} placeholder="Notas adicionales..." />
              </div>
            </div>
          </div>

          <div style={{ background: '#f0fdf4', borderTop: '1px solid #bbf7d0', padding: '10px 16px' }}>
            <span style={{ fontSize: '12px', color: '#15803d' }}>Seccion B (llegada a planta) se completa despues desde la lista</span>
          </div>

          <div style={{ padding: '12px 16px', background: '#f9fafb', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button onClick={() => navigate('/')} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
              Cancelar
            </button>
            <button onClick={guardar} disabled={loading} style={{ background: loading ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: '8px', fontSize: '13px', fontWeight: '500', cursor: loading ? 'not-allowed' : 'pointer' }}>
              {loading ? 'Guardando...' : 'Guardar despacho'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
