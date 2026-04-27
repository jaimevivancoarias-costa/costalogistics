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

function FormGuia({ despacho, onGuardado, onCancelar, transportistas, fincas, guia = null }) {
  const multiplicador = new Date().getMonth() + 1 >= 2 && new Date().getMonth() + 1 <= 5 ? 24 : 22
  const [form, setForm] = useState({
    numero_guia: guia?.numero_guia || '',
    transportista_id: guia?.transportista_id || '',
    finca_id: guia?.finca_id || despacho?.finca_id || '',
    piscina_id: guia?.piscina_id || despacho?.piscina_id || '',
    bins: guia?.bins || '',
    sacos_hielo: guia?.sacos_hielo || 0,
    sellos_cable: guia?.sellos_cable || 0,
    sellos_plastico: guia?.sellos_plastico || 0,
    sello_botella: guia?.sello_botella || 1,
    fajas: guia?.fajas || 0,
    kavetas_caladas: guia?.kavetas_caladas || 0,
    kavetas_conicas: guia?.kavetas_conicas || 0,
    meta_entregado: guia?.meta_entregado || 0,
    sal_entregada: guia?.sal_entregada || 0,
    // Devoluciones
    bins_devueltos: guia?.bins_devueltos || 0,
    kavetas_caladas_devueltas: guia?.kavetas_caladas_devueltas || 0,
    kavetas_conicas_devueltas: guia?.kavetas_conicas_devueltas || 0,
    sellos_devueltos: guia?.sellos_devueltos || 0,
    fajas_devueltas: guia?.fajas_devueltas || 0,
    sacos_hielo_devueltos: guia?.sacos_hielo_devueltos || 0,
    meta_devuelto: guia?.meta_devuelto || 0,
    sal_devuelta: guia?.sal_devuelta || 0,
    observacion: guia?.observacion || '',
  })
  const [piscinasLocal, setPiscinasLocal] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (form.bins) {
      const b = parseInt(form.bins)
      setForm(f => ({
        ...f,
        sacos_hielo: b * multiplicador,
        sellos_cable: f.sellos_plastico > 0 ? 0 : b * 4,
      }))
    }
  }, [form.bins])

  useEffect(() => {
    if (form.finca_id) {
      supabaseCL.from('piscinas').select('id, numero')
        .eq('finca_id', form.finca_id).eq('activa', true)
        .then(({ data }) => setPiscinasLocal((data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero))))
    }
  }, [form.finca_id])

  function set(f, v) { setForm(p => ({ ...p, [f]: v })) }

  async function guardar() {
    if (!form.numero_guia) { alert('El número de guía es obligatorio'); return }
    if (!form.transportista_id) { alert('Selecciona el transportista'); return }
    setLoading(true)
    const payload = {
      despacho_id: despacho.id,
      cliente_id: despacho.cliente_id,
      numero_guia: form.numero_guia,
      transportista_id: form.transportista_id || null,
      finca_id: form.finca_id || null,
      piscina_id: form.piscina_id || null,
      lbs_programadas: despacho.lbs_programadas,
      lbs_recibidas: null,
      bins: parseInt(form.bins) || 0,
      sacos_hielo: parseInt(form.sacos_hielo) || 0,
      sellos_cable: parseInt(form.sellos_cable) || 0,
      sellos_plastico: parseInt(form.sellos_plastico) || 0,
      sello_botella: parseInt(form.sello_botella) || 1,
      fajas: parseInt(form.fajas) || 0,
      kavetas_caladas: parseInt(form.kavetas_caladas) || 0,
      kavetas_conicas: parseInt(form.kavetas_conicas) || 0,
      meta_entregado: parseFloat(form.meta_entregado) || 0,
      sal_entregada: parseFloat(form.sal_entregada) || 0,
      bins_devueltos: parseInt(form.bins_devueltos) || 0,
      kavetas_caladas_devueltas: parseInt(form.kavetas_caladas_devueltas) || 0,
      kavetas_conicas_devueltas: parseInt(form.kavetas_conicas_devueltas) || 0,
      sellos_devueltos: parseInt(form.sellos_devueltos) || 0,
      fajas_devueltas: parseInt(form.fajas_devueltas) || 0,
      sacos_hielo_devueltos: parseInt(form.sacos_hielo_devueltos) || 0,
      meta_devuelto: parseFloat(form.meta_devuelto) || 0,
      sal_devuelta: parseFloat(form.sal_devuelta) || 0,
      observacion: form.observacion || null,
      estado: 'pendiente',
    }
    if (guia?.id) {
      await supabaseCL.from('guias').update(payload).eq('id', guia.id)
    } else {
      await supabaseCL.from('guias').insert(payload)
      // Actualizar estado despacho a despachado
      await supabaseCL.from('despachos').update({ estado: 'despachado' }).eq('id', despacho.id)
    }
    setLoading(false)
    onGuardado()
  }

  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '13px', background: '#fff', color: '#111827' }
  const inpG = { ...inp, padding: '10px', fontSize: '15px' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }
  const lblV = { ...lbl, color: '#0369a1' }
  const lblG = { ...lbl, color: '#3B6D11' }
  const lblR = { ...lbl, color: '#dc2626' }

  return (
    <div style={{ background: '#f0f9ff', border: '0.5px solid #bae6fd', borderRadius: '10px', padding: '16px', marginBottom: '12px' }}>
      <div style={{ fontSize: '12px', fontWeight: '600', color: '#0369a1', marginBottom: '14px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {guia ? 'Editar guía' : 'Nueva guía — Momento 2'}
      </div>

      {/* Info auto-llenada */}
      <div style={{ background: '#e0f2fe', borderRadius: '8px', padding: '10px 12px', marginBottom: '14px', fontSize: '12px', color: '#0369a1' }}>
        Cliente: <strong>{despacho.clientes?.nombre}</strong> · Lbs programadas: <strong>{despacho.lbs_programadas?.toLocaleString()}</strong>
      </div>

      {/* Datos principales */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginBottom: '14px' }}>
        <div>
          <label style={{ ...lblV, fontSize: '12px', marginBottom: '6px' }}>Número de guía *</label>
          <input style={{ ...inpG, borderColor: '#0369a1' }} value={form.numero_guia}
            onChange={e => set('numero_guia', e.target.value)} placeholder="ej. 11254" />
        </div>
        <div>
          <label style={{ ...lblV, fontSize: '12px', marginBottom: '6px' }}>Lbs recibidas</label>
          <input type="number" inputMode="numeric" style={inpG} value={form.lbs_recibidas}
            onChange={e => set('lbs_recibidas', e.target.value)} placeholder="0" />
        </div>
        <div>
          <label style={{ ...lblV, fontSize: '12px', marginBottom: '6px' }}>Bins</label>
          <input type="number" inputMode="numeric" style={inpG} value={form.bins}
            onChange={e => set('bins', e.target.value)} placeholder="ej. 10" />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
        <div>
          <label style={lblV}>Transportista terrestre *</label>
          <select style={inp} value={form.transportista_id} onChange={e => set('transportista_id', e.target.value)}>
            <option value="">Seleccionar...</option>
            {transportistas.map(t => <option key={t.id} value={t.id}>{t.chofer_nombre} — {t.placa}</option>)}
          </select>
        </div>
        <div>
          <label style={lblV}>Finca origen</label>
          <select style={inp} value={form.finca_id} onChange={e => set('finca_id', e.target.value)}>
            <option value="">Seleccionar...</option>
            {fincas.map(f => <option key={f.id} value={f.id}>{f.nombre}</option>)}
          </select>
        </div>
        <div>
          <label style={lblV}>Piscina</label>
          <select style={inp} value={form.piscina_id} onChange={e => set('piscina_id', e.target.value)}>
            <option value="">Seleccionar...</option>
            {piscinasLocal.map(p => <option key={p.id} value={p.id}>Piscina {p.numero}</option>)}
          </select>
        </div>
      </div>

      {/* Materiales */}
      <div style={{ background: '#EAF3DE', borderRadius: '8px', padding: '12px', marginBottom: '12px' }}>
        <div style={{ fontSize: '11px', fontWeight: '600', color: '#27500A', marginBottom: '10px', textTransform: 'uppercase' }}>Materiales usados</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
          <div><label style={lblG}>Sacos hielo (×{multiplicador})</label><input type="number" inputMode="numeric" style={inp} value={form.sacos_hielo} onChange={e => set('sacos_hielo', e.target.value)} /></div>
          <div>
            <label style={lblG}>Sellos cable</label>
            <input type="number" inputMode="numeric" style={inp} value={form.sellos_cable}
              onChange={e => { set('sellos_cable', e.target.value); if (parseInt(e.target.value) > 0) set('sellos_plastico', 0) }} />
          </div>
          <div>
            <label style={lblG}>Sellos plástico</label>
            <input type="number" inputMode="numeric" style={inp} value={form.sellos_plastico}
              onChange={e => { set('sellos_plastico', e.target.value); if (parseInt(e.target.value) > 0) set('sellos_cable', 0) }} />
          </div>
          <div><label style={lblG}>Sellos botella</label><input type="number" inputMode="numeric" style={inp} value={form.sello_botella} onChange={e => set('sello_botella', e.target.value)} /></div>
          <div><label style={lblG}>Fajas</label><input type="number" inputMode="numeric" style={inp} value={form.fajas} onChange={e => set('fajas', e.target.value)} /></div>
          <div><label style={lblG}>Kavetas caladas</label><input type="number" inputMode="numeric" style={inp} value={form.kavetas_caladas} onChange={e => set('kavetas_caladas', e.target.value)} /></div>
          <div><label style={lblG}>Kavetas cónicas</label><input type="number" inputMode="numeric" style={inp} value={form.kavetas_conicas} onChange={e => set('kavetas_conicas', e.target.value)} /></div>
          <div><label style={lblG}>Metabisulfito (kg)</label><input type="number" inputMode="numeric" style={inp} value={form.meta_entregado} onChange={e => set('meta_entregado', e.target.value)} /></div>
          <div><label style={lblG}>Sal (kg)</label><input type="number" inputMode="numeric" style={inp} value={form.sal_entregada} onChange={e => set('sal_entregada', e.target.value)} /></div>
        </div>
      </div>

      {/* Devoluciones */}
      <EditSeccion titulo="Devoluciones" color="#dc2626">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
          <div><label style={lblR}>Bins devueltos</label><input type="number" inputMode="numeric" style={inp} value={form.bins_devueltos} onChange={e => set('bins_devueltos', e.target.value)} /></div>
          <div><label style={lblR}>Kavetas caladas dev.</label><input type="number" inputMode="numeric" style={inp} value={form.kavetas_caladas_devueltas} onChange={e => set('kavetas_caladas_devueltas', e.target.value)} /></div>
          <div><label style={lblR}>Kavetas cónicas dev.</label><input type="number" inputMode="numeric" style={inp} value={form.kavetas_conicas_devueltas} onChange={e => set('kavetas_conicas_devueltas', e.target.value)} /></div>
          <div><label style={lblR}>Sellos devueltos</label><input type="number" inputMode="numeric" style={inp} value={form.sellos_devueltos} onChange={e => set('sellos_devueltos', e.target.value)} /></div>
          <div><label style={lblR}>Fajas devueltas</label><input type="number" inputMode="numeric" style={inp} value={form.fajas_devueltas} onChange={e => set('fajas_devueltas', e.target.value)} /></div>
          <div><label style={lblR}>Sacos hielo dev.</label><input type="number" inputMode="numeric" style={inp} value={form.sacos_hielo_devueltos} onChange={e => set('sacos_hielo_devueltos', e.target.value)} /></div>
          <div><label style={lblR}>Metabisulfito dev. (kg)</label><input type="number" inputMode="numeric" style={inp} value={form.meta_devuelto} onChange={e => set('meta_devuelto', e.target.value)} /></div>
          <div><label style={lblR}>Sal devuelta (kg)</label><input type="number" inputMode="numeric" style={inp} value={form.sal_devuelta} onChange={e => set('sal_devuelta', e.target.value)} /></div>
        </div>
      </EditSeccion>

      <div style={{ marginBottom: '12px' }}>
        <label style={lbl}>Observación</label>
        <textarea style={{ ...inp, height: '60px', resize: 'vertical', width: '100%' }}
          value={form.observacion} onChange={e => set('observacion', e.target.value)}
          placeholder="Notas sobre esta guía..." />
      </div>

      <div style={{ display: 'flex', gap: '8px' }}>
        <button onClick={guardar} disabled={loading}
          style={{ background: loading ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
          {loading ? 'Guardando...' : (guia ? 'Guardar cambios' : 'Guardar guía')}
        </button>
        <button onClick={onCancelar}
          style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
          Cancelar
        </button>
      </div>
    </div>
  )
}

function FormLiquidacion({ guia, despacho, onGuardado, onCancelar, fincas, liq = null }) {
  const [form, setForm] = useState({
    bins_transportados: liq?.bins_transportados || guia?.bins || '',
    tarifa_bin: liq?.tarifa_bin || 28.84,
    trasbordo: liq?.trasbordo || 0,
    bins_adicionales: liq?.bins_adicionales || 0,
    standby: liq?.standby || 0,
    viatico: liq?.viatico || 0,
    bins_no_devueltos: liq?.bins_no_devueltos || 0,
    descuento_kavetas: liq?.descuento_kavetas || 0,
    observacion: liq?.observacion || '',
  })
  const [loading, setLoading] = useState(false)

  function set(f, v) { setForm(p => ({ ...p, [f]: v })) }

  const total_bruto = (parseFloat(form.bins_transportados) || 0) * (parseFloat(form.tarifa_bin) || 0)
    + (parseFloat(form.trasbordo) || 0)
    + (parseFloat(form.bins_adicionales) || 0) * (parseFloat(form.tarifa_bin) || 0)
    + (parseFloat(form.standby) || 0)
  const total_descuentos = (parseFloat(form.bins_no_devueltos) || 0) * (parseFloat(form.tarifa_bin) || 0)
    + (parseFloat(form.descuento_kavetas) || 0)
  const total_pagar = total_bruto + (parseFloat(form.viatico) || 0) - total_descuentos

  async function guardar() {
    if (!form.bins_transportados) { alert('Ingresa los bins transportados'); return }
    setLoading(true)
    const payload = {
      guia_id: guia.id,
      despacho_id: despacho.id,
      transportista_id: guia.transportista_id || null,
      finca_origen_id: guia.finca_id || null,
      cliente_destino_id: despacho.cliente_id || null,
      bins_transportados: parseInt(form.bins_transportados) || 0,
      tarifa_bin: parseFloat(form.tarifa_bin) || 28.84,
      trasbordo: parseFloat(form.trasbordo) || 0,
      bins_adicionales: parseInt(form.bins_adicionales) || 0,
      standby: parseFloat(form.standby) || 0,
      viatico: parseFloat(form.viatico) || 0,
      bins_no_devueltos: parseInt(form.bins_no_devueltos) || 0,
      descuento_kavetas: parseFloat(form.descuento_kavetas) || 0,
      total_descuentos,
      total_pagar,
      observacion: form.observacion || null,
      aprobada: false,
    }
    if (liq?.id) {
      await supabaseCL.from('liquidacion_guias').update(payload).eq('id', liq.id)
    } else {
      await supabaseCL.from('liquidacion_guias').insert(payload)
    }
    setLoading(false)
    onGuardado()
  }

  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '13px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }
  const fmt = n => `$${(n || 0).toFixed(2)}`

  return (
    <div style={{ background: '#fefce8', border: '0.5px solid #fde047', borderRadius: '10px', padding: '16px', marginBottom: '12px' }}>
      <div style={{ fontSize: '12px', fontWeight: '600', color: '#713f12', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        Momento 3 — Liquidación transportista
      </div>

      {/* Info auto-llenada */}
      <div style={{ background: '#fef9c3', borderRadius: '8px', padding: '10px 12px', marginBottom: '14px', fontSize: '12px', color: '#713f12' }}>
        Transportista: <strong>{guia.transportistas?.chofer_nombre} — {guia.transportistas?.placa}</strong>
        · Origen: <strong>{fincas.find(f => f.id === guia.finca_id)?.nombre || '—'}</strong>
        · Destino: <strong>{despacho.clientes?.nombre}</strong>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '12px' }}>
        <div><label style={lbl}>Bins transportados</label><input type="number" inputMode="numeric" style={inp} value={form.bins_transportados} onChange={e => set('bins_transportados', e.target.value)} placeholder="0" /></div>
        <div><label style={lbl}>Tarifa (USD/bin)</label><input type="number" style={inp} value={form.tarifa_bin} onChange={e => set('tarifa_bin', e.target.value)} /></div>
        <div><label style={lbl}>Trasbordo ($)</label><input type="number" inputMode="numeric" style={inp} value={form.trasbordo} onChange={e => set('trasbordo', e.target.value)} placeholder="0" /></div>
        <div><label style={lbl}>Bins adicionales</label><input type="number" inputMode="numeric" style={inp} value={form.bins_adicionales} onChange={e => set('bins_adicionales', e.target.value)} placeholder="0" /></div>
        <div><label style={lbl}>Stand by ($)</label><input type="number" inputMode="numeric" style={inp} value={form.standby} onChange={e => set('standby', e.target.value)} placeholder="0" /></div>
        <div><label style={lbl}>Viático ($)</label><input type="number" inputMode="numeric" style={inp} value={form.viatico} onChange={e => set('viatico', e.target.value)} placeholder="0" /></div>
        <div><label style={lbl}>Bins no devueltos</label><input type="number" inputMode="numeric" style={inp} value={form.bins_no_devueltos} onChange={e => set('bins_no_devueltos', e.target.value)} placeholder="0" /></div>
        <div><label style={lbl}>Descuento kavetas ($)</label><input type="number" inputMode="numeric" style={inp} value={form.descuento_kavetas} onChange={e => set('descuento_kavetas', e.target.value)} placeholder="0" /></div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', background: '#fff', borderRadius: '8px', padding: '12px', marginBottom: '12px' }}>
        <div>
          <div style={{ fontSize: '10px', color: '#6b7280', marginBottom: '2px' }}>Total bruto</div>
          <div style={{ fontSize: '16px', fontWeight: '600', color: '#15803d' }}>{fmt(total_bruto)}</div>
        </div>
        <div>
          <div style={{ fontSize: '10px', color: '#6b7280', marginBottom: '2px' }}>Total descuentos</div>
          <div style={{ fontSize: '16px', fontWeight: '600', color: '#dc2626' }}>{fmt(total_descuentos)}</div>
        </div>
        <div>
          <div style={{ fontSize: '10px', color: '#6b7280', marginBottom: '2px' }}>Total a pagar</div>
          <div style={{ fontSize: '20px', fontWeight: '700', color: '#022847' }}>{fmt(total_pagar)}</div>
        </div>
      </div>

      <div style={{ marginBottom: '12px' }}>
        <label style={lbl}>Observaciones</label>
        <textarea style={{ ...inp, height: '60px', resize: 'vertical', width: '100%' }}
          value={form.observacion} onChange={e => set('observacion', e.target.value)} />
      </div>

      <div style={{ display: 'flex', gap: '8px' }}>
        <button onClick={guardar} disabled={loading}
          style={{ background: loading ? '#fde047' : '#713f12', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
          {loading ? 'Guardando...' : 'Guardar liquidación'}
        </button>
        <button onClick={onCancelar}
          style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
          Cancelar
        </button>
      </div>
    </div>
  )
}

export default function TablaDespachos({ aguajeId, soloLectura = false }) {
  const { perfil } = useAuth()
  const [despachos, setDespachos] = useState([])
  const [guiasPorDespacho, setGuiasPorDespacho] = useState({})
  const [liqPorGuia, setLiqPorGuia] = useState({})
  const [loading, setLoading] = useState(true)
  const [expandido, setExpandido] = useState(null)
  const [editandoDespacho, setEditandoDespacho] = useState(null)
  const [editValues, setEditValues] = useState({})
  const [mostrandoFormGuia, setMostrandoFormGuia] = useState(null)
  const [editandoGuia, setEditandoGuia] = useState(null)
  const [mostrandoLiq, setMostrandoLiq] = useState(null)
  const [gabarras, setGabarras] = useState([])
  const [transportistas, setTransportistas] = useState([])
  const [clientes, setClientes] = useState([])
  const [fincas, setFincas] = useState([])

  useEffect(() => {
    if (aguajeId) { cargarDespachos(); cargarCatalogos() }
  }, [aguajeId])

  async function cargarCatalogos() {
    const [g, t, c, f] = await Promise.all([
      supabaseCL.from('gabarras').select('id, nombre').eq('activa', true).order('nombre'),
      supabaseCL.from('transportistas').select('id, placa, chofer_nombre, chofer_cedula, chofer_celular').eq('activo', true).order('chofer_nombre'),
      supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
      supabaseCL.from('fincas').select('id, nombre').eq('activa', true).order('nombre'),
    ])
    setGabarras(g.data || [])
    setTransportistas(t.data || [])
    setClientes(c.data || [])
    setFincas(f.data || [])
  }

  async function cargarDespachos() {
    const { data } = await supabaseCL
      .from('despachos')
      .select(`*, clientes(id, nombre), fincas(nombre), piscinas(numero), gabarras(nombre), despacho_transportistas(transportista_id, tipo, transportistas(placa, chofer_nombre, chofer_cedula, chofer_celular))`)
      .eq('aguaje_id', aguajeId)
      .order('fecha', { ascending: true })
    setDespachos(data || [])
    setLoading(false)

    if (data?.length) {
      const ids = data.map(d => d.id)
      const { data: guias } = await supabaseCL
        .from('guias')
        .select(`*, transportistas(placa, chofer_nombre, chofer_cedula, chofer_celular), clientes(nombre), fincas(nombre), piscinas(numero)`)
        .in('despacho_id', ids)
        .order('created_at')
      const map = {}
      guias?.forEach(g => {
        if (!map[g.despacho_id]) map[g.despacho_id] = []
        map[g.despacho_id].push(g)
      })
      setGuiasPorDespacho(map)

      const guiaIds = guias?.map(g => g.id) || []
      if (guiaIds.length) {
        const { data: liqs } = await supabaseCL
          .from('liquidacion_guias')
          .select(`*`)
          .in('guia_id', guiaIds)
        const liqMap = {}
        liqs?.forEach(l => { liqMap[l.guia_id] = l })
        setLiqPorGuia(liqMap)
      }
    }
  }

  function toggleExpandido(id) {
    if (expandido === id) { setExpandido(null); setEditandoDespacho(null) }
    else { setExpandido(id); setEditandoDespacho(null) }
  }

  function abrirEdicionDespacho(d) {
    setEditandoDespacho(d.id)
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

  async function guardarEdicionDespacho(d) {
    await supabaseCL.from('despachos').update({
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
    }).eq('id', d.id)
    setEditandoDespacho(null)
    setExpandido(null)
    cargarDespachos()
  }

  async function borrarDespacho(d) {
    const motivo = prompt('Motivo del borrado (obligatorio):')
    if (!motivo?.trim()) { alert('El motivo es obligatorio.'); return }
    if (!window.confirm(`Confirmas borrar el despacho de ${d.clientes?.nombre}?`)) return
    // Borrar en cascada
    const guias = guiasPorDespacho[d.id] || []
    if (guias.length) {
      await supabaseCL.from('liquidacion_guias').delete().in('guia_id', guias.map(g => g.id))
      await supabaseCL.from('guias').delete().eq('despacho_id', d.id)
    }
    await supabaseCL.from('despacho_transportistas').delete().eq('despacho_id', d.id)
    await supabaseCL.from('historial_cambios').insert({
      tabla: 'despachos', registro_id: d.id, campo: 'borrado',
      valor_anterior: 'activo', valor_nuevo: 'borrado',
      motivo: motivo.trim(), modificado_por: perfil?.id
    })
    await supabaseCL.from('despachos').delete().eq('id', d.id)
    cargarDespachos()
  }

  async function borrarGuia(guiaId) {
    if (!window.confirm('Confirmas borrar esta guía?')) return
    await supabaseCL.from('liquidacion_guias').delete().eq('guia_id', guiaId)
    await supabaseCL.from('guias').delete().eq('id', guiaId)
    cargarDespachos()
  }

  async function aprobarLiquidacion(liqId) {
    if (!window.confirm('Confirmas aprobar esta liquidación?')) return
    await supabaseCL.from('liquidacion_guias').update({
      aprobada: true,
      aprobada_por: perfil?.id,
      aprobada_at: new Date().toISOString(),
    }).eq('id', liqId)
    cargarDespachos()
  }

  function estadoColor(estado) {
    const map = {
      planificado: { bg: '#E6F1FB', color: '#0C447C' },
      despachado: { bg: '#FAEEDA', color: '#633806' },
      finalizado: { bg: '#EAF3DE', color: '#27500A' },
    }
    return map[estado] || map.planificado
  }

  function estadoLabel(estado) {
    const map = { planificado: 'Planificado', despachado: 'Despachado', finalizado: 'Finalizado' }
    return map[estado] || 'Planificado'
  }

  function difColor(prog, rec) {
    if (rec === null || rec === undefined) return '#6b7280'
    const pct = Math.abs(rec - prog) / prog
    if (pct <= 0.02) return '#15803d'
    if (pct <= 0.1) return '#d97706'
    return '#dc2626'
  }

  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }
  const lblG = { ...lbl, color: '#3B6D11' }
  const fmt = n => `$${(n || 0).toFixed(2)}`
  const esJefe = perfil?.rol === 'jefe' || perfil?.super_admin

  if (loading) return <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Cargando despachos...</div>
  if (despachos.length === 0) return <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>No hay despachos en este aguaje todavia.</div>

  return (
    <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
        <thead>
          <tr style={{ background: '#f9fafb' }}>
            {['', 'Fecha', 'Cliente', 'Finca', 'Gabarra', 'Lbs prog.', 'Lbs recib.', 'Dif.', 'Guías', 'Estado', ''].map((h, i) => (
              <th key={i} style={{ padding: '10px 10px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {despachos.map(d => {
            const { bg, color } = estadoColor(d.estado)
            const abierto = expandido === d.id
            const enEdicion = editandoDespacho === d.id
            const guias = guiasPorDespacho[d.id] || []
            const transportistasMaritimos = d.despacho_transportistas || []
            const lbsRecibidas = guias.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
            const dif = guias.length > 0 ? lbsRecibidas - (d.lbs_programadas || 0) : null

            return (
              <>
                <tr key={d.id}
                  style={{ borderBottom: abierto ? 'none' : '0.5px solid #f3f4f6', background: abierto ? '#f0f9ff' : 'transparent', cursor: 'pointer' }}
                  onClick={() => toggleExpandido(d.id)}>
                  <td style={{ padding: '8px 10px', color: '#9ca3af', fontSize: '11px' }}>{abierto ? '▼' : '▶'}</td>
                  <td style={{ padding: '8px 10px', color: '#6b7280', whiteSpace: 'nowrap' }}>{d.fecha}</td>
                  <td style={{ padding: '8px 10px', fontWeight: '500' }}>{d.clientes?.nombre || <span style={{ color: '#9ca3af' }}>—</span>}</td>
                  <td style={{ padding: '8px 10px', color: '#374151' }}>{d.fincas?.nombre}{d.piscinas?.numero ? ` P.${d.piscinas.numero}` : ''}</td>
                  <td style={{ padding: '8px 10px' }}>
                    {d.gabarras?.nombre
                      ? <span style={{ background: d.gabarras.nombre.includes('PACIFIC') ? '#EAF3DE' : '#E6F1FB', color: d.gabarras.nombre.includes('PACIFIC') ? '#27500A' : '#0C447C', fontSize: '11px', padding: '2px 7px', borderRadius: '20px' }}>{d.gabarras.nombre}</span>
                      : <span style={{ color: '#9ca3af', fontSize: '11px' }}>—</span>}
                  </td>
                  <td style={{ padding: '8px 10px' }}>{d.lbs_programadas?.toLocaleString()}</td>
                  <td style={{ padding: '8px 10px', color: lbsRecibidas > 0 ? '#111827' : '#9ca3af', fontStyle: lbsRecibidas > 0 ? 'normal' : 'italic' }}>
                    {lbsRecibidas > 0 ? lbsRecibidas.toLocaleString() : 'Pendiente'}
                  </td>
                  <td style={{ padding: '8px 10px', fontWeight: '500', color: dif !== null ? difColor(d.lbs_programadas, lbsRecibidas) : '#9ca3af' }}>
                    {dif !== null ? (dif >= 0 ? '+' : '') + dif.toLocaleString() : '—'}
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    {guias.length === 0
                      ? <span style={{ color: '#9ca3af', fontSize: '11px' }}>Sin guías</span>
                      : guias.length === 1
                        ? <span style={{ background: '#EAF3DE', color: '#27500A', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>#{guias[0].numero_guia}</span>
                        : <span style={{ background: '#EAF3DE', color: '#27500A', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>{guias.length} guías</span>
                    }
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    <span style={{ background: bg, color, display: 'inline-block', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', fontWeight: '500' }}>
                      {estadoLabel(d.estado)}
                    </span>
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
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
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
                                      <div style={{ fontSize: '12px', color: '#111827', fontWeight: '500' }}>{item.value}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px' }}>
                                <div style={{ fontSize: '10px', fontWeight: '600', color: '#3B6D11', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>Materiales</div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                  {[
                                    { label: 'Sacos hielo', value: d.sacos_hielo ?? 0 },
                                    { label: 'Sellos cable', value: d.sellos_cable ?? 0 },
                                    { label: 'Sellos plástico', value: d.sellos_plastico ?? 0 },
                                    { label: 'Sellos botella', value: d.sello_botella_cantidad ?? 0 },
                                    { label: 'Fajas', value: d.faja_cantidad ?? 0 },
                                    { label: 'Kavetas caladas', value: d.kavetas_caladas ?? 0 },
                                    { label: 'Kavetas cónicas', value: d.kavetas_conicas ?? 0 },
                                    { label: 'Metabisulfito (kg)', value: d.meta_entregado ?? 0 },
                                    { label: 'Sal (kg)', value: d.sal_entregada ?? 0 },
                                  ].map((item, i) => (
                                    <div key={i}>
                                      <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>{item.label}</div>
                                      <div style={{ fontSize: '12px', color: '#111827', fontWeight: '500' }}>{item.value}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px' }}>
                                <div style={{ fontSize: '10px', fontWeight: '600', color: '#022847', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>Transportistas marítimos</div>
                                {transportistasMaritimos.length === 0
                                  ? <div style={{ fontSize: '12px', color: '#9ca3af', fontStyle: 'italic' }}>Sin transportistas asignados</div>
                                  : transportistasMaritimos.map((tm, i) => (
                                    <div key={i} style={{ marginBottom: '8px', padding: '8px', background: '#f0f4f8', borderRadius: '6px' }}>
                                      <div style={{ fontSize: '12px', fontWeight: '500' }}>{tm.transportistas?.chofer_nombre}</div>
                                      <div style={{ fontSize: '11px', color: '#6b7280' }}>{tm.transportistas?.placa} · {tm.transportistas?.chofer_celular}</div>
                                    </div>
                                  ))
                                }
                                {d.observacion && (
                                  <div style={{ marginTop: '8px' }}>
                                    <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>Observación</div>
                                    <div style={{ fontSize: '12px', color: '#374151' }}>{d.observacion}</div>
                                  </div>
                                )}
                              </div>
                            </div>

                            {!soloLectura && (
                              <button onClick={() => abrirEdicionDespacho(d)}
                                style={{ background: 'none', border: '1px solid #d1d5db', color: '#374151', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', marginBottom: '16px' }}>
                                Editar planificación
                              </button>
                            )}
                          </>
                        ) : (
                          <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '16px', marginBottom: '16px' }}>
                            <div style={{ fontSize: '10px', fontWeight: '600', color: '#0D6CB0', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '14px' }}>Editar planificación</div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                              <div><label style={lbl}>Cliente</label>
                                <select style={inp} value={editValues.cliente_id} onChange={e => setEditValues(v => ({ ...v, cliente_id: e.target.value }))}>
                                  <option value="">Sin cliente</option>
                                  {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                                </select>
                              </div>
                              <div><label style={lbl}>Gabarra</label>
                                <select style={inp} value={editValues.gabarra_id} onChange={e => setEditValues(v => ({ ...v, gabarra_id: e.target.value }))}>
                                  <option value="">Sin gabarra</option>
                                  {gabarras.map(g => <option key={g.id} value={g.id}>{g.nombre}</option>)}
                                </select>
                              </div>
                              <div><label style={lbl}>Gramaje</label>
                                <input type="number" style={inp} value={editValues.gramaje} onChange={e => setEditValues(v => ({ ...v, gramaje: e.target.value }))} />
                              </div>
                              <div><label style={lbl}>Lbs programadas</label>
                                <input type="number" inputMode="numeric" style={inp} value={editValues.lbs_programadas} onChange={e => setEditValues(v => ({ ...v, lbs_programadas: e.target.value }))} />
                              </div>
                              <div><label style={lbl}>Bins</label>
                                <input type="number" inputMode="numeric" style={inp} value={editValues.bins_programados} onChange={e => setEditValues(v => ({ ...v, bins_programados: e.target.value }))} />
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
                                <div><label style={lblG}>Metabisulfito (kg)</label><input type="number" inputMode="numeric" style={inp} value={editValues.meta_entregado} onChange={e => setEditValues(v => ({ ...v, meta_entregado: e.target.value }))} /></div>
                                <div><label style={lblG}>Sal (kg)</label><input type="number" inputMode="numeric" style={inp} value={editValues.sal_entregada} onChange={e => setEditValues(v => ({ ...v, sal_entregada: e.target.value }))} /></div>
                              </div>
                              <div style={{ marginTop: '10px' }}>
                                <label style={lbl}>Observación</label>
                                <textarea style={{ ...inp, height: '60px', resize: 'vertical' }} value={editValues.observacion} onChange={e => setEditValues(v => ({ ...v, observacion: e.target.value }))} />
                              </div>
                            </EditSeccion>
                            <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                              <button onClick={() => guardarEdicionDespacho(d)}
                                style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '9px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                                Guardar cambios
                              </button>
                              <button onClick={() => setEditandoDespacho(null)}
                                style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '9px 14px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                                Cancelar
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Seccion Guias */}
                        <div style={{ borderTop: '0.5px solid #e5e7eb', paddingTop: '16px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                            <div style={{ fontSize: '12px', fontWeight: '600', color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                              Guías — Momento 2 ({guias.length})
                            </div>
                            {!soloLectura && mostrandoFormGuia !== d.id && (
                              <button onClick={() => { setMostrandoFormGuia(d.id); setEditandoGuia(null) }}
                                style={{ background: '#0369a1', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>
                                + Nueva guía
                              </button>
                            )}
                          </div>

                          {mostrandoFormGuia === d.id && !editandoGuia && (
                            <FormGuia
                              despacho={d}
                              transportistas={transportistas}
                              fincas={fincas}
                              onGuardado={() => { setMostrandoFormGuia(null); cargarDespachos() }}
                              onCancelar={() => setMostrandoFormGuia(null)}
                            />
                          )}

                          {guias.length === 0 && mostrandoFormGuia !== d.id && (
                            <div style={{ fontSize: '12px', color: '#9ca3af', fontStyle: 'italic', marginBottom: '12px' }}>
                              Sin guías — agregar cuando lleguen los camiones a la planta
                            </div>
                          )}

                          {guias.map(g => {
                            const liq = liqPorGuia[g.id]
                            return (
                              <div key={g.id} style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px', marginBottom: '10px' }}>
                                {editandoGuia === g.id ? (
                                  <FormGuia
                                    despacho={d}
                                    guia={g}
                                    transportistas={transportistas}
                                    fincas={fincas}
                                    onGuardado={() => { setEditandoGuia(null); cargarDespachos() }}
                                    onCancelar={() => setEditandoGuia(null)}
                                  />
                                ) : (
                                  <>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        <span style={{ fontWeight: '600', fontSize: '14px', color: '#0369a1' }}>Guía #{g.numero_guia}</span>
                                        <span style={{ background: g.lbs_recibidas !== null ? '#EAF3DE' : '#fef2f2', color: g.lbs_recibidas !== null ? '#27500A' : '#991b1b', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>
                                          {g.lbs_recibidas !== null ? `${g.lbs_recibidas.toLocaleString()} lbs` : 'Sin lbs'}
                                        </span>
                                        {liq && (
                                          <span style={{ background: liq.aprobada ? '#EAF3DE' : '#fefce8', color: liq.aprobada ? '#27500A' : '#713f12', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>
                                            {liq.aprobada ? '✓ Aprobada' : 'Liq. pendiente aprobación'}
                                          </span>
                                        )}
                                      </div>
                                      {!soloLectura && (
                                        <div style={{ display: 'flex', gap: '6px' }}>
                                          <button onClick={() => setEditandoGuia(g.id)}
                                            style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>Editar</button>
                                          <button onClick={() => borrarGuia(g.id)}
                                            style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                                        </div>
                                      )}
                                    </div>

                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '10px' }}>
                                      {[
                                        { label: 'Transportista', value: g.transportistas?.chofer_nombre || '—' },
                                        { label: 'Placa', value: g.transportistas?.placa || '—' },
                                        { label: 'Finca / Piscina', value: g.fincas?.nombre ? `${g.fincas.nombre}${g.piscinas?.numero ? ` P.${g.piscinas.numero}` : ''}` : '—' },
                                        { label: 'Bins', value: g.bins || '—' },
                                        { label: 'Sacos hielo', value: g.sacos_hielo ?? 0 },
                                        { label: 'Sellos cable', value: g.sellos_cable ?? 0 },
                                        { label: 'Sellos plástico', value: g.sellos_plastico ?? 0 },
                                        { label: 'Sellos botella', value: g.sello_botella ?? 0 },
                                        { label: 'Kavetas caladas', value: g.kavetas_caladas ?? 0 },
                                        { label: 'Kavetas cónicas', value: g.kavetas_conicas ?? 0 },
                                        { label: 'Metabisulfito (kg)', value: g.meta_entregado ?? 0 },
                                        { label: 'Sal (kg)', value: g.sal_entregada ?? 0 },
                                      ].map((item, i) => (
                                        <div key={i}>
                                          <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>{item.label}</div>
                                          <div style={{ fontSize: '12px', color: '#111827', fontWeight: '500' }}>{item.value}</div>
                                        </div>
                                      ))}
                                    </div>

                                    {g.observacion && (
                                      <div style={{ fontSize: '11px', color: '#374151', background: '#fefce8', padding: '6px 10px', borderRadius: '6px', marginBottom: '10px' }}>
                                        {g.observacion}
                                      </div>
                                    )}

                                    {/* Liquidacion */}
                                    {liq ? (
                                      <div style={{ background: '#fefce8', border: '0.5px solid #fde047', borderRadius: '8px', padding: '12px', marginTop: '8px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                          <div style={{ fontSize: '11px', fontWeight: '600', color: '#713f12', textTransform: 'uppercase' }}>Liquidación transportista</div>
                                          <div style={{ display: 'flex', gap: '6px' }}>
                                            {esJefe && !liq.aprobada && (
                                              <button onClick={() => aprobarLiquidacion(liq.id)}
                                                style={{ background: '#15803d', color: '#fff', border: 'none', padding: '4px 12px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', fontWeight: '500' }}>
                                                ✓ Aprobar
                                              </button>
                                            )}
                                            {!soloLectura && !liq.aprobada && (
                                              <button onClick={() => setMostrandoLiq(mostrandoLiq === g.id ? null : g.id)}
                                                style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>Editar</button>
                                            )}
                                          </div>
                                        </div>
                                        {mostrandoLiq === g.id ? (
                                          <FormLiquidacion
                                            guia={g}
                                            despacho={d}
                                            fincas={fincas}
                                            liq={liq}
                                            onGuardado={() => { setMostrandoLiq(null); cargarDespachos() }}
                                            onCancelar={() => setMostrandoLiq(null)}
                                          />
                                        ) : (
                                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                                            {[
                                              { label: 'Bins transp.', value: liq.bins_transportados },
                                              { label: 'Tarifa', value: fmt(liq.tarifa_bin) + '/bin' },
                                              { label: 'Stand by', value: fmt(liq.standby) },
                                              { label: 'Viático', value: fmt(liq.viatico) },
                                              { label: 'Descuentos', value: fmt(liq.total_descuentos) },
                                              { label: 'Total bruto', value: fmt(liq.total_bruto) },
                                              { label: 'Total a pagar', value: <span style={{ fontWeight: '700', color: '#022847' }}>{fmt(liq.total_pagar)}</span> },
                                              { label: 'Estado', value: liq.aprobada ? <span style={{ color: '#15803d', fontWeight: '600' }}>✓ Aprobada</span> : <span style={{ color: '#713f12' }}>Pendiente</span> },
                                            ].map((item, i) => (
                                              <div key={i}>
                                                <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>{item.label}</div>
                                                <div style={{ fontSize: '12px', color: '#111827', fontWeight: '500' }}>{item.value}</div>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      !soloLectura && mostrandoLiq !== g.id && (
                                        <button onClick={() => setMostrandoLiq(g.id)}
                                          style={{ background: '#fefce8', border: '0.5px solid #fde047', color: '#713f12', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', marginTop: '8px' }}>
                                          + Agregar liquidación transportista
                                        </button>
                                      )
                                    )}

                                    {mostrandoLiq === g.id && !liq && (
                                      <FormLiquidacion
                                        guia={g}
                                        despacho={d}
                                        fincas={fincas}
                                        onGuardado={() => { setMostrandoLiq(null); cargarDespachos() }}
                                        onCancelar={() => setMostrandoLiq(null)}
                                      />
                                    )}
                                  </>
                                )}
                              </div>
                            )
                          })}
                        </div>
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
