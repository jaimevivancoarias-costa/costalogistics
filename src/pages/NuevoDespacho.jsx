import { useState, useEffect, useRef } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useNavigate, useSearchParams } from 'react-router-dom'

function SearchSelect({ options, value, onChange, placeholder, renderOption, renderValue, disabled }) {
  const [query, setQuery] = useState('')
  const [abierto, setAbierto] = useState(false)
  const ref = useRef()
  useEffect(() => {
    function cerrar(e) { if (ref.current && !ref.current.contains(e.target)) setAbierto(false) }
    document.addEventListener('mousedown', cerrar)
    return () => document.removeEventListener('mousedown', cerrar)
  }, [])
  const filtrados = options.filter(o => {
    const texto = renderOption ? renderOption(o) : String(o.label || o.nombre || o.chofer_nombre || '')
    return texto.toLowerCase().includes(query.toLowerCase())
  })
  const seleccionado = options.find(o => o.id === value || o.value === value)
  const textoSeleccionado = seleccionado ? (renderValue ? renderValue(seleccionado) : (renderOption ? renderOption(seleccionado) : seleccionado.label)) : ''
  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '13px', background: disabled ? '#f9fafb' : '#fff', color: '#111827', boxSizing: 'border-box' }
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <input style={{ ...inp, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.6 : 1 }}
        value={abierto ? query : textoSeleccionado}
        placeholder={placeholder || 'Seleccionar...'}
        disabled={disabled}
        onFocus={() => { if (!disabled) { setAbierto(true); setQuery('') } }}
        onChange={e => { setQuery(e.target.value); setAbierto(true) }}
      />
      {abierto && !disabled && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '1px solid #d1d5db', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,0.10)', zIndex: 200, maxHeight: '220px', overflowY: 'auto', marginTop: '2px' }}>
          {filtrados.length === 0 ? (
            <div style={{ padding: '10px 12px', fontSize: '12px', color: '#9ca3af' }}>Sin resultados</div>
          ) : filtrados.map((o, i) => (
            <div key={o.id || i}
              onMouseDown={() => { onChange(o.id || o.value); setAbierto(false); setQuery('') }}
              style={{ padding: '8px 12px', fontSize: '12px', cursor: 'pointer', color: '#111827', background: (o.id || o.value) === value ? '#f0f9ff' : 'transparent', fontWeight: (o.id || o.value) === value ? '600' : '400' }}
              onMouseEnter={e => e.currentTarget.style.background = '#f0f9ff'}
              onMouseLeave={e => e.currentTarget.style.background = (o.id || o.value) === value ? '#f0f9ff' : 'transparent'}>
              {renderOption ? renderOption(o) : (o.label || o.nombre || o.chofer_nombre)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function NuevaPlacaInline({ onGuardado, onCancelar }) {
  const [form, setForm] = useState({ placa: '', chofer_nombre: '', tipo: 'externo' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }

  async function guardar() {
    if (!form.placa || !form.chofer_nombre) { setError('Placa y nombre son obligatorios'); return }
    setSaving(true); setError('')
    const placa = form.placa.toUpperCase()
    if (placa !== 'SIN-PLACA') {
      const { data: existe } = await supabaseCL.from('transportistas').select('id, chofer_nombre').eq('placa', placa)
      if (existe?.length > 0) {
        setError(`La placa ${placa} ya está registrada para: ${existe[0].chofer_nombre}. Buscala en la lista.`)
        setSaving(false); return
      }
    }
    const { data: nuevo } = await supabaseCL.from('transportistas').insert({
      placa, chofer_nombre: form.chofer_nombre.toUpperCase(), tipo: form.tipo, activo: true
    }).select().single()
    setSaving(false)
    if (nuevo) onGuardado(nuevo)
  }

  return (
    <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '8px', padding: '12px', marginTop: '8px' }}>
      <div style={{ fontSize: '11px', fontWeight: '600', color: '#0369a1', marginBottom: '10px', textTransform: 'uppercase' }}>Registrar nueva placa</div>
      {error && <div style={{ background: '#fef2f2', color: '#dc2626', fontSize: '11px', padding: '6px 10px', borderRadius: '6px', marginBottom: '8px' }}>{error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '10px' }}>
        <div><label style={lbl}>Placa *</label><input style={inp} value={form.placa} onChange={e => setForm(v => ({ ...v, placa: e.target.value }))} placeholder="GBP-7533" /></div>
        <div><label style={lbl}>Nombre chofer *</label><input style={inp} value={form.chofer_nombre} onChange={e => setForm(v => ({ ...v, chofer_nombre: e.target.value }))} placeholder="JUAN PEREZ" /></div>
        <div><label style={lbl}>Tipo</label>
          <select style={inp} value={form.tipo} onChange={e => setForm(v => ({ ...v, tipo: e.target.value }))}>
            <option value="externo">Externo (cliente)</option>
            <option value="interno">Interno (CostaMarket)</option>
          </select>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '6px' }}>
        <button onClick={guardar} disabled={saving}
          style={{ background: saving ? '#93c5fd' : '#0369a1', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>
          {saving ? 'Guardando...' : 'Guardar y usar'}
        </button>
        <button onClick={onCancelar}
          style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '6px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>
          Cancelar
        </button>
      </div>
    </div>
  )
}

function NuevaGabarraInline({ onGuardado, onCancelar }) {
  const [form, setForm] = useState({ nombre: '', entidad: 'CostaMarket' })
  const [saving, setSaving] = useState(false)
  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }

  async function guardar() {
    if (!form.nombre) { alert('Nombre es obligatorio'); return }
    setSaving(true)
    const { data: nueva } = await supabaseCL.from('gabarras').insert({
      nombre: form.nombre.toUpperCase(), entidad: form.entidad, activa: true
    }).select().single()
    setSaving(false)
    if (nueva) onGuardado(nueva)
  }

  return (
    <div style={{ background: '#f0f4f8', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '12px', marginTop: '8px' }}>
      <div style={{ fontSize: '11px', fontWeight: '600', color: '#022847', marginBottom: '10px', textTransform: 'uppercase' }}>Registrar nueva gabarra</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
        <div><label style={lbl}>Nombre *</label><input style={inp} value={form.nombre} onChange={e => setForm(v => ({ ...v, nombre: e.target.value }))} placeholder="BOTE COSTA BRAVA" /></div>
        <div><label style={lbl}>Entidad</label>
          <select style={inp} value={form.entidad} onChange={e => setForm(v => ({ ...v, entidad: e.target.value }))}>
            <option value="CostaMarket">CostaMarket</option>
            <option value="Pacific">Pacific</option>
          </select>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '6px' }}>
        <button onClick={guardar} disabled={saving}
          style={{ background: saving ? '#93c5fd' : '#022847', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>
          {saving ? 'Guardando...' : 'Guardar y usar'}
        </button>
        <button onClick={onCancelar}
          style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '6px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>
          Cancelar
        </button>
      </div>
    </div>
  )
}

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
  const mesActual = new Date().getMonth() + 1
  const [multiplicador, setMultiplicador] = useState(mesActual >= 2 && mesActual <= 5 ? 23 : 22)
  const [noProgramado, setNoProgramado] = useState(false)

  const [gabarrasSeleccionadas, setGabarrasSeleccionadas] = useState([])
  const [agregandoBote, setAgregandoBote] = useState(false)
  const [boteForm, setBoteForm] = useState({ gabarra_id: '', finca_id: '', piscina_id: '', lbs_programadas: '', observacion: '' })
  const [piscinasBote, setPiscinasBote] = useState([])

  const [transportistasMaritimos, setTransportistasMaritimos] = useState([])

  const [fincasAdicionales, setFincasAdicionales] = useState([])
  const [agregandoFinca, setAgregandoFinca] = useState(false)
  const [fincaForm, setFincaForm] = useState({ finca_id: '', piscina_id: '' })
  const [piscinasFinca, setPiscinasFinca] = useState([])

  const [mostrandoNuevaPlacaND, setMostrandoNuevaPlacaND] = useState(false)
  const [mostrandoNuevaGabarraND, setMostrandoNuevaGabarraND] = useState(false)

  const [form, setForm] = useState({
    programa_id: '', cliente_id: '', finca_id: '', piscina_id: '',
    fecha: new Date().toISOString().split('T')[0],
    lbs_programadas: '', bins_programados: '', sacos_hielo: '',
    sello_tipo: 'cable', sello_cantidad: '', sello_botella_cantidad: 0,
    faja_cantidad: 0, kavetas_caladas: 0, kavetas_conicas: 0,
    meta_entregado: 0, sal_entregada: 0, observacion: '', motivo_no_programado: '',
  })

  const bins = form.bins_programados !== ''
    ? parseInt(form.bins_programados)
    : (form.lbs_programadas ? Math.ceil(parseFloat(form.lbs_programadas) / 1000) : 0)

  useEffect(() => {
    const mes = new Date().getMonth() + 1
    setMultiplicador(mes >= 2 && mes <= 5 ? 23 : 22)
    cargarCatalogos()
  }, [])

  useEffect(() => {
    if (form.bins_programados !== '' || form.lbs_programadas) {
      const b = form.bins_programados !== '' ? parseInt(form.bins_programados) : Math.ceil(parseFloat(form.lbs_programadas) / 1000)
      setForm(f => ({ ...f, sacos_hielo: b * multiplicador, sello_cantidad: b * 4 }))
    }
  }, [form.bins_programados, form.lbs_programadas, multiplicador])

  useEffect(() => {
    if (form.finca_id) cargarPiscinas(form.finca_id)
    else setPiscinas([])
  }, [form.finca_id])

  useEffect(() => {
    if (boteForm.finca_id) {
      supabaseCL.from('piscinas').select('id, numero').eq('finca_id', boteForm.finca_id).eq('activa', true)
        .then(({ data }) => setPiscinasBote((data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero))))
    } else setPiscinasBote([])
  }, [boteForm.finca_id])

  useEffect(() => {
    if (form.finca_id) {
      supabaseCL.from('piscinas').select('id, numero').eq('finca_id', form.finca_id).eq('activa', true)
        .then(({ data }) => setPiscinasFinca((data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero))))
    } else setPiscinasFinca([])
  }, [form.finca_id, fincaForm.finca_id])

  async function cargarCatalogos() {
    const [g, t, c, fi] = await Promise.all([
      supabaseCL.from('gabarras').select('id, nombre').eq('activa', true).order('nombre'),
      supabaseCL.from('transportistas').select('id, placa, chofer_nombre').eq('activo', true).order('chofer_nombre'),
      supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
      supabaseCL.from('fincas').select('id, nombre').eq('activa', true).order('nombre'),
    ])
    const { data: progData } = await supabaseCL.from('programa_pesca')
      .select('id, fecha, lbs_programadas, gramaje, finca_id, piscina_id')
      .eq('aguaje_id', aguajeId).order('fecha')
    const { data: despachosExistentes } = await supabaseCL.from('despachos')
      .select('programa_id').eq('aguaje_id', aguajeId).not('programa_id', 'is', null)
    const usados = new Set(despachosExistentes?.map(d => d.programa_id) || [])
    const fincasData = fi.data || []
    const programasConFinca = (progData || [])
      .filter(p => !usados.has(p.id))
      .map(p => ({ ...p, finca_nombre: fincasData.find(f => f.id === p.finca_id)?.nombre || 'Sin finca' }))
    setProgramas(programasConFinca)
    setGabarras(g.data || [])
    setTransportistas(t.data || [])
    setClientes(c.data || [])
    setFincas(fincasData)
  }

  async function cargarPiscinas(fincaId) {
    const { data } = await supabaseCL.from('piscinas').select('id, numero').eq('finca_id', fincaId).eq('activa', true)
    setPiscinas((data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)))
  }

  function seleccionarPrograma(programaId) {
    const p = programas.find(x => x.id === programaId)
    if (!p) return
    const b = Math.ceil(p.lbs_programadas / 1000)
    setForm(f => ({ ...f, programa_id: programaId, finca_id: p.finca_id || '', piscina_id: p.piscina_id || '', fecha: p.fecha, lbs_programadas: p.lbs_programadas, bins_programados: '', sacos_hielo: b * multiplicador, sello_cantidad: b * 4 }))
    if (p.finca_id) cargarPiscinas(p.finca_id)
  }

  function set(field, value) { setForm(f => ({ ...f, [field]: value })) }

  function agregarBote() {
    if (!boteForm.gabarra_id) { alert('Selecciona una gabarra'); return }
    const g = gabarras.find(x => x.id === boteForm.gabarra_id)
    const f = fincas.find(x => x.id === boteForm.finca_id)
    const p = piscinasBote.find(x => x.id === boteForm.piscina_id)
    setGabarrasSeleccionadas(prev => [...prev, { gabarra_id: boteForm.gabarra_id, nombre: g?.nombre, finca_id: boteForm.finca_id || null, finca_nombre: f?.nombre || null, piscina_id: boteForm.piscina_id || null, piscina_numero: p?.numero || null, lbs_programadas: parseFloat(boteForm.lbs_programadas) || 0, observacion: boteForm.observacion || '' }])
    setBoteForm({ gabarra_id: '', finca_id: '', piscina_id: '', lbs_programadas: '', observacion: '' })
    setAgregandoBote(false)
  }

  function quitarBote(i) { setGabarrasSeleccionadas(prev => prev.filter((_, idx) => idx !== i)) }

  const [choferNombresMaritimos, setChoferNombresMaritimos] = useState({})

  function agregarTransportistaMaritimo(id) {
    if (!id || transportistasMaritimos.find(t => t.id === id)) return
    const t = transportistas.find(x => x.id === id)
    if (t) {
      setTransportistasMaritimos(prev => [...prev, t])
      setChoferNombresMaritimos(prev => ({ ...prev, [id]: t.chofer_nombre }))
    }
  }


  function quitarTransportistaMaritimo(id) { setTransportistasMaritimos(prev => prev.filter(t => t.id !== id)) }

  const [piscinasSeleccionadasFinca, setPiscinasSeleccionadasFinca] = useState([])

  function agregarPiscinaFinca(piscinaId) {
    if (!piscinaId || piscinasSeleccionadasFinca.find(p => p.id === piscinaId)) return
    const p = piscinasFinca.find(x => x.id === piscinaId)
    if (p) setPiscinasSeleccionadasFinca(prev => [...prev, { id: p.id, numero: parseInt(p.numero) }].sort((a, b) => a.numero - b.numero))
  }
  
  function quitarPiscinaFinca(piscinaId) {
    setPiscinasSeleccionadasFinca(prev => prev.filter(p => p.id !== piscinaId))
  }
  
  function agregarFinca() {
    if (!fincaForm.finca_id) { alert('Selecciona una finca'); return }
    const f = fincas.find(x => x.id === fincaForm.finca_id)
    setFincasAdicionales(prev => [...prev, {
      finca_id: fincaForm.finca_id,
      finca_nombre: f?.nombre,
      piscinas: piscinasSeleccionadasFinca,
      // backward compat
      piscina_id: piscinasSeleccionadasFinca[0]?.id || null,
      piscina_numero: piscinasSeleccionadasFinca[0]?.numero || null,
    }])
    setFincaForm({ finca_id: '', piscina_id: '' })
    setPiscinasSeleccionadasFinca([])
    setAgregandoFinca(false)
  }

  function quitarFinca(i) { setFincasAdicionales(prev => prev.filter((_, idx) => idx !== i)) }

  async function guardar() {
    if (!noProgramado && !form.programa_id) { alert('Selecciona un item del programa o marca como no programado'); return }
    if (!form.lbs_programadas || !form.fecha) { alert('Fecha y lbs programadas son obligatorios'); return }
    if (!form.cliente_id) { alert('Selecciona el cliente'); return }
    if (noProgramado && !form.motivo_no_programado) { alert('Ingresa el motivo'); return }
    setLoading(true)
    const { data: despacho, error } = await supabaseCL.from('despachos').insert({
      aguaje_id: aguajeId, programa_id: noProgramado ? null : form.programa_id,
      cliente_id: form.cliente_id, finca_id: form.finca_id || null, piscina_id: form.piscina_id || null,
      fincas_adicionales: fincasAdicionales.length > 0 ? fincasAdicionales : [],
      fecha: form.fecha, lbs_programadas: parseFloat(form.lbs_programadas), bins_programados: bins,
      sacos_hielo: parseInt(form.sacos_hielo) || 0, sello_tipo: form.sello_tipo || null,
      sello_cantidad: parseInt(form.sello_cantidad) || 0, sello_botella_cantidad: parseInt(form.sello_botella_cantidad) || 0,
      faja_cantidad: parseInt(form.faja_cantidad) || 0, kavetas_caladas: parseInt(form.kavetas_caladas) || 0,
      kavetas_conicas: parseInt(form.kavetas_conicas) || 0, meta_entregado: parseFloat(form.meta_entregado) || 0,
      sal_entregada: parseFloat(form.sal_entregada) || 0, observacion: form.observacion || null,
      no_programado: noProgramado, motivo_no_programado: noProgramado ? form.motivo_no_programado : null,
      ingresado_por: perfil?.id, estado: 'planificado',
    }).select().single()
    if (error) { alert('Error al guardar: ' + error.message); setLoading(false); return }
    if (gabarrasSeleccionadas.length > 0) {
      await supabaseCL.from('despacho_transportistas').insert(gabarrasSeleccionadas.map(g => ({ despacho_id: despacho.id, gabarra_id: g.gabarra_id, finca_id: g.finca_id || null, piscina_id: g.piscina_id || null, lbs_programadas: g.lbs_programadas || 0, observacion: g.observacion || null, tipo: 'maritimo' })))
    }
    if (transportistasMaritimos.length > 0) {
      await supabaseCL.from('despacho_transportistas').insert(transportistasMaritimos.map(t => ({ despacho_id: despacho.id, transportista_id: t.id, tipo: 'maritimo_chofer', chofer_nombre_despacho: choferNombresMaritimos[t.id] || null })))
    }
    setLoading(false)
    navigate('/')
  }

  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '13px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }
  const lblG = { ...lbl, color: '#3B6D11' }
  const hoy = new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' })
  function formatPiscinas(fa) {
    const nums = fa.piscinas?.length > 0
      ? fa.piscinas.map(p => parseInt(p.numero)).sort((a, b) => a - b)
      : fa.piscina_numero ? [parseInt(fa.piscina_numero)] : []
    if (nums.length === 0) return ''
    const grupos = []
    let inicio = nums[0], fin = nums[0]
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] === fin + 1) { fin = nums[i] }
      else { grupos.push(inicio === fin ? `P.${inicio}` : `P.${inicio}-P.${fin}`); inicio = nums[i]; fin = nums[i] }
    }
    grupos.push(inicio === fin ? `P.${inicio}` : `P.${inicio}-P.${fin}`)
    return grupos.join('/')
  }
  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      <div style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" style={{ height: '32px', width: 'auto', objectFit: 'contain', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>Nuevo despacho</div>
            <div style={{ color: '#85B7EB', fontSize: '12px' }}>Temporada {multiplicador === 23 ? 'caliente' : 'fria'} — {hoy}</div>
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
              <SearchSelect
                options={programas}
                value={form.programa_id}
                onChange={id => seleccionarPrograma(id)}
                placeholder="Buscar por finca, fecha o lbs..."
                renderOption={p => `${p.fecha} — ${p.finca_nombre} — ${Number(p.lbs_programadas).toLocaleString()} lbs`}
                renderValue={p => `${p.fecha} — ${p.finca_nombre} — ${Number(p.lbs_programadas).toLocaleString()} lbs`}
                disabled={noProgramado}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" id="noProg" checked={noProgramado} onChange={e => setNoProgramado(e.target.checked)} />
              <label htmlFor="noProg" style={{ fontSize: '13px', color: '#dc2626', cursor: 'pointer' }}>Despacho no programado</label>
            </div>
            {noProgramado && (
              <div style={{ marginTop: '12px' }}>
                <label style={{ ...lbl, color: '#dc2626' }}>Motivo *</label>
                <input type="text" style={{ ...inp, borderColor: '#fca5a5' }} value={form.motivo_no_programado} onChange={e => set('motivo_no_programado', e.target.value)} placeholder="Explica el motivo..." />
              </div>
            )}
          </div>

          {/* Planificacion */}
          <div style={{ background: '#f0f9ff', borderTop: '0.5px solid #bae6fd', padding: '10px 16px' }}>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#0369a1' }}>Planificacion</div>
          </div>

          <div style={{ padding: '16px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
            <div>
              <label style={lbl}>Cliente *</label>
              <SearchSelect options={clientes} value={form.cliente_id} onChange={v => set('cliente_id', v)} placeholder="Buscar cliente..." renderOption={c => c.nombre} renderValue={c => c.nombre} />
            </div>
            <div>
              <label style={lbl}>Finca origen (principal)</label>
              {noProgramado ? (
                <SearchSelect options={fincas} value={form.finca_id} onChange={v => set('finca_id', v)} placeholder="Buscar finca..." renderOption={f => f.nombre} renderValue={f => f.nombre} />
              ) : (
                <input type="text" style={{ ...inp, background: '#f9fafb' }} value={fincas.find(f => f.id === form.finca_id)?.nombre || ''} readOnly placeholder="Se llena desde el programa" />
              )}
            </div>
            <div>
              <label style={lbl}>Piscinas</label>
              <SearchSelect
                options={piscinasFinca.filter(p => !piscinasSeleccionadasFinca.find(s => s.id === p.id))}
                value=""
                onChange={v => agregarPiscinaFinca(v)}
                placeholder="Agregar piscina..."
                renderOption={p => `P.${p.numero}`}
                renderValue={p => `P.${p.numero}`}
              />
              {piscinasSeleccionadasFinca.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                  {piscinasSeleccionadasFinca.map(p => (
                    <div key={p.id} style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      P.{p.numero}
                      <button onClick={() => quitarPiscinaFinca(p.id)} style={{ background: 'none', border: 'none', color: '#0C447C', cursor: 'pointer', fontSize: '11px', padding: '0', lineHeight: 1 }}>✕</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label style={lbl}>Fecha</label>
              <input type="date" style={inp} value={form.fecha} onChange={e => set('fecha', e.target.value)} />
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

          {/* Fincas adicionales */}
          <div style={{ margin: '0 16px 16px', background: '#f0f4f8', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#022847', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Fincas adicionales</div>
            {fincasAdicionales.map((f, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#fff', borderRadius: '6px', padding: '8px 10px', border: '0.5px solid #e5e7eb', marginBottom: '6px' }}>
                <div style={{ fontSize: '12px', fontWeight: '500' }}>{f.finca_nombre}{formatPiscinas(f) ? ` ${formatPiscinas(f)}` : ''}</div>
                <button onClick={() => quitarFinca(i)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '3px 8px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
              </div>
            ))}
            {agregandoFinca ? (
              <div style={{ background: '#fff', borderRadius: '8px', padding: '12px', border: '0.5px solid #e5e7eb', marginTop: '8px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                  <div>
                    <label style={lbl}>Finca *</label>
                    <SearchSelect
                      options={fincas.filter(f => f.id !== form.finca_id && !fincasAdicionales.find(fa => fa.finca_id === f.id))}
                      value={fincaForm.finca_id}
                      onChange={v => setFincaForm(f => ({ ...f, finca_id: v, piscina_id: '' }))}
                      placeholder="Buscar finca..."
                      renderOption={f => f.nombre}
                      renderValue={f => f.nombre}
                    />
                  </div>
                  <div>
                    <label style={lbl}>Piscina</label>
                    <SearchSelect options={piscinasFinca} value={fincaForm.piscina_id} onChange={v => setFincaForm(f => ({ ...f, piscina_id: v }))} placeholder="Piscina..." renderOption={p => `P.${p.numero}`} renderValue={p => `P.${p.numero}`} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button onClick={agregarFinca} style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Agregar finca</button>
                  <button onClick={() => setAgregandoFinca(false)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '7px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
                </div>
              </div>
            ) : (
              <button onClick={() => setAgregandoFinca(true)} style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', marginTop: '6px' }}>+ Agregar finca</button>
            )}
          </div>

          {/* Gabarras maritimas */}
          <div style={{ margin: '0 16px 16px', background: '#f0f4f8', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#022847', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Gabarras / botes maritimos</div>
            {gabarrasSeleccionadas.map((g, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', background: '#fff', borderRadius: '6px', padding: '8px 10px', border: '0.5px solid #e5e7eb', marginBottom: '6px' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: '500' }}>{g.nombre}</div>
                  {g.finca_nombre && <div style={{ fontSize: '11px', color: '#374151' }}>{g.finca_nombre}{g.piscina_numero ? ` P.${g.piscina_numero}` : ''}</div>}
                  {g.lbs_programadas > 0 && <div style={{ fontSize: '11px', color: '#374151' }}>{g.lbs_programadas.toLocaleString()} lbs</div>}
                  {g.observacion && <div style={{ fontSize: '11px', color: '#d97706', fontStyle: 'italic' }}>⚠ {g.observacion}</div>}
                </div>
                <button onClick={() => quitarBote(i)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '3px 8px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
              </div>
            ))}
            {agregandoBote ? (
              <div style={{ background: '#fff', borderRadius: '8px', padding: '12px', border: '0.5px solid #e5e7eb', marginTop: '8px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                  <div>
                    <label style={lbl}>Gabarra / bote *</label>
                    <SearchSelect options={gabarras} value={boteForm.gabarra_id} onChange={v => { setBoteForm(f => ({ ...f, gabarra_id: v })); setMostrandoNuevaGabarraND(false) }} placeholder="Buscar gabarra..." renderOption={g => g.nombre} renderValue={g => g.nombre} />
                    <button onClick={() => setMostrandoNuevaGabarraND(v => !v)}
                      style={{ background: 'none', border: 'none', color: '#022847', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
                      {mostrandoNuevaGabarraND ? 'Cancelar' : '+ Nueva gabarra'}
                    </button>
                    {mostrandoNuevaGabarraND && (
                      <NuevaGabarraInline
                        onGuardado={nueva => {
                          setGabarras(prev => [...prev, nueva])
                          setBoteForm(f => ({ ...f, gabarra_id: nueva.id }))
                          setMostrandoNuevaGabarraND(false)
                        }}
                        onCancelar={() => setMostrandoNuevaGabarraND(false)} />
                    )}
                  </div>
                  <div>
                    <label style={lbl}>Lbs programadas</label>
                    <input type="number" inputMode="numeric" style={inp} value={boteForm.lbs_programadas} onChange={e => setBoteForm(f => ({ ...f, lbs_programadas: e.target.value }))} placeholder="0" />
                  </div>
                  <div>
                    <label style={lbl}>Finca origen (si distinta)</label>
                    <SearchSelect options={fincas} value={boteForm.finca_id} onChange={v => setBoteForm(f => ({ ...f, finca_id: v, piscina_id: '' }))} placeholder="Misma finca principal..." renderOption={f => f.nombre} renderValue={f => f.nombre} />
                  </div>
                  <div>
                    <label style={lbl}>Piscina</label>
                    <SearchSelect options={piscinasBote} value={boteForm.piscina_id} onChange={v => setBoteForm(f => ({ ...f, piscina_id: v }))} placeholder="Piscina..." renderOption={p => `P.${p.numero}`} renderValue={p => `P.${p.numero}`} />
                  </div>
                </div>
                <div style={{ marginBottom: '10px' }}>
                  <label style={lbl}>Observacion</label>
                  <input type="text" style={inp} value={boteForm.observacion} onChange={e => setBoteForm(f => ({ ...f, observacion: e.target.value }))} placeholder="ej. Esto pesca en la madrugada del lunes" />
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button onClick={agregarBote} style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Agregar gabarra</button>
                  <button onClick={() => setAgregandoBote(false)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '7px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
                </div>
              </div>
            ) : (
              <button onClick={() => setAgregandoBote(true)} style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', marginTop: '6px' }}>+ Agregar gabarra</button>
            )}
          </div>

          {/* Transportistas maritimos */}
          <div style={{ margin: '0 16px 16px', background: '#f0f4f8', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#022847', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Transportistas maritimos (choferes)</div>
            <div style={{ marginBottom: '10px' }}>
              <SearchSelect
                options={transportistas.filter(t => !transportistasMaritimos.find(s => s.id === t.id))}
                value=""
                onChange={id => { agregarTransportistaMaritimo(id); setMostrandoNuevaPlacaND(false) }}
                placeholder="Buscar por placa..."
                renderOption={t => t.placa}
                renderValue={t => t.placa} />
              <button onClick={() => setMostrandoNuevaPlacaND(v => !v)}
                style={{ background: 'none', border: 'none', color: '#022847', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
                {mostrandoNuevaPlacaND ? 'Cancelar' : '+ Nueva placa'}
              </button>
              {mostrandoNuevaPlacaND && (
                <NuevaPlacaInline
                  onGuardado={nuevo => {
                    setTransportistas(prev => [...prev, nuevo])
                    setTransportistasMaritimos(prev => [...prev, nuevo])
                    setChoferNombresMaritimos(prev => ({ ...prev, [nuevo.id]: nuevo.chofer_nombre }))
                    setMostrandoNuevaPlacaND(false)
                  }}
                  onCancelar={() => setMostrandoNuevaPlacaND(false)} />
              )}
            </div>
            {transportistasMaritimos.length === 0 ? (
              <div style={{ fontSize: '12px', color: '#9ca3af', fontStyle: 'italic' }}>No hay transportistas agregados</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {transportistasMaritimos.map(t => (
                  <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#fff', borderRadius: '6px', padding: '8px 10px', border: '0.5px solid #e5e7eb' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1 }}>
                      <div style={{ fontWeight: '600', fontSize: '13px', color: '#022847', fontFamily: 'monospace', minWidth: '100px' }}>{t.placa}</div>
                      <input
                        style={{ padding: '4px 8px', border: '1px solid #bae6fd', borderRadius: '6px', fontSize: '12px', flex: 1 }}
                        value={choferNombresMaritimos[t.id] || ''}
                        onChange={e => setChoferNombresMaritimos(prev => ({ ...prev, [t.id]: e.target.value }))}
                        placeholder="Nombre chofer en este despacho..." />
                    </div>
                    <button onClick={() => quitarTransportistaMaritimo(t.id)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '3px 8px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer', marginLeft: '8px' }}>✕</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Materiales */}
          <div style={{ margin: '0 16px 16px', background: '#EAF3DE', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#27500A', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Materiales</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', padding: '8px 10px', background: '#fff', borderRadius: '8px' }}>
              <span style={{ fontSize: '11px', color: '#27500A', fontWeight: '500' }}>Temporada:</span>
              <button onClick={() => setMultiplicador(22)} style={{ padding: '4px 12px', borderRadius: '20px', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: '500', background: multiplicador === 22 ? '#022847' : '#e5e7eb', color: multiplicador === 22 ? '#fff' : '#374151' }}>Fria (x22)</button>
              <button onClick={() => setMultiplicador(23)} style={{ padding: '4px 12px', borderRadius: '20px', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: '500', background: multiplicador === 23 ? '#022847' : '#e5e7eb', color: multiplicador === 23 ? '#fff' : '#374151' }}>Caliente (x23)</button>
              {bins > 0 && <span style={{ fontSize: '11px', color: '#6b7280' }}>= {bins * multiplicador} sacos para {bins} bins</span>}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '10px' }}>
              <div><label style={lblG}>Sacos de hielo</label><input type="number" inputMode="numeric" style={inp} value={form.sacos_hielo} onChange={e => set('sacos_hielo', e.target.value)} placeholder="0" /></div>
              <div>
                <label style={lblG}>Tipo de sello</label>
                <select style={inp} value={form.sello_tipo} onChange={e => set('sello_tipo', e.target.value)}>
                  <option value="cable">Cable</option>
                  <option value="plastico">Plastico</option>
                </select>
              </div>
              <div><label style={lblG}>Sellos (x4 bins)</label><input type="number" inputMode="numeric" style={inp} value={form.sello_cantidad} onChange={e => set('sello_cantidad', e.target.value)} placeholder="0" /></div>
              <div><label style={lblG}>Sellos botella</label><input type="number" inputMode="numeric" style={inp} value={form.sello_botella_cantidad} onChange={e => set('sello_botella_cantidad', e.target.value)} placeholder="0" /></div>
              <div><label style={lblG}>Fajas</label><input type="number" inputMode="numeric" style={inp} value={form.faja_cantidad} onChange={e => set('faja_cantidad', e.target.value)} placeholder="0" /></div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
              <div><label style={lblG}>Kavetas caladas</label><input type="number" inputMode="numeric" style={inp} value={form.kavetas_caladas} onChange={e => set('kavetas_caladas', e.target.value)} placeholder="0" /></div>
              <div><label style={lblG}>Kavetas conicas</label><input type="number" inputMode="numeric" style={inp} value={form.kavetas_conicas} onChange={e => set('kavetas_conicas', e.target.value)} placeholder="0" /></div>
              <div><label style={lblG}>Metabisulfito (kg)</label><input type="number" inputMode="numeric" style={inp} value={form.meta_entregado} onChange={e => set('meta_entregado', e.target.value)} placeholder="0" /></div>
              <div><label style={lblG}>Sal (kg)</label><input type="number" inputMode="numeric" style={inp} value={form.sal_entregada} onChange={e => set('sal_entregada', e.target.value)} placeholder="0" /></div>
            </div>
            <div style={{ marginTop: '10px' }}>
              <label style={lblG}>Observacion</label>
              <textarea style={{ ...inp, height: '60px', resize: 'vertical' }} value={form.observacion} onChange={e => set('observacion', e.target.value)} placeholder="Notas adicionales..." />
            </div>
          </div>

          <div style={{ background: '#f0fdf4', borderTop: '1px solid #bbf7d0', padding: '10px 16px' }}>
            <span style={{ fontSize: '12px', color: '#15803d' }}>Los transportistas terrestres y guias se agregan despues desde la lista</span>
          </div>

          <div style={{ padding: '12px 16px', background: '#f9fafb', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button onClick={() => navigate('/')} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>Cancelar</button>
            <button onClick={guardar} disabled={loading} style={{ background: loading ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: '8px', fontSize: '13px', fontWeight: '500', cursor: loading ? 'not-allowed' : 'pointer' }}>
              {loading ? 'Guardando...' : 'Guardar planificacion'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
