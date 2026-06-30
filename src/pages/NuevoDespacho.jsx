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

function NuevoClienteInline({ onGuardado, onCancelar }) {
  const [nombre, setNombre] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }

  async function guardar() {
    if (!nombre.trim()) { setError('Nombre es obligatorio'); return }
    setSaving(true); setError('')
    const { data: nuevo, error: err } = await supabaseCL.from('clientes').insert({
      nombre: nombre.toUpperCase().trim(), activo: true
    }).select().single()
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
  const [piscinas, setPiscinas] = useState([])
  const [loading, setLoading] = useState(false)
  const mesActual = new Date().getMonth() + 1
  const [multiplicador, setMultiplicador] = useState(mesActual >= 2 && mesActual <= 5 ? 23 : 22)
  const [mostrandoNuevoCliente, setMostrandoNuevoCliente] = useState(false)

  const [gabarrasSeleccionadas, setGabarrasSeleccionadas] = useState([])
  const [agregandoBote, setAgregandoBote] = useState(false)
  const [boteForm, setBoteForm] = useState({ gabarra_id: '', finca_id: '', piscina_id: '', lbs_programadas: '', observacion: '' })
  const [piscinasBote, setPiscinasBote] = useState([])

  const [transportistasMaritimos, setTransportistasMaritimos] = useState([])
  const [piscinasPorFincaCarro, setPiscinasPorFincaCarro] = useState({})

  const [fincasAdicionales, setFincasAdicionales] = useState([])
  const [agregandoFinca, setAgregandoFinca] = useState(false)
  const [fincaForm, setFincaForm] = useState({ finca_id: '', piscina_id: '' })
  const [piscinasFinca, setPiscinasFinca] = useState([])

  const [mostrandoNuevaPlacaND, setMostrandoNuevaPlacaND] = useState(false)
  const [mostrandoNuevaGabarraND, setMostrandoNuevaGabarraND] = useState(false)

  const [form, setForm] = useState({
    fecha: new Date().toISOString().split('T')[0],
    lbs_programadas: '', bins_programados: '', sacos_hielo: '',
    sello_tipo: 'cable', sello_cantidad: '', sello_botella_cantidad: 0,
    faja_cantidad: 0, kavetas_caladas: 0, kavetas_conicas: 0,
    meta_entregado: 0, sal_entregada: 0, observacion: '', motivo_no_programado: '',
    tipo_despacho: 'normal',
    destino_externo: '', cliente_final_externo: '', gabarra_externa: '', muelle: '',
    piscinas_externo: '',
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

  useEffect(() => {
    setGabarrasSeleccionadas(prev => prev.map(g => ({
      ...g,
      carros: (g.carros || []).map(c => ({
        ...c,
        sacos_hielo: c.bins ? (parseInt(c.bins) || 0) * multiplicador : c.sacos_hielo
      }))
    })))
  }, [multiplicador])

  async function cargarCatalogos() {
    const [g, t, c, fi] = await Promise.all([
      supabaseCL.from('gabarras').select('id, nombre').eq('activa', true).order('nombre'),
      supabaseCL.from('transportistas').select('id, placa, chofer_nombre').eq('activo', true).order('chofer_nombre'),
      supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
      supabaseCL.from('fincas').select('id, nombre').eq('activa', true).order('nombre'),
    ])
    const fincasData = fi.data || []
    setGabarras(g.data || [])
    setTransportistas(t.data || [])
    setClientes(c.data || [])
    setFincas(fincasData)
  }

  async function cargarPiscinas(fincaId) {
    const { data } = await supabaseCL.from('piscinas').select('id, numero').eq('finca_id', fincaId).eq('activa', true)
    setPiscinas((data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)))
  }


  function set(field, value) { setForm(f => ({ ...f, [field]: value })) }

  function agregarBote() {
    if (!boteForm.gabarra_id) { alert('Selecciona una gabarra'); return }
    const g = gabarras.find(x => x.id === boteForm.gabarra_id)
    setGabarrasSeleccionadas(prev => [...prev, {
      gabarra_id: boteForm.gabarra_id,
      nombre: g?.nombre,
      lbs_programadas: parseFloat(boteForm.lbs_programadas) || 0,
      observacion: boteForm.observacion || '',
      carros: []
    }])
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
  const [piscinasAdicSeleccionadas, setPiscinasAdicSeleccionadas] = useState([])
  const [piscinasAdicFinca, setPiscinasAdicFinca] = useState([])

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
      piscinas: piscinasAdicSeleccionadas,
      piscina_id: piscinasAdicSeleccionadas[0]?.id || null,
      piscina_numero: piscinasAdicSeleccionadas[0]?.numero || null,
    }])
    setFincaForm({ finca_id: '', piscina_id: '' })
    setPiscinasAdicSeleccionadas([])
    setAgregandoFinca(false)
  }

  function quitarFinca(i) { setFincasAdicionales(prev => prev.filter((_, idx) => idx !== i)) }

  async function guardar() {
    if (!form.lbs_programadas || !form.fecha || !form.cliente_id) { alert('Cliente, fecha y lbs son obligatorios'); return }
    setLoading(true)
    const { data: despacho, error } = await supabaseCL.from('despachos').insert({
      aguaje_id: aguajeId, programa_id: null,
      cliente_id: form.cliente_id, finca_id: form.finca_id || null, piscina_id: form.piscina_id || null,
      fincas_adicionales: fincasAdicionales.length > 0 ? fincasAdicionales : [],
      fecha: form.fecha, lbs_programadas: parseFloat(form.lbs_programadas), bins_programados: bins,
      sacos_hielo: parseInt(form.sacos_hielo) || 0, sello_tipo: form.sello_tipo || null,
      sello_cantidad: parseInt(form.sello_cantidad) || 0, sello_botella_cantidad: parseInt(form.sello_botella_cantidad) || 0,
      faja_cantidad: parseInt(form.faja_cantidad) || 0, kavetas_caladas: parseInt(form.kavetas_caladas) || 0,
      kavetas_conicas: parseInt(form.kavetas_conicas) || 0, meta_entregado: parseFloat(form.meta_entregado) || 0,
      sal_entregada: parseFloat(form.sal_entregada) || 0, observacion: form.observacion || null,
      no_programado: false, motivo_no_programado: null,
      tipo_despacho: form.tipo_despacho || 'normal',
      destino_externo: form.destino_externo || null,
      cliente_final_externo: form.cliente_final_externo || null,
      gabarra_externa: form.gabarra_externa || null,
      muelle: form.muelle || null,
      piscinas_externo: form.piscinas_externo || null,
      ingresado_por: perfil?.id, estado: 'planificado',
    }).select().single()
    if (error) { alert('Error al guardar: ' + error.message); setLoading(false); return }
    for (const g of gabarrasSeleccionadas) {
      const { data: dtGabarra } = await supabaseCL.from('despacho_transportistas').insert({
        despacho_id: despacho.id, gabarra_id: g.gabarra_id, tipo: 'maritimo',
        lbs_programadas: g.lbs_programadas || 0, observacion: g.observacion || null
      }).select().single()
      console.log('gabarra guardada:', dtGabarra, 'carros:', g.carros)
      if (dtGabarra && g.carros?.length) {
        await supabaseCL.from('despacho_transportistas').insert(g.carros.map(c => ({
          despacho_id: despacho.id,
          transportista_id: c.transportista_id || null,
          tipo: 'maritimo_carro',
          chofer_nombre_despacho: c.chofer_nombre_despacho || null,
          cliente_id: c.cliente_id || null,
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
          gabarra_parent_id: dtGabarra.id,
          observacion: c.observacion || null,
        })))
      }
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


          {/* Planificacion */}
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

          <div style={{ padding: '16px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
            <div>
              <label style={lbl}>{form.tipo_despacho === 'externo' ? 'Cliente / Destino *' : 'Cliente *'}</label>
              <SearchSelect options={clientes} value={form.cliente_id} onChange={v => { set('cliente_id', v); setMostrandoNuevoCliente(false) }} placeholder={form.tipo_despacho === 'externo' ? 'Buscar cliente / destino...' : 'Buscar cliente...'} renderOption={c => c.nombre} renderValue={c => c.nombre} />
              <button onClick={() => setMostrandoNuevoCliente(v => !v)}
                style={{ background: 'none', border: 'none', color: '#0369a1', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
                {mostrandoNuevoCliente ? 'Cancelar' : '+ Nuevo cliente'}
              </button>
              {mostrandoNuevoCliente && (
                <NuevoClienteInline
                  onGuardado={nuevo => {
                    setClientes(prev => [...prev, nuevo])
                    set('cliente_id', nuevo.id)
                    setMostrandoNuevoCliente(false)
                  }}
                  onCancelar={() => setMostrandoNuevoCliente(false)} />
              )}
            </div>
            {form.tipo_despacho !== 'externo' ? (
              <>
                <div>
                  <label style={lbl}>Finca origen (principal)</label>
                  <SearchSelect options={fincas} value={form.finca_id} onChange={v => set('finca_id', v)} placeholder="Buscar finca..." renderOption={f => f.nombre} renderValue={f => f.nombre} />
                </div>
                <div>
                  <label style={lbl}>Piscinas</label>
                  <SearchSelect
                    options={piscinasFinca.filter(p => !piscinasSeleccionadasFinca.find(s => s.id === p.id))}
                    value=""
                    onChange={v => agregarPiscinaFinca(v)}
                    placeholder="Agregar piscina..."
                    renderOption={p => `P.${p.numero}`}
                    renderValue={p => `P.${p.numero}`} />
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
              </>
            ) : (
              <>
                <div>
                  <label style={lbl}>Origen (finca)</label>
                  <input style={inp} value={form.destino_externo} onChange={e => set('destino_externo', e.target.value)} placeholder="ej. Finca Las Palmas..." />
                </div>
                <div>
                  <label style={lbl}>Piscinas</label>
                  <input style={inp} value={form.piscinas_externo} onChange={e => set('piscinas_externo', e.target.value)} placeholder="ej. P.1, P.2, P.3..." />
                </div>
              </>
            )}
            <div>
              <label style={lbl}>Fecha</label>
              <input type="date" style={inp} value={form.fecha} onChange={e => set('fecha', e.target.value)} />
            </div>
            {form.tipo_despacho === 'externo' && (
              <div>
                <label style={lbl}>Muelle</label>
                <input style={inp} value={form.muelle} onChange={e => set('muelle', e.target.value)} placeholder="ej. Muelle Jambelí..." />
              </div>
            )}
            <div>
              <label style={lbl}>Lbs programadas</label>
              <input type="number" style={inp} value={form.lbs_programadas} onChange={e => set('lbs_programadas', e.target.value)} placeholder="ej. 10000" />
            </div>
            <div>
              <label style={lbl}>Bins (auto, corregible)</label>
              <input type="number" inputMode="numeric" style={inp} value={bins || ''} onChange={e => set('bins_programados', e.target.value)} placeholder="calculado" />
            </div>
          </div>

          {form.tipo_despacho !== 'externo' && (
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
                        onChange={v => {
                          setFincaForm(f => ({ ...f, finca_id: v, piscina_id: '' }))
                          setPiscinasAdicSeleccionadas([])
                          if (v && !piscinasPorFincaCarro[v]) {
                            supabaseCL.from('piscinas').select('id, numero').eq('finca_id', v).eq('activa', true)
                              .then(({ data }) => setPiscinasPorFincaCarro(p => ({ ...p, [v]: (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)) })))
                          }
                        }}
                        placeholder="Buscar finca..."
                        renderOption={f => f.nombre}
                        renderValue={f => f.nombre}
                      />
                    </div>
                    <div>
                      <label style={lbl}>Piscinas</label>
                      <SearchSelect
                        options={(piscinasPorFincaCarro[fincaForm.finca_id] || []).filter(p => !piscinasAdicSeleccionadas.find(s => s.id === p.id))}
                        value=""
                        onChange={v => {
                          const p = (piscinasPorFincaCarro[fincaForm.finca_id] || []).find(x => x.id === v)
                          if (p) setPiscinasAdicSeleccionadas(prev => [...prev, { id: p.id, numero: parseInt(p.numero) }].sort((a, b) => a.numero - b.numero))
                        }}
                        placeholder="Agregar piscina..."
                        renderOption={p => `P.${p.numero}`}
                        renderValue={p => `P.${p.numero}`} />
                      {piscinasAdicSeleccionadas.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                          {piscinasAdicSeleccionadas.map(p => (
                            <div key={p.id} style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                              P.{p.numero}
                              <button onClick={() => setPiscinasAdicSeleccionadas(prev => prev.filter(x => x.id !== p.id))} style={{ background: 'none', border: 'none', color: '#0C447C', cursor: 'pointer', fontSize: '11px', padding: '0', lineHeight: 1 }}>✕</button>
                            </div>
                          ))}
                        </div>
                      )}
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
          )}

          {/* Gabarras con carros */}
          <div style={{ margin: '0 16px 16px', background: '#f0f4f8', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#022847', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Planificación marítima</div>
            {gabarrasSeleccionadas.map((g, gi) => (
              <div key={gi} style={{ background: '#E6F1FB', border: '0.5px solid #B5D4F4', borderRadius: '8px', padding: '12px', marginBottom: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <div>
                    <span style={{ fontSize: '13px', fontWeight: '600', color: '#042C53' }}>{g.nombre}</span>
                    {(() => {
                      const totalLbs = (g.carros || []).reduce((s, c) => s + (parseFloat(c.lbs_programadas) || 0), 0)
                      return totalLbs > 0 ? <span style={{ marginLeft: '8px', fontSize: '11px', color: '#0C447C' }}>{totalLbs.toLocaleString()} lbs</span> : null
                    })()}
                  </div>
                  <button onClick={() => quitarBote(gi)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '3px 8px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                </div>
                {(g.carros || []).map((carro, ci) => (
                  <div key={ci} style={{ background: '#fff', border: '0.5px solid #B5D4F4', borderRadius: '6px', padding: '10px', marginBottom: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <span style={{ fontSize: '11px', fontWeight: '600', color: '#0C447C', textTransform: 'uppercase' }}>Carro {ci + 1}</span>
                      <button onClick={() => setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.filter((_, idx) => idx !== ci) }))} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '2px 7px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '8px' }}>
                      <div>
                        <label style={lbl}>Placa</label>
                        <SearchSelect options={transportistas} value={carro.transportista_id || ''} onChange={v => { const t = transportistas.find(x => x.id === v); setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, transportista_id: v, chofer_nombre_despacho: t?.chofer_nombre || '', mostrandoNuevaPlaca: false }) })) }} placeholder="Buscar placa..." renderOption={t => `${t.placa} — ${t.chofer_nombre}`} renderValue={t => t.placa} />
                        <button onClick={() => setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, mostrandoNuevaPlaca: !c.mostrandoNuevaPlaca }) }))}
                          style={{ background: 'none', border: 'none', color: '#022847', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
                          {carro.mostrandoNuevaPlaca ? 'Cancelar' : '+ Nueva placa'}
                        </button>
                        {carro.mostrandoNuevaPlaca && (
                          <NuevaPlacaInline
                            onGuardado={nuevo => {
                              setTransportistas(prev => [...prev, nuevo])
                              setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, transportista_id: nuevo.id, chofer_nombre_despacho: nuevo.chofer_nombre, mostrandoNuevaPlaca: false }) }))
                            }}
                            onCancelar={() => setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, mostrandoNuevaPlaca: false }) }))} />
                        )}
                      </div>
                      <div><label style={lbl}>Nombre chofer</label><input style={inp} value={carro.chofer_nombre_despacho || ''} onChange={e => setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, chofer_nombre_despacho: e.target.value }) }))} placeholder="Nombre en este despacho..." /></div>
                      <div><label style={lbl}>Cliente</label><SearchSelect options={clientes} value={carro.cliente_id || ''} onChange={v => setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, cliente_id: v }) }))} placeholder="Buscar cliente..." renderOption={c => c.nombre} renderValue={c => c.nombre} /></div>
                      <div><label style={lbl}>Finca / Origen</label>
                        {form.tipo_despacho === 'externo'
                          ? <input style={inp} value={carro.origen_externo || ''} onChange={e => setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, origen_externo: e.target.value }) }))} placeholder="Finca origen..." />
                          : <SearchSelect options={fincas} value={carro.finca_id || ''} onChange={v => { setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, finca_id: v, piscina_id: '' }) })); if (v && !piscinasPorFincaCarro[v]) { supabaseCL.from('piscinas').select('id, numero').eq('finca_id', v).eq('activa', true).then(({ data }) => setPiscinasPorFincaCarro(p => ({ ...p, [v]: (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)) }))) } }} placeholder="Buscar finca..." renderOption={f => f.nombre} renderValue={f => f.nombre} />
                        }
                      </div>
                      <div><label style={lbl}>Piscina</label>
                        {form.tipo_despacho === 'externo'
                          ? <input style={inp} value={carro.piscinas_externo || ''} onChange={e => setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, piscinas_externo: e.target.value }) }))} placeholder="ej. P.1, P.2..." />
                          : <SearchSelect options={piscinasPorFincaCarro[carro.finca_id] || []} value={carro.piscina_id || ''} onChange={v => setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, piscina_id: v }) }))} placeholder="Piscina..." renderOption={p => `P.${p.numero}`} renderValue={p => `P.${p.numero}`} />
                        }
                      </div>
                      <div><label style={lbl}>Lbs programadas</label><input type="number" style={inp} value={carro.lbs_programadas || ''} onChange={e => { const lbs = parseFloat(e.target.value) || 0; const b = lbs ? Math.ceil(lbs / 1000) : 0; setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, lbs_programadas: e.target.value, bins: b, sacos_hielo: b * multiplicador, sellos_cable: b * 4, sellos_plastico: 0 }) })) }} placeholder="0" /></div>
                      <div><label style={lbl}>Bins (auto)</label><input type="number" style={inp} value={carro.bins || ''} onChange={e => { const b = parseInt(e.target.value) || 0; setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, bins: e.target.value, sacos_hielo: b * multiplicador, sellos_cable: b * 4, sellos_plastico: 0 }) })) }} placeholder="0" /></div>
                    </div>
                    <div style={{ background: '#EAF3DE', borderRadius: '6px', padding: '10px', marginTop: '4px' }}>
                      <div style={{ fontSize: '10px', fontWeight: '600', color: '#27500A', textTransform: 'uppercase', marginBottom: '8px' }}>Materiales</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                        {[
                          { label: 'Sacos hielo', field: 'sacos_hielo' },
                          { label: 'Sellos cable', field: 'sellos_cable' },
                          { label: 'Sellos plástico', field: 'sellos_plastico' },
                          { label: 'Sellos botella', field: 'sello_botella' },
                          { label: 'Fajas', field: 'fajas' },
                          { label: 'Kavetas caladas', field: 'kavetas_caladas' },
                          { label: 'Kavetas cónicas', field: 'kavetas_conicas' },
                          { label: 'Metabisulfito (kg)', field: 'meta_entregado' },
                          { label: 'Sal (kg)', field: 'sal_entregada' },
                      ].map(({ label, field }) => (
                        <div key={field}>
                          <label style={{ display: 'block', fontSize: '10px', color: '#3B6D11', marginBottom: '2px', fontWeight: '500' }}>{label}</label>
                          <input type="number" style={inp} value={carro[field] || ''} onChange={e => setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, [field]: e.target.value }) }))} placeholder="0" />
                        </div>
                      ))}
                      </div>
                    </div>
                    <div style={{ marginTop: '4px' }}>
                        <label style={{ display: 'block', fontSize: '10px', color: '#3B6D11', marginBottom: '2px', fontWeight: '500' }}>Observacion</label>
                       <input type="text" style={inp} value={carro.observacion || ''} onChange={e => setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: x.carros.map((c, idx) => idx !== ci ? c : { ...c, observacion: e.target.value }) }))} placeholder="Notas del carro..." />
                    </div>
                  </div>
                ))}
                <button onClick={() => {
                  const nuevosCarros = [...(g.carros || []), { transportista_id: '', chofer_nombre_despacho: '', cliente_id: form.cliente_id || '', finca_id: form.tipo_despacho === 'externo' ? '' : (form.finca_id || ''), piscina_id: form.tipo_despacho === 'externo' ? '' : (piscinasSeleccionadasFinca.length === 1 ? piscinasSeleccionadasFinca[0].id : ''), origen_externo: form.tipo_despacho === 'externo' ? (form.destino_externo || '') : '', piscinas_externo: form.tipo_despacho === 'externo' ? (form.piscinas_externo || '') : '', bins: '', lbs_programadas: '', sacos_hielo: '', sellos_cable: '', sellos_plastico: '', sello_botella: '', fajas: '', kavetas_caladas: '', kavetas_conicas: '', meta_entregado: '', sal_entregada: '' }]
                  if (form.finca_id && !piscinasPorFincaCarro[form.finca_id]) {
                    supabaseCL.from('piscinas').select('id, numero').eq('finca_id', form.finca_id).eq('activa', true)
                      .then(({ data }) => setPiscinasPorFincaCarro(p => ({ ...p, [form.finca_id]: (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)) })))
                  }
                  const hayLbsIngresadas = (g.carros || []).some(c => parseFloat(c.lbs_programadas) > 0)
                  const lbsTotal = parseFloat(form.lbs_programadas) || 0
                  const carrosFinal = (lbsTotal > 0 && !hayLbsIngresadas)
                    ? nuevosCarros.map(c => {
                        const lbsPorCarro = Math.round(lbsTotal / nuevosCarros.length)
                        const binsPorCarro = Math.ceil(lbsPorCarro / 1000)
                        return { ...c, lbs_programadas: lbsPorCarro, bins: binsPorCarro, sacos_hielo: binsPorCarro * multiplicador, sellos_cable: binsPorCarro * 4, sellos_plastico: 0 }
                      })
                    : nuevosCarros
                  setGabarrasSeleccionadas(prev => prev.map((x, xi) => xi !== gi ? x : { ...x, carros: carrosFinal }))
                }}
                  style={{ background: '#0C447C', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', marginTop: '4px' }}>
                  + Agregar carro
                </button>
              </div>
            ))}
            {gabarrasSeleccionadas.length === 0 && <div style={{ fontSize: '12px', color: '#9ca3af', fontStyle: 'italic' }}>Sin gabarras agregadas</div>}
            {agregandoBote ? (
              <div style={{ background: '#fff', borderRadius: '8px', padding: '12px', border: '0.5px solid #B5D4F4', marginTop: '8px' }}>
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
                  <div style={{ gridColumn: 'span 2' }}>
                    <label style={lbl}>Observacion</label>
                    <input type="text" style={inp} value={boteForm.observacion} onChange={e => setBoteForm(f => ({ ...f, observacion: e.target.value }))} placeholder="ej. Pesca en la madrugada" />
                  </div>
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

          {/* Materiales */}
          {/* Resumen materiales total */}
          {gabarrasSeleccionadas.some(g => g.carros?.length > 0) && (() => {
            const todosCarros = gabarrasSeleccionadas.flatMap(g => g.carros || [])
            const total = {
              bins: todosCarros.reduce((s, c) => s + (parseInt(c.bins) || 0), 0),
              sacos_hielo: todosCarros.reduce((s, c) => s + (parseInt(c.sacos_hielo) || 0), 0),
              sellos_cable: todosCarros.reduce((s, c) => s + (parseInt(c.sellos_cable) || 0), 0),
              sellos_plastico: todosCarros.reduce((s, c) => s + (parseInt(c.sellos_plastico) || 0), 0),
              sello_botella: todosCarros.reduce((s, c) => s + (parseInt(c.sello_botella) || 0), 0),
              fajas: todosCarros.reduce((s, c) => s + (parseInt(c.fajas) || 0), 0),
              kavetas_caladas: todosCarros.reduce((s, c) => s + (parseInt(c.kavetas_caladas) || 0), 0),
              kavetas_conicas: todosCarros.reduce((s, c) => s + (parseInt(c.kavetas_conicas) || 0), 0),
              meta_entregado: todosCarros.reduce((s, c) => s + (parseInt(c.meta_entregado) || 0), 0),
              sal_entregada: todosCarros.reduce((s, c) => s + (parseInt(c.sal_entregada) || 0), 0),
            }
            return (
              <div style={{ margin: '0 16px 16px', background: '#EAF3DE', borderRadius: '8px', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', fontWeight: '600', color: '#27500A', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Total materiales — {total.bins} bins · {todosCarros.length} carros
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {[
                    { label: 'Sacos hielo', value: total.sacos_hielo },
                    { label: 'Sellos cable', value: total.sellos_cable },
                    { label: 'Sellos plástico', value: total.sellos_plastico },
                    { label: 'Sellos botella', value: total.sello_botella },
                    { label: 'Fajas', value: total.fajas },
                    { label: 'Kavetas caladas', value: total.kavetas_caladas },
                    { label: 'Kavetas cónicas', value: total.kavetas_conicas },
                    { label: 'Metabisulfito', value: total.meta_entregado },
                    { label: 'Sal (kg)', value: total.sal_entregada },
                  ].filter(x => x.value > 0).map((x, i) => (
                    <div key={i} style={{ background: '#fff', padding: '4px 10px', borderRadius: '20px', fontSize: '11px' }}>
                      <span style={{ color: '#3B6D11' }}>{x.label}: </span>
                      <span style={{ fontWeight: '500', color: '#27500A' }}>{x.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )
          })()}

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
