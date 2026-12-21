import { useState, useEffect, useRef } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { cableAuto } from '../lib/porFinca'
import { placaParaGuardar } from '../lib/placa'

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
      if (existe?.length > 0) { setError(`La placa ${placa} ya está registrada para: ${existe[0].chofer_nombre}.`); setSaving(false); return }
    }
    const { data: nuevo } = await supabaseCL.from('transportistas').insert({ placa, chofer_nombre: form.chofer_nombre.toUpperCase(), tipo: form.tipo, activo: true }).select().single()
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
        <button onClick={guardar} disabled={saving} style={{ background: saving ? '#93c5fd' : '#0369a1', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>{saving ? 'Guardando...' : 'Guardar y usar'}</button>
        <button onClick={onCancelar} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '6px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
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
    const { data: nueva } = await supabaseCL.from('gabarras').insert({ nombre: form.nombre.toUpperCase(), entidad: form.entidad, activa: true }).select().single()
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
        <button onClick={guardar} disabled={saving} style={{ background: saving ? '#93c5fd' : '#022847', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>{saving ? 'Guardando...' : 'Guardar y usar'}</button>
        <button onClick={onCancelar} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '6px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
      </div>
    </div>
  )
}

function NuevoClienteInline({ onGuardado, onCancelar }) {
  const [nombre, setNombre] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }
  async function guardar() {
    if (!nombre.trim()) { setError('Nombre es obligatorio'); return }
    setSaving(true); setError('')
    const { data: nuevo, error: err } = await supabaseCL.from('clientes').insert({ nombre: nombre.toUpperCase().trim(), activo: true }).select().single()
    if (err) { setError('Error al guardar'); setSaving(false); return }
    onGuardado(nuevo)
  }
  return (
    <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '8px', padding: '12px', marginTop: '8px' }}>
      <div style={{ fontSize: '11px', fontWeight: '600', color: '#0369a1', marginBottom: '8px', textTransform: 'uppercase' }}>Registrar nuevo cliente</div>
      {error && <div style={{ fontSize: '11px', color: '#dc2626', marginBottom: '6px' }}>{error}</div>}
      <input style={inp} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="NOMBRE DEL CLIENTE" />
      <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
        <button onClick={guardar} disabled={saving} style={{ background: saving ? '#93c5fd' : '#0369a1', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>{saving ? 'Guardando...' : 'Guardar y usar'}</button>
        <button onClick={onCancelar} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '6px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
      </div>
    </div>
  )
}

export default function NuevoDespacho() {
  const { perfil } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const aguajeId = searchParams.get('aguaje')

  const [gabarras, setGabarras] = useState([])
  const [transportistas, setTransportistas] = useState([])
  const [clientes, setClientes] = useState([])
  const [fincas, setFincas] = useState([])
  const [piscinasPorFinca, setPiscinasPorFinca] = useState({})
  const [loading, setLoading] = useState(false)
  const [multiplicador] = useState(23)
  const [mostrandoNuevoCliente, setMostrandoNuevoCliente] = useState(false)
  const [mostrandoNuevaGabarraND, setMostrandoNuevaGabarraND] = useState(false)

  // Form principal - defaults vacíos
  const [form, setForm] = useState({
    fecha: new Date().toISOString().split('T')[0],
    cliente_id: '',
    lbs_programadas: '',
    bins_programados: '',
    observacion: '',
    tipo_despacho: 'normal',
    // Servicio externo
    destino_externo: '', muelle: '', piscinas_externo: '',
  })

  // Lista unificada de fincas: { finca_id, finca_nombre, piscinas: [{id, numero}], lbs_programadas }
  const [fincasList, setFincasList] = useState([])
  const [agregandoFinca, setAgregandoFinca] = useState(false)
  const [fincaForm, setFincaForm] = useState({ finca_id: '', piscinas: [], lbs_programadas: '' })

  // Gabarras por finca: { finca_id, gabarras: [{ gabarra_id, nombre, observacion, carros: [...] }] }
  const [maritimosPorFinca, setMaritimosPorFinca] = useState([])
  const [agregandoGabarraFinca, setAgregandoGabarraFinca] = useState(null) // finca_id
  const [gabarraForm, setGabarraForm] = useState({ gabarra_id: '', observacion: '' })

  // Lbs total calculado de fincas (editable)
  const lbsAutoCalculado = fincasList.reduce((s, f) => s + (parseFloat(f.lbs_programadas) || 0), 0)
  const lbsTotal = form.lbs_programadas !== '' ? parseFloat(form.lbs_programadas) || 0 : lbsAutoCalculado
  const bins = form.bins_programados !== '' ? parseInt(form.bins_programados) : Math.ceil(lbsTotal / 1000) || 0

  useEffect(() => { cargarCatalogos() }, [])

  // Al cambiar las fincas (agregar/quitar/editar), el total vuelve a sincronizarse con el "Total calculado".
  // Se limpia cualquier override manual; si quieres otro número lo escribes de nuevo y se respeta hasta el próximo cambio.
  useEffect(() => {
    setForm(f => ({ ...f, lbs_programadas: '', bins_programados: '' }))
  }, [fincasList])

  async function cargarCatalogos() {
    const [g, t, c, fi] = await Promise.all([
      supabaseCL.from('gabarras').select('id, nombre').eq('activa', true).order('nombre'),
      supabaseCL.from('transportistas').select('id, placa, chofer_nombre').eq('activo', true).order('chofer_nombre'),
      supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
      supabaseCL.from('fincas').select('id, nombre').eq('activa', true).order('nombre'),
    ])
    setGabarras(g.data || [])
    setTransportistas(t.data || [])
    setClientes(c.data || [])
    setFincas(fi.data || [])
  }

  async function cargarPiscinasDeFinca(fincaId) {
    if (piscinasPorFinca[fincaId]) return
    const { data } = await supabaseCL.from('piscinas').select('id, numero').eq('finca_id', fincaId).eq('activa', true)
    setPiscinasPorFinca(p => ({ ...p, [fincaId]: (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)) }))
  }

  function set(field, value) { setForm(f => ({ ...f, [field]: value })) }

  // ---- Fincas ----
  function agregarFinca() {
    if (!fincaForm.finca_id) { alert('Selecciona una finca'); return }
    const f = fincas.find(x => x.id === fincaForm.finca_id)
    setFincasList(prev => [...prev, {
      finca_id: fincaForm.finca_id,
      finca_nombre: f?.nombre || '',
      piscinas: fincaForm.piscinas,
      lbs_programadas: fincaForm.lbs_programadas,
    }])
    // Inicializar maritimos para esta finca
    setMaritimosPorFinca(prev => [...prev, { finca_id: fincaForm.finca_id, gabarras: [] }])
    setFincaForm({ finca_id: '', piscinas: [], lbs_programadas: '' })
    setAgregandoFinca(false)
  }

  function quitarFinca(fincaId) {
    setFincasList(prev => prev.filter(f => f.finca_id !== fincaId))
    setMaritimosPorFinca(prev => prev.filter(m => m.finca_id !== fincaId))
  }

  function agregarPiscinaAFincaForm(piscinaId) {
    const p = (piscinasPorFinca[fincaForm.finca_id] || []).find(x => x.id === piscinaId)
    if (!p || fincaForm.piscinas.find(x => x.id === piscinaId)) return
    setFincaForm(f => ({ ...f, piscinas: [...f.piscinas, { id: p.id, numero: parseInt(p.numero) }].sort((a, b) => a.numero - b.numero) }))
  }

  // ---- Gabarras por finca ----
  function agregarGabarraAFinca(fincaId) {
    if (!gabarraForm.gabarra_id) { alert('Selecciona una gabarra'); return }
    const g = gabarras.find(x => x.id === gabarraForm.gabarra_id)
    setMaritimosPorFinca(prev => prev.map(m => m.finca_id !== fincaId ? m : {
      ...m,
      gabarras: [...m.gabarras, {
        gabarra_id: gabarraForm.gabarra_id,
        nombre: g?.nombre || '',
        observacion: gabarraForm.observacion,
        carros: [],
      }]
    }))
    setGabarraForm({ gabarra_id: '', observacion: '' })
    setAgregandoGabarraFinca(null)
  }

  function quitarGabarra(fincaId, gabarraIdx) {
    setMaritimosPorFinca(prev => prev.map(m => m.finca_id !== fincaId ? m : {
      ...m, gabarras: m.gabarras.filter((_, i) => i !== gabarraIdx)
    }))
  }

  function agregarCarro(fincaId, gabarraIdx) {
    const finca = fincasList.find(f => f.finca_id === fincaId)
    const piscinasF = finca?.piscinas || []
    const nuevoCarro = {
      transportista_id: '', chofer_nombre_despacho: '', placa_despacho: '',
      finca_id: fincaId,
      piscina_id: piscinasF.length === 1 ? piscinasF[0].id : '',
      bins: '', lbs_programadas: '',
      sacos_hielo: '', sellos_cable: '', sellos_plastico: '',
      sello_botella: '', fajas: '', kavetas_caladas: '', kavetas_conicas: '',
      meta_entregado: '', sal_entregada: '', observacion: '',
      mostrandoNuevaPlaca: false,
    }
    setMaritimosPorFinca(prev => prev.map(m => m.finca_id !== fincaId ? m : {
      ...m, gabarras: m.gabarras.map((g, gi) => gi !== gabarraIdx ? g : {
        ...g, carros: [...g.carros, nuevoCarro]
      })
    }))
  }

  function quitarCarro(fincaId, gabarraIdx, carroIdx) {
    setMaritimosPorFinca(prev => prev.map(m => m.finca_id !== fincaId ? m : {
      ...m, gabarras: m.gabarras.map((g, gi) => gi !== gabarraIdx ? g : {
        ...g, carros: g.carros.filter((_, ci) => ci !== carroIdx)
      })
    }))
  }

  function setCarro(fincaId, gabarraIdx, carroIdx, field, value) {
    setMaritimosPorFinca(prev => prev.map(m => m.finca_id !== fincaId ? m : {
      ...m, gabarras: m.gabarras.map((g, gi) => gi !== gabarraIdx ? g : {
        ...g, carros: g.carros.map((c, ci) => ci !== carroIdx ? c : { ...c, [field]: value })
      })
    }))
  }

  // ---- Guardar ----
  async function guardar() {
    if (!form.cliente_id) { alert('El cliente es obligatorio'); return }
    if (!form.fecha) { alert('La fecha es obligatoria'); return }
    if (lbsTotal <= 0) { alert('Las lbs programadas son obligatorias'); return }

    setLoading(true)

    // Construir finca_id (primera finca) y fincas_adicionales (resto)
    const finca_id = fincasList[0]?.finca_id || null
    const piscina_id = fincasList[0]?.piscinas?.[0]?.id || null
    const fincasAdicionales = fincasList.slice(1).map(f => ({
      finca_id: f.finca_id,
      finca_nombre: f.finca_nombre,
      piscinas: f.piscinas,
      piscina_id: f.piscinas?.[0]?.id || null,
      piscina_numero: f.piscinas?.[0]?.numero || null,
      lbs_programadas: parseFloat(f.lbs_programadas) || 0,
    }))

    const { data: despacho, error } = await supabaseCL.from('despachos').insert({
      aguaje_id: aguajeId,
      cliente_id: form.cliente_id,
      finca_id,
      piscina_id,
      fincas_adicionales: fincasAdicionales,
      finca_principal_lbs: parseFloat(fincasList[0]?.lbs_programadas) || null,
      fecha: form.fecha,
      lbs_programadas: lbsTotal,
      bins_programados: bins,
      observacion: form.observacion || null,
      no_programado: false,
      tipo_despacho: form.tipo_despacho || 'normal',
      destino_externo: form.destino_externo || null,
      muelle: form.muelle || null,
      piscinas_externo: form.piscinas_externo || null,
      ingresado_por: perfil?.id,
      estado: 'planificado',
    }).select().single()

    if (error) { alert('Error al guardar: ' + error.message); setLoading(false); return }

    // Guardar gabarras y carros
    const fallos = []
    for (const maritimo of maritimosPorFinca) {
      for (const g of maritimo.gabarras) {
        const lbsGabarra = g.carros.reduce((s, c) => s + (parseFloat(c.lbs_programadas) || 0), 0)
        const { data: dtGabarra, error: errorGabarra } = await supabaseCL.from('despacho_transportistas').insert({
          despacho_id: despacho.id,
          gabarra_id: g.gabarra_id,
          tipo: 'maritimo',
          lbs_programadas: lbsGabarra,
          observacion: g.observacion || null,
        }).select().single()
        if (errorGabarra) fallos.push('Gabarra: ' + errorGabarra.message)

        if (dtGabarra && g.carros?.length) {
          const { error: errorCarros } = await supabaseCL.from('despacho_transportistas').insert(g.carros.map(c => ({
            despacho_id: despacho.id,
            transportista_id: c.transportista_id || null,
            tipo: 'maritimo_carro',
            chofer_nombre_despacho: c.chofer_nombre_despacho || null,
            placa_despacho: placaParaGuardar(c.placa_despacho, transportistas.find(t => t.id === c.transportista_id)?.placa),
            finca_id: c.finca_id || null,
            piscina_id: c.piscina_id || null,
            bins_total: parseInt(c.bins) || 0,
            lbs_programadas: parseFloat(c.lbs_programadas) || 0,
            sacos_hielo: parseInt(c.sacos_hielo) || 0,
            sellos_cable: parseInt(c.sellos_cable) || 0,
            sellos_plastico: parseInt(c.sellos_plastico) || 0,
            sello_botella: parseInt(c.sello_botella) || 0,
            fajas: parseInt(c.fajas) || 0,
            kavetas_caladas: parseInt(c.kavetas_caladas) || 0,
            kavetas_conicas: parseInt(c.kavetas_conicas) || 0,
            meta_entregado: parseInt(c.meta_entregado) || 0,
            sal_entregada: parseInt(c.sal_entregada) || 0,
            gabarra_parent_id: dtGabarra.id,
            observacion: c.observacion || null,
          })))
          if (errorCarros) fallos.push('Carros: ' + errorCarros.message)
        }
      }
    }

    if (fallos.length) alert('El despacho se creó, pero esto NO se guardó:\n' + fallos.join('\n') + '\n\nÁbrelo y agrega la gabarra otra vez. No crees el despacho de nuevo.')

    setLoading(false)
    navigate('/')
  }

  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '13px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }
  const hoy = new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' })

  const todosCarros = maritimosPorFinca.flatMap(m => m.gabarras.flatMap(g => g.carros))
  const totalMateriales = {
    bins: todosCarros.reduce((s, c) => s + (parseInt(c.bins) || 0), 0),
    sacos_hielo: todosCarros.reduce((s, c) => s + (parseInt(c.sacos_hielo) || 0), 0),
    sellos_cable: todosCarros.reduce((s, c) => s + (parseInt(c.sellos_cable) || 0), 0),
    sellos_plastico: todosCarros.reduce((s, c) => s + (parseInt(c.sellos_plastico) || 0), 0),
    sello_botella: todosCarros.reduce((s, c) => s + (parseInt(c.sello_botella) || 0), 0),
    fajas: todosCarros.reduce((s, c) => s + (parseInt(c.fajas) || 0), 0),
    kavetas_caladas: todosCarros.reduce((s, c) => s + (parseInt(c.kavetas_caladas) || 0), 0),
    kavetas_conicas: todosCarros.reduce((s, c) => s + (parseInt(c.kavetas_conicas) || 0), 0),
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      {/* Header */}
      <div style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" style={{ height: '32px', width: 'auto', objectFit: 'contain', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>Nuevo despacho</div>
            <div style={{ color: '#85B7EB', fontSize: '12px' }}>Temporada caliente — {hoy}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={() => window.location.href = 'https://costamarket-hub.vercel.app/hub'}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>← Hub</button>
          <button onClick={() => navigate('/')}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
        </div>
      </div>

      <div style={{ padding: '20px', maxWidth: '900px', margin: '0 auto' }}>
        <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>

          {/* Header planificacion */}
          <div style={{ background: '#f0f9ff', borderTop: '0.5px solid #bae6fd', padding: '10px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#0369a1' }}>Planificacion</div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button onClick={() => set('tipo_despacho', 'normal')}
                style={{ padding: '4px 12px', borderRadius: '20px', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: '500', background: form.tipo_despacho !== 'externo' ? '#0369a1' : '#e5e7eb', color: form.tipo_despacho !== 'externo' ? '#fff' : '#374151' }}>
                Normal
              </button>
              <button onClick={() => set('tipo_despacho', 'externo')}
                style={{ padding: '4px 12px', borderRadius: '20px', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: '500', background: form.tipo_despacho === 'externo' ? '#854F0B' : '#e5e7eb', color: form.tipo_despacho === 'externo' ? '#fff' : '#374151' }}>
                Servicio Externo
              </button>
            </div>
          </div>

          {/* Cliente + Fecha */}
          <div style={{ padding: '16px', display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
            <div>
              <label style={lbl}>Cliente *</label>
              <SearchSelect options={clientes} value={form.cliente_id} onChange={v => { set('cliente_id', v); setMostrandoNuevoCliente(false) }} placeholder="Buscar cliente..." renderOption={c => c.nombre} renderValue={c => c.nombre} />
              <button onClick={() => setMostrandoNuevoCliente(v => !v)}
                style={{ background: 'none', border: 'none', color: '#0369a1', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
                {mostrandoNuevoCliente ? 'Cancelar' : '+ Nuevo cliente'}
              </button>
              {mostrandoNuevoCliente && (
                <NuevoClienteInline
                  onGuardado={nuevo => { setClientes(prev => [...prev, nuevo]); set('cliente_id', nuevo.id); setMostrandoNuevoCliente(false) }}
                  onCancelar={() => setMostrandoNuevoCliente(false)} />
              )}
            </div>
            <div>
              <label style={lbl}>Fecha</label>
              <input type="date" style={inp} value={form.fecha} onChange={e => set('fecha', e.target.value)} />
            </div>
          </div>

          {/* Servicio externo */}
          {form.tipo_despacho === 'externo' && (
            <div style={{ padding: '0 16px 16px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
              <div><label style={lbl}>Origen (finca)</label><input style={inp} value={form.destino_externo} onChange={e => set('destino_externo', e.target.value)} placeholder="ej. Finca Las Palmas..." /></div>
              <div><label style={lbl}>Piscinas</label><input style={inp} value={form.piscinas_externo} onChange={e => set('piscinas_externo', e.target.value)} placeholder="ej. P.1, P.2, P.3..." /></div>
              <div><label style={lbl}>Muelle</label><input style={inp} value={form.muelle} onChange={e => set('muelle', e.target.value)} placeholder="ej. Muelle Jambelí..." /></div>
            </div>
          )}

          {/* Fincas unificadas */}
          {form.tipo_despacho !== 'externo' && (
            <div style={{ margin: '0 16px 16px', background: '#f0f4f8', borderRadius: '8px', padding: '12px 14px' }}>
              <div style={{ fontSize: '11px', fontWeight: '600', color: '#022847', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Fincas y piscinas</div>

              {fincasList.length > 0 && (
                <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '8px', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ background: '#022847' }}>
                      {['Finca', 'Piscinas', 'Lbs programadas', ''].map((h, i) => (
                        <th key={i} style={{ padding: '7px 10px', color: '#B5D4F4', fontWeight: '600', fontSize: '10px', textAlign: i === 2 ? 'right' : 'left' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {fincasList.map((f, i) => (
                      <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#f8faff', borderBottom: '0.5px solid #e5e7eb' }}>
                        <td style={{ padding: '8px 10px', fontWeight: '600', color: '#022847' }}>{f.finca_nombre}</td>
                        <td style={{ padding: '8px 10px', color: '#374151' }}>
                          {f.piscinas.length > 0
                            ? f.piscinas.map(p => `P.${p.numero}`).join(', ')
                            : <span style={{ color: '#9ca3af', fontStyle: 'italic' }}>Sin piscinas</span>}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: '500' }}>
                          {f.lbs_programadas ? parseFloat(f.lbs_programadas).toLocaleString() : <span style={{ color: '#9ca3af' }}>—</span>}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                          <button onClick={() => quitarFinca(f.finca_id)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '2px 8px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                        </td>
                      </tr>
                    ))}
                    <tr style={{ background: '#f0f4f8', borderTop: '1px solid #e5e7eb' }}>
                      <td colSpan={2} style={{ padding: '8px 10px', fontSize: '11px', color: '#6b7280', fontWeight: '500' }}>Total calculado</td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: '700', color: '#022847' }}>{lbsAutoCalculado.toLocaleString()}</td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              )}

              {agregandoFinca ? (
                <div style={{ background: '#fff', borderRadius: '8px', padding: '12px', border: '0.5px solid #B5D4F4', marginBottom: '8px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                    <div>
                      <label style={lbl}>Finca *</label>
                      <SearchSelect
                        options={fincas.filter(f => !fincasList.find(fl => fl.finca_id === f.id))}
                        value={fincaForm.finca_id}
                        onChange={v => {
                          setFincaForm(f => ({ ...f, finca_id: v, piscinas: [] }))
                          cargarPiscinasDeFinca(v)
                        }}
                        placeholder="Buscar finca..."
                        renderOption={f => f.nombre}
                        renderValue={f => f.nombre} />
                    </div>
                    <div>
                      <label style={lbl}>Piscinas</label>
                      <SearchSelect
                        options={(piscinasPorFinca[fincaForm.finca_id] || []).filter(p => !fincaForm.piscinas.find(s => s.id === p.id))}
                        value=""
                        onChange={v => agregarPiscinaAFincaForm(v)}
                        placeholder="Agregar piscina..."
                        renderOption={p => `P.${p.numero}`}
                        renderValue={p => `P.${p.numero}`}
                        disabled={!fincaForm.finca_id} />
                      {fincaForm.piscinas.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                          {fincaForm.piscinas.map(p => (
                            <div key={p.id} style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                              P.{p.numero}
                              <button onClick={() => setFincaForm(f => ({ ...f, piscinas: f.piscinas.filter(x => x.id !== p.id) }))} style={{ background: 'none', border: 'none', color: '#0C447C', cursor: 'pointer', fontSize: '11px', padding: '0' }}>✕</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div>
                      <label style={lbl}>Lbs programadas</label>
                      <input type="number" style={inp} value={fincaForm.lbs_programadas} onChange={e => setFincaForm(f => ({ ...f, lbs_programadas: e.target.value }))} placeholder="ej. 22000" />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button onClick={agregarFinca} style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Agregar finca</button>
                    <button onClick={() => { setAgregandoFinca(false); setFincaForm({ finca_id: '', piscinas: [], lbs_programadas: '' }) }} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '7px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setAgregandoFinca(true)} style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>+ Agregar finca</button>
              )}

              {/* Lbs total editable */}
              {fincasList.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '12px', paddingTop: '12px', borderTop: '0.5px solid #e5e7eb' }}>
                  <div>
                    <label style={lbl}>Lbs totales (editable si difiere)</label>
                    <input type="number" style={inp} value={form.lbs_programadas !== '' ? form.lbs_programadas : lbsAutoCalculado || ''} onChange={e => set('lbs_programadas', e.target.value)} placeholder={lbsAutoCalculado > 0 ? lbsAutoCalculado.toString() : 'calculado'} />
                  </div>
                  <div>
                    <label style={lbl}>Bins (auto, corregible)</label>
                    <input type="number" style={inp} value={bins || ''} onChange={e => set('bins_programados', e.target.value)} placeholder="calculado" />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Lbs/bins para servicio externo */}
          {form.tipo_despacho === 'externo' && (
            <div style={{ padding: '0 16px 16px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={lbl}>Lbs programadas</label>
                <input type="number" style={inp} value={form.lbs_programadas} onChange={e => set('lbs_programadas', e.target.value)} placeholder="ej. 10000" />
              </div>
              <div>
                <label style={lbl}>Bins (auto, corregible)</label>
                <input type="number" style={inp} value={bins || ''} onChange={e => set('bins_programados', e.target.value)} placeholder="calculado" />
              </div>
            </div>
          )}

          {/* Planificación marítima por finca */}
          {form.tipo_despacho !== 'externo' && fincasList.length > 0 && (
            <div style={{ margin: '0 16px 16px' }}>
              <div style={{ fontSize: '11px', fontWeight: '600', color: '#022847', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Planificación marítima</div>

              {maritimosPorFinca.map(maritimo => {
                const finca = fincasList.find(f => f.finca_id === maritimo.finca_id)
                if (!finca) return null
                return (
                  <div key={maritimo.finca_id} style={{ background: '#f0f4f8', borderRadius: '8px', padding: '12px 14px', marginBottom: '10px', border: '0.5px solid #B5D4F4' }}>
                    {/* Header finca */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                      <div>
                        <span style={{ fontSize: '13px', fontWeight: '700', color: '#022847' }}>{finca.finca_nombre}</span>
                        {finca.piscinas.length > 0 && <span style={{ marginLeft: '8px', fontSize: '11px', color: '#6b7280' }}>{finca.piscinas.map(p => `P.${p.numero}`).join(', ')}</span>}
                        {finca.lbs_programadas && <span style={{ marginLeft: '8px', background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>{parseFloat(finca.lbs_programadas).toLocaleString()} lbs</span>}
                      </div>
                      <button
                        onClick={() => { setAgregandoGabarraFinca(maritimo.finca_id); setGabarraForm({ gabarra_id: '', observacion: '' }) }}
                        style={{ background: '#022847', color: '#fff', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                        + Gabarra
                      </button>
                    </div>

                    {/* Form agregar gabarra */}
                    {agregandoGabarraFinca === maritimo.finca_id && (
                      <div style={{ background: '#fff', borderRadius: '8px', padding: '12px', border: '0.5px solid #B5D4F4', marginBottom: '10px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                          <div>
                            <label style={lbl}>Gabarra / bote *</label>
                            <SearchSelect options={gabarras} value={gabarraForm.gabarra_id} onChange={v => { setGabarraForm(f => ({ ...f, gabarra_id: v })); setMostrandoNuevaGabarraND(false) }} placeholder="Buscar gabarra..." renderOption={g => g.nombre} renderValue={g => g.nombre} />
                            <button onClick={() => setMostrandoNuevaGabarraND(v => !v)} style={{ background: 'none', border: 'none', color: '#022847', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
                              {mostrandoNuevaGabarraND ? 'Cancelar' : '+ Nueva gabarra'}
                            </button>
                            {mostrandoNuevaGabarraND && (
                              <NuevaGabarraInline
                                onGuardado={nueva => { setGabarras(prev => [...prev, nueva]); setGabarraForm(f => ({ ...f, gabarra_id: nueva.id })); setMostrandoNuevaGabarraND(false) }}
                                onCancelar={() => setMostrandoNuevaGabarraND(false)} />
                            )}
                          </div>
                          <div>
                            <label style={lbl}>Observacion</label>
                            <input type="text" style={inp} value={gabarraForm.observacion} onChange={e => setGabarraForm(f => ({ ...f, observacion: e.target.value }))} placeholder="ej. Pesca en la madrugada" />
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button onClick={() => agregarGabarraAFinca(maritimo.finca_id)} style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Agregar gabarra</button>
                          <button onClick={() => setAgregandoGabarraFinca(null)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '7px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
                        </div>
                      </div>
                    )}

                    {/* Gabarras de esta finca */}
                    {maritimo.gabarras.length === 0 && agregandoGabarraFinca !== maritimo.finca_id && (
                      <div style={{ fontSize: '12px', color: '#9ca3af', fontStyle: 'italic' }}>Sin gabarras agregadas</div>
                    )}

                    {maritimo.gabarras.map((g, gi) => (
                      <div key={gi} style={{ background: '#E6F1FB', border: '0.5px solid #B5D4F4', borderRadius: '8px', padding: '12px', marginBottom: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                          <div>
                            <span style={{ fontSize: '13px', fontWeight: '600', color: '#042C53' }}>{g.nombre}</span>
                            {g.observacion && <span style={{ marginLeft: '8px', fontSize: '11px', color: '#d97706', fontStyle: 'italic' }}>⚠ {g.observacion}</span>}
                            {g.carros.length > 0 && <span style={{ marginLeft: '8px', background: '#B5D4F4', color: '#042C53', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>{g.carros.length} carro{g.carros.length !== 1 ? 's' : ''}</span>}
                          </div>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button onClick={() => agregarCarro(maritimo.finca_id, gi)} style={{ background: '#0C447C', color: '#fff', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>+ Carro</button>
                            <button onClick={() => quitarGabarra(maritimo.finca_id, gi)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '3px 8px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                          </div>
                        </div>

                        {g.carros.map((carro, ci) => (
                          <div key={ci} style={{ background: '#fff', border: '0.5px solid #B5D4F4', borderRadius: '6px', padding: '10px', marginBottom: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                              <span style={{ fontSize: '11px', fontWeight: '600', color: '#0C447C', textTransform: 'uppercase' }}>Carro {ci + 1}</span>
                              <button onClick={() => quitarCarro(maritimo.finca_id, gi, ci)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '2px 7px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '8px' }}>
                              <div>
                                <label style={lbl}>Transportista</label>
                                <SearchSelect
                                  options={transportistas}
                                  value={carro.transportista_id || ''}
                                  onChange={v => { const t = transportistas.find(x => x.id === v); setCarro(maritimo.finca_id, gi, ci, 'transportista_id', v); setCarro(maritimo.finca_id, gi, ci, 'chofer_nombre_despacho', t?.chofer_nombre || ''); setCarro(maritimo.finca_id, gi, ci, 'placa_despacho', t?.placa || '') }}
                                  placeholder="Buscar placa..."
                                  renderOption={t => `${t.placa} — ${t.chofer_nombre}`}
                                  renderValue={t => t.placa} />
                                <button onClick={() => setCarro(maritimo.finca_id, gi, ci, 'mostrandoNuevaPlaca', !carro.mostrandoNuevaPlaca)} style={{ background: 'none', border: 'none', color: '#022847', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
                                  {carro.mostrandoNuevaPlaca ? 'Cancelar' : '+ Nueva placa'}
                                </button>
                                {carro.mostrandoNuevaPlaca && (
                                  <NuevaPlacaInline
                                    onGuardado={nuevo => { setTransportistas(prev => [...prev, nuevo]); setCarro(maritimo.finca_id, gi, ci, 'transportista_id', nuevo.id); setCarro(maritimo.finca_id, gi, ci, 'chofer_nombre_despacho', nuevo.chofer_nombre); setCarro(maritimo.finca_id, gi, ci, 'placa_despacho', nuevo.placa || ''); setCarro(maritimo.finca_id, gi, ci, 'mostrandoNuevaPlaca', false) }}
                                    onCancelar={() => setCarro(maritimo.finca_id, gi, ci, 'mostrandoNuevaPlaca', false)} />
                                )}
                              </div>
                              <div>
                                <label style={lbl}>Nombre chofer</label>
                                <input style={inp} value={carro.chofer_nombre_despacho || ''} onChange={e => setCarro(maritimo.finca_id, gi, ci, 'chofer_nombre_despacho', e.target.value)} placeholder="Nombre en este despacho..." />
                                <label style={{ ...lbl, marginTop: '6px' }}>Placa en este viaje</label>
                                <input style={inp} value={carro.placa_despacho || ''} onChange={e => setCarro(maritimo.finca_id, gi, ci, 'placa_despacho', e.target.value.toUpperCase())} placeholder="Placa del carro que va..." />
                              </div>
                              <div>
                                <label style={lbl}>Piscina</label>
                                <SearchSelect
                                  options={piscinasPorFinca[maritimo.finca_id] || finca.piscinas}
                                  value={carro.piscina_id || ''}
                                  onChange={v => setCarro(maritimo.finca_id, gi, ci, 'piscina_id', v)}
                                  placeholder="Piscina..."
                                  renderOption={p => `P.${p.numero}`}
                                  renderValue={p => `P.${p.numero}`} />
                              </div>
                              <div>
                                <label style={lbl}>Lbs programadas</label>
                                <input type="number" style={inp} value={carro.lbs_programadas || ''} onChange={e => { const lbs = parseFloat(e.target.value) || 0; const b = lbs ? Math.ceil(lbs / 1000) : 0; setCarro(maritimo.finca_id, gi, ci, 'lbs_programadas', e.target.value); setCarro(maritimo.finca_id, gi, ci, 'bins', b); if (!carro.sacos_hielo_manual) setCarro(maritimo.finca_id, gi, ci, 'sacos_hielo', b * multiplicador); if (!carro.sellos_cable_manual) setCarro(maritimo.finca_id, gi, ci, 'sellos_cable', cableAuto(b, carro.sellos_plastico, carro.sellos_cable_pedido)) }} placeholder="0" />
                              </div>
                              <div>
                                <label style={lbl}>Bins (auto)</label>
                                <input type="number" style={inp} value={carro.bins || ''} onChange={e => { const b = parseInt(e.target.value) || 0; setCarro(maritimo.finca_id, gi, ci, 'bins', e.target.value); if (!carro.sacos_hielo_manual) setCarro(maritimo.finca_id, gi, ci, 'sacos_hielo', b * multiplicador); if (!carro.sellos_cable_manual) setCarro(maritimo.finca_id, gi, ci, 'sellos_cable', cableAuto(b, carro.sellos_plastico, carro.sellos_cable_pedido)) }} placeholder="0" />
                              </div>
                            </div>
                            {/* Materiales */}
                            <div style={{ background: '#EAF3DE', borderRadius: '6px', padding: '10px' }}>
                              <div style={{ fontSize: '10px', fontWeight: '600', color: '#27500A', textTransform: 'uppercase', marginBottom: '8px' }}>Materiales</div>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                                {[
                                  { label: 'Sacos hielo', field: 'sacos_hielo' },
                                  { label: 'Sellos cable', field: 'sellos_cable' },
                                  { label: 'Sellos plastico', field: 'sellos_plastico' },
                                  { label: 'Sellos botella', field: 'sello_botella' },
                                  { label: 'Fajas', field: 'fajas' },
                                  { label: 'Kavetas caladas', field: 'kavetas_caladas' },
                                  { label: 'Kavetas conicas', field: 'kavetas_conicas' },
                                  { label: 'Metabisulfito (kg)', field: 'meta_entregado' },
                                  { label: 'Sal (kg)', field: 'sal_entregada' },
                                ].map(({ label, field }) => {
                                  const esAuto = field === 'sacos_hielo' || field === 'sellos_cable'
                                  const manual = carro[field + '_manual']
                                  const bins = parseInt(carro.bins) || 0
                                  return (
                                  <div key={field}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px', minHeight: '15px' }}>
                                      <label style={{ fontSize: '10px', color: '#3B6D11', fontWeight: '500' }}>{label}</label>
                                      {esAuto && (
                                        <span style={{ display: 'inline-flex', border: '1px solid #cbd5e1', borderRadius: '5px', overflow: 'hidden' }}>
                                          <button type="button" onClick={() => { setCarro(maritimo.finca_id, gi, ci, field + '_manual', false); setCarro(maritimo.finca_id, gi, ci, field, field === 'sacos_hielo' ? bins * multiplicador : cableAuto(bins)); if (field === 'sellos_cable') setCarro(maritimo.finca_id, gi, ci, 'sellos_cable_pedido', true) }} style={{ padding: '0 5px', fontSize: '8px', border: 'none', cursor: 'pointer', fontWeight: '600', background: !manual ? '#022847' : '#fff', color: !manual ? '#fff' : '#64748b' }}>Auto</button>
                                          <button type="button" onClick={() => setCarro(maritimo.finca_id, gi, ci, field + '_manual', true)} style={{ padding: '0 5px', fontSize: '8px', border: 'none', cursor: 'pointer', fontWeight: '600', background: manual ? '#022847' : '#fff', color: manual ? '#fff' : '#64748b' }}>Manual</button>
                                        </span>
                                      )}
                                    </div>
                                    <input type="number" style={{ ...inp, background: (esAuto && !manual) ? '#eef2f6' : '#fff' }} value={carro[field] || ''} disabled={esAuto && !manual}
                                      onChange={e => { setCarro(maritimo.finca_id, gi, ci, field, e.target.value); if (esAuto) setCarro(maritimo.finca_id, gi, ci, field + '_manual', true); if (field === 'sellos_plastico') { setCarro(maritimo.finca_id, gi, ci, 'sellos_cable_pedido', false); if (!carro.sellos_cable_manual) setCarro(maritimo.finca_id, gi, ci, 'sellos_cable', cableAuto(carro.bins, e.target.value)) } }} placeholder="0" />
                                  </div>
                                  )
                                })}
                              </div>
                              <div style={{ marginTop: '8px' }}>
                                <label style={{ display: 'block', fontSize: '10px', color: '#3B6D11', marginBottom: '2px', fontWeight: '500' }}>Observacion</label>
                                <input type="text" style={inp} value={carro.observacion || ''} onChange={e => setCarro(maritimo.finca_id, gi, ci, 'observacion', e.target.value)} placeholder="Notas del carro..." />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          )}

          {/* Resumen materiales total */}
          {todosCarros.length > 0 && (
            <div style={{ margin: '0 16px 16px', background: '#EAF3DE', borderRadius: '8px', padding: '12px 14px' }}>
              <div style={{ fontSize: '11px', fontWeight: '600', color: '#27500A', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Total materiales — {totalMateriales.bins} bins · {todosCarros.length} carros
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {[
                  { label: 'Sacos hielo', value: totalMateriales.sacos_hielo },
                  { label: 'Sellos cable', value: totalMateriales.sellos_cable },
                  { label: 'Sellos plastico', value: totalMateriales.sellos_plastico },
                  { label: 'Sellos botella', value: totalMateriales.sello_botella },
                  { label: 'Fajas', value: totalMateriales.fajas },
                  { label: 'Kavetas caladas', value: totalMateriales.kavetas_caladas },
                  { label: 'Kavetas conicas', value: totalMateriales.kavetas_conicas },
                ].filter(x => x.value > 0).map((x, i) => (
                  <div key={i} style={{ background: '#fff', padding: '4px 10px', borderRadius: '20px', fontSize: '11px' }}>
                    <span style={{ color: '#3B6D11' }}>{x.label}: </span>
                    <span style={{ fontWeight: '500', color: '#27500A' }}>{x.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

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
