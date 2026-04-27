import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useNavigate, useSearchParams } from 'react-router-dom'

export default function NuevoDespacho() {
  const { perfil } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const aguajeId = searchParams.get('aguaje')

  const [programas, setProgramas] = useState([])
  const [gabarras, setGabarras] = useState([])
  const [transportistas, setTransportistas] = useState([])
  const [clientes, setClientes] = useState([])
  const [fincas, setFincas] = useState([])
  const [piscinas, setPiscinas] = useState([])
  const [loading, setLoading] = useState(false)
  const [multiplicador, setMultiplicador] = useState(22)
  const [noProgramado, setNoProgramado] = useState(false)

  // Transportistas maritimos seleccionados
  const [transportistasSeleccionados, setTransportistasSeleccionados] = useState([])
  const [agregandoBote, setAgregandoBote] = useState(false)
  const [boteForm, setBoteForm] = useState({ gabarra_id: '', lbs_programadas: '', observacion: '' })

  const [form, setForm] = useState({
    programa_id: '',
    cliente_id: '',
    finca_id: '',
    piscina_id: '',
    gabarra_id: '',
    fecha: new Date().toISOString().split('T')[0],
    gramaje: '',
    lbs_programadas: '',
    bins_programados: '',
    sacos_hielo: '',
    sellos_cable: '',
    sellos_plastico: '',
    sello_botella_cantidad: 0,
    faja_cantidad: 0,
    kavetas_caladas: 0,
    kavetas_conicas: 0,
    meta_entregado: 0,
    sal_entregada: 0,
    observacion: '',
    motivo_no_programado: '',
  })

  const bins = form.bins_programados !== ''
    ? parseInt(form.bins_programados)
    : (form.lbs_programadas ? Math.ceil(parseFloat(form.lbs_programadas) / 1000) : 0)

  useEffect(() => {
    const mes = new Date().getMonth() + 1
    setMultiplicador(mes >= 2 && mes <= 5 ? 24 : 22)
    cargarCatalogos()
  }, [])

  useEffect(() => {
    if (form.bins_programados !== '' || form.lbs_programadas) {
      const b = form.bins_programados !== '' ? parseInt(form.bins_programados) : Math.ceil(parseFloat(form.lbs_programadas) / 1000)
      setForm(f => ({
        ...f,
        sacos_hielo: b * multiplicador,
        sellos_cable: b * 4,
        sellos_plastico: 0,
      }))
    }
  }, [form.bins_programados, form.lbs_programadas, multiplicador])

  useEffect(() => {
    if (form.finca_id) cargarPiscinas(form.finca_id)
    else setPiscinas([])
  }, [form.finca_id])

  async function cargarCatalogos() {
    const [prog, g, t, c, fi] = await Promise.all([
      supabaseCL.from('programa_pesca')
        .select('id, fecha, lbs_programadas, gramaje, finca_id, piscina_id')
        .eq('aguaje_id', aguajeId)
        .order('fecha'),
      supabaseCL.from('gabarras').select('id, nombre').eq('activa', true).order('nombre'),
      supabaseCL.from('transportistas').select('id, placa, chofer_nombre, chofer_cedula, chofer_celular').eq('activo', true).order('chofer_nombre'),
      supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
      supabaseCL.from('fincas').select('id, nombre').eq('activa', true).order('nombre'),
    ])
    const fincasData = fi.data || []
    const programasConFinca = (prog.data || []).map(p => ({
      ...p,
      finca_nombre: fincasData.find(f => f.id === p.finca_id)?.nombre || 'Sin finca'
    }))
    setProgramas(programasConFinca)
    setGabarras(g.data || [])
    setTransportistas(t.data || [])
    setClientes(c.data || [])
    setFincas(fincasData)
  }

  async function cargarPiscinas(fincaId) {
    const { data } = await supabaseCL
      .from('piscinas').select('id, numero')
      .eq('finca_id', fincaId).eq('activa', true)
    setPiscinas((data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)))
  }

  function seleccionarPrograma(programaId) {
    const p = programas.find(x => x.id === programaId)
    if (!p) return
    const b = Math.ceil(p.lbs_programadas / 1000)
    setForm(f => ({
      ...f,
      programa_id: programaId,
      finca_id: p.finca_id || '',
      piscina_id: p.piscina_id || '',
      fecha: p.fecha,
      gramaje: p.gramaje || '',
      lbs_programadas: p.lbs_programadas,
      bins_programados: '',
      sacos_hielo: b * multiplicador,
      sello_cantidad: b * 4,
    }))
    if (p.finca_id) cargarPiscinas(p.finca_id)
  }

  function set(field, value) {
    setForm(f => ({ ...f, [field]: value }))
  }

  function agregarBote() {
    if (!boteForm.gabarra_id) { alert('Selecciona una gabarra'); return }
    const g = gabarras.find(x => x.id === boteForm.gabarra_id)
    if (!g) return
    setTransportistasSeleccionados(prev => [...prev, {
      gabarra_id: boteForm.gabarra_id,
      nombre: g.nombre,
      lbs_programadas: parseFloat(boteForm.lbs_programadas) || 0,
      observacion: boteForm.observacion || '',
    }])
    setBoteForm({ gabarra_id: '', lbs_programadas: '', observacion: '' })
    setAgregandoBote(false)
  }
  
  function quitarTransportista(i) {
    setTransportistasSeleccionados(prev => prev.filter((_, idx) => idx !== i))
  }

  async function guardar() {
    if (!noProgramado && !form.programa_id) {
      alert('Selecciona un item del programa de pesca o marca como no programado')
      return
    }
    if (!form.lbs_programadas || !form.fecha) {
      alert('Fecha y lbs programadas son obligatorios')
      return
    }
    if (!form.cliente_id) {
      alert('Selecciona el cliente')
      return
    }
    if (noProgramado && !form.motivo_no_programado) {
      alert('Ingresa el motivo del despacho no programado')
      return
    }
    setLoading(true)

    const { data: despacho, error } = await supabaseCL.from('despachos').insert({
      aguaje_id: aguajeId,
      programa_id: noProgramado ? null : form.programa_id,
      cliente_id: form.cliente_id,
      finca_id: form.finca_id || null,
      piscina_id: form.piscina_id || null,
      gabarra_id: form.gabarra_id || null,
      fecha: form.fecha,
      gramaje: form.gramaje || null,
      lbs_programadas: parseFloat(form.lbs_programadas),
      bins_programados: bins,
      sacos_hielo: parseInt(form.sacos_hielo) || 0,
      sellos_cable: parseInt(form.sellos_cable) || 0,
      sellos_plastico: parseInt(form.sellos_plastico) || 0,
      sello_botella_cantidad: parseInt(form.sello_botella_cantidad) || 0,
      faja_cantidad: parseInt(form.faja_cantidad) || 0,
      kavetas_caladas: parseInt(form.kavetas_caladas) || 0,
      kavetas_conicas: parseInt(form.kavetas_conicas) || 0,
      meta_entregado: parseFloat(form.meta_entregado) || 0,
      sal_entregada: parseFloat(form.sal_entregada) || 0,
      observacion: form.observacion || null,
      no_programado: noProgramado,
      motivo_no_programado: noProgramado ? form.motivo_no_programado : null,
      ingresado_por: perfil?.id,
      estado: 'planificado',
    }).select().single()

    if (error) { alert('Error al guardar: ' + error.message); setLoading(false); return }

    // Guardar transportistas maritimos
    if (transportistasSeleccionados.length > 0) {
      await supabaseCL.from('despacho_transportistas').insert(
        transportistasSeleccionados.map(t => ({
          despacho_id: despacho.id,
          transportista_id: t.id,
          tipo: 'maritimo'
        }))
      )
    }

    setLoading(false)
    navigate('/')
  }

  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '13px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }
  const lblG = { ...lbl, color: '#3B6D11' }
  const hoy = new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      <div style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" style={{ height: '32px', width: 'auto', objectFit: 'contain', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>Nuevo despacho</div>
            <div style={{ color: '#85B7EB', fontSize: '12px' }}>Temporada {multiplicador === 24 ? 'caliente' : 'fría'} — {hoy}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={() => window.location.href = 'https://costamarket-hub.vercel.app/hub'}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>← Hub</button>
          <button onClick={() => navigate('/')}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
        </div>
      </div>

      <div style={{ padding: '20px', maxWidth: '860px', margin: '0 auto' }}>
        <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>

          {/* Selector programa */}
          <div style={{ background: '#064979', padding: '12px 16px' }}>
            <div style={{ color: '#fff', fontSize: '13px', fontWeight: '500' }}>Selecciona el despacho programado</div>
            <div style={{ color: '#85B7EB', fontSize: '11px' }}>Elige la finca y fecha del programa de pesca del aguaje</div>
          </div>

          <div style={{ padding: '16px' }}>
            <div style={{ marginBottom: '12px' }}>
              <label style={lbl}>Programa de pesca</label>
              <select style={{ ...inp, opacity: noProgramado ? 0.5 : 1 }}
                value={form.programa_id}
                onChange={e => seleccionarPrograma(e.target.value)}
                disabled={noProgramado}>
                <option value="">Seleccionar...</option>
                {programas.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.fecha} — {p.finca_nombre} — {Number(p.lbs_programadas).toLocaleString()} lbs {p.gramaje ? `(GR ${p.gramaje})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" id="noProg" checked={noProgramado} onChange={e => setNoProgramado(e.target.checked)} />
              <label htmlFor="noProg" style={{ fontSize: '13px', color: '#dc2626', cursor: 'pointer' }}>
                Despacho no programado — requiere justificacion del jefe
              </label>
            </div>
            {noProgramado && (
              <div style={{ marginTop: '12px' }}>
                <label style={{ ...lbl, color: '#dc2626' }}>Motivo *</label>
                <input type="text" style={{ ...inp, borderColor: '#fca5a5' }}
                  value={form.motivo_no_programado}
                  onChange={e => set('motivo_no_programado', e.target.value)}
                  placeholder="Explica por que no esta en el programa..." />
              </div>
            )}
          </div>

          {/* Seccion A — Planificacion */}
          <div style={{ background: '#f0f9ff', borderTop: '0.5px solid #bae6fd', padding: '10px 16px' }}>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#0369a1' }}>Sección A — Planificación</div>
            <div style={{ fontSize: '11px', color: '#0369a1' }}>Datos del despacho antes de la pesca</div>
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
              <label style={lbl}>Finca origen</label>
              <input type="text" style={{ ...inp, background: '#f9fafb' }}
                value={fincas.find(f => f.id === form.finca_id)?.nombre || ''}
                readOnly placeholder="Se llena desde el programa" />
            </div>
            <div>
              <label style={lbl}>Piscina</label>
              <select style={inp} value={form.piscina_id} onChange={e => set('piscina_id', e.target.value)}>
                <option value="">Seleccionar...</option>
                {piscinas.map(p => <option key={p.id} value={p.id}>Piscina {p.numero}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Fecha</label>
              <input type="date" style={inp} value={form.fecha} onChange={e => set('fecha', e.target.value)} />
            </div>
            <div>
              <label style={lbl}>Gramaje (talla)</label>
              <input type="number" style={inp} value={form.gramaje} onChange={e => set('gramaje', e.target.value)} placeholder="ej. 30" />
            </div>
            <div>
              <label style={lbl}>Gabarra / bote</label>
              <select style={inp} value={form.gabarra_id} onChange={e => set('gabarra_id', e.target.value)}>
                <option value="">Seleccionar...</option>
                {gabarras.map(g => <option key={g.id} value={g.id}>{g.nombre}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Lbs programadas</label>
              <input type="number" style={inp} value={form.lbs_programadas} onChange={e => set('lbs_programadas', e.target.value)} placeholder="ej. 10000" />
            </div>
            <div>
              <label style={lbl}>Bins (auto, corregible)</label>
              <input type="number" inputMode="numeric" style={inp} value={bins || ''} onChange={e => set('bins_programados', e.target.value)} placeholder="calculado" />
            </div>
          </div>

          {/* Transportistas maritimos */}
          <div style={{ margin: '0 16px 16px', background: '#f0f4f8', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#022847', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Gabarras / botes marítimos
            </div>
          
            {transportistasSeleccionados.map((t, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', background: '#fff', borderRadius: '6px', padding: '8px 10px', border: '0.5px solid #e5e7eb', marginBottom: '6px' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: '500', color: '#111827' }}>{t.nombre}</div>
                  {t.lbs_programadas > 0 && <div style={{ fontSize: '11px', color: '#374151' }}>{Number(t.lbs_programadas).toLocaleString()} lbs</div>}
                  {t.observacion && <div style={{ fontSize: '11px', color: '#d97706', fontStyle: 'italic' }}>⚠ {t.observacion}</div>}
                </div>
                <button onClick={() => quitarTransportista(i)}
                  style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '3px 8px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
              </div>
            ))}
          
            {agregandoBote ? (
              <div style={{ background: '#fff', borderRadius: '8px', padding: '12px', border: '0.5px solid #e5e7eb', marginTop: '8px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }}>Gabarra / bote *</label>
                    <select style={inp} value={boteForm.gabarra_id} onChange={e => setBoteForm(f => ({ ...f, gabarra_id: e.target.value }))}>
                      <option value="">Seleccionar...</option>
                      {gabarras.map(g => <option key={g.id} value={g.id}>{g.nombre}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }}>Lbs programadas</label>
                    <input type="number" inputMode="numeric" style={inp} value={boteForm.lbs_programadas}
                      onChange={e => setBoteForm(f => ({ ...f, lbs_programadas: e.target.value }))} placeholder="0" />
                  </div>
                </div>
                <div style={{ marginBottom: '10px' }}>
                  <label style={{ display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }}>Observación</label>
                  <input type="text" style={inp} value={boteForm.observacion}
                    onChange={e => setBoteForm(f => ({ ...f, observacion: e.target.value }))}
                    placeholder="ej. Esto pesca en la madrugada del lunes" />
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button onClick={agregarBote}
                    style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>
                    Agregar gabarra
                  </button>
                  <button onClick={() => setAgregandoBote(false)}
                    style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '7px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => setAgregandoBote(true)}
                style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', marginTop: '6px' }}>
                + Agregar gabarra
              </button>
            )}
          </div>

          {/* Materiales */}
          <div style={{ margin: '0 16px 16px', background: '#EAF3DE', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#27500A', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Materiales — calculados automáticamente
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '10px' }}>
              <div>
                <label style={lblG}>Sacos de hielo (×{multiplicador})</label>
                <input type="number" inputMode="numeric" style={inp} value={form.sacos_hielo} onChange={e => set('sacos_hielo', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Sellos cable (×4 bins)</label>
                <input type="number" inputMode="numeric" style={inp} value={form.sellos_cable} onChange={e => set('sellos_cable', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Sellos plástico (×4 bins)</label>
                <input type="number" inputMode="numeric" style={inp} value={form.sellos_plastico} onChange={e => set('sellos_plastico', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Sellos botella</label>
                <input type="number" inputMode="numeric" style={inp} value={form.sello_botella_cantidad} onChange={e => set('sello_botella_cantidad', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Fajas (opcional)</label>
                <input type="number" inputMode="numeric" style={inp} value={form.faja_cantidad} onChange={e => set('faja_cantidad', e.target.value)} placeholder="0" />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
              <div>
                <label style={lblG}>Kavetas caladas</label>
                <input type="number" inputMode="numeric" style={inp} value={form.kavetas_caladas} onChange={e => set('kavetas_caladas', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Kavetas cónicas</label>
                <input type="number" inputMode="numeric" style={inp} value={form.kavetas_conicas} onChange={e => set('kavetas_conicas', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Meta entregado (kg)</label>
                <input type="number" inputMode="numeric" style={inp} value={form.meta_entregado} onChange={e => set('meta_entregado', e.target.value)} placeholder="0" />
              </div>
              <div>
                <label style={lblG}>Sal entregada (kg)</label>
                <input type="number" inputMode="numeric" style={inp} value={form.sal_entregada} onChange={e => set('sal_entregada', e.target.value)} placeholder="0" />
              </div>
            </div>
            <div style={{ marginTop: '10px' }}>
              <label style={lblG}>Observación</label>
              <textarea style={{ ...inp, height: '60px', resize: 'vertical' }}
                value={form.observacion}
                onChange={e => set('observacion', e.target.value)}
                placeholder="Notas adicionales..." />
            </div>
          </div>

          <div style={{ background: '#f0fdf4', borderTop: '1px solid #bbf7d0', padding: '10px 16px' }}>
            <span style={{ fontSize: '12px', color: '#15803d' }}>Sección B (guías y llegada a planta) se completa después desde la lista</span>
          </div>

          <div style={{ padding: '12px 16px', background: '#f9fafb', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button onClick={() => navigate('/')}
              style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
              Cancelar
            </button>
            <button onClick={guardar} disabled={loading}
              style={{ background: loading ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: '8px', fontSize: '13px', fontWeight: '500', cursor: loading ? 'not-allowed' : 'pointer' }}>
              {loading ? 'Guardando...' : 'Guardar planificación'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
