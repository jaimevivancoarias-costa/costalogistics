import { useState, useEffect, useRef, Fragment } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { calcularLiquidacion, sinPagoMenorDe10, tarifaPorDefecto, recalcularPorBins, librasFincaPrincipal, sumaLibras } from '../lib/liquidacion'
import { exigir, borrarIds, reemplazar, avisoNoGuardado } from '../lib/guardado'
import { valoresPorFinca, multiplicadorGuardado, cableAuto } from '../lib/porFinca'
import { placaDe, placaParaGuardar } from '../lib/placa'

// Texto escrito por el usuario → seguro dentro del HTML que se imprime
const escHtml = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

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

function EditSeccion({ titulo, color, children, bg = '#f9fafb', bd = '#e5e7eb', defaultOpen = false }) {
  const [abierto, setAbierto] = useState(defaultOpen)
  return (
    <div style={{ border: `0.5px solid ${bd}`, borderRadius: '10px', overflow: 'hidden', marginBottom: '12px' }}>
      <button onClick={() => setAbierto(a => !a)}
        style={{ width: '100%', padding: '12px 16px', background: bg, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '12px', fontWeight: '700', color, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{titulo}</span>
        <span style={{ fontSize: '12px', fontWeight: '600', color }}>{abierto ? '▲ Cerrar' : '▼ Abrir'}</span>
      </button>
      {abierto && <div style={{ padding: '14px 16px', background: '#fff' }}>{children}</div>}
    </div>
  )
}

function SearchSelect({ options, value, onChange, placeholder, renderOption, renderValue }) {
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
  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '13px', background: '#fff', color: '#111827', boxSizing: 'border-box' }
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <input style={{ ...inp, cursor: 'pointer' }}
        value={abierto ? query : textoSeleccionado}
        placeholder={placeholder || 'Seleccionar...'}
        onFocus={() => { setAbierto(true); setQuery('') }}
        onChange={e => { setQuery(e.target.value); setAbierto(true) }}
      />
      {abierto && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '1px solid #d1d5db', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,0.10)', zIndex: 200, maxHeight: '200px', overflowY: 'auto', marginTop: '2px' }}>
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

function FormMaritimoInline({ despachoId, gabarras, maritimosExistentes, transportistas, fincas, gabarraExistente, carrosExistentes, onGuardado, onCancelar, tipoDespacho, lbsProgramadasDespacho = 0 }) {
  const mesActual = new Date().getMonth() + 1
  const multiplicadorDefault = 23
  const [multiplicador, setMultiplicador] = useState(multiplicadorDefault)
  const [gabarra_id, setGabarra_id] = useState(gabarraExistente?.gabarra_id || '')
  const [observacion, setObservacion] = useState(gabarraExistente?.observacion || '')
  const [mostrandoNuevaGabarra, setMostrandoNuevaGabarra] = useState(false)
  const [gabarrasState, setGabarrasState] = useState(gabarras)
  const [carros, setCarros] = useState(
    carrosExistentes?.length > 0
      ? carrosExistentes.map(c => ({
          id: c.id,
          transportista_id: c.transportista_id || '',
          chofer_nombre_despacho: c.chofer_nombre_despacho || '',
          placa_despacho: c.placa_despacho || transportistas.find(t => t.id === c.transportista_id)?.placa || '',
          finca_id: c.finca_id || '',
          piscina_id: c.piscina_id || '',
          bins: c.bins_total || '',
          lbs_programadas: c.lbs_programadas || '',
          sacos_hielo: c.sacos_hielo || '',
          sacos_hielo_manual: true,
          sellos_cable: c.sellos_cable || '',
          sellos_cable_manual: true,
          sellos_plastico: c.sellos_plastico || '',
          sello_botella: c.sello_botella || '',
          fajas: c.fajas || '',
          kavetas_caladas: c.kavetas_caladas || '',
          kavetas_conicas: c.kavetas_conicas || '',
          meta_entregado: c.meta_entregado || '',
          sal_entregada: c.sal_entregada || '',
          observacion: c.observacion || '',
        }))
      : []
  )
  const [piscinasPorFinca, setPiscinasPorFinca] = useState({})
  const [loading, setLoading] = useState(false)


  useEffect(() => {
    carros.forEach(c => {
      if (c.finca_id && !piscinasPorFinca[c.finca_id]) {
        supabaseCL.from('piscinas').select('id, numero').eq('finca_id', c.finca_id).eq('activa', true)
          .then(({ data }) => setPiscinasPorFinca(p => ({ ...p, [c.finca_id]: (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)) })))
      }
    })
  }, [carros])

  function setCarro(ci, field, value) {
    setCarros(prev => prev.map((c, idx) => idx !== ci ? c : { ...c, [field]: value }))
  }

  async function guardar() {
    if (!gabarra_id) { alert('Selecciona la gabarra'); return }
    setLoading(true)
    let gabarraCreada = null
    try {
      let dtId = gabarraExistente?.id
      let anteriores = []
      if (dtId) {
        await exigir(supabaseCL.from('despacho_transportistas').update({ observacion: observacion || null }).eq('id', dtId), 'Gabarra')
        // Solo reemplazar los carros si hay nuevos que reponer.
        if (carros.length > 0) anteriores = (await exigir(supabaseCL.from('despacho_transportistas').select('id').eq('gabarra_parent_id', dtId), 'Carros')).map(r => r.id)
      } else {
        const dtGabarra = await exigir(supabaseCL.from('despacho_transportistas').insert({
          despacho_id: despachoId, gabarra_id, tipo: 'maritimo', observacion: observacion || null
        }).select().single(), 'Gabarra')
        dtId = gabarraCreada = dtGabarra.id
      }
      const filas = carros.map(c => ({
        despacho_id: despachoId,
        transportista_id: c.transportista_id || null,
        tipo: 'maritimo_carro',
        chofer_nombre_despacho: c.chofer_nombre_despacho || null,
        placa_despacho: placaParaGuardar(c.placa_despacho, transportistas.find(t => t.id === c.transportista_id)?.placa),
        finca_id: c.finca_id || null,
        piscina_id: c.piscina_id || null,
        origen_externo: c.origen_externo || null,
        piscinas_externo: c.piscinas_externo || null,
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
        observacion: c.observacion || null,
        gabarra_parent_id: dtId,
      }))
      await reemplazar(supabaseCL, 'despacho_transportistas', anteriores, filas, 'Carros')
    } catch (e) {
      if (gabarraCreada) await supabaseCL.from('despacho_transportistas').delete().eq('id', gabarraCreada)
      setLoading(false)
      alert(avisoNoGuardado(e))
      return
    }
    setLoading(false)
    onGuardado()
  }

  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }

  return (
    <div style={{ background: '#E6F1FB', border: '0.5px solid #B5D4F4', borderRadius: '8px', padding: '12px', marginBottom: '10px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
        <div>
          <label style={lbl}>Gabarra / bote *</label>
          {gabarraExistente ? (
            <div style={{ padding: '7px 9px', background: '#f0f4f8', borderRadius: '7px', fontSize: '12px', fontWeight: '600', color: '#022847' }}>
              {gabarrasState.find(g => g.id === gabarra_id)?.nombre || gabarra_id}
            </div>
          ) : (
            <>
              <SearchSelect options={gabarrasState.filter(g => !maritimosExistentes.find(m => m.gabarra_id === g.id))} value={gabarra_id} onChange={v => { setGabarra_id(v); setMostrandoNuevaGabarra(false) }} placeholder="Buscar gabarra..." renderOption={g => g.nombre} renderValue={g => g.nombre} />
              <button onClick={() => setMostrandoNuevaGabarra(v => !v)} style={{ background: 'none', border: 'none', color: '#022847', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
                {mostrandoNuevaGabarra ? 'Cancelar' : '+ Nueva gabarra'}
              </button>
              {mostrandoNuevaGabarra && (
                <NuevaGabarraInline
                  onGuardado={nueva => { setGabarrasState(prev => [...prev, nueva]); setGabarra_id(nueva.id); setMostrandoNuevaGabarra(false) }}
                  onCancelar={() => setMostrandoNuevaGabarra(false)} />
              )}
            </>
          )}
        </div>
        <div>
          <label style={lbl}>Observacion gabarra</label>
          <input type="text" style={inp} value={observacion} onChange={e => setObservacion(e.target.value)} placeholder="ej. Pesca en la madrugada" />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
        <div style={{ fontSize: '11px', fontWeight: '600', color: '#0C447C', textTransform: 'uppercase' }}>Carros ({carros.length})</div>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <span style={{ fontSize: '11px', color: '#6b7280' }}>Temporada:</span>
          <button onClick={() => { setMultiplicador(22); setCarros(prev => prev.map(c => ({ ...c, sacos_hielo: c.sacos_hielo_manual ? c.sacos_hielo : (parseInt(c.bins) || 0) * 22 }))) }} style={{ padding: '3px 10px', borderRadius: '20px', border: 'none', cursor: 'pointer', fontSize: '11px', background: multiplicador === 22 ? '#022847' : '#e5e7eb', color: multiplicador === 22 ? '#fff' : '#374151' }}>Fria (x22)</button>
          <button onClick={() => { setMultiplicador(23); setCarros(prev => prev.map(c => ({ ...c, sacos_hielo: c.sacos_hielo_manual ? c.sacos_hielo : (parseInt(c.bins) || 0) * 23 }))) }} style={{ padding: '3px 10px', borderRadius: '20px', border: 'none', cursor: 'pointer', fontSize: '11px', background: multiplicador === 23 ? '#022847' : '#e5e7eb', color: multiplicador === 23 ? '#fff' : '#374151' }}>Caliente (x23)</button>
        </div>
      </div>

      {carros.map((carro, ci) => (
        <div key={ci} style={{ background: '#fff', border: '0.5px solid #B5D4F4', borderRadius: '6px', padding: '10px', marginBottom: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '11px', fontWeight: '600', color: '#0C447C', textTransform: 'uppercase' }}>Carro {ci + 1}</span>
            <button onClick={() => setCarros(prev => prev.filter((_, idx) => idx !== ci))} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '2px 7px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '8px' }}>
            <div>
              <label style={lbl}>Transportista</label>
              <SearchSelect options={transportistas} value={carro.transportista_id || ''} onChange={v => { const t = transportistas.find(x => x.id === v); setCarro(ci, 'transportista_id', v); setCarro(ci, 'chofer_nombre_despacho', t?.chofer_nombre || ''); setCarro(ci, 'placa_despacho', t?.placa || ''); setCarro(ci, 'mostrandoNuevaPlaca', false) }} placeholder="Buscar placa..." renderOption={t => `${t.placa} — ${t.chofer_nombre}`} renderValue={t => t.placa} />
              <button onClick={() => setCarro(ci, 'mostrandoNuevaPlaca', !carro.mostrandoNuevaPlaca)}
                style={{ background: 'none', border: 'none', color: '#022847', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
                {carro.mostrandoNuevaPlaca ? 'Cancelar' : '+ Nueva placa'}
              </button>
              {carro.mostrandoNuevaPlaca && (
                <NuevaPlacaInline
                  onGuardado={nuevo => {
                    setCarros(prev => prev.map((c, idx) => idx !== ci ? c : { ...c, transportista_id: nuevo.id, chofer_nombre_despacho: nuevo.chofer_nombre, placa_despacho: nuevo.placa, mostrandoNuevaPlaca: false }))
                  }}
                  onCancelar={() => setCarro(ci, 'mostrandoNuevaPlaca', false)} />
              )}
            </div>
            <div>
              <label style={lbl}>Nombre chofer</label><input style={inp} value={carro.chofer_nombre_despacho || ''} onChange={e => setCarro(ci, 'chofer_nombre_despacho', e.target.value)} placeholder="Nombre en este despacho..." />
              <label style={{ ...lbl, marginTop: '6px' }}>Placa en este viaje</label><input style={inp} value={carro.placa_despacho || ''} onChange={e => setCarro(ci, 'placa_despacho', e.target.value.toUpperCase())} placeholder="Placa del carro que va..." />
            </div>
            <div><label style={lbl}>Finca / Origen</label>
              {tipoDespacho === 'externo'
                ? <input style={inp} value={carro.origen_externo || ''} onChange={e => setCarro(ci, 'origen_externo', e.target.value)} placeholder="Finca origen..." />
                : <SearchSelect options={fincas} value={carro.finca_id || ''} onChange={v => { setCarro(ci, 'finca_id', v); setCarro(ci, 'piscina_id', ''); if (v && !piscinasPorFinca[v]) { supabaseCL.from('piscinas').select('id, numero').eq('finca_id', v).eq('activa', true).then(({ data }) => setPiscinasPorFinca(p => ({ ...p, [v]: (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)) }))) } }} placeholder="Buscar finca..." renderOption={f => f.nombre} renderValue={f => f.nombre} />
              }
            </div>
            <div><label style={lbl}>Piscina</label>
              {tipoDespacho === 'externo'
                ? <input style={inp} value={carro.piscinas_externo || ''} onChange={e => setCarro(ci, 'piscinas_externo', e.target.value)} placeholder="ej. P.1, P.2..." />
                : <SearchSelect options={piscinasPorFinca[carro.finca_id] || []} value={carro.piscina_id || ''} onChange={v => setCarro(ci, 'piscina_id', v)} placeholder="Piscina..." renderOption={p => `P.${p.numero}`} renderValue={p => `P.${p.numero}`} />
              }
            </div>
            <div><label style={lbl}>Lbs programadas</label><input type="number" style={inp} value={carro.lbs_programadas || ''} onChange={e => { const lbs = parseFloat(e.target.value) || 0; const b = lbs ? Math.ceil(lbs / 1000) : 0; setCarro(ci, 'lbs_programadas', e.target.value); setCarro(ci, 'bins', b); if (!carro.sacos_hielo_manual) setCarro(ci, 'sacos_hielo', b * multiplicador); if (!carro.sellos_cable_manual) setCarro(ci, 'sellos_cable', cableAuto(b, carro.sellos_plastico, carro.sellos_cable_pedido)) }} placeholder="0" /></div>
            <div><label style={lbl}>Bins (auto)</label><input type="number" style={inp} value={carro.bins || ''} onChange={e => { const b = parseInt(e.target.value) || 0; setCarro(ci, 'bins', e.target.value); if (!carro.sacos_hielo_manual) setCarro(ci, 'sacos_hielo', b * multiplicador); if (!carro.sellos_cable_manual) setCarro(ci, 'sellos_cable', cableAuto(b, carro.sellos_plastico, carro.sellos_cable_pedido)) }} placeholder="0" /></div>
          </div>
          <div style={{ background: '#EAF3DE', borderRadius: '6px', padding: '10px' }}>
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
                        <button type="button" onClick={() => { setCarro(ci, field + '_manual', false); setCarro(ci, field, field === 'sacos_hielo' ? bins * multiplicador : cableAuto(bins)); if (field === 'sellos_cable') setCarro(ci, 'sellos_cable_pedido', true) }} style={{ padding: '0 5px', fontSize: '8px', border: 'none', cursor: 'pointer', fontWeight: '600', background: !manual ? '#022847' : '#fff', color: !manual ? '#fff' : '#64748b' }}>Auto</button>
                        <button type="button" onClick={() => setCarro(ci, field + '_manual', true)} style={{ padding: '0 5px', fontSize: '8px', border: 'none', cursor: 'pointer', fontWeight: '600', background: manual ? '#022847' : '#fff', color: manual ? '#fff' : '#64748b' }}>Manual</button>
                      </span>
                    )}
                  </div>
                  <input type="number" style={{ ...inp, background: (esAuto && !manual) ? '#eef2f6' : '#fff' }} value={carro[field] || ''} disabled={esAuto && !manual}
                    onChange={e => { setCarro(ci, field, e.target.value); if (esAuto) setCarro(ci, field + '_manual', true); if (field === 'sellos_plastico') { setCarro(ci, 'sellos_cable_pedido', false); if (!carro.sellos_cable_manual) setCarro(ci, 'sellos_cable', cableAuto(carro.bins, e.target.value)) } }} placeholder="0" />
                </div>
                )
              })}
              <div style={{ gridColumn: 'span 4' }}>
                <label style={{ display: 'block', fontSize: '10px', color: '#3B6D11', marginBottom: '2px', fontWeight: '500' }}>Observacion</label>
                <input type="text" style={inp} value={carro.observacion || ''} onChange={e => setCarro(ci, 'observacion', e.target.value)} placeholder="Notas del carro..." />
              </div>
            </div>
          </div>
        </div>
      ))}

      <button onClick={() => {
        const nuevosCarros = [...carros, { transportista_id: '', chofer_nombre_despacho: '', finca_id: '', piscina_id: '', bins: '', lbs_programadas: '', sacos_hielo: '', sellos_cable: '', sellos_plastico: '', sello_botella: '', fajas: '', kavetas_caladas: '', kavetas_conicas: '', meta_entregado: '', sal_entregada: '', observacion: '' }]
        const hayLbsIngresadas = carros.some(c => parseFloat(c.lbs_programadas) > 0)
        if (lbsProgramadasDespacho > 0 && !hayLbsIngresadas) {
          const lbsPorCarro = Math.round(lbsProgramadasDespacho / nuevosCarros.length)
          const binsPorCarro = Math.ceil(lbsPorCarro / 1000)
          setCarros(nuevosCarros.map(c => ({ ...c, lbs_programadas: lbsPorCarro, bins: binsPorCarro, sacos_hielo: binsPorCarro * multiplicador, sellos_cable: c.sellos_cable_manual ? c.sellos_cable : cableAuto(binsPorCarro, c.sellos_plastico, c.sellos_cable_pedido) })))
        } else {
          setCarros(nuevosCarros)
        }
      }}
        style={{ background: '#0C447C', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', marginTop: '4px', marginBottom: '10px' }}>
        + Agregar carro
      </button>

      <div style={{ display: 'flex', gap: '6px' }}>
        <button onClick={guardar} disabled={loading} style={{ background: loading ? '#93c5fd' : '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>{loading ? 'Guardando...' : gabarraExistente ? 'Guardar cambios' : 'Agregar gabarra'}</button>
        <button onClick={onCancelar} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '7px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
      </div>
    </div>
  )
}

function NuevaPlacaInline({ onGuardado, onCancelar }) {
  const [form, setForm] = useState({ placa: '', chofer_nombre: '', tipo: 'interno', chofer_cedula: '', chofer_celular: '' })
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
      if (existe?.length > 0) { setError(`Placa ${placa} ya registrada para: ${existe[0].chofer_nombre}`); setSaving(false); return }
    }
    const { data: nuevo, error: err } = await supabaseCL.from('transportistas').insert({
      placa, chofer_nombre: form.chofer_nombre.toUpperCase(),
      chofer_cedula: form.chofer_cedula || null, chofer_celular: form.chofer_celular || null,
      tipo: form.tipo, activo: true
    }).select().single()
    if (err) { setError('Error al guardar'); setSaving(false); return }
    onGuardado(nuevo)
  }

  return (
    <div style={{ background: '#fefce8', border: '1px solid #fde047', borderRadius: '8px', padding: '12px', marginTop: '8px' }}>
      <div style={{ fontSize: '11px', fontWeight: '600', color: '#713f12', marginBottom: '10px', textTransform: 'uppercase' }}>Registrar nueva placa</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '8px' }}>
        <div><label style={lbl}>Placa *</label><input style={inp} value={form.placa} onChange={e => setForm(f => ({ ...f, placa: e.target.value }))} placeholder="GBP-7533" /></div>
        <div><label style={lbl}>Nombre chofer *</label><input style={inp} value={form.chofer_nombre} onChange={e => setForm(f => ({ ...f, chofer_nombre: e.target.value }))} placeholder="JUAN PEREZ" /></div>
        <div><label style={lbl}>Tipo</label>
          <select style={inp} value={form.tipo} onChange={e => setForm(f => ({ ...f, tipo: e.target.value }))}>
            <option value="interno">Interno (CostaMarket)</option>
            <option value="externo">Externo (cliente)</option>
          </select>
        </div>
      </div>
      {error && <div style={{ fontSize: '11px', color: '#dc2626', marginBottom: '8px' }}>{error}</div>}
      <div style={{ display: 'flex', gap: '6px' }}>
        <button onClick={guardar} disabled={saving} style={{ background: saving ? '#fde047' : '#713f12', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>{saving ? 'Guardando...' : 'Guardar y agregar'}</button>
        <button onClick={onCancelar} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '6px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
      </div>
    </div>
  )
}

function NuevaGabarraInline({ onGuardado, onCancelar }) {
  const [form, setForm] = useState({ nombre: '', entidad: 'CostaMarket' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }

  async function guardar() {
    if (!form.nombre) { setError('Nombre es obligatorio'); return }
    setSaving(true); setError('')
    const { data: nuevo, error: err } = await supabaseCL.from('gabarras').insert({
      nombre: form.nombre.toUpperCase(), entidad: form.entidad, activa: true
    }).select().single()
    if (err) { setError('Error al guardar'); setSaving(false); return }
    onGuardado(nuevo)
  }

  return (
    <div style={{ background: '#fefce8', border: '1px solid #fde047', borderRadius: '8px', padding: '12px', marginTop: '8px' }}>
      <div style={{ fontSize: '11px', fontWeight: '600', color: '#713f12', marginBottom: '10px', textTransform: 'uppercase' }}>Registrar nueva gabarra</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
        <div><label style={lbl}>Nombre *</label><input style={inp} value={form.nombre} onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))} placeholder="COSTAMARKET II" /></div>
        <div><label style={lbl}>Entidad</label>
          <select style={inp} value={form.entidad} onChange={e => setForm(f => ({ ...f, entidad: e.target.value }))}>
            <option value="CostaMarket">CostaMarket</option>
            <option value="Pacific">Pacific</option>
          </select>
        </div>
      </div>
      {error && <div style={{ fontSize: '11px', color: '#dc2626', marginBottom: '8px' }}>{error}</div>}
      <div style={{ display: 'flex', gap: '6px' }}>
        <button onClick={guardar} disabled={saving} style={{ background: saving ? '#fde047' : '#713f12', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>{saving ? 'Guardando...' : 'Guardar y agregar'}</button>
        <button onClick={onCancelar} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '6px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
      </div>
    </div>
  )
}

// Materiales devueltos por finca (short key → columna en devoluciones_finca)
const DEV_MATS = [
  { key: 'bins', label: 'Bins', col: 'bins_devueltos', plan: '__bins' },
  { key: 'sacos', label: 'Sacos hielo', col: 'sacos_hielo_devueltos', plan: 'sacos_hielo' },
  { key: 'dCable', label: 'Sellos cable', col: 'sellos_cable_devueltos', plan: 'sellos_cable' },
  { key: 'dPlast', label: 'Sellos plástico', col: 'sellos_plastico_devueltos', plan: 'sellos_plastico' },
  { key: 'dBot', label: 'Sellos botella', col: 'sellos_botella_devueltos', plan: 'sello_botella' },
  { key: 'dFajas', label: 'Fajas', col: 'fajas_devueltas', plan: 'fajas' },
  { key: 'dKavCal', label: 'Kavetas caladas', col: 'kavetas_caladas_devueltas', plan: 'kavetas_caladas' },
  { key: 'dKavCon', label: 'Kavetas cónicas', col: 'kavetas_conicas_devueltas', plan: 'kavetas_conicas' },
  { key: 'dMeta', label: 'Metabisulfito', col: 'meta_devuelto', plan: 'meta_entregado' },
  { key: 'dSal', label: 'Sal', col: 'sal_devuelta', plan: 'sal_entregada' },
]
// El reparto por finca (usado/despachado) aplica desde el aguaje 18 de 2026 en adelante.
const esAguajeNuevo = ag => !!ag && (Number(ag.anio) > 2026 || (Number(ag.anio) === 2026 && Number(ag.numero) >= 18))

// Paletas por sección (recuadro con color de fondo + cabecera diferenciada)
const PAL = {
  verde: { bg: '#EEF5E3', head: '#dcecc7', bd: '#cadfab', txt: '#27500A', lbl: '#3B6D11' },
  rojo: { bg: '#FDEFEF', head: '#f7dede', bd: '#f0c6c6', txt: '#b91c1c', lbl: '#c05252' },
  ambar: { bg: '#FCF5E9', head: '#f3e6cc', bd: '#ead9b7', txt: '#92400e', lbl: '#b45309' },
}

// Materiales usados/despachado por finca (auto: sacos = bins×mult, cable = bins×4). tcol = campo total del transportista.
const USADO_MATS = [
  { key: 'uSacos', label: 'Sacos hielo', col: 'sacos_hielo_usado', mcol: 'sacos_hielo_usado_manual', mkey: 'uSacosM', auto: 'sacos', tcol: 'sacos_hielo' },
  { key: 'uCable', label: 'Sellos cable', col: 'sellos_cable_usado', mcol: 'sellos_cable_usado_manual', mkey: 'uCableM', auto: 'cable', tcol: 'sellos_cable' },
  { key: 'uPlast', label: 'Sellos plástico', col: 'sellos_plastico_usado', tcol: 'sellos_plastico' },
  { key: 'uBot', label: 'Sellos botella', col: 'sello_botella_usado', tcol: 'sello_botella' },
  { key: 'uFajas', label: 'Fajas', col: 'fajas_usado', tcol: 'fajas' },
  { key: 'uKavCal', label: 'Kavetas caladas', col: 'kavetas_caladas_usado', tcol: 'kavetas_caladas' },
  { key: 'uKavCon', label: 'Kavetas cónicas', col: 'kavetas_conicas_usado', tcol: 'kavetas_conicas' },
  { key: 'uMeta', label: 'Metabisulfito', col: 'meta_usado', tcol: 'meta_entregado' },
  { key: 'uSal', label: 'Sal', col: 'sal_usado', tcol: 'sal_entregada' },
]
const usadoAuto = (m, binsFinca, mult, val) => m.auto === 'sacos' ? (parseInt(binsFinca) || 0) * mult : m.auto === 'cable' ? cableAuto(binsFinca, val?.uPlast, val?.uCableP) : 0
const usadoEfectivo = (m, val, binsFinca, mult) => (m.auto && !val?.[m.mkey]) ? usadoAuto(m, binsFinca, mult, val) : (parseInt(val?.[m.key]) || 0)

// Materiales dañados por finca
const DAN_MATS = [
  { key: 'danCable', label: 'Sellos cable', col: 'sellos_cable_danados', plan: 'sellos_cable' },
  { key: 'danPlast', label: 'Sellos plástico', col: 'sellos_plastico_danados', plan: 'sellos_plastico' },
  { key: 'danBot', label: 'Sellos botella', col: 'sellos_botella_danados', plan: 'sello_botella' },
  { key: 'danFajas', label: 'Fajas', col: 'fajas_danadas', plan: 'fajas' },
]
// Materiales con plan > 0 (los que se planificaron) → default a mostrar en las mini-tablas.
const matsPlanificados = (lista, mat, binsTot) => lista.filter(m => m.plan === '__bins' ? (binsTot > 0) : (parseInt(mat?.[m.plan]) || 0) > 0).map(m => m.key)

// Mini-tabla por finca con dropdown de materiales y fila Total. Reutilizada en editar y en chofer nuevo.
function TablaPorFinca({ titulo, sub, pal, fincas, valores, onSet, materiales }) {
  const P = pal
  const cols = materiales
  const inpN = { width: '72px', padding: '7px 8px', border: '1px solid #dfe3e8', borderRadius: '8px', fontSize: '13px', textAlign: 'center', boxSizing: 'border-box', background: '#fff' }
  const inpG = { width: '100%', padding: '9px 11px', border: '1px solid #dfe3e8', borderRadius: '9px', fontSize: '14px', boxSizing: 'border-box', background: '#fff' }
  const th = { padding: '0 10px 8px', fontSize: 10, letterSpacing: '.05em', textTransform: 'uppercase', color: P.lbl, fontWeight: 500, textAlign: 'center' }
  const tot = k => fincas.reduce((s, f) => s + (parseInt(valores?.[f.id]?.[k]) || 0), 0)
  return (
    <div style={{ background: P.bg, border: `1px solid ${P.bd}`, borderRadius: 14, overflow: 'hidden', marginBottom: 12 }}>
      <div style={{ background: P.head, borderBottom: `1px solid ${P.bd}`, padding: '11px 16px' }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: P.txt }}>{titulo}</div>
        {sub && <div style={{ fontSize: 12, color: P.lbl, marginTop: 1 }}>{sub}</div>}
      </div>
      <div style={{ padding: '16px 18px' }}>
      {fincas.length === 0 ? (
        <div style={{ fontSize: 12, color: P.lbl }}>Agrega guías con su finca para registrar por finca.</div>
      ) : fincas.length === 1 ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
          {cols.map(m => (
            <div key={m.key}>
              <label style={{ display: 'block', fontSize: 11, color: P.lbl, fontWeight: 500, marginBottom: 5 }}>{m.label}</label>
              <input type="number" inputMode="numeric" style={inpG} value={valores?.[fincas[0].id]?.[m.key] ?? ''} onChange={e => onSet(fincas[0].id, m.key, e.target.value)} />
            </div>
          ))}
        </div>
      ) : (
        <div style={{ overflowX: 'auto', margin: '0 -4px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead><tr>
            <th style={{ ...th, textAlign: 'left' }}>Finca</th>
            {cols.map(m => <th key={m.key} style={th}>{m.label}</th>)}
          </tr></thead>
          <tbody>
            {fincas.map((f, i) => (
              <tr key={f.id} style={{ background: i % 2 ? 'rgba(255,255,255,0.45)' : 'transparent' }}>
                <td style={{ padding: '8px 10px', fontWeight: 500 }}>{f.nombre}</td>
                {cols.map(m => <td key={m.key} style={{ padding: '8px 10px', textAlign: 'center' }}><input type="number" inputMode="numeric" style={inpN} value={valores?.[f.id]?.[m.key] ?? ''} onChange={e => onSet(f.id, m.key, e.target.value)} /></td>)}
              </tr>
            ))}
            <tr>
              <td style={{ padding: '11px 10px 2px', fontSize: 12, fontWeight: 500, color: P.txt, borderTop: `1.5px solid ${P.bd}` }}>Total</td>
              {cols.map(m => <td key={m.key} style={{ padding: '11px 10px 2px', textAlign: 'center', fontWeight: 500, color: P.txt, borderTop: `1.5px solid ${P.bd}` }}>{tot(m.key)}</td>)}
            </tr>
          </tbody>
        </table>
        </div>
      )}
      </div>
    </div>
  )
}

// Materiales que CostaMarket puede poner en un despacho EXTERNO (cliente). Se guardan APARTE en materiales_externos.
// Se cobran en su propio reporte (al cliente) y descuentan del inventario. NO tocan las tablas internas.
const MAT_EXT = [
  { key: 'sacos_hielo', label: 'Sacos hielo', auto: 'sacos', ent: 'sacos_hielo_entregado', dev: 'sacos_hielo_devuelto', dan: 'sacos_hielo_danado', danCobra: 'sacos_hielo_danado_cobra', cliEnt: 'sacos_hielo_cli_ent', cliDev: 'sacos_hielo_cli_dev' },
  { key: 'sellos_cable', label: 'Sellos cable', auto: 'cable', ent: 'sellos_cable_entregado', dev: 'sellos_cable_devuelto', dan: 'sellos_cable_danado', danCobra: 'sellos_cable_danado_cobra', cliEnt: 'sellos_cable_cli_ent', cliDev: 'sellos_cable_cli_dev' },
  { key: 'sellos_plastico', label: 'Sellos plástico', ent: 'sellos_plastico_entregado', dev: 'sellos_plastico_devuelto', dan: 'sellos_plastico_danado', danCobra: 'sellos_plastico_danado_cobra', cliEnt: 'sellos_plastico_cli_ent', cliDev: 'sellos_plastico_cli_dev' },
  { key: 'sello_botella', label: 'Sellos botella', ent: 'sellos_botella_entregado', dev: 'sellos_botella_devuelto', dan: 'sellos_botella_danado', danCobra: 'sellos_botella_danado_cobra', cliEnt: 'sellos_botella_cli_ent', cliDev: 'sellos_botella_cli_dev' },
  { key: 'meta', label: 'Metabisulfito', ent: 'meta_entregado', dev: 'meta_devuelto', dan: 'meta_danado', danCobra: 'meta_danado_cobra', cliEnt: 'meta_cli_ent', cliDev: 'meta_cli_dev' },
  { key: 'sal', label: 'Sal', ent: 'sal_entregada', dev: 'sal_devuelta', dan: 'sal_danado', danCobra: 'sal_danado_cobra', cliEnt: 'sal_cli_ent', cliDev: 'sal_cli_dev' },
]

function FormTransportista({ despacho, transportistaExistente = null, transportistas, fincas, onGuardado, onCancelar, modoMateriales = false, aguajeNuevo = false }) {
  const esExternoMat = despacho.tipo_despacho === 'externo'
  const [matExt, setMatExt] = useState({})
  const setMatExtVal = (col, v) => setMatExt(prev => ({ ...prev, [col]: v }))
  const [matExtCargado, setMatExtCargado] = useState(false)
  useEffect(() => {
    if (!esExternoMat) return
    let vivo = true
    ;(async () => {
      const { data, error } = await supabaseCL.from('materiales_externos').select('*').eq('despacho_id', despacho.id).maybeSingle()
      if (!vivo) return
      if (error) { alert('No se pudieron cargar los materiales externos. Cierra y vuelve a abrir antes de guardar.'); return }
      setMatExtCargado(true)
      if (!data) return
      const m = {}
      MAT_EXT.forEach(x => {
        m[x.ent] = data[x.ent] ?? ''; m[x.dev] = data[x.dev] ?? ''; m[x.dan] = data[x.dan] ?? ''
        m[x.danCobra] = !!data[x.danCobra]
        m[x.cliEnt] = data[x.cliEnt] ?? ''; m[x.cliDev] = data[x.cliDev] ?? ''
        // Ya guardado: respetar el valor tal cual (modo Man), no recalcular por bins.
        if (x.auto) { m[`${x.ent}__man`] = true; m[`${x.cliEnt}__man`] = true }
      })
      setMatExt(m)
    })()
    return () => { vivo = false }
  }, [])
  const binsExtActual = () => transportistaExistente
    ? (guias || []).reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
    : (bloques || []).reduce((s, b) => s + (b.guias || []).reduce((ss, g) => ss + (parseInt(g.bins) || 0), 0), 0)
  const autoValExt = (m, bins, entCol) => {
    if (m.auto === 'sacos') return bins * multiplicador
    if (m.auto !== 'cable') return 0
    const plastico = MAT_EXT.find(x => x.key === 'sellos_plastico')
    return cableAuto(bins, matExt[entCol === m.cliEnt ? plastico.cliEnt : plastico.ent], matExt[`${entCol}__auto`])
  }
  const entEfExt = (m, manualCol, valCol, bins) => (m.auto && !matExt[manualCol]) ? autoValExt(m, bins, valCol) : (parseFloat(matExt[valCol]) || 0)
  async function guardarMatExt() {
    if (!esExternoMat) return
    const n = v => parseFloat(v) || 0
    const bins = binsExtActual()
    const payload = { despacho_id: despacho.id }
    MAT_EXT.forEach(x => {
      payload[x.ent] = entEfExt(x, `${x.ent}__man`, x.ent, bins)
      payload[x.cliEnt] = entEfExt(x, `${x.cliEnt}__man`, x.cliEnt, bins)
      payload[x.dev] = n(matExt[x.dev]); payload[x.dan] = n(matExt[x.dan])
      payload[x.danCobra] = !!matExt[x.danCobra]
      payload[x.cliDev] = n(matExt[x.cliDev])
    })
    const { error } = await supabaseCL.from('materiales_externos').upsert(payload, { onConflict: 'despacho_id' })
    if (error) throw new Error('Materiales externos: ' + error.message)
  }
  function renderMatExtSection() {
    const bins = binsExtActual()
    const multBtns = (
      <div style={{ display: 'flex', gap: 6 }}>
        {[[22, 'Fría ×22'], [23, 'Caliente ×23']].map(([v, l]) => (
          <button key={v} type="button" onClick={() => setMultiplicador(v)} style={{ padding: '3px 10px', borderRadius: 20, border: 'none', cursor: 'pointer', fontSize: 11, background: multiplicador === v ? '#022847' : '#e5e7eb', color: multiplicador === v ? '#fff' : '#374151' }}>{l}</button>
        ))}
      </div>
    )
    const card = (m, entCol, devCol, opts = {}) => {
      const { danCol, danCobraCol, color = '#27500A' } = opts
      const esAuto = !!m.auto
      const manualCol = `${entCol}__man`
      const man = !!matExt[manualCol]
      const autoNow = autoValExt(m, bins, entCol)
      const showDan = !!danCol
      return (
        <div key={entCol} style={{ background: '#fff', border: `0.5px solid ${opts.bd || '#C0DD97'}`, borderRadius: '8px', padding: '9px 11px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <div style={{ fontSize: '12px', fontWeight: '600', color }}>{m.label}{esAuto && !man && <span style={{ fontSize: 9, color: '#9ca3af', marginLeft: 5 }}>auto {m.auto === 'sacos' ? `×${multiplicador}` : '×4'}</span>}</div>
            {esAuto && (
              <div style={{ display: 'flex', gap: 3 }}>
                {['auto', 'man'].map(mode => {
                  const active = mode === 'man' ? man : !man
                  return <button key={mode} type="button" onClick={() => { if (mode === 'man') { setMatExtVal(manualCol, true); if (matExt[entCol] === undefined || matExt[entCol] === '') setMatExtVal(entCol, String(autoNow)) } else { setMatExtVal(manualCol, false); if (m.auto === 'cable') setMatExtVal(`${entCol}__auto`, true) } }} style={{ fontSize: 9, padding: '2px 7px', borderRadius: 10, border: 'none', cursor: 'pointer', background: active ? '#022847' : '#e5e7eb', color: active ? '#fff' : '#6b7280' }}>{mode === 'man' ? 'Man' : 'Auto'}</button>
                })}
              </div>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: showDan ? 'repeat(3, 1fr)' : '1fr 1fr', gap: '6px' }}>
            <div><label style={{ display: 'block', fontSize: '10px', color: '#6b7280', marginBottom: '2px' }}>Entregado</label>
              {esAuto && !man
                ? <div style={{ ...inp, background: '#f3f4f6', color: '#6b7280' }}>{autoNow}</div>
                : <input type="number" inputMode="numeric" style={inp} value={matExt[entCol] ?? ''} onChange={e => { setMatExtVal(entCol, e.target.value); if (m.key === 'sellos_plastico') { const cable = MAT_EXT.find(x => x.key === 'sellos_cable'); setMatExtVal(`${entCol === m.cliEnt ? cable.cliEnt : cable.ent}__auto`, false) } }} />}
            </div>
            <div><label style={{ display: 'block', fontSize: '10px', color: '#6b7280', marginBottom: '2px' }}>Devuelto</label><input type="number" inputMode="numeric" style={inp} value={matExt[devCol] ?? ''} onChange={e => setMatExtVal(devCol, e.target.value)} /></div>
            {showDan && <div><label style={{ display: 'block', fontSize: '10px', color: '#b45309', marginBottom: '2px' }}>Dañado</label><input type="number" inputMode="numeric" style={{ ...inp, borderColor: '#f0c98a' }} value={matExt[danCol] ?? ''} onChange={e => setMatExtVal(danCol, e.target.value)} /></div>}
          </div>
          {showDan && (parseFloat(matExt[danCol]) || 0) > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', fontSize: '11px', color: '#b45309', cursor: 'pointer' }}>
              <input type="checkbox" checked={!!matExt[danCobraCol]} onChange={e => setMatExtVal(danCobraCol, e.target.checked)} />
              Cobrar el dañado al cliente
            </label>
          )}
        </div>
      )
    }
    return (
      <div style={{ marginBottom: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>{multBtns}</div>
        <EditSeccion titulo="Materiales puestos por CostaMarket" color="#27500A" bg="#EAF3DE" bd="#97C459">
          <div style={{ fontSize: '11px', color: '#3B6D11', marginBottom: '10px' }}>Material tuyo (salió de tu bodega). Se cobra al cliente aparte y descuenta del inventario. El dañado baja del inventario; por defecto no se cobra.</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
            {MAT_EXT.map(m => card(m, m.ent, m.dev, { danCol: m.dan, danCobraCol: m.danCobra, color: '#27500A', bd: '#C0DD97' }))}
          </div>
        </EditSeccion>
        <EditSeccion titulo="Material del cliente (solo control)" color="#334155" bg="#e2e8f0" bd="#94a3b8">
          <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '10px' }}>Material que NO es tuyo (lo puso el cliente). Solo control — no se cobra ni toca tu inventario.</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
            {MAT_EXT.map(m => card(m, m.cliEnt, m.cliDev, { color: '#334155', bd: '#e2e8f0' }))}
          </div>
        </EditSeccion>
      </div>
    )
  }
  const [multiplicador, setMultiplicador] = useState(23)
  const [transportistasState, setTransportistasState] = useState(transportistas)
  const [loading, setLoading] = useState(false)
  // Números de guía ya usados en el aguaje (para avisar duplicados al escribir)
  const [guiasUsadas, setGuiasUsadas] = useState(new Set())
  useEffect(() => {
    let vivo = true
    ;(async () => {
      if (!despacho.aguaje_id) return
      // Solo comparar contra guías del MISMO día — las de otras fechas son arrastre normal
      const { data: desps } = await supabaseCL.from('despachos').select('id').eq('aguaje_id', despacho.aguaje_id).eq('fecha', despacho.fecha)
      const ids = (desps || []).map(d => d.id)
      if (!ids.length) return
      const { data: dtsA } = await supabaseCL.from('despacho_transportistas').select('id').in('despacho_id', ids)
      const dtIds = (dtsA || []).map(x => x.id)
      if (!dtIds.length) return
      const { data: gs } = await supabaseCL.from('guias').select('numero_guia, despacho_transportista_id').in('despacho_transportista_id', dtIds)
      if (!vivo) return
      const propio = transportistaExistente?.id
      const set = new Set()
      ;(gs || []).forEach(g => { if (g.despacho_transportista_id !== propio) { const n = String(g.numero_guia || '').trim(); if (n) set.add(n) } })
      setGuiasUsadas(set)
    })()
    return () => { vivo = false }
  }, [])
  const esGuiaDup = num => {
    const n = String(num || '').trim()
    if (!n) return false
    return guiasUsadas.has(n) || guias.filter(x => String(x.numero_guia || '').trim() === n).length > 1
  }

  const fincasDelDespacho = [
    despacho.finca_id ? { id: despacho.finca_id, nombre: despacho.fincas?.nombre || despacho.finca_id, piscinas: despacho.piscina_id ? [{ id: despacho.piscina_id, numero: despacho.piscinas?.numero }] : [] } : null,
    ...((despacho.fincas_adicionales || []).map(f => ({ id: f.finca_id, nombre: f.finca_nombre, piscinas: f.piscinas || (f.piscina_id ? [{ id: f.piscina_id, numero: f.piscina_numero }] : []) })))
  ].filter(Boolean)

  function recomputeMateriales(materiales, binsTotal, mult) {
    return {
      ...materiales,
      sacos_hielo: materiales.sacos_hielo_manual ? materiales.sacos_hielo : binsTotal * mult,
      sellos_cable: materiales.sellos_cable_manual ? materiales.sellos_cable : (materiales.sellos_plastico > 0 ? 0 : binsTotal * 4),
    }
  }

  function fincaPiscinaDefault(ultimaGuia, guiasPrevias) {
    const sinFincasAdicionales = !despacho.fincas_adicionales?.length
    const fincaDefault = ultimaGuia?.finca_id || (sinFincasAdicionales && despacho.finca_id ? despacho.finca_id : '')
    const piscinasFincaDefault = fincasDelDespacho.find(f => f.id === fincaDefault)?.piscinas || []
    const piscinaDefault = ultimaGuia?.piscina_id || (piscinasFincaDefault.length === 1 ? piscinasFincaDefault[0].id : (fincaDefault === despacho.finca_id ? (despacho.piscina_id || despacho.piscinas?.id || '') : ''))
    return { fincaDefault, piscinaDefault }
  }

  // ---------- Modo edicion (un transportista existente) ----------
  const [esLogisticaCliente, setEsLogisticaCliente] = useState(!!transportistaExistente?.es_logistica_cliente)
  const [choferNombreDespacho, setChoferNombreDespacho] = useState(transportistaExistente?.chofer_nombre_despacho || '')
  const [placaDespacho, setPlacaDespacho] = useState(placaDe(transportistaExistente))
  const [choferCedula, setChoferCedula] = useState(transportistaExistente?.transportistas?.chofer_cedula || '')
  const [choferCelular, setChoferCelular] = useState(transportistaExistente?.transportistas?.chofer_celular || '')
  const [materiales, setMateriales] = useState({
    sacos_hielo_manual: !!transportistaExistente,
    sellos_cable_manual: !!transportistaExistente,
    sacos_hielo: transportistaExistente?.sacos_hielo || 0, sellos_cable: transportistaExistente?.sellos_cable || 0,
    sellos_plastico: transportistaExistente?.sellos_plastico || 0, sello_botella: transportistaExistente?.sello_botella || 0,
    fajas: transportistaExistente?.fajas || 0, kavetas_caladas: transportistaExistente?.kavetas_caladas || 0,
    kavetas_conicas: transportistaExistente?.kavetas_conicas || 0, meta_entregado: transportistaExistente?.meta_entregado || 0,
    meta_devuelto: transportistaExistente?.meta_devuelto || 0, sal_entregada: transportistaExistente?.sal_entregada || 0,
    sal_devuelta: transportistaExistente?.sal_devuelta || 0, bins_devueltos: transportistaExistente?.bins_devueltos || 0,
    kavetas_caladas_devueltas: transportistaExistente?.kavetas_caladas_devueltas || 0,
    kavetas_conicas_devueltas: transportistaExistente?.kavetas_conicas_devueltas || 0,
    sellos_cable_devueltos: transportistaExistente?.sellos_cable_devueltos || 0,
    sellos_plastico_devueltos: transportistaExistente?.sellos_plastico_devueltos || 0,
    sellos_botella_devueltos: transportistaExistente?.sellos_botella_devueltos || 0,
    fajas_devueltas: transportistaExistente?.fajas_devueltas || 0,
    sacos_hielo_devueltos: transportistaExistente?.sacos_hielo_devueltos || 0,
    sellos_cable_danados: transportistaExistente?.sellos_cable_danados || 0,
    sellos_plastico_danados: transportistaExistente?.sellos_plastico_danados || 0,
    sellos_botella_danados: transportistaExistente?.sellos_botella_danados || 0,
    fajas_danadas: transportistaExistente?.fajas_danadas || 0,
    observacion: transportistaExistente?.observacion || '',
  })
  const [guias, setGuias] = useState(
    transportistaExistente?.guias?.length > 0
      ? transportistaExistente.guias.map(g => ({ numero_guia: g.numero_guia || '', finca_id: g.finca_id || despacho.finca_id || '', piscina_id: g.piscina_id || despacho.piscina_id || '', origen_externo: g.origen_externo || despacho.destino_externo || '', piscinas_externo: g.piscinas_externo || despacho.piscinas_externo || '', lbs_programadas: g.lbs_programadas ?? despacho.lbs_programadas ?? '', lbs_recibidas: g.lbs_recibidas ?? '', bins: g.bins || '' }))
      : [{ numero_guia: '', finca_id: despacho.finca_id || '', piscina_id: despacho.piscina_id || despacho.piscinas?.id || '', origen_externo: despacho.destino_externo || '', piscinas_externo: despacho.piscinas_externo || '', lbs_programadas: despacho.lbs_programadas || '', lbs_recibidas: '', bins: '' }]
  )
  const [piscinasPorFinca, setPiscinasPorFinca] = useState({})
  const binsTotal = guias.reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
  // Devoluciones de bins y sacos POR FINCA (para que el cobro por finca cuadre cuando un chofer trae de varias fincas)
  const [devFinca, setDevFinca] = useState({})
  const [devLoaded, setDevLoaded] = useState(false)
  const [devMatSel, setDevMatSel] = useState(() => { const s = matsPlanificados(DEV_MATS, materiales, binsTotal); return s.length ? s : ['bins'] })
  const [danMatSel, setDanMatSel] = useState(() => matsPlanificados(DAN_MATS, materiales, binsTotal))
  const setDevFincaVal = (fid, k, v) => setDevFinca(p => ({ ...p, [fid]: { ...(p[fid] || {}), [k]: v } }))
  const fincasTransp = [...new Set(guias.map(g => g.finca_id).filter(Boolean))].map(id => ({ id, nombre: (fincas.find(f => f.id === id)?.nombre) || (fincasDelDespacho.find(f => f.id === id)?.nombre) || id }))
  const sumDF = k => Object.values(devFinca).reduce((s, v) => s + (parseInt(v?.[k]) || 0), 0)
  const binsPorFincaGuias = gs => (gs || []).reduce((o, g) => { if (g.finca_id) o[g.finca_id] = (o[g.finca_id] || 0) + (parseInt(g.bins) || 0); return o }, {})
  async function guardarDevFinca(dtId) {
    const anteriores = await exigir(supabaseCL.from('devoluciones_finca').select('id, finca_id').eq('despacho_transportista_id', dtId), 'Devoluciones por finca')
    const binsMap = binsPorFincaGuias(guias)
    const filas = fincasTransp.map(f => {
      const row = { despacho_id: despacho.id, despacho_transportista_id: dtId, finca_id: f.id }
      DEV_MATS.forEach(m => { row[m.col] = parseInt(devFinca[f.id]?.[m.key]) || 0 })
      DAN_MATS.forEach(m => { row[m.col] = parseInt(devFinca[f.id]?.[m.key]) || 0 })
      USADO_MATS.forEach(m => { row[m.col] = usadoEfectivo(m, devFinca[f.id], binsMap[f.id], multiplicador); if (m.mcol) row[m.mcol] = !!devFinca[f.id]?.[m.mkey] })
      return row
    })
    // Primero se actualiza cada finca; solo después se quitan las que ya no están.
    if (filas.length) await exigir(supabaseCL.from('devoluciones_finca').upsert(filas, { onConflict: 'despacho_transportista_id,finca_id' }), 'Devoluciones por finca')
    await borrarIds(supabaseCL, 'devoluciones_finca', (anteriores || []).filter(a => !filas.some(f => f.finca_id === a.finca_id)).map(a => a.id), 'Devoluciones por finca')
  }
  const guiaInputId = (i, col) => `guia-${i}-${col}`
  const focoPendienteRef = useRef(null)
  function manejarTeclaGuia(e, i, col, alFinal) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const siguiente = document.getElementById(guiaInputId(i + 1, col))
    if (siguiente) { siguiente.focus(); siguiente.select?.() }
    else { alFinal() }
  }
  useEffect(() => {
    if (focoPendienteRef.current) {
      const { col } = focoPendienteRef.current
      const rowIndex = guias.length - 1
      const el = document.getElementById(guiaInputId(rowIndex, col))
      if (el) { el.focus(); el.select?.() }
      focoPendienteRef.current = null
    }
  }, [guias.length])

  // Cargar lo guardado por finca sin cambiar lo que no se toque (ver lib/porFinca).
  useEffect(() => {
    let cancel = false
    async function cargarDev() {
      if (transportistaExistente) {
        const { data, error } = await supabaseCL.from('devoluciones_finca')
          .select('*').eq('despacho_transportista_id', transportistaExistente.id)
        if (cancel) return
        if (error) { alert('No se pudieron cargar las devoluciones. Cierra y vuelve a abrir antes de guardar.'); return }
        const mult = multiplicadorGuardado(data, transportistaExistente, guias)
        setMultiplicador(mult)
        setDevFinca(valoresPorFinca({ filas: data, transportista: transportistaExistente, guias, multiplicador: mult, DEV: DEV_MATS, DAN: DAN_MATS, USADO: USADO_MATS }))
      }
      if (!cancel) setDevLoaded(true)
    }
    cargarDev()
    return () => { cancel = true }
  }, [])

  // Mantener los totales del transportista = suma por finca (para liquidación, conciliación y Control de Sellos).
  useEffect(() => {
    if (!devLoaded) return
    DEV_MATS.forEach(m => setMat(m.col, sumDF(m.key)))
    DAN_MATS.forEach(m => setMat(m.col, sumDF(m.key)))
    // Propagar el usado por finca al total del transportista (para conciliación, liquidación, Control de Sellos).
    // Auto (sacos/cable) solo desde aguaje 18; los manuales (meta/sal/kavetas/sellos/fajas) siempre.
    const binsMap = binsPorFincaGuias(guias)
    USADO_MATS.forEach(m => {
      if (m.auto && !aguajeNuevo) return
      setMat(m.tcol, fincasTransp.reduce((s, f) => s + usadoEfectivo(m, devFinca[f.id], binsMap[f.id], multiplicador), 0))
    })
  }, [devFinca, devLoaded, multiplicador, binsTotal])

  useEffect(() => {
    if (!transportistaExistente) return
    if (despacho.tipo_despacho === 'externo') return
    const fincasACargar = [...new Set(guias.map(g => g.finca_id).filter(Boolean))]
    fincasACargar.forEach(fincaId => {
      if (!piscinasPorFinca[fincaId]) {
        supabaseCL.from('piscinas').select('id, numero').eq('finca_id', fincaId).eq('activa', true)
          .then(({ data }) => setPiscinasPorFinca(p => ({ ...p, [fincaId]: (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)) })))
      }
    })
  }, [guias])

  useEffect(() => {
    if (transportistaExistente) setMateriales(m => recomputeMateriales(m, binsTotal, multiplicador))
  }, [binsTotal, multiplicador])

  function setMat(f, v) { setMateriales(p => ({ ...p, [f]: v })) }
  function setGuia(i, f, v) {
    if (f === 'finca_id' && despacho.tipo_despacho !== 'externo') {
      const anterior = guias[i]?.finca_id || guias[i]?.fincaAnterior
      if (v && anterior && anterior !== v && !guias.some((g, x) => x !== i && g.finca_id === anterior)) {
        setDevFinca(p => {
          if (!p[anterior] || p[v]) return p
          const { [anterior]: valores, ...resto } = p
          return { ...resto, [v]: valores }
        })
      }
    }
    setGuias(prev => prev.map((g, idx) => idx !== i ? g : { ...g, [f]: v, ...(f === 'finca_id' && !v && g.finca_id ? { fincaAnterior: g.finca_id } : {}) }))
  }
  function agregarGuia() {
    setGuias(prev => {
      const ultima = prev[prev.length - 1]
      const { fincaDefault, piscinaDefault } = fincaPiscinaDefault(ultima)
      return [...prev, { numero_guia: '', finca_id: fincaDefault, piscina_id: piscinaDefault, origen_externo: ultima?.origen_externo || '', piscinas_externo: ultima?.piscinas_externo || '', lbs_programadas: '', lbs_recibidas: '', bins: '' }]
    })
  }
  function quitarGuia(i) { setGuias(prev => prev.filter((_, idx) => idx !== i)) }

  // ---------- Modo alta (varios transportistas nuevos) ----------
  function crearBloqueVacio() {
    return {
      key: `${Date.now()}-${Math.random()}`,
      transportistaId: '', choferNombreDespacho: '', placaDespacho: '', choferCedula: '', choferCelular: '', mostrandoNuevaPlaca: false,
      devFinca: {},
      materiales: { sacos_hielo_manual: false, sellos_cable_manual: false, sacos_hielo: 0, sellos_cable: 0, sellos_plastico: 0, sello_botella: 0, fajas: 0, kavetas_caladas: 0, kavetas_conicas: 0, meta_entregado: 0, meta_devuelto: 0, sal_entregada: 0, sal_devuelta: 0, bins_devueltos: 0, kavetas_caladas_devueltas: 0, kavetas_conicas_devueltas: 0, sellos_cable_devueltos: 0, sellos_plastico_devueltos: 0, sellos_botella_devueltos: 0, fajas_devueltas: 0, sacos_hielo_devueltos: 0, sellos_cable_danados: 0, sellos_plastico_danados: 0, sellos_botella_danados: 0, fajas_danadas: 0, observacion: '' },
      guias: [{ numero_guia: '', finca_id: despacho.finca_id || '', piscina_id: despacho.piscina_id || despacho.piscinas?.id || '', origen_externo: despacho.destino_externo || '', piscinas_externo: despacho.piscinas_externo || '', lbs_programadas: '', lbs_recibidas: '', bins: '' }],
    }
  }
  const [bloques, setBloques] = useState(!transportistaExistente ? [crearBloqueVacio()] : [])
  const [piscinasPorFincaBloques, setPiscinasPorFincaBloques] = useState({})

  useEffect(() => {
    if (transportistaExistente) return
    if (despacho.tipo_despacho === 'externo') return
    const fincasACargar = [...new Set(bloques.flatMap(b => b.guias.map(g => g.finca_id)).filter(Boolean))]
    fincasACargar.forEach(fincaId => {
      if (!piscinasPorFincaBloques[fincaId]) {
        supabaseCL.from('piscinas').select('id, numero').eq('finca_id', fincaId).eq('activa', true)
          .then(({ data }) => setPiscinasPorFincaBloques(p => ({ ...p, [fincaId]: (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)) })))
      }
    })
  }, [bloques])
  const guiaInputIdBloque = (bIdx, i, col) => `guiab-${bIdx}-${i}-${col}`
  const focoPendienteBloqueRef = useRef(null)
  function manejarTeclaGuiaBloque(e, bIdx, i, col, alFinal) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const siguiente = document.getElementById(guiaInputIdBloque(bIdx, i + 1, col))
    if (siguiente) { siguiente.focus(); siguiente.select?.() }
    else { alFinal() }
  }
  useEffect(() => {
    if (focoPendienteBloqueRef.current) {
      const { bIdx, col } = focoPendienteBloqueRef.current
      const bloque = bloques[bIdx]
      if (bloque) {
        const rowIndex = bloque.guias.length - 1
        const el = document.getElementById(guiaInputIdBloque(bIdx, rowIndex, col))
        if (el) { el.focus(); el.select?.() }
      }
      focoPendienteBloqueRef.current = null
    }
  }, [bloques])

  function agregarBloque() { setBloques(prev => [...prev, crearBloqueVacio()]) }
  function quitarBloque(idx) { setBloques(prev => prev.filter((_, i) => i !== idx)) }
  function setBloqueField(idx, field, value) { setBloques(prev => prev.map((b, i) => i !== idx ? b : { ...b, [field]: value })) }
  function setBloqueMat(idx, field, value) { setBloques(prev => prev.map((b, i) => i !== idx ? b : { ...b, materiales: { ...b.materiales, [field]: value } })) }
  function setBloqueDevFinca(idx, fid, field, value) { setBloques(prev => prev.map((b, i) => i !== idx ? b : { ...b, devFinca: { ...b.devFinca, [fid]: { ...(b.devFinca?.[fid] || {}), [field]: value } } })) }
  const fincasDeBloque = b => [...new Set((b.guias || []).map(g => g.finca_id).filter(Boolean))].map(id => ({ id, nombre: (fincas.find(f => f.id === id)?.nombre) || (fincasDelDespacho.find(f => f.id === id)?.nombre) || id }))
  const [bloqueDevSel, setBloqueDevSel] = useState(['bins', 'sacos'])
  const [bloqueDanSel, setBloqueDanSel] = useState(DAN_MATS.map(m => m.key))
  function setBloqueMultiplicador(idx, mult) {
    setBloques(prev => prev.map((b, i) => {
      if (i !== idx) return b
      const bt = b.guias.reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
      return { ...b, materiales: recomputeMateriales(b.materiales, bt, mult) }
    }))
  }
  function setBloqueGuia(idx, gi, field, value) {
    setBloques(prev => prev.map((b, i) => {
      if (i !== idx) return b
      const guias = b.guias.map((g, x) => x !== gi ? g : { ...g, [field]: value })
      const bt = guias.reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
      return { ...b, guias, materiales: recomputeMateriales(b.materiales, bt, multiplicador) }
    }))
  }
  function agregarGuiaBloque(idx) {
    setBloques(prev => prev.map((b, i) => {
      if (i !== idx) return b
      const ultima = b.guias[b.guias.length - 1]
      const { fincaDefault, piscinaDefault } = fincaPiscinaDefault(ultima)
      return { ...b, guias: [...b.guias, { numero_guia: '', finca_id: fincaDefault, piscina_id: piscinaDefault, origen_externo: ultima?.origen_externo || '', piscinas_externo: ultima?.piscinas_externo || '', lbs_programadas: '', lbs_recibidas: '', bins: '' }] }
    }))
  }
  function quitarGuiaBloque(idx, gi) { setBloques(prev => prev.map((b, i) => i !== idx ? b : { ...b, guias: b.guias.filter((_, x) => x !== gi) })) }

  const choferesGuardadosRef = useRef(new Set())

  async function guardar() {
    if (transportistaExistente && (esExternoMat ? !matExtCargado : !devLoaded)) { alert('Todavía no se cargan los datos guardados. Espera un momento.'); return }
    if (modoMateriales && transportistaExistente) {
      // Jesús (rol materiales): solo actualiza columnas de materiales/devoluciones
      setLoading(true)
      const { sacos_hielo_manual: _smhM, sellos_cable_manual: _scmM, ...materialesDB } = materiales
      try {
        const hecho = await exigir(supabaseCL.from('despacho_transportistas').update(materialesDB).eq('id', transportistaExistente.id).select('id'), 'Materiales')
        if (!hecho?.length) throw new Error('Materiales: no se guardó (revisa tu permiso)')
        if (esExternoMat) await guardarMatExt(); else await guardarDevFinca(transportistaExistente.id)
      } catch (e) { alert(avisoNoGuardado(e)); return }
      finally { setLoading(false) }
      onGuardado()
      return
    }
    if (transportistaExistente) {
      if (guias.some(g => !g.numero_guia)) { alert('Todas las guias deben tener numero'); return }
      setLoading(true)
      const { sacos_hielo_manual: _smhE, sellos_cable_manual: _scmE, ...materialesDB } = materiales
      try {
        const hecho = await exigir(supabaseCL.from('despacho_transportistas').update({ ...materialesDB, bins_total: binsTotal, chofer_nombre_despacho: choferNombreDespacho || null, placa_despacho: placaParaGuardar(placaDespacho, transportistaExistente.transportistas?.placa), es_logistica_cliente: esLogisticaCliente }).eq('id', transportistaExistente.id).select('id'), 'Transportista')
        if (!hecho?.length) throw new Error('Transportista: no se guardó (revisa tu permiso)')
        await exigir(supabaseCL.from('transportistas').update({ chofer_cedula: choferCedula || null, chofer_celular: choferCelular || null }).eq('id', transportistaExistente.transportista_id), 'Datos del chofer')
        const guiasAnteriores = (await exigir(supabaseCL.from('guias').select('id').eq('despacho_transportista_id', transportistaExistente.id), 'Guías')).map(r => r.id)
        await reemplazar(supabaseCL, 'guias', guiasAnteriores, guias.map(g => ({
        despacho_id: despacho.id, despacho_transportista_id: transportistaExistente.id,
        transportista_id: transportistaExistente.transportista_id,
        cliente_id: despacho.cliente_id,
        finca_id: despacho.tipo_despacho === 'externo' ? null : (g.finca_id || despacho.finca_id || null),
        piscina_id: despacho.tipo_despacho === 'externo' ? null : (g.piscina_id || null),
        origen_externo: despacho.tipo_despacho === 'externo' ? (g.origen_externo || null) : null,
        piscinas_externo: despacho.tipo_despacho === 'externo' ? (g.piscinas_externo || null) : null,
        numero_guia: g.numero_guia,
        lbs_programadas: (g.lbs_programadas !== '' && g.lbs_programadas !== null && g.lbs_programadas !== undefined) ? parseFloat(g.lbs_programadas) : 0,
        lbs_recibidas: (g.lbs_recibidas !== '' && g.lbs_recibidas !== null && g.lbs_recibidas !== undefined) ? parseFloat(g.lbs_recibidas) : null,
        bins: parseInt(g.bins) || 0,
        estado: (g.lbs_recibidas !== '' && g.lbs_recibidas !== undefined) ? 'recibido' : 'pendiente',
      })), 'Guías')
        const liqs = await exigir(supabaseCL.from('liquidacion_despacho').select('id, bins_transportados, tarifa_bin, tarifa_bin_devuelto, trasbordo, bins_adicionales, standby, viatico, bins_no_devueltos, descuento_kavetas, total_pagar').eq('despacho_id', despacho.id).eq('transportista_id', transportistaExistente.transportista_id), 'Liquidación')
        // El pago solo se recalcula si cambiaron los bins (y hay una sola liquidación).
        const cambiosLiq = liqs?.length === 1 ? recalcularPorBins(liqs[0], transportistaExistente.bins_total, binsTotal) : null
        if (cambiosLiq) await exigir(supabaseCL.from('liquidacion_despacho').update(cambiosLiq).eq('id', liqs[0].id), 'Liquidación')
        if (esExternoMat) await guardarMatExt(); else await guardarDevFinca(transportistaExistente.id)
      } catch (e) { alert(avisoNoGuardado(e)); return }
      finally { setLoading(false) }
      onGuardado()
      return
    }

    for (const b of bloques) {
      if (!b.transportistaId) { alert('Selecciona el transportista en todos los choferes agregados'); return }
      if (b.guias.some(g => !g.numero_guia)) { alert('Todas las guias deben tener numero'); return }
    }
    setLoading(true)
    try {
    for (const b of bloques) {
      if (choferesGuardadosRef.current.has(b.key)) continue
      const binsTotalBloque = b.guias.reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
      const { sacos_hielo_manual: _smhB, sellos_cable_manual: _scmB, ...bMaterialesDB } = b.materiales
      // Totales por finca (devoluciones + dañados) para guardar el total en el transportista.
      const dfB = fincasDeBloque(b)
      const binsMapB = binsPorFincaGuias(b.guias)
      const sum = k => dfB.reduce((s, f) => s + (parseInt(b.devFinca?.[f.id]?.[k]) || 0), 0)
      ;[...DEV_MATS, ...DAN_MATS].forEach(m => { bMaterialesDB[m.col] = sum(m.key) })
      // Materiales usados (despachado) por finca → total al transportista.
      USADO_MATS.forEach(m => { bMaterialesDB[m.tcol] = dfB.reduce((s, f) => s + usadoEfectivo(m, b.devFinca?.[f.id], binsMapB[f.id], multiplicador), 0) })
      const dt = await exigir(supabaseCL.from('despacho_transportistas').insert({ despacho_id: despacho.id, transportista_id: b.transportistaId, tipo: 'terrestre', ...bMaterialesDB, bins_total: binsTotalBloque, chofer_nombre_despacho: b.choferNombreDespacho || null, placa_despacho: placaParaGuardar(b.placaDespacho, transportistasState.find(t => t.id === b.transportistaId)?.placa) }).select().single(), 'Chofer')
      try {
      await supabaseCL.from('transportistas').update({ chofer_cedula: b.choferCedula || null, chofer_celular: b.choferCelular || null }).eq('id', b.transportistaId)
      if (dfB.length) {
        const filasDF = dfB.map(f => {
          const row = { despacho_id: despacho.id, despacho_transportista_id: dt.id, finca_id: f.id }
          ;[...DEV_MATS, ...DAN_MATS].forEach(m => { row[m.col] = parseInt(b.devFinca?.[f.id]?.[m.key]) || 0 })
          USADO_MATS.forEach(m => { row[m.col] = usadoEfectivo(m, b.devFinca?.[f.id], binsMapB[f.id], multiplicador); if (m.mcol) row[m.mcol] = !!b.devFinca?.[f.id]?.[m.mkey] })
          return row
        })
        await exigir(supabaseCL.from('devoluciones_finca').insert(filasDF), 'Devoluciones por finca')
      }
      await exigir(supabaseCL.from('guias').insert(b.guias.map(g => ({
        despacho_id: despacho.id, despacho_transportista_id: dt.id,
        transportista_id: b.transportistaId,
        cliente_id: despacho.cliente_id,
        finca_id: despacho.tipo_despacho === 'externo' ? null : (g.finca_id || despacho.finca_id || null),
        piscina_id: despacho.tipo_despacho === 'externo' ? null : (g.piscina_id || null),
        origen_externo: despacho.tipo_despacho === 'externo' ? (g.origen_externo || null) : null,
        piscinas_externo: despacho.tipo_despacho === 'externo' ? (g.piscinas_externo || null) : null,
        numero_guia: g.numero_guia,
        lbs_programadas: (g.lbs_programadas !== '' && g.lbs_programadas !== null && g.lbs_programadas !== undefined) ? parseFloat(g.lbs_programadas) : 0,
        lbs_recibidas: (g.lbs_recibidas !== '' && g.lbs_recibidas !== null && g.lbs_recibidas !== undefined) ? parseFloat(g.lbs_recibidas) : null,
        bins: parseInt(g.bins) || 0,
        estado: (g.lbs_recibidas !== '' && g.lbs_recibidas !== undefined) ? 'recibido' : 'pendiente',
      }))), 'Guías')
      } catch (e) {
        // Sin guías el chofer queda incompleto: se quita para poder reintentar sin duplicar.
        await supabaseCL.from('guias').delete().eq('despacho_transportista_id', dt.id)
        await supabaseCL.from('despacho_transportistas').delete().eq('id', dt.id)
        throw e
      }
      choferesGuardadosRef.current.add(b.key)
    }
    if (esExternoMat) await guardarMatExt()
    await exigir(supabaseCL.from('despachos').update({ estado: 'despachado' }).eq('id', despacho.id).eq('estado', 'planificado'), 'Estado del despacho')
    } catch (e) {
      const n = choferesGuardadosRef.current.size
      alert(avisoNoGuardado(e) + (n ? `\n\n${n} chofer(es) ya quedaron guardados y no se repetirán. Si necesitas cambiarlos, recarga la página y edítalos.` : ''))
      setLoading(false)
      return
    }
    setLoading(false)
    onGuardado()
  }

  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '13px', background: '#fff', color: '#111827' }
  const inpG = { ...inp, padding: '10px', fontSize: '14px' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }
  const lblV = { ...lbl, color: '#0369a1' }
  const lblG = { ...lbl, color: '#3B6D11' }
  const lblR = { ...lbl, color: '#dc2626' }

  function renderMateriales(fincas, valores, onSetVal, mult, onMult, guiasBins) {
    const inpN = { width: '72px', padding: '7px 8px', border: '1px solid #e2e5e9', borderRadius: '8px', fontSize: '13px', textAlign: 'center', boxSizing: 'border-box' }
    const seg = (activo, onA, onM) => (
      <span style={{ display: 'inline-flex', background: '#f1f3f5', borderRadius: 6, padding: 2, marginBottom: 5 }}>
        <button type="button" onClick={onA} style={{ padding: '1px 7px', fontSize: 9, fontWeight: 500, border: 'none', cursor: 'pointer', borderRadius: 4, background: !activo ? '#022847' : 'transparent', color: !activo ? '#fff' : '#64748b' }}>Auto</button>
        <button type="button" onClick={onM} style={{ padding: '1px 7px', fontSize: 9, fontWeight: 500, border: 'none', cursor: 'pointer', borderRadius: 4, background: activo ? '#022847' : 'transparent', color: activo ? '#fff' : '#64748b' }}>Man</button>
      </span>
    )
    const tot = m => fincas.reduce((s, f) => s + usadoEfectivo(m, valores?.[f.id], guiasBins[f.id], mult), 0)
    const pedirAuto = (fid, m) => { onSetVal(fid, m.mkey, false); if (m.auto === 'cable') onSetVal(fid, 'uCableP', true) }
    const escribir = (fid, m, v) => {
      onSetVal(fid, m.key, v)
      if (m.auto) onSetVal(fid, m.mkey, true)
      if (m.key === 'uPlast') onSetVal(fid, 'uCableP', false)
    }
    const tempCtrl = (
      <div style={{ display: 'inline-flex', background: '#f1f3f5', borderRadius: 9, padding: 3 }}>
        {[22, 23].map(x => <button key={x} type="button" onClick={() => onMult(x)} style={{ padding: '5px 14px', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 12, fontWeight: 500, background: mult === x ? '#022847' : 'transparent', color: mult === x ? '#fff' : '#475569' }}>{x === 22 ? 'Fría ×22' : 'Caliente ×23'}</button>)}
      </div>
    )
    const P = PAL.verde
    const th = { padding: '0 10px 8px', fontSize: 10, letterSpacing: '.05em', textTransform: 'uppercase', color: P.lbl, fontWeight: 500, textAlign: 'center' }
    const celda = (f, m) => {
      const val = valores?.[f.id]
      const manual = m.auto ? !!val?.[m.mkey] : true
      const shown = m.auto && !manual ? usadoAuto(m, guiasBins[f.id], mult, val) : (val?.[m.key] ?? '')
      return (<>{m.auto && seg(manual, () => pedirAuto(f.id, m), () => onSetVal(f.id, m.mkey, true))}
        <input type="number" inputMode="numeric" style={{ ...inpN, background: (m.auto && !manual) ? '#eef1f4' : '#fff', color: (m.auto && !manual) ? '#64748b' : '#0f172a' }} value={shown} disabled={m.auto && !manual}
          onChange={e => escribir(f.id, m, e.target.value)} /></>)
    }
    return (
      <div style={{ background: P.bg, border: `1px solid ${P.bd}`, borderRadius: 14, overflow: 'hidden', marginBottom: 16 }}>
        <div style={{ background: P.head, borderBottom: `1px solid ${P.bd}`, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div><div style={{ fontSize: 15, fontWeight: 500, color: P.txt }}>Materiales usados</div><div style={{ fontSize: 12, color: P.lbl, marginTop: 1 }}>Despachado por finca · auto = bins × {mult} / × 4</div></div>
          {tempCtrl}
        </div>
        <div style={{ padding: '16px 18px' }}>
        {fincas.length === 0 ? (
          <div style={{ fontSize: 12, color: P.lbl }}>Agrega guías con su finca para registrar los materiales usados por finca.</div>
        ) : fincas.length === 1 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
            {USADO_MATS.map(m => {
              const val = valores?.[fincas[0].id]
              const manual = m.auto ? !!val?.[m.mkey] : true
              const shown = m.auto && !manual ? usadoAuto(m, guiasBins[fincas[0].id], mult, val) : (val?.[m.key] ?? '')
              return (
              <div key={m.key}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5, minHeight: 20 }}><label style={{ fontSize: 11, color: P.lbl, fontWeight: 500 }}>{m.label}</label>{m.auto && seg(manual, () => pedirAuto(fincas[0].id, m), () => onSetVal(fincas[0].id, m.mkey, true))}</div>
                <input type="number" inputMode="numeric" style={{ width: '100%', padding: '9px 11px', border: '1px solid #dfe3e8', borderRadius: 9, fontSize: 14, boxSizing: 'border-box', background: (m.auto && !manual) ? '#eef1f4' : '#fff', color: (m.auto && !manual) ? '#64748b' : '#0f172a' }} value={shown} disabled={m.auto && !manual} onChange={e => escribir(fincas[0].id, m, e.target.value)} /></div>
            )})}
          </div>
        ) : (
          <div style={{ overflowX: 'auto', margin: '0 -4px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr>
              <th style={{ ...th, textAlign: 'left' }}>Finca</th>
              {USADO_MATS.map(m => <th key={m.key} style={th}>{m.label}</th>)}
            </tr></thead>
            <tbody>
              {fincas.map((f, i) => (
                <tr key={f.id} style={{ background: i % 2 ? '#fafbfc' : '#fff' }}>
                  <td style={{ padding: '8px 10px' }}><span style={{ fontWeight: 500 }}>{f.nombre}</span> <span style={{ fontSize: 10, color: '#64748b', background: '#eef2f7', borderRadius: 20, padding: '1px 7px' }}>{guiasBins[f.id] || 0} bins</span></td>
                  {USADO_MATS.map(m => <td key={m.key} style={{ padding: '8px 10px', textAlign: 'center', verticalAlign: 'top' }}>{celda(f, m)}</td>)}
                </tr>
              ))}
              <tr>
                <td style={{ padding: '11px 10px 2px', fontSize: 12, fontWeight: 500, color: P.txt, borderTop: `1.5px solid ${P.bd}` }}>Total</td>
                {USADO_MATS.map(m => <td key={m.key} style={{ padding: '11px 10px 2px', textAlign: 'center', fontWeight: 500, color: P.txt, borderTop: `1.5px solid ${P.bd}` }}>{tot(m)}</td>)}
              </tr>
            </tbody>
          </table>
          </div>
        )}
        </div>
      </div>
    )
  }

  return (
    <div style={{ background: '#f0f9ff', border: '0.5px solid #bae6fd', borderRadius: '10px', padding: '16px', marginBottom: '12px' }}>
      <div style={{ fontSize: '12px', fontWeight: '600', color: '#0369a1', marginBottom: '14px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {transportistaExistente ? 'Editar transportista' : 'Agregar transportistas terrestres'}
      </div>
      <div style={{ background: '#e0f2fe', borderRadius: '8px', padding: '10px 12px', marginBottom: '14px', fontSize: '12px', color: '#0369a1' }}>
        Cliente: <strong>{despacho.clientes?.nombre}</strong>
        {despacho.tipo_despacho === 'externo'
          ? <> · Origen: <strong>{despacho.destino_externo || '—'}</strong>{despacho.piscinas_externo && <> · Piscinas: <strong>{despacho.piscinas_externo}</strong></>}{despacho.muelle && <> · Muelle: <strong>{despacho.muelle}</strong></>}</>
          : (despacho.fincas?.nombre && <> · Finca: <strong>{despacho.fincas.nombre}{despacho.piscinas?.numero ? ` P.${despacho.piscinas.numero}` : ''}</strong></>)
        }
        · Lbs prog.: <strong>{despacho.lbs_programadas?.toLocaleString()}</strong>
      </div>

      {transportistaExistente ? (
        <>
          {modoMateriales && (
            <div style={{ background: '#f0f4f8', borderRadius: '8px', padding: '10px 12px', marginBottom: '14px', fontSize: '12px', color: '#022847' }}>
              Chofer: <strong>{transportistaExistente.transportistas?.chofer_nombre}</strong> · Placa: <strong>{placaDe(transportistaExistente)}</strong> · Bins: <strong>{binsTotal}</strong>
              <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '3px' }}>Solo puedes editar materiales y devoluciones.</div>
            </div>
          )}
          {!modoMateriales && (<>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', background: esLogisticaCliente ? '#ecfeff' : '#f9fafb', border: `1px solid ${esLogisticaCliente ? '#0e7490' : '#e5e7eb'}`, borderRadius: '8px', padding: '10px 12px', marginBottom: '14px', cursor: 'pointer' }}>
            <input type="checkbox" checked={esLogisticaCliente} onChange={e => setEsLogisticaCliente(e.target.checked)} style={{ margin: 0 }} />
            <div>
              <div style={{ fontSize: '12px', fontWeight: '600', color: '#0e5566' }}>Es logística cliente (transporte del cliente)</div>
              <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '1px' }}>Solo control (chofer, guía, lbs). No suma materiales, no se cobra en liquidación ni detalle.</div>
            </div>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '12px', marginBottom: '14px' }}>
            <div>
              <label style={lblV}>Placa en este viaje</label>
              <input style={inp} value={placaDespacho} onChange={e => setPlacaDespacho(e.target.value.toUpperCase())} placeholder={transportistaExistente.transportistas?.placa || 'Placa...'} />
              <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '3px' }}>Ficha: {transportistaExistente.transportistas?.placa} — {transportistaExistente.transportistas?.chofer_nombre}. Cámbiala si el chofer fue en otro carro</div>
            </div>
            <div>
              <label style={lblV}>Nombre chofer en este despacho</label>
              <input style={inp} value={choferNombreDespacho} onChange={e => setChoferNombreDespacho(e.target.value)} placeholder="Nombre del chofer..." />
              <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '3px' }}>Modificable si el vehículo lo maneja otro chofer</div>
            </div>
            <div><label style={lblV}>Cédula</label><input style={inp} value={choferCedula} onChange={e => setChoferCedula(e.target.value)} placeholder="0912345678" /></div>
            <div><label style={lblV}>Celular</label><input style={inp} value={choferCelular} onChange={e => setChoferCelular(e.target.value)} placeholder="0991234567" /></div>
          </div>

          <div style={{ marginBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <div style={{ fontSize: '11px', fontWeight: '600', color: '#0369a1', textTransform: 'uppercase' }}>Guias ({guias.length}) — Bins total: {binsTotal}</div>
              <div style={{ fontSize: '10px', color: '#9ca3af' }}>Tab o Enter para moverte entre celdas, como en una hoja de calculo</div>
            </div>
            {(() => {
              const cols = '1fr 1fr 0.8fr 1fr 1.5fr 1fr 26px'
              return (
                <div style={{ border: '0.5px solid #bae6fd', borderRadius: '8px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: cols, gap: '8px', padding: '7px 10px', background: '#f9fafb', alignItems: 'center', borderRadius: '8px 8px 0 0' }}>
                    <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>No. Guia</span>
                    <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>Lbs prog.</span>
                    <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>Bins</span>
                    <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>Lbs recibidas</span>
                    <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>Finca</span>
                    <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>Piscina</span>
                    <span></span>
                  </div>
                  {guias.map((g, i) => (
                    <div key={i} style={{ display: 'grid', gridTemplateColumns: cols, gap: '8px', padding: '8px 10px', borderTop: '0.5px solid #e5e7eb', alignItems: 'start' }}>
                      <div>
                        <input id={guiaInputId(i, 'numero')} value={g.numero_guia} onChange={e => setGuia(i, 'numero_guia', e.target.value)}
                          onKeyDown={e => manejarTeclaGuia(e, i, 'numero', () => { focoPendienteRef.current = { col: 'numero' }; agregarGuia() })}
                          placeholder="ej. 3022" style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: `1px solid ${esGuiaDup(g.numero_guia) ? '#dc2626' : '#d1d5db'}`, borderRadius: '5px', fontSize: '13px' }} />
                        {esGuiaDup(g.numero_guia) && <div style={{ fontSize: '10px', color: '#dc2626', marginTop: '2px', fontWeight: '600' }}>⚠ N° de guía repetido</div>}
                      </div>
                      <input id={guiaInputId(i, 'lbsprog')} type="number" inputMode="numeric" value={g.lbs_programadas}
                        onChange={e => { setGuia(i, 'lbs_programadas', e.target.value); const lbs = parseFloat(e.target.value) || 0; if (lbs > 0) setGuia(i, 'bins', Math.ceil(lbs / 1000)) }}
                        onKeyDown={e => manejarTeclaGuia(e, i, 'lbsprog', () => { focoPendienteRef.current = { col: 'lbsprog' }; agregarGuia() })}
                        placeholder="0" style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px', textAlign: 'right' }} />
                      <input id={guiaInputId(i, 'bins')} type="number" inputMode="numeric" value={g.bins} onChange={e => setGuia(i, 'bins', e.target.value)}
                        onKeyDown={e => manejarTeclaGuia(e, i, 'bins', () => { focoPendienteRef.current = { col: 'bins' }; agregarGuia() })}
                        placeholder="0" style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px', textAlign: 'right' }} />
                      <input id={guiaInputId(i, 'lbsrec')} type="number" inputMode="numeric" value={g.lbs_recibidas}
                        onChange={e => { setGuia(i, 'lbs_recibidas', e.target.value); const lbs = parseFloat(e.target.value) || 0; if (lbs > 0) setGuia(i, 'bins', Math.ceil(lbs / 1000)) }}
                        onKeyDown={e => manejarTeclaGuia(e, i, 'lbsrec', () => { focoPendienteRef.current = { col: 'lbsrec' }; agregarGuia() })}
                        placeholder="0" style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px', textAlign: 'right' }} />
                      <div>
                        {despacho.tipo_despacho === 'externo'
                          ? <input value={g.origen_externo || ''} onChange={e => setGuia(i, 'origen_externo', e.target.value)} placeholder="Finca..." style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px' }} />
                          : <>
                              <SearchSelect options={g.otraFinca ? fincas : (fincasDelDespacho.length > 0 ? fincasDelDespacho : fincas)} value={g.finca_id} onChange={v => { setGuia(i, 'finca_id', v); if (!g.otraFinca) { const pis = fincasDelDespacho.find(f => f.id === v)?.piscinas || []; setGuia(i, 'piscina_id', pis.length === 1 ? pis[0].id : '') } }} placeholder="Finca..." renderOption={f => f.nombre} renderValue={f => f.nombre} />
                              {fincasDelDespacho.length > 0 && (
                                <button onClick={() => { setGuia(i, 'otraFinca', !g.otraFinca); setGuia(i, 'finca_id', ''); setGuia(i, 'piscina_id', '') }}
                                  style={{ background: 'none', border: 'none', color: '#0369a1', fontSize: '9px', cursor: 'pointer', padding: '2px 0 0 0', textDecoration: 'underline', display: 'block' }}>
                                  {g.otraFinca ? 'Fincas planificadas' : '+ Otra finca'}
                                </button>
                              )}
                            </>
                        }
                      </div>
                      <div>
                        {despacho.tipo_despacho === 'externo'
                          ? <input value={g.piscinas_externo || ''} onChange={e => setGuia(i, 'piscinas_externo', e.target.value)} placeholder="P.1..." style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px' }} />
                          : <SearchSelect options={fincasDelDespacho.find(f => f.id === g.finca_id)?.piscinas || piscinasPorFinca[g.finca_id] || []} value={g.piscina_id} onChange={v => setGuia(i, 'piscina_id', v)} placeholder="Piscina..." renderOption={p => `P.${p.numero}`} renderValue={p => `P.${p.numero}`} />
                        }
                      </div>
                      <div style={{ textAlign: 'center', paddingTop: '5px' }}>
                        {guias.length > 1 && <button onClick={() => quitarGuia(i)} style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: '13px', cursor: 'pointer' }}>✕</button>}
                      </div>
                    </div>
                  ))}
                </div>
              )
            })()}
            <button onClick={agregarGuia} style={{ marginTop: '8px', background: 'none', border: '1px dashed #0369a1', color: '#0369a1', padding: '5px 12px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>+ Agregar guia</button>
          </div>
          </>)}

          {esExternoMat ? renderMatExtSection() : (<>
          {renderMateriales(fincasTransp, devFinca, setDevFincaVal, multiplicador, setMultiplicador, binsPorFincaGuias(guias))}

          <EditSeccion titulo="Devoluciones" color="#dc2626">
            <TablaPorFinca titulo="Devoluciones" sub="Lo que regresó por finca" pal={PAL.rojo} fincas={fincasTransp} valores={devFinca} onSet={setDevFincaVal} materiales={DEV_MATS} />
          </EditSeccion>
          <EditSeccion titulo="Dañados" color="#b45309">
            <TablaPorFinca titulo="Dañados" sub="Lo que se dañó por finca" pal={PAL.ambar} fincas={fincasTransp} valores={devFinca} onSet={setDevFincaVal} materiales={DAN_MATS} />
          </EditSeccion>
          </>)}
          {/* edit-path: sección externa arriba */}
          <div style={{ marginBottom: '12px' }}>
            <label style={lbl}>Observacion</label>
            <textarea style={{ ...inp, height: '60px', resize: 'vertical', width: '100%' }} value={materiales.observacion} onChange={e => setMat('observacion', e.target.value)} />
          </div>
        </>
      ) : (
        <>
          {bloques.map((b, idx) => {
            const binsTotalBloque = b.guias.reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
            const transportistasDisponibles = transportistasState.filter(t => t.id === b.transportistaId || !bloques.some(bb => bb.transportistaId === t.id))
            return (
              <div key={b.key} style={{ background: '#fff', border: '0.5px solid #bae6fd', borderRadius: '10px', padding: '14px', marginBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span style={{ fontSize: '11px', fontWeight: '600', color: '#0369a1', textTransform: 'uppercase' }}>Chofer {idx + 1}</span>
                  {bloques.length > 1 && <button onClick={() => quitarBloque(idx)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '3px 9px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕ Quitar chofer</button>}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '12px', marginBottom: '6px' }}>
                  <div>
                    <label style={lblV}>Transportista *</label>
                    <SearchSelect
                      options={transportistasDisponibles}
                      value={b.transportistaId}
                      onChange={v => {
                        const t = transportistasState.find(x => x.id === v)
                        setBloqueField(idx, 'transportistaId', v)
                        setBloqueField(idx, 'choferNombreDespacho', t?.chofer_nombre || '')
                        setBloqueField(idx, 'placaDespacho', t?.placa || '')
                        setBloqueField(idx, 'choferCedula', t?.chofer_cedula || '')
                        setBloqueField(idx, 'choferCelular', t?.chofer_celular || '')
                        setBloqueField(idx, 'mostrandoNuevaPlaca', false)
                      }}
                      placeholder="Buscar placa..."
                      renderOption={t => `${t.placa} — ${t.chofer_nombre}`}
                      renderValue={t => t.placa} />
                    <button onClick={() => setBloqueField(idx, 'mostrandoNuevaPlaca', !b.mostrandoNuevaPlaca)}
                      style={{ background: 'none', border: 'none', color: '#0369a1', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
                      {b.mostrandoNuevaPlaca ? 'Cancelar' : '+ Nueva placa'}
                    </button>
                    {b.mostrandoNuevaPlaca && (
                      <NuevaPlacaInline
                        onGuardado={nuevo => {
                          setTransportistasState(prev => [...prev, nuevo])
                          setBloqueField(idx, 'transportistaId', nuevo.id)
                          setBloqueField(idx, 'choferNombreDespacho', nuevo.chofer_nombre)
                          setBloqueField(idx, 'placaDespacho', nuevo.placa || '')
                          setBloqueField(idx, 'choferCedula', nuevo.chofer_cedula || '')
                          setBloqueField(idx, 'choferCelular', nuevo.chofer_celular || '')
                          setBloqueField(idx, 'mostrandoNuevaPlaca', false)
                        }}
                        onCancelar={() => setBloqueField(idx, 'mostrandoNuevaPlaca', false)} />
                    )}
                  </div>
                  <div>
                    <label style={lblV}>Nombre chofer en este despacho</label>
                    <input style={inp} value={b.choferNombreDespacho} onChange={e => setBloqueField(idx, 'choferNombreDespacho', e.target.value)} placeholder="Nombre del chofer..." />
                    <label style={{ ...lblV, marginTop: '6px' }}>Placa en este viaje</label>
                    <input style={inp} value={b.placaDespacho || ''} onChange={e => setBloqueField(idx, 'placaDespacho', e.target.value.toUpperCase())} placeholder="Placa del carro que va..." />
                  </div>
                  <div><label style={lblV}>Cédula</label><input style={inp} value={b.choferCedula} onChange={e => setBloqueField(idx, 'choferCedula', e.target.value)} placeholder="0912345678" /></div>
                  <div><label style={lblV}>Celular</label><input style={inp} value={b.choferCelular} onChange={e => setBloqueField(idx, 'choferCelular', e.target.value)} placeholder="0991234567" /></div>
                </div>

                <div style={{ marginTop: '10px', marginBottom: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <div style={{ fontSize: '11px', fontWeight: '600', color: '#0369a1', textTransform: 'uppercase' }}>Guias ({b.guias.length}) — Bins total: {binsTotalBloque}</div>
                    <div style={{ fontSize: '10px', color: '#9ca3af' }}>Tab o Enter para moverte rapido</div>
                  </div>
                  {(() => {
                    const cols = '1fr 1fr 0.8fr 1fr 1.5fr 1fr 26px'
                    return (
                      <div style={{ border: '0.5px solid #bae6fd', borderRadius: '8px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: cols, gap: '8px', padding: '7px 10px', background: '#f9fafb', alignItems: 'center', borderRadius: '8px 8px 0 0' }}>
                          <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>No. Guia</span>
                          <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>Lbs prog.</span>
                          <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>Bins</span>
                          <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>Lbs recibidas</span>
                          <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>Finca</span>
                          <span style={{ fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: '500' }}>Piscina</span>
                          <span></span>
                        </div>
                        {b.guias.map((g, gi) => (
                          <div key={gi} style={{ display: 'grid', gridTemplateColumns: cols, gap: '8px', padding: '8px 10px', borderTop: '0.5px solid #e5e7eb', alignItems: 'start' }}>
                            <input id={guiaInputIdBloque(idx, gi, 'numero')} value={g.numero_guia} onChange={e => setBloqueGuia(idx, gi, 'numero_guia', e.target.value)}
                              onKeyDown={e => manejarTeclaGuiaBloque(e, idx, gi, 'numero', () => { focoPendienteBloqueRef.current = { bIdx: idx, col: 'numero' }; agregarGuiaBloque(idx) })}
                              placeholder="ej. 3022" style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px' }} />
                            <input id={guiaInputIdBloque(idx, gi, 'lbsprog')} type="number" inputMode="numeric" value={g.lbs_programadas}
                              onChange={e => { setBloqueGuia(idx, gi, 'lbs_programadas', e.target.value); const lbs = parseFloat(e.target.value) || 0; if (lbs > 0) setBloqueGuia(idx, gi, 'bins', Math.ceil(lbs / 1000)) }}
                              onKeyDown={e => manejarTeclaGuiaBloque(e, idx, gi, 'lbsprog', () => { focoPendienteBloqueRef.current = { bIdx: idx, col: 'lbsprog' }; agregarGuiaBloque(idx) })}
                              placeholder="0" style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px', textAlign: 'right' }} />
                            <input id={guiaInputIdBloque(idx, gi, 'bins')} type="number" inputMode="numeric" value={g.bins} onChange={e => setBloqueGuia(idx, gi, 'bins', e.target.value)}
                              onKeyDown={e => manejarTeclaGuiaBloque(e, idx, gi, 'bins', () => { focoPendienteBloqueRef.current = { bIdx: idx, col: 'bins' }; agregarGuiaBloque(idx) })}
                              placeholder="0" style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px', textAlign: 'right' }} />
                            <input id={guiaInputIdBloque(idx, gi, 'lbsrec')} type="number" inputMode="numeric" value={g.lbs_recibidas}
                              onChange={e => { setBloqueGuia(idx, gi, 'lbs_recibidas', e.target.value); const lbs = parseFloat(e.target.value) || 0; if (lbs > 0) setBloqueGuia(idx, gi, 'bins', Math.ceil(lbs / 1000)) }}
                              onKeyDown={e => manejarTeclaGuiaBloque(e, idx, gi, 'lbsrec', () => { focoPendienteBloqueRef.current = { bIdx: idx, col: 'lbsrec' }; agregarGuiaBloque(idx) })}
                              placeholder="0" style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px', textAlign: 'right' }} />
                            <div>
                              {despacho.tipo_despacho === 'externo'
                                ? <input value={g.origen_externo || ''} onChange={e => setBloqueGuia(idx, gi, 'origen_externo', e.target.value)} placeholder="Finca..." style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px' }} />
                                : <>
                                    <SearchSelect options={g.otraFinca ? fincas : (fincasDelDespacho.length > 0 ? fincasDelDespacho : fincas)} value={g.finca_id} onChange={v => { setBloqueGuia(idx, gi, 'finca_id', v); if (!g.otraFinca) { const pis = fincasDelDespacho.find(f => f.id === v)?.piscinas || []; setBloqueGuia(idx, gi, 'piscina_id', pis.length === 1 ? pis[0].id : '') } }} placeholder="Finca..." renderOption={f => f.nombre} renderValue={f => f.nombre} />
                                    {fincasDelDespacho.length > 0 && (
                                      <button onClick={() => { setBloqueGuia(idx, gi, 'otraFinca', !g.otraFinca); setBloqueGuia(idx, gi, 'finca_id', ''); setBloqueGuia(idx, gi, 'piscina_id', '') }}
                                        style={{ background: 'none', border: 'none', color: '#0369a1', fontSize: '9px', cursor: 'pointer', padding: '2px 0 0 0', textDecoration: 'underline', display: 'block' }}>
                                        {g.otraFinca ? 'Fincas planificadas' : '+ Otra finca'}
                                      </button>
                                    )}
                                  </>
                              }
                            </div>
                            <div>
                              {despacho.tipo_despacho === 'externo'
                                ? <input value={g.piscinas_externo || ''} onChange={e => setBloqueGuia(idx, gi, 'piscinas_externo', e.target.value)} placeholder="P.1..." style={{ width: '100%', boxSizing: 'border-box', padding: '5px 7px', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '13px' }} />
                                : <SearchSelect options={fincasDelDespacho.find(f => f.id === g.finca_id)?.piscinas || piscinasPorFincaBloques[g.finca_id] || []} value={g.piscina_id} onChange={v => setBloqueGuia(idx, gi, 'piscina_id', v)} placeholder="Piscina..." renderOption={p => `P.${p.numero}`} renderValue={p => `P.${p.numero}`} />
                              }
                            </div>
                            <div style={{ textAlign: 'center', paddingTop: '5px' }}>
                              {b.guias.length > 1 && <button onClick={() => quitarGuiaBloque(idx, gi)} style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: '13px', cursor: 'pointer' }}>✕</button>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  })()}
                  <button onClick={() => agregarGuiaBloque(idx)} style={{ marginTop: '8px', background: 'none', border: '1px dashed #0369a1', color: '#0369a1', padding: '5px 12px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>+ Agregar guia</button>
                </div>

                {!esExternoMat && (<>
                {renderMateriales(fincasDeBloque(b), b.devFinca, (fid, k, v) => setBloqueDevFinca(idx, fid, k, v), multiplicador, (m) => setBloqueMultiplicador(idx, m), binsPorFincaGuias(b.guias))}

                <EditSeccion titulo="Devoluciones" color="#dc2626">
                  <TablaPorFinca titulo="Devoluciones" sub="Lo que regresó por finca" pal={PAL.rojo} fincas={fincasDeBloque(b)} valores={b.devFinca} onSet={(fid, k, v) => setBloqueDevFinca(idx, fid, k, v)} materiales={DEV_MATS} />
                </EditSeccion>

                <EditSeccion titulo="Dañados" color="#b45309">
                  <TablaPorFinca titulo="Dañados" sub="Lo que se dañó por finca" pal={PAL.ambar} fincas={fincasDeBloque(b)} valores={b.devFinca} onSet={(fid, k, v) => setBloqueDevFinca(idx, fid, k, v)} materiales={DAN_MATS} />
                </EditSeccion>
                </>)}

                <div>
                  <label style={lbl}>Observacion</label>
                  <textarea style={{ ...inp, height: '50px', resize: 'vertical', width: '100%' }} value={b.materiales.observacion} onChange={e => setBloqueMat(idx, 'observacion', e.target.value)} />
                </div>
              </div>
            )
          })}

          <button onClick={agregarBloque} style={{ background: 'none', border: '1px dashed #0369a1', color: '#0369a1', padding: '8px 16px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', marginBottom: '12px' }}>+ Agregar otro chofer</button>
          {esExternoMat && renderMatExtSection()}
        </>
      )}

      <div style={{ display: 'flex', gap: '8px' }}>
        <button onClick={guardar} disabled={loading} style={{ background: loading ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>{loading ? 'Guardando...' : 'Guardar transportista(s)'}</button>
        <button onClick={onCancelar} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>Cancelar</button>
      </div>
    </div>
  )
}

function FormLogisticaPropia({ despacho, transportistas, fincas, datosExistentes, choferesExistentes, onGuardado, onCancelar }) {
  const mesActual = new Date().getMonth() + 1
  const multiplicadorDefault = 23
  const [multiplicador, setMultiplicador] = useState(multiplicadorDefault)
  const [choferes, setChoferes] = useState(choferesExistentes?.map(dt => ({ ...dt.transportistas, id: dt.transportista_id })) || [])
  const [materiales, setMateriales] = useState({
    sacos_hielo: datosExistentes?.sacos_hielo || 0, sellos_cable: datosExistentes?.sellos_cable || 0,
    sellos_plastico: datosExistentes?.sellos_plastico || 0, sello_botella: datosExistentes?.sello_botella || 0,
    fajas: datosExistentes?.fajas || 0, kavetas_caladas: datosExistentes?.kavetas_caladas || 0,
    kavetas_conicas: datosExistentes?.kavetas_conicas || 0, meta_entregado: datosExistentes?.meta_entregado || 0,
    sal_entregada: datosExistentes?.sal_entregada || 0, observacion: datosExistentes?.observacion || '',
  })
  const [guiasPorChofer, setGuiasPorChofer] = useState(() => {
    const map = {}
    choferesExistentes?.forEach(dt => {
      map[dt.transportista_id] = (dt.guias || []).map(g => ({ numero_guia: g.numero_guia || '', finca_id: g.finca_id || despacho.finca_id || '', piscina_id: g.piscina_id || '', lbs_programadas: g.lbs_programadas || '', lbs_recibidas: g.lbs_recibidas ?? '', bins: g.bins || '' }))
      if (!map[dt.transportista_id]?.length) map[dt.transportista_id] = [{ numero_guia: '', finca_id: despacho.finca_id || '', piscina_id: '', lbs_programadas: '', lbs_recibidas: '', bins: '' }]
    })
    return map
  })
  const [piscinasPorFinca, setPiscinasPorFinca] = useState({})
  const [loading, setLoading] = useState(false)
  const [mostrandoNuevoChofer, setMostrandoNuevoChofer] = useState(false)
  const [mostrandoNuevaPlacaLP, setMostrandoNuevaPlacaLP] = useState(false)
  const [nuevoChofer, setNuevoChofer] = useState({ placa: '', chofer_nombre: '', chofer_cedula: '', chofer_celular: '', tipo: 'externo' })
  const [guardandoChofer, setGuardandoChofer] = useState(false)

  function setMat(f, v) { setMateriales(p => ({ ...p, [f]: v })) }

  const [choferNombresDespacho, setChoferNombresDespacho] = useState(() => Object.fromEntries((choferesExistentes || []).map(dt => [dt.transportista_id, dt.chofer_nombre_despacho || ''])))
  const [placasDespacho, setPlacasDespacho] = useState(() => Object.fromEntries((choferesExistentes || []).map(dt => [dt.transportista_id, dt.placa_despacho || transportistas.find(t => t.id === dt.transportista_id)?.placa || ''])))

  function agregarChofer(id) {
    if (!id || choferes.find(c => c?.id === id)) return
    const t = transportistas.find(x => x.id === id)
    if (!t) return
    setChoferes(prev => [...prev, t])
    setChoferNombresDespacho(prev => ({ ...prev, [id]: t.chofer_nombre }))
    setPlacasDespacho(prev => ({ ...prev, [id]: t.placa || '' }))
    setGuiasPorChofer(prev => ({ ...prev, [id]: [{ numero_guia: '', finca_id: despacho.finca_id || '', piscina_id: '', lbs_programadas: '', lbs_recibidas: '', bins: '' }] }))
  }


  async function guardarNuevoChofer() {
    if (!nuevoChofer.placa || !nuevoChofer.chofer_nombre) { alert('Placa y nombre son obligatorios'); return }
    setGuardandoChofer(true)
    const { data: existe } = await supabaseCL.from('transportistas').select('id, chofer_nombre').eq('placa', nuevoChofer.placa.toUpperCase())
    if (existe?.length > 0) {
      const continuar = window.confirm(`La placa ${nuevoChofer.placa.toUpperCase()} ya existe para: ${existe.map(e => e.chofer_nombre).join(', ')}\n¿Agregar igual?`)
      if (!continuar) { setGuardandoChofer(false); return }
    }
    const { data: nuevo } = await supabaseCL.from('transportistas').insert({ placa: nuevoChofer.placa.toUpperCase(), chofer_nombre: nuevoChofer.chofer_nombre.toUpperCase(), chofer_cedula: nuevoChofer.chofer_cedula || null, chofer_celular: nuevoChofer.chofer_celular || null, tipo: nuevoChofer.tipo, activo: true }).select().single()
    if (nuevo) {
      setChoferes(prev => [...prev, nuevo])
      setGuiasPorChofer(prev => ({ ...prev, [nuevo.id]: [{ numero_guia: '', finca_id: despacho.finca_id || '', piscina_id: '', lbs_programadas: '', lbs_recibidas: '', bins: '' }] }))
    }
    setNuevoChofer({ placa: '', chofer_nombre: '', chofer_cedula: '', chofer_celular: '', tipo: 'externo' })
    setMostrandoNuevoChofer(false)
    setGuardandoChofer(false)
  }

  function quitarChofer(id) {
    setChoferes(prev => prev.filter(c => c?.id !== id))
    setGuiasPorChofer(prev => { const n = { ...prev }; delete n[id]; return n })
  }

  function setGuia(choferId, i, f, v) { setGuiasPorChofer(prev => ({ ...prev, [choferId]: prev[choferId].map((g, idx) => idx === i ? { ...g, [f]: v } : g) })) }
  function agregarGuia(choferId) { setGuiasPorChofer(prev => ({ ...prev, [choferId]: [...(prev[choferId] || []), { numero_guia: '', finca_id: '', piscina_id: '', lbs_programadas: '', lbs_recibidas: '', bins: '' }] })) }
  function quitarGuia(choferId, i) { setGuiasPorChofer(prev => ({ ...prev, [choferId]: prev[choferId].filter((_, idx) => idx !== i) })) }

  useEffect(() => {
    const todasGuias = Object.values(guiasPorChofer).flat()
    const fincasACargar = [...new Set(todasGuias.map(g => g.finca_id).filter(Boolean))]
    fincasACargar.forEach(fincaId => {
      if (!piscinasPorFinca[fincaId]) {
        supabaseCL.from('piscinas').select('id, numero').eq('finca_id', fincaId).eq('activa', true)
          .then(({ data }) => setPiscinasPorFinca(p => ({ ...p, [fincaId]: (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)) })))
      }
    })
  }, [guiasPorChofer])

  const binsTotal = Object.values(guiasPorChofer).flat().reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
  const lbsRecibidasTotal = Object.values(guiasPorChofer).flat().reduce((s, g) => s + (parseFloat(g.lbs_recibidas) || 0), 0)

  async function guardar() {
    const todasGuias = Object.values(guiasPorChofer).flat()
    if (todasGuias.some(g => !g.numero_guia)) { alert('Todas las guias deben tener numero'); return }
    setLoading(true)
    const creados = []
    let guiasBorradas = false
    try {
      const anteriores = (await exigir(supabaseCL.from('despacho_transportistas').select('id').eq('despacho_id', despacho.id).in('tipo', ['logistica_propia', 'logistica_propia_chofer']), 'Logística cliente')).map(r => r.id)
      const guiasAnteriores = anteriores.length ? (await exigir(supabaseCL.from('guias').select('id').in('despacho_transportista_id', anteriores), 'Guías')).map(r => r.id) : []
      const base = await exigir(supabaseCL.from('despacho_transportistas').insert({ despacho_id: despacho.id, tipo: 'logistica_propia', bins_total: binsTotal, ...materiales }).select().single(), 'Logística cliente')
      creados.push(base.id)
      for (const chofer of choferes) {
        if (!chofer?.id) continue
        const dt = await exigir(supabaseCL.from('despacho_transportistas').insert({ despacho_id: despacho.id, transportista_id: chofer.id, tipo: 'logistica_propia_chofer', chofer_nombre_despacho: choferNombresDespacho[chofer.id] || null, placa_despacho: placaParaGuardar(placasDespacho[chofer.id], chofer.placa), bins_total: (guiasPorChofer[chofer.id] || []).reduce((s, g) => s + (parseInt(g.bins) || 0), 0) }).select().single(), 'Chofer')
        creados.push(dt.id)
        const guias = guiasPorChofer[chofer.id] || []
        if (guias.length) await exigir(supabaseCL.from('guias').insert(guias.map(g => ({ despacho_id: despacho.id, despacho_transportista_id: dt.id, transportista_id: chofer.id, cliente_id: despacho.cliente_id, finca_id: g.finca_id || despacho.finca_id || null, piscina_id: g.piscina_id || null, numero_guia: g.numero_guia, lbs_programadas: (g.lbs_programadas !== '' && g.lbs_programadas !== null && g.lbs_programadas !== undefined) ? parseFloat(g.lbs_programadas) : 0, lbs_recibidas: g.lbs_recibidas !== '' ? parseFloat(g.lbs_recibidas) : null, bins: parseInt(g.bins) || 0, estado: g.lbs_recibidas !== '' ? 'recibido' : 'pendiente' }))), 'Guías')
      }
      // Lo nuevo ya está guardado: ahora se quita lo anterior (primero las guías).
      await borrarIds(supabaseCL, 'guias', guiasAnteriores, 'Guías')
      guiasBorradas = true
      await borrarIds(supabaseCL, 'despacho_transportistas', anteriores, 'Logística cliente')
      await exigir(supabaseCL.from('despachos').update({ estado: 'finalizado', lbs_recibidas_propias: lbsRecibidasTotal || null }).eq('id', despacho.id), 'Estado del despacho')
    } catch (e) {
      if (!guiasBorradas && creados.length) {
        await supabaseCL.from('guias').delete().in('despacho_transportista_id', creados)
        await supabaseCL.from('despacho_transportistas').delete().in('id', creados)
      }
      setLoading(false)
      alert(avisoNoGuardado(e) + (guiasBorradas ? '\n\nLo nuevo ya quedó guardado; recarga la página y revisa que no haya choferes repetidos.' : ''))
      return
    }
    setLoading(false)
    onGuardado()
  }

  const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '13px', background: '#fff', color: '#111827' }
  const inpG = { ...inp, padding: '10px', fontSize: '14px' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }
  const lblV = { ...lbl, color: '#15803d' }
  const lblG = { ...lbl, color: '#3B6D11' }
  const transportistasDisponibles = transportistas.filter(t => !choferes.find(c => c?.id === t.id))

  return (
    <div style={{ background: '#f0fdf4', border: '0.5px solid #bbf7d0', borderRadius: '10px', padding: '16px', marginBottom: '12px' }}>
      <div style={{ fontSize: '12px', fontWeight: '600', color: '#15803d', marginBottom: '14px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {datosExistentes ? 'Editar logística cliente' : 'Logística cliente'}
      </div>
      <div style={{ background: '#e0f2fe', borderRadius: '8px', padding: '10px 12px', marginBottom: '14px', fontSize: '12px', color: '#0369a1' }}>
        Cliente: <strong>{despacho.clientes?.nombre}</strong>
        {despacho.tipo_despacho === 'externo'
          ? <> · Origen: <strong>{despacho.destino_externo || '—'}</strong>{despacho.piscinas_externo && <> · Piscinas: <strong>{despacho.piscinas_externo}</strong></>}{despacho.muelle && <> · Muelle: <strong>{despacho.muelle}</strong></>}</>
          : (despacho.fincas?.nombre && <> · Finca: <strong>{despacho.fincas.nombre}{despacho.piscinas?.numero ? ` P.${despacho.piscinas.numero}` : ''}</strong></>)
        }
        · Lbs prog.: <strong>{despacho.lbs_programadas?.toLocaleString()}</strong>
      </div>
      <div style={{ marginBottom: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
          <label style={{ ...lbl, fontSize: '12px', fontWeight: '600', color: '#15803d', textTransform: 'uppercase' }}>Choferes y guias</label>
          <button onClick={() => setMostrandoNuevoChofer(v => !v)} style={{ background: 'none', border: '1px solid #15803d', color: '#15803d', padding: '3px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>+ Chofer nuevo</button>
        </div>
        {mostrandoNuevoChofer && (
          <div style={{ background: '#fff', border: '0.5px solid #bbf7d0', borderRadius: '8px', padding: '12px', marginBottom: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#15803d', marginBottom: '10px', textTransform: 'uppercase' }}>Registrar chofer nuevo</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div><label style={lbl}>Placa *</label><input style={inp} value={nuevoChofer.placa} onChange={e => setNuevoChofer(v => ({ ...v, placa: e.target.value }))} placeholder="GBP-7533" /></div>
              <div><label style={lbl}>Nombre *</label><input style={inp} value={nuevoChofer.chofer_nombre} onChange={e => setNuevoChofer(v => ({ ...v, chofer_nombre: e.target.value }))} placeholder="JUAN PEREZ" /></div>
              <div><label style={lbl}>Cedula</label><input style={inp} value={nuevoChofer.chofer_cedula} onChange={e => setNuevoChofer(v => ({ ...v, chofer_cedula: e.target.value }))} placeholder="0912345678" /></div>
              <div><label style={lbl}>Celular</label><input style={inp} value={nuevoChofer.chofer_celular} onChange={e => setNuevoChofer(v => ({ ...v, chofer_celular: e.target.value }))} placeholder="0991234567" /></div>
              <div><label style={lbl}>Tipo</label>
                <select style={inp} value={nuevoChofer.tipo} onChange={e => setNuevoChofer(v => ({ ...v, tipo: e.target.value }))}>
                  <option value="externo">Externo (cliente)</option>
                  <option value="interno">Interno (CostaMarket)</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={guardarNuevoChofer} disabled={guardandoChofer} style={{ background: guardandoChofer ? '#86efac' : '#15803d', color: '#fff', border: 'none', padding: '7px 16px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>{guardandoChofer ? 'Guardando...' : 'Guardar y agregar'}</button>
              <button onClick={() => setMostrandoNuevoChofer(false)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '7px 12px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
            </div>
          </div>
        )}
        <div style={{ marginBottom: '10px' }}>
          <SearchSelect options={transportistasDisponibles} value="" onChange={id => {
            agregarChofer(id)
            setMostrandoNuevaPlacaLP(false)
          }} placeholder="Buscar por placa..." renderOption={t => `${t.placa} — ${t.chofer_nombre}`} renderValue={t => t.placa} />
          <button onClick={() => setMostrandoNuevaPlacaLP(v => !v)}
            style={{ background: 'none', border: 'none', color: '#15803d', fontSize: '11px', cursor: 'pointer', padding: '4px 0', textDecoration: 'underline' }}>
            {mostrandoNuevaPlacaLP ? 'Cancelar' : '+ Nueva placa'}
          </button>
          {mostrandoNuevaPlacaLP && (
            <NuevaPlacaInline
              onGuardado={nuevo => {
                setChoferes(prev => [...prev, nuevo])
                setChoferNombresDespacho(prev => ({ ...prev, [nuevo.id]: nuevo.chofer_nombre }))
                setGuiasPorChofer(prev => ({ ...prev, [nuevo.id]: [{ numero_guia: '', finca_id: despacho.finca_id || '', piscina_id: '', lbs_programadas: '', lbs_recibidas: '', bins: '' }] }))
                setMostrandoNuevaPlacaLP(false)
              }}
              onCancelar={() => setMostrandoNuevaPlacaLP(false)} />
          )}
        </div>
        {choferes.map(chofer => {
          if (!chofer?.id) return null
          const guias = guiasPorChofer[chofer.id] || []
          const binsCamion = guias.reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
          return (
            <div key={chofer.id} style={{ background: '#fff', border: '0.5px solid #bbf7d0', borderRadius: '8px', padding: '12px', marginTop: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <div>
                  <input
                    style={{ padding: '3px 8px', border: '1px solid #bae6fd', borderRadius: '6px', fontSize: '13px', fontWeight: '600', color: '#022847', width: '110px' }}
                    value={placasDespacho[chofer.id] ?? chofer.placa ?? ''}
                    onChange={e => setPlacasDespacho(prev => ({ ...prev, [chofer.id]: e.target.value.toUpperCase() }))}
                    title="Placa en este viaje"
                    placeholder="Placa..." />
                  <input
                    style={{ marginLeft: '10px', padding: '3px 8px', border: '1px solid #bae6fd', borderRadius: '6px', fontSize: '12px', width: '200px' }}
                    value={choferNombresDespacho[chofer.id] || ''}
                    onChange={e => setChoferNombresDespacho(prev => ({ ...prev, [chofer.id]: e.target.value }))}
                    placeholder="Nombre chofer en este despacho..." />
                  <div style={{ fontSize: '10px', color: '#9ca3af', marginTop: '2px' }}>Placa y nombre modificables si el chofer fue en otro carro</div>
                  <span style={{ marginLeft: '8px', background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>{binsCamion} bins</span>
                  <span style={{ marginLeft: '6px', background: chofer.tipo === 'interno' ? '#EAF3DE' : '#f3f4f6', color: chofer.tipo === 'interno' ? '#27500A' : '#6b7280', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>{chofer.tipo === 'interno' ? 'Interno' : 'Externo'}</span>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button onClick={() => agregarGuia(chofer.id)} style={{ background: '#15803d', color: '#fff', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>+ Guia</button>
                  <button onClick={() => quitarChofer(chofer.id)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                </div>
              </div>
              {guias.map((g, i) => (
                <div key={i} style={{ background: '#f8faff', border: '0.5px solid #bae6fd', borderRadius: '8px', padding: '10px', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: '500', color: '#0369a1' }}>Guia {i + 1}</span>
                    {guias.length > 1 && <button onClick={() => quitarGuia(chofer.id, i)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '2px 7px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr 1fr', gap: '10px' }}>
                    <div><label style={lblV}>No. Guia *</label><input style={inpG} value={g.numero_guia} onChange={e => setGuia(chofer.id, i, 'numero_guia', e.target.value)} placeholder="ej. 3022" /></div>
                    <div><label style={lblV}>Lbs recibidas</label><input type="number" inputMode="numeric" style={inpG} value={g.lbs_recibidas} onChange={e => setGuia(chofer.id, i, 'lbs_recibidas', e.target.value)} placeholder="0" /></div>
                    <div><label style={lblV}>Bins</label><input type="number" inputMode="numeric" style={inpG} value={g.bins} onChange={e => setGuia(chofer.id, i, 'bins', e.target.value)} placeholder="0" /></div>
                    <div><label style={lbl}>Lbs prog.</label><input type="number" inputMode="numeric" style={inp} value={g.lbs_programadas} onChange={e => setGuia(chofer.id, i, 'lbs_programadas', e.target.value)} placeholder="0" /></div>
                    <div><label style={lbl}>Finca</label><SearchSelect options={fincas} value={g.finca_id} onChange={v => setGuia(chofer.id, i, 'finca_id', v)} placeholder="Buscar finca..." renderOption={f => f.nombre} renderValue={f => f.nombre} /></div>
                    <div><label style={lbl}>Piscina</label><SearchSelect options={piscinasPorFinca[g.finca_id] || []} value={g.piscina_id} onChange={v => setGuia(chofer.id, i, 'piscina_id', v)} placeholder="Piscina..." renderOption={p => `P.${p.numero}`} renderValue={p => `P.${p.numero}`} /></div>
                  </div>
                </div>
              ))}
            </div>
          )
        })}
      </div>
      <div style={{ background: '#EAF3DE', borderRadius: '8px', padding: '12px', marginBottom: '12px' }}>
        <div style={{ fontSize: '11px', fontWeight: '600', color: '#27500A', marginBottom: '10px', textTransform: 'uppercase' }}>Materiales usados</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', padding: '8px 10px', background: '#fff', borderRadius: '8px' }}>
          <span style={{ fontSize: '11px', color: '#27500A', fontWeight: '500' }}>Temporada:</span>
          <button onClick={() => { setMultiplicador(22); setMateriales(m => ({ ...m, sacos_hielo: binsTotal * 22 })) }} style={{ padding: '4px 12px', borderRadius: '20px', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: '500', background: multiplicador === 22 ? '#022847' : '#e5e7eb', color: multiplicador === 22 ? '#fff' : '#374151' }}>Fria (x22)</button>
          <button onClick={() => { setMultiplicador(23); setMateriales(m => ({ ...m, sacos_hielo: binsTotal * 23 })) }} style={{ padding: '4px 12px', borderRadius: '20px', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: '500', background: multiplicador === 23 ? '#022847' : '#e5e7eb', color: multiplicador === 23 ? '#fff' : '#374151' }}>Caliente (x23)</button>
          {binsTotal > 0 && <span style={{ fontSize: '11px', color: '#6b7280' }}>= {binsTotal * multiplicador} sacos para {binsTotal} bins</span>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
          <div><label style={lblG}>Sacos hielo</label><input type="number" inputMode="numeric" style={inp} value={materiales.sacos_hielo} onChange={e => setMat('sacos_hielo', e.target.value)} /></div>
          <div><label style={lblG}>Sellos cable</label><input type="number" inputMode="numeric" style={inp} value={materiales.sellos_cable} onChange={e => { setMat('sellos_cable', e.target.value) }} /></div>
          <div><label style={lblG}>Sellos plastico</label><input type="number" inputMode="numeric" style={inp} value={materiales.sellos_plastico} onChange={e => { setMat('sellos_plastico', e.target.value) }} /></div>
          <div><label style={lblG}>Sellos botella</label><input type="number" inputMode="numeric" style={inp} value={materiales.sello_botella} onChange={e => setMat('sello_botella', e.target.value)} /></div>
          <div><label style={lblG}>Fajas</label><input type="number" inputMode="numeric" style={inp} value={materiales.fajas} onChange={e => setMat('fajas', e.target.value)} /></div>
          <div><label style={lblG}>Kavetas caladas</label><input type="number" inputMode="numeric" style={inp} value={materiales.kavetas_caladas} onChange={e => setMat('kavetas_caladas', e.target.value)} /></div>
          <div><label style={lblG}>Kavetas conicas</label><input type="number" inputMode="numeric" style={inp} value={materiales.kavetas_conicas} onChange={e => setMat('kavetas_conicas', e.target.value)} /></div>
          <div><label style={lblG}>Metabisulfito (kg)</label><input type="number" inputMode="numeric" style={inp} value={materiales.meta_entregado} onChange={e => setMat('meta_entregado', e.target.value)} /></div>
          <div><label style={lblG}>Sal (kg)</label><input type="number" inputMode="numeric" style={inp} value={materiales.sal_entregada} onChange={e => setMat('sal_entregada', e.target.value)} /></div>
        </div>
        <div style={{ marginTop: '10px' }}>
          <label style={lblG}>Observacion</label>
          <textarea style={{ ...inp, height: '60px', resize: 'vertical', width: '100%' }} value={materiales.observacion} onChange={e => setMat('observacion', e.target.value)} />
        </div>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button onClick={guardar} disabled={loading} style={{ background: loading ? '#86efac' : '#15803d', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>{loading ? 'Guardando...' : 'Guardar y finalizar'}</button>
        <button onClick={onCancelar} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>Cancelar</button>
      </div>
    </div>
  )
}

function FormLiquidacionDespacho({ despacho, transportistasDespacho, fincas = [], onGuardado, onCancelar }) {
  const esExpotuna = despacho.clientes?.nombre?.toUpperCase().includes('EXPOTUNA')
  const [trayecto_origen, setTrayectoOrigen] = useState(despacho.destino_externo || '')
  const [trayecto_destino, setTrayectoDestino] = useState(despacho.clientes?.nombre || '')
  const tarifaNormal = esExpotuna ? 32.46 : 28.84
  const [rows, setRows] = useState(transportistasDespacho.map(dt => {
    const bins = dt.bins_total || 0
    const tarifa = esExpotuna ? 32.46 : (bins >= 10 ? 28.84 : 0)
    return { transportista_id: dt.transportista_id, transportista_nombre: dt.transportistas?.chofer_nombre, transportista_placa: placaDe(dt), bins_transportados: bins, tarifa_bin: tarifa, trasbordo: 0, bins_adicionales: 0, standby: 0, viatico: 0, bins_no_devueltos: 0, tarifa_bin_devuelto: 5, descuento_kavetas: 0, observacion: '' }
  }))
  const [loading, setLoading] = useState(false)
  const [cargada, setCargada] = useState(false)
  // Cargar los valores ya guardados para que editar NO reinicie todo
  useEffect(() => {
    let vivo = true
    ;(async () => {
      const { data: ex, error } = await supabaseCL.from('liquidacion_despacho').select('*').eq('despacho_id', despacho.id).order('id')
      if (!vivo) return
      if (error) { alert('No se pudo cargar la liquidación guardada. Cierra y vuelve a abrir antes de guardar.'); return }
      setCargada(true)
      if (!ex || !ex.length) return
      setRows(prev => prev.map(r => {
        const e = ex.find(x => x.transportista_id === r.transportista_id)
        if (!e) return r
        return {
          ...r,
          bins_transportados: e.bins_transportados ?? r.bins_transportados,
          tarifa_bin: sinPagoMenorDe10(e) ? 0 : tarifaPorDefecto(e.tarifa_bin ?? r.tarifa_bin, e.bins_transportados ?? r.bins_transportados, tarifaNormal),
          trasbordo: e.trasbordo ?? 0,
          bins_adicionales: e.bins_adicionales ?? 0,
          standby: e.standby ?? 0,
          viatico: e.viatico ?? 0,
          bins_no_devueltos: e.bins_no_devueltos ?? 0,
          tarifa_bin_devuelto: e.tarifa_bin_devuelto ?? 5,
          descuento_kavetas: e.descuento_kavetas ?? 0,
          observacion: e.observacion ?? '',
        }
      }))
      const conTrayecto = ex.find(x => x.trayecto_origen || x.trayecto_destino)
      if (conTrayecto) {
        if (conTrayecto.trayecto_origen) setTrayectoOrigen(conTrayecto.trayecto_origen)
        if (conTrayecto.trayecto_destino) setTrayectoDestino(conTrayecto.trayecto_destino)
      }
    })()
    return () => { vivo = false }
  }, [])
  function setRow(i, f, v) {
    setRows(prev => prev.map((r, idx) => {
      if (idx !== i) return r
      const fila = { ...r, [f]: v }
      if (f === 'bins_transportados') fila.tarifa_bin = tarifaPorDefecto(fila.tarifa_bin, v, tarifaNormal)
      return fila
    }))
  }
  const calcTotales = calcularLiquidacion
  const totalGeneral = rows.reduce((s, r) => s + calcTotales(r).total, 0)
  async function guardar() {
    if (!cargada) { alert('Todavía no se carga lo guardado. Espera un momento.'); return }
    setLoading(true)
    const filas = rows.map(r => { const { bruto, descuentos, total } = calcTotales(r); return { despacho_id: despacho.id, transportista_id: r.transportista_id, bins_transportados: parseInt(r.bins_transportados) || 0, tarifa_bin: parseFloat(r.tarifa_bin) || 0, trasbordo: parseFloat(r.trasbordo) || 0, bins_adicionales: parseInt(r.bins_adicionales) || 0, standby: parseFloat(r.standby) || 0, viatico: parseFloat(r.viatico) || 0, bins_no_devueltos: parseInt(r.bins_no_devueltos) || 0, tarifa_bin_devuelto: parseFloat(r.tarifa_bin_devuelto) || 0, descuento_kavetas: parseFloat(r.descuento_kavetas) || 0, total_descuentos: descuentos, total_pagar: total, observacion: r.observacion || null, trayecto_origen: trayecto_origen || null, trayecto_destino: trayecto_destino || null, aprobada: false } })
    try {
      const previas = await exigir(supabaseCL.from('liquidacion_despacho').select('id, transportista_id').eq('despacho_id', despacho.id).order('id'), 'Liquidación')
      // Un segundo pago del mismo transportista no está en este formulario: se conserva.
      const vistos = new Set()
      const reemplazables = (previas || []).filter(p => {
        if (!rows.some(r => r.transportista_id === p.transportista_id)) return true
        if (vistos.has(p.transportista_id)) return false
        vistos.add(p.transportista_id)
        return true
      })
      await reemplazar(supabaseCL, 'liquidacion_despacho', reemplazables.map(p => p.id), filas, 'Liquidación')
    } catch (e) {
      setLoading(false)
      alert(avisoNoGuardado(e))
      return
    }
    setLoading(false)
    onGuardado()
  }
  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '10px', color: '#6b7280', marginBottom: '2px', fontWeight: '500' }
  const fmt = n => `$${(n || 0).toFixed(2)}`
  return (
    <div style={{ background: '#fefce8', border: '0.5px solid #fde047', borderRadius: '10px', padding: '16px', marginBottom: '12px' }}>
      <div style={{ fontSize: '12px', fontWeight: '600', color: '#713f12', marginBottom: '14px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Liquidacion transportistas</div>
      {despacho.tipo_despacho === 'externo' && (
        <div style={{ background: '#FAEEDA', border: '0.5px solid #EF9F27', borderRadius: '8px', padding: '12px', marginBottom: '14px' }}>
          <div style={{ fontSize: '10px', fontWeight: '600', color: '#633806', textTransform: 'uppercase', marginBottom: '8px' }}>Trayecto</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11px', color: '#633806', marginBottom: '3px', fontWeight: '500' }}>Origen inicial</label>
              <input style={{ width: '100%', padding: '7px 9px', border: '1px solid #EF9F27', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }}
                value={trayecto_origen} onChange={e => setTrayectoOrigen(e.target.value)} placeholder="ej. Finca Las Palmas..." />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '11px', color: '#633806', marginBottom: '3px', fontWeight: '500' }}>Destino final</label>
              <input style={{ width: '100%', padding: '7px 9px', border: '1px solid #EF9F27', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }}
                value={trayecto_destino} onChange={e => setTrayectoDestino(e.target.value)} placeholder="ej. Planta EXPALSA Machala..." />
            </div>
          </div>
        </div>
      )}
      {rows.map((r, i) => {
        const { bruto, descuentos, total } = calcTotales(r)
        return (
          <div key={i} style={{ background: '#fff', border: '0.5px solid #fde047', borderRadius: '8px', padding: '14px', marginBottom: '12px' }}>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#713f12', marginBottom: '10px' }}>{r.transportista_nombre} — {r.transportista_placa}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', marginBottom: '10px' }}>
              <div><label style={lbl}>Bins transportados</label><input type="number" inputMode="numeric" style={inp} value={r.bins_transportados} onChange={e => setRow(i, 'bins_transportados', e.target.value)} /></div>
              <div>
                <label style={lbl}>
                  Tarifa (USD/bin)
                  {r.bins_transportados < 10 && r.bins_transportados > 0 && <span style={{ marginLeft: '4px', color: '#d97706', fontSize: '10px' }}>⚠ manual</span>}
                </label>
                <input type="number" style={{ ...inp, borderColor: r.bins_transportados > 0 && r.bins_transportados < 10 && !r.tarifa_bin ? '#fca5a5' : '#d1d5db' }} value={r.tarifa_bin} onChange={e => setRow(i, 'tarifa_bin', e.target.value)} placeholder={r.bins_transportados < 10 ? 'Ingresar tarifa...' : '28.84'} />
              </div>
              <div><label style={lbl}>Trasbordo ($)</label><input type="number" inputMode="numeric" style={inp} value={r.trasbordo} onChange={e => setRow(i, 'trasbordo', e.target.value)} /></div>
              <div><label style={lbl}>Bins adicionales</label><input type="number" inputMode="numeric" style={inp} value={r.bins_adicionales} onChange={e => setRow(i, 'bins_adicionales', e.target.value)} /></div>
              <div><label style={lbl}>Stand by ($)</label><input type="number" inputMode="numeric" style={inp} value={r.standby} onChange={e => setRow(i, 'standby', e.target.value)} /></div>
              <div><label style={lbl}>Viatico ($)</label><input type="number" inputMode="numeric" style={inp} value={r.viatico} onChange={e => setRow(i, 'viatico', e.target.value)} /></div>
              <div><label style={lbl}>Bins no devueltos</label><input type="number" inputMode="numeric" style={inp} value={r.bins_no_devueltos} onChange={e => setRow(i, 'bins_no_devueltos', e.target.value)} /></div>
              <div><label style={lbl}>Tarifa bin no devuelto ($)</label><input type="number" inputMode="numeric" style={inp} value={r.tarifa_bin_devuelto} onChange={e => setRow(i, 'tarifa_bin_devuelto', e.target.value)} /></div>
              <div><label style={lbl}>Desc. kavetas ($)</label><input type="number" inputMode="numeric" style={inp} value={r.descuento_kavetas} onChange={e => setRow(i, 'descuento_kavetas', e.target.value)} /></div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', background: '#fefce8', borderRadius: '6px', padding: '10px', marginBottom: '8px' }}>
              <div><div style={{ fontSize: '10px', color: '#6b7280' }}>Total bruto</div><div style={{ fontSize: '15px', fontWeight: '600', color: '#15803d' }}>{fmt(bruto)}</div></div>
              <div><div style={{ fontSize: '10px', color: '#6b7280' }}>Descuentos</div><div style={{ fontSize: '15px', fontWeight: '600', color: '#dc2626' }}>{fmt(descuentos)}</div></div>
              <div><div style={{ fontSize: '10px', color: '#6b7280' }}>Total a pagar</div><div style={{ fontSize: '18px', fontWeight: '700', color: '#022847' }}>{fmt(total)}</div></div>
            </div>
            <div><label style={lbl}>Observaciones</label><textarea style={{ ...inp, height: '50px', resize: 'vertical', width: '100%' }} value={r.observacion} onChange={e => setRow(i, 'observacion', e.target.value)} /></div>
          </div>
        )
      })}
      <div style={{ background: '#022847', borderRadius: '8px', padding: '12px 16px', marginBottom: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ color: '#B5D4F4', fontSize: '13px', fontWeight: '500' }}>Total general a pagar</span>
        <span style={{ color: '#fff', fontSize: '20px', fontWeight: '700' }}>{fmt(totalGeneral)}</span>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button onClick={guardar} disabled={loading} style={{ background: loading ? '#fde047' : '#713f12', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>{loading ? 'Guardando...' : 'Guardar liquidacion'}</button>
        <button onClick={onCancelar} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>Cancelar</button>
      </div>
    </div>
  )
}

export default function TablaDespachos({ aguajeId, soloLectura = false, aguaje, expandirDespachoId, abrirLiquidacionId, onLiquidacionGuardada, modoMateriales = false }) {
  const { perfil } = useAuth()
  const aguajeNuevo = esAguajeNuevo(aguaje)
  const [despachos, setDespachos] = useState([])
  const [transportistasPorDespacho, setTransportistasPorDespacho] = useState({})
  const [maritimoPorDespacho, setMaritimoPorDespacho] = useState({})
  const [choferesMaritimosPorDespacho, setChoferesMaritimosPorDespacho] = useState({})
  const [carrosMaritimosPorDespacho, setCarrosMaritimosPorDespacho] = useState({})
  const [matExtPorDespacho, setMatExtPorDespacho] = useState({})
  const [agregandoMaritimo, setAgregandoMaritimo] = useState(null)
  const [agregandoChofer, setAgregandoChofer] = useState(null)
  const [editandoGabarra, setEditandoGabarra] = useState(null)
  const [gabarrasColapsadas, setGabarrasColapsadas] = useState({})
  const [transportistasColapsados, setTransportistasColapsados] = useState({})
  const [liqPorDespacho, setLiqPorDespacho] = useState({})
  const [agregandoChoferData, setAgregandoChoferData] = useState(null)
  const [mostrandoNuevaPlacaMaritimo, setMostrandoNuevaPlacaMaritimo] = useState(false)
  const [loading, setLoading] = useState(true)
  const [expandido, setExpandido] = useState(null)
  const [editandoDespacho, setEditandoDespacho] = useState(null)
  const [editValues, setEditValues] = useState({})
  const [mostrandoFormTransp, setMostrandoFormTransp] = useState(null)
  const [editandoTransp, setEditandoTransp] = useState(null)
  const [mostrandoLiq, setMostrandoLiq] = useState(null)
  const [mostrandoLogisticaPropia, setMostrandoLogisticaPropia] = useState(null)
  const [logisticaPropiaData, setLogisticaPropiaData] = useState({})
  const [devFincaPorDespacho, setDevFincaPorDespacho] = useState({})
  const [conciExpand, setConciExpand] = useState({})
  const [piscinasPorFincaEdit, setPiscinasPorFincaEdit] = useState({})
  const [piscinasAgregarFinca, setPiscinasAgregarFinca] = useState([])
  const [fincaAgregandoId, setFincaAgregandoId] = useState(null)
  const [piscinasSeleccionadasEdit, setPiscinasSeleccionadasEdit] = useState([])
  const [gabarras, setGabarras] = useState([])
  const [transportistas, setTransportistas] = useState([])
  const [clientes, setClientes] = useState([])
  const [fincas, setFincas] = useState([])
  const [aguajesDisponibles, setAguajesDisponibles] = useState([])
  const [filtroFecha, setFiltroFecha] = useState('')
  const [filtroCliente, setFiltroCliente] = useState('')
  const [filtroFinca, setFiltroFinca] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('')
  const [editFincasList, setEditFincasList] = useState([])   
  const editFincasListRef = useRef([])
  const fincasAlAbrirRef = useRef([])
  const [editAgregandoFinca, setEditAgregandoFinca] = useState(false)
  const [editFincaForm, setEditFincaForm] = useState({ finca_id: '', piscinas: [], lbs_programadas: '' })
  const [lbsEditadoManualmente, setLbsEditadoManualmente] = useState(false)
  const [binsEditadoManualmente, setBinsEditadoManualmente] = useState(false)
  const [guiasDuplicadas, setGuiasDuplicadas] = useState([])

  useEffect(() => { if (aguajeId) { cargarDespachos(); cargarCatalogos() } }, [aguajeId])
  useEffect(() => {
    if (expandirDespachoId && despachos.length > 0) {
      setExpandido(expandirDespachoId)
      setTimeout(() => {
        const el = document.getElementById(`despacho-liq-${expandirDespachoId}`)
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 300)
    }
    if (abrirLiquidacionId && despachos.length > 0) {
      setMostrandoLiq(abrirLiquidacionId)
    }
  }, [expandirDespachoId, abrirLiquidacionId, despachos])

  async function cargarCatalogos() {
    const [g, t, c, f, ag] = await Promise.all([
      supabaseCL.from('gabarras').select('id, nombre').eq('activa', true).order('nombre'),
      supabaseCL.from('transportistas').select('id, placa, chofer_nombre, chofer_cedula, chofer_celular, tipo').eq('activo', true).order('chofer_nombre'),
      supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
      supabaseCL.from('fincas').select('id, nombre').eq('activa', true).order('nombre'),
      supabaseCL.from('aguajes').select('id, numero, anio, estado').order('anio', { ascending: false }).order('numero', { ascending: false }),
    ])
    setGabarras(g.data || [])
    setTransportistas(t.data || [])
    setClientes(c.data || [])
    setFincas(f.data || [])
    setAguajesDisponibles(ag.data || [])
  }

  async function cargarDespachos() {
    const { data } = await supabaseCL
      .from('despachos')
      .select(`*, clientes(id, nombre), fincas(nombre), piscinas(numero), gabarras(nombre)`)
      .eq('aguaje_id', aguajeId)
      .order('fecha', { ascending: true })
    setDespachos(data || [])
    setLoading(false)
    if (data?.length) {
      const ids = data.map(d => d.id)
      const { data: dtsRaw } = await supabaseCL.from('despacho_transportistas').select(`*, gabarras(nombre), clientes(nombre), fincas(nombre), piscinas(numero)`).in('despacho_id', ids).order('created_at')
      const { data: todosTransportistas } = await supabaseCL.from('transportistas').select('id, placa, chofer_nombre, chofer_cedula, chofer_celular')
      const transMap = {}
      ;(todosTransportistas || []).forEach(tr => { transMap[tr.id] = tr })
      console.log('🚚 DEBUG transp:', {
        totalTransportistas: todosTransportistas?.length,
        totalDts: dtsRaw?.length,
        terrestres: (dtsRaw || []).filter(x => x.tipo === 'terrestre' || x.tipo === 'logistica_propia_chofer').map(x => ({ transportista_id: x.transportista_id, match: !!transMap[x.transportista_id], nombre: transMap[x.transportista_id]?.chofer_nombre }))
      })
      const dts = (dtsRaw || []).map(dt => ({
        ...dt,
        transportistas: dt.transportista_id && transMap[dt.transportista_id]
          ? { placa: transMap[dt.transportista_id].placa, chofer_nombre: transMap[dt.transportista_id].chofer_nombre, chofer_cedula: transMap[dt.transportista_id].chofer_cedula, chofer_celular: transMap[dt.transportista_id].chofer_celular }
          : null
      }))
      const dtIds = (dts || []).filter(dt => dt.tipo === 'logistica_propia_chofer' || dt.tipo === 'terrestre').map(dt => dt.id)
      const { data: todasGuias } = dtIds.length > 0
        ? await supabaseCL.from('guias').select(`*, fincas(nombre), piscinas(numero)`).in('despacho_transportista_id', dtIds).order('created_at')
        : { data: [] }
      const guiasPorDt = {}
      ;(todasGuias || []).forEach(g => {
        if (!guiasPorDt[g.despacho_transportista_id]) guiasPorDt[g.despacho_transportista_id] = []
        guiasPorDt[g.despacho_transportista_id].push(g)
      })
      const { data: devFincaRaw } = await supabaseCL.from('devoluciones_finca').select('*').in('despacho_id', ids)
      const devFincaMap = {}
      ;(devFincaRaw || []).forEach(r => { if (!devFincaMap[r.despacho_id]) devFincaMap[r.despacho_id] = []; devFincaMap[r.despacho_id].push(r) })
      setDevFincaPorDespacho(devFincaMap)
      // Detectar números de guía repetidos en el aguaje (con fecha y cliente de cada uno)
      const dtToDesp = {}
      ;(dts || []).forEach(dt => { dtToDesp[dt.id] = dt.despacho_id })
      const despById = {}
      ;(data || []).forEach(d => { despById[d.id] = d })
      const porNumero = {}
      ;(todasGuias || []).forEach(g => {
        const n = String(g.numero_guia || '').trim()
        if (!n) return
        const d = despById[dtToDesp[g.despacho_transportista_id]]
        if (!porNumero[n]) porNumero[n] = []
        porNumero[n].push({ fecha: d?.fecha || '—', cliente: d?.clientes?.nombre || '—' })
      })
      // Guías ya confirmadas como arrastre (no vuelven a alertar en ámbar)
      const { data: confirmadas } = await supabaseCL.from('guias_arrastre_ok').select('numero_guia').eq('aguaje_id', aguajeId)
      const okSet = new Set((confirmadas || []).map(x => String(x.numero_guia).trim()))
      // Dos niveles: mismo día = error rojo; otro día = revisar (arrastre o error).
      const dupsReales = []
      Object.entries(porNumero).forEach(([numero, arr]) => {
        if (arr.length < 2) return
        const porFecha = {}
        arr.forEach(u => { porFecha[u.fecha] = (porFecha[u.fecha] || 0) + 1 })
        const mismoDia = Object.values(porFecha).some(c => c > 1)
        if (!mismoDia && okSet.has(numero)) return  // arrastre ya confirmado → no mostrar
        dupsReales.push({ numero, veces: arr.length, ubicaciones: arr, tipo: mismoDia ? 'error' : 'revisar' })
      })
      setGuiasDuplicadas(dupsReales)
      const maritimosMap = {}, terrestresMap = {}, choferesMap = {}, logisticaMap = {}, carrosMap = {}
      for (const dt of dts || []) {
        if (dt.tipo === 'maritimo') { if (!maritimosMap[dt.despacho_id]) maritimosMap[dt.despacho_id] = []; maritimosMap[dt.despacho_id].push(dt) }
        else if (dt.tipo === 'maritimo_chofer') { if (!choferesMap[dt.despacho_id]) choferesMap[dt.despacho_id] = []; choferesMap[dt.despacho_id].push(dt) } else if (dt.tipo === 'maritimo_carro') { if (!carrosMap[dt.despacho_id]) carrosMap[dt.despacho_id] = []; carrosMap[dt.despacho_id].push(dt) }
        else if (dt.tipo === 'logistica_propia') { logisticaMap[dt.despacho_id] = dt }
        else if (dt.tipo === 'logistica_propia_chofer' || dt.tipo === 'terrestre') { if (!terrestresMap[dt.despacho_id]) terrestresMap[dt.despacho_id] = []; terrestresMap[dt.despacho_id].push({ ...dt, guias: guiasPorDt[dt.id] || [] }) }
      }
      setTransportistasPorDespacho(terrestresMap)
      setMaritimoPorDespacho(maritimosMap)
      setChoferesMaritimosPorDespacho(choferesMap)
      setLogisticaPropiaData(logisticaMap)
      setCarrosMaritimosPorDespacho(carrosMap)
      const { data: matExtRaw } = await supabaseCL.from('materiales_externos').select('*').in('despacho_id', ids)
      const matExtMap = {}; (matExtRaw || []).forEach(r => { matExtMap[r.despacho_id] = r }); setMatExtPorDespacho(matExtMap)
      const { data: liqsRaw } = await supabaseCL.from('liquidacion_despacho').select(`*`).in('despacho_id', ids)
      // Placa del viaje (si la cambiaron en el despacho) para mostrarla junto a la liquidación
      const placaViaje = {}
      ;(dts || []).forEach(dt => { if (dt.transportista_id && dt.placa_despacho) placaViaje[`${dt.despacho_id}|${dt.transportista_id}`] ??= dt.placa_despacho })
      const liqs = (liqsRaw || []).map(l => ({
        ...l,
        placa_despacho: placaViaje[`${l.despacho_id}|${l.transportista_id}`] || null,
        transportistas: l.transportista_id && transMap[l.transportista_id]
          ? { placa: transMap[l.transportista_id].placa, chofer_nombre: transMap[l.transportista_id].chofer_nombre }
          : null
      }))
      const liqMap = {}
      liqs?.forEach(l => { if (!liqMap[l.despacho_id]) liqMap[l.despacho_id] = []; liqMap[l.despacho_id].push(l) })
      setLiqPorDespacho(liqMap)
    }
  }

  const despachosFiltrados = despachos.filter(d => {
    if (filtroFecha && d.fecha !== filtroFecha) return false
    if (filtroCliente && d.cliente_id !== filtroCliente) return false
    if (filtroFinca && d.finca_id !== filtroFinca && !(d.fincas_adicionales || []).find(f => f.finca_id === filtroFinca)) return false
    if (filtroEstado && d.estado !== filtroEstado) return false
    return true
  })
  const hayFiltros = filtroFecha || filtroCliente || filtroFinca || filtroEstado
  const fechasUnicas = [...new Set(despachos.map(d => d.fecha))].sort()

  function toggleExpandido(id) {
    if (expandido === id) { setExpandido(null); setEditandoDespacho(null) }
    else { setExpandido(id); setEditandoDespacho(null) }
  }

  async function cargarPiscinasFincaEdit(fincaId) {
    if (piscinasPorFincaEdit[fincaId]) return
    const { data } = await supabaseCL.from('piscinas').select('id, numero').eq('finca_id', fincaId).eq('activa', true)
    setPiscinasPorFincaEdit(p => ({ ...p, [fincaId]: (data || []).sort((a, b) => parseInt(a.numero) - parseInt(b.numero)) }))
  }

  function abrirEdicionDespacho(d) {
    setEditandoDespacho(d.id)
    setEditAgregandoFinca(false)
    setEditFincaForm({ finca_id: '', piscinas: [], lbs_programadas: '' })
    setLbsEditadoManualmente(false)
    setBinsEditadoManualmente(false)
    // Construir lista unificada de fincas
    const fincasPrincipal = d.finca_id ? [{
      finca_id: d.finca_id,
      finca_nombre: d.fincas?.nombre || d.finca_id,
      piscinas: d.piscina_id ? [{ id: d.piscina_id, numero: d.piscinas?.numero || '?' }] : [],
      lbs_programadas: librasFincaPrincipal(d),
    }] : []
    const fincasAd = (d.fincas_adicionales || []).map(fa => ({
      finca_id: fa.finca_id,
      finca_nombre: fa.finca_nombre || fa.finca_id,
      piscinas: fa.piscinas || (fa.piscina_id ? [{ id: fa.piscina_id, numero: fa.piscina_numero || '?' }] : []),
      lbs_programadas: fa.lbs_programadas || '',
    }))
    const todasFincas = [...fincasPrincipal, ...fincasAd]
    setEditFincasList(todasFincas)
    editFincasListRef.current = todasFincas
    fincasAlAbrirRef.current = todasFincas
    todasFincas.forEach(f => { if (f.finca_id) cargarPiscinasFincaEdit(f.finca_id) })
    setEditValues({
      fecha: d.fecha || '',
      aguaje_id: d.aguaje_id || '',
      cliente_id: d.cliente_id || '',
      lbs_programadas: d.lbs_programadas || '',
      bins_programados: d.bins_programados || '',
      observacion: d.observacion || '',
    })
  }

  async function guardarEdicionDespacho(d) {
    const listaFincas = editFincasList
    const finca_id = listaFincas[0]?.finca_id || null
    const piscina_id = listaFincas[0]?.piscinas?.[0]?.id || null
    const finca_principal_lbs = parseFloat(listaFincas[0]?.lbs_programadas) || null
    const fincasAdicionales = listaFincas.slice(1).map(f => ({
      finca_id: f.finca_id,
      finca_nombre: f.finca_nombre,
      piscinas: f.piscinas,
      piscina_id: f.piscinas?.[0]?.id || null,
      piscina_numero: f.piscinas?.[0]?.numero || null,
      lbs_programadas: parseFloat(f.lbs_programadas) || 0,
    }))
    const lbsAutoCalculado = listaFincas.reduce((s, f) => s + (parseFloat(f.lbs_programadas) || 0), 0)
    const lbsFinal = lbsEditadoManualmente
      ? (parseFloat(editValues.lbs_programadas) || 0)
      // Si no se tocaron las libras por finca, se conserva el total guardado.
      : lbsAutoCalculado === sumaLibras(fincasAlAbrirRef.current)
        ? (parseFloat(editValues.lbs_programadas) || 0)
        : (lbsAutoCalculado || parseFloat(editValues.lbs_programadas) || 0)
    const binsFinal = binsEditadoManualmente
      ? (parseInt(editValues.bins_programados) || 0)
      : (parseInt(editValues.bins_programados) || Math.ceil(lbsFinal / 1000) || 0)
    await supabaseCL.from('despachos').update({
      fecha: editValues.fecha || null,
      aguaje_id: editValues.aguaje_id || null,
      cliente_id: editValues.cliente_id || null,
      finca_id,
      piscina_id,
      finca_principal_lbs,
      fincas_adicionales: fincasAdicionales,
      lbs_programadas: lbsFinal,
      bins_programados: binsFinal,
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
    const dts = transportistasPorDespacho[d.id] || []
    for (const dt of dts) { await supabaseCL.from('guias').delete().eq('despacho_transportista_id', dt.id) }
    await supabaseCL.from('liquidacion_despacho').delete().eq('despacho_id', d.id)
    await supabaseCL.from('despacho_transportistas').delete().eq('despacho_id', d.id)
    await supabaseCL.from('historial_cambios').insert({ tabla: 'despachos', registro_id: d.id, campo: 'borrado', valor_anterior: 'activo', valor_nuevo: 'borrado', motivo: motivo.trim(), modificado_por: perfil?.id })
    await supabaseCL.from('despachos').delete().eq('id', d.id)
    cargarDespachos()
  }

  function estadoColor(estado) {
    const map = { planificado: { bg: '#E6F1FB', color: '#0C447C' }, despachado: { bg: '#FAEEDA', color: '#633806' }, finalizado: { bg: '#EAF3DE', color: '#27500A' } }
    return map[estado] || map.planificado
  }

  function difColor(prog, rec) {
    if (!rec) return '#6b7280'
    const pct = Math.abs(rec - prog) / prog
    if (pct <= 0.02) return '#15803d'
    if (pct <= 0.1) return '#d97706'
    return '#dc2626'
  }

  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }
  const lblG = { ...lbl, color: '#3B6D11' }
  const fmt = n => `$${(n || 0).toFixed(2)}`

  function generarPDFDespacho(d, maritimos, carrosMaritimosPorDespacho, aguaje) {
    const todosCarros = maritimos.flatMap(tm => (carrosMaritimosPorDespacho[d.id] || []).filter(c => c.gabarra_parent_id === tm.id))
    const totalGeneral = {
      bins: todosCarros.reduce((s, c) => s + (c.bins_total || 0), 0),
      lbs: todosCarros.reduce((s, c) => s + (c.lbs_programadas || 0), 0),
      sacos_hielo: todosCarros.reduce((s, c) => s + (c.sacos_hielo || 0), 0),
      sellos_cable: todosCarros.reduce((s, c) => s + (c.sellos_cable || 0), 0),
      sellos_plastico: todosCarros.reduce((s, c) => s + (c.sellos_plastico || 0), 0),
      sello_botella: todosCarros.reduce((s, c) => s + (c.sello_botella || 0), 0),
      fajas: todosCarros.reduce((s, c) => s + (c.fajas || 0), 0),
      kavetas_caladas: todosCarros.reduce((s, c) => s + (c.kavetas_caladas || 0), 0),
      kavetas_conicas: todosCarros.reduce((s, c) => s + (c.kavetas_conicas || 0), 0),
    }

    const fincasListado = d.tipo_despacho === 'externo' ? [] : [
      d.finca_id ? { nombre: d.fincas?.nombre || d.finca_id, piscinas: d.piscinas?.numero ? `P.${d.piscinas.numero}` : '', lbs: d.finca_principal_lbs || null } : null,
      ...((d.fincas_adicionales || []).map(f => ({ nombre: f.finca_nombre || f.finca_id, piscinas: formatPiscinas(f), lbs: f.lbs_programadas || null })))
    ].filter(Boolean)

    // Texto plano en vez de chips de color
    const matText = (obj) => {
      const items = [
        { l: 'Sacos hielo', v: obj.sacos_hielo },
        { l: 'Sellos cable', v: obj.sellos_cable },
        { l: 'Sellos plástico', v: obj.sellos_plastico },
        { l: 'Sellos botella', v: obj.sello_botella },
        { l: 'Fajas', v: obj.fajas },
        { l: 'Kavetas cal.', v: obj.kavetas_caladas },
        { l: 'Kavetas cón.', v: obj.kavetas_conicas },
        { l: 'Metabisulfito', v: obj.meta_entregado },
        { l: 'Sal (kg)', v: obj.sal_entregada },
      ].filter(x => x.v > 0)
      if (!items.length) return '<span style="color:#c1c5cb">Sin materiales</span>'
      return items.map(x => `${x.l} ${x.v}`).join(' <span style="color:#d1d5db">·</span> ')
    }

    const gabarrasHTML = maritimos.map(tm => {
      const carros = (carrosMaritimosPorDespacho[d.id] || []).filter(c => c.gabarra_parent_id === tm.id)
      const totalLbs = carros.reduce((s, c) => s + (c.lbs_programadas || 0), 0)
      const totalBins = carros.reduce((s, c) => s + (c.bins_total || 0), 0)
      const totalMat = {
        sacos_hielo: carros.reduce((s, c) => s + (c.sacos_hielo || 0), 0),
        sellos_cable: carros.reduce((s, c) => s + (c.sellos_cable || 0), 0),
        sellos_plastico: carros.reduce((s, c) => s + (c.sellos_plastico || 0), 0),
        sello_botella: carros.reduce((s, c) => s + (c.sello_botella || 0), 0),
        fajas: carros.reduce((s, c) => s + (c.fajas || 0), 0),
        kavetas_caladas: carros.reduce((s, c) => s + (c.kavetas_caladas || 0), 0),
        kavetas_conicas: carros.reduce((s, c) => s + (c.kavetas_conicas || 0), 0),
        meta_entregado: carros.reduce((s, c) => s + (c.meta_entregado || 0), 0),
        sal_entregada: carros.reduce((s, c) => s + (c.sal_entregada || 0), 0),
      }

      const gruposFinca = []
      carros.forEach(c => {
        const key = c.finca_id || c.origen_externo || '__sin_finca__'
        let grupo = gruposFinca.find(g => g.key === key)
        if (!grupo) {
          grupo = { key, nombre: c.fincas?.nombre || c.origen_externo || 'Sin finca', piscina: c.piscinas?.numero || c.piscinas_externo, carros: [] }
          gruposFinca.push(grupo)
        }
        grupo.carros.push(c)
      })

      const filasHTML = gruposFinca.map(grupo => {
        const lbsGrupo = grupo.carros.reduce((s, c) => s + (c.lbs_programadas || 0), 0)
        const binsGrupo = grupo.carros.reduce((s, c) => s + (c.bins_total || 0), 0)
        const headerRow = `
          <tr>
            <td colspan="5" style="padding:10px 18px 7px 18px;font-size:10px;font-weight:700;color:#0B1E33;text-transform:uppercase;letter-spacing:0.05em;background:#fafafa;border-top:1px solid #ececec">
              ${grupo.nombre}${grupo.piscina ? ` P.${grupo.piscina}` : ''} <span style="color:#9ca3af;font-weight:400;text-transform:none;letter-spacing:0"> — ${grupo.carros.length} carro${grupo.carros.length !== 1 ? 's' : ''} · ${lbsGrupo.toLocaleString()} lbs · ${binsGrupo} bins</span>
            </td>
          </tr>
        `
        const carrosRows = grupo.carros.map(c => `
          <tr style="${c.observacion?.trim() ? 'page-break-after:avoid' : 'border-bottom:1px solid #f1f1f1'};vertical-align:top">
            <td style="padding:10px 18px;font-size:12px;font-weight:600;color:#0B1E33;white-space:nowrap">${placaDe(c) || '—'}</td>
            <td style="padding:10px 18px;font-size:11px;color:#374151">
              <div style="font-weight:600;margin-bottom:2px">${c.chofer_nombre_despacho || c.transportistas?.chofer_nombre || '—'}</div>
              <div style="font-size:10px;color:#9ca3af">${[c.transportistas?.chofer_cedula ? `CI ${c.transportistas.chofer_cedula}` : null, c.transportistas?.chofer_celular || null].filter(Boolean).join(' · ')}</div>
            </td>
            <td style="padding:10px 18px;font-size:12px;text-align:right;color:#111827">${(c.lbs_programadas || 0).toLocaleString()}</td>
            <td style="padding:10px 18px;font-size:12px;text-align:center;font-weight:600;color:#0B1E33">${c.bins_total || 0}</td>
            <td style="padding:10px 18px;font-size:11px;color:#6b7280">${matText(c)}</td>
          </tr>
          ${c.observacion?.trim() ? `<tr style="border-bottom:1px solid #f1f1f1"><td colspan="5" style="padding:0 18px 10px 18px;font-size:11px;color:#b45309"><strong>Observación:</strong> ${escHtml(c.observacion.trim())}</td></tr>` : ''}
        `).join('')
        return headerRow + carrosRows
      }).join('')

      return `
        <div style="border:1px solid #e5e7eb;border-radius:8px;margin-bottom:20px;overflow:hidden;page-break-inside:avoid">
          <div style="background:#0B1E33;padding:14px 18px;display:flex;align-items:center;justify-content:space-between">
            <span style="color:#fff;font-size:14px;font-weight:700;letter-spacing:0.03em">${tm.gabarras?.nombre || '—'}</span>
            <span style="color:rgba(255,255,255,0.6);font-size:11px">${carros.length} carro${carros.length !== 1 ? 's' : ''} · ${totalLbs.toLocaleString()} lbs · ${totalBins} bins</span>
          </div>
          ${tm.observacion ? `<div style="padding:10px 18px 0 18px;font-size:11px;color:#b45309"><strong>Observación:</strong> ${escHtml(tm.observacion)}</div>` : ''}
          <table style="width:100%;border-collapse:collapse">
            <thead>
              <tr style="border-bottom:1px solid #e5e7eb">
                <th style="padding:9px 18px;font-size:9px;color:#9ca3af;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;text-align:left;width:90px">Placa</th>
                <th style="padding:9px 18px;font-size:9px;color:#9ca3af;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;text-align:left;width:170px">Chofer</th>
                <th style="padding:9px 18px;font-size:9px;color:#9ca3af;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;text-align:right;width:70px">Lbs</th>
                <th style="padding:9px 18px;font-size:9px;color:#9ca3af;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;text-align:center;width:50px">Bins</th>
                <th style="padding:9px 18px;font-size:9px;color:#9ca3af;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;text-align:left">Materiales</th>
              </tr>
            </thead>
            <tbody>${filasHTML}</tbody>
          </table>
          <div style="padding:12px 18px;background:#fafafa;border-top:1px solid #e5e7eb;font-size:11px;color:#6b7280">
            <span style="font-size:9px;font-weight:700;color:#0B1E33;text-transform:uppercase;letter-spacing:0.06em;margin-right:8px">Total gabarra</span>
            ${matText(totalMat)}
          </div>
        </div>
      `
    }).join('')

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Planificación Marítima — ${d.clientes?.nombre} ${d.fecha}</title>
  <style>
    @page { margin: 22mm 18mm; }
    body { font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #111827; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
    * { box-sizing: border-box; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div style="background:#0B1E33;border-radius:8px;padding:16px 22px;margin-bottom:26px;display:flex;align-items:center;justify-content:space-between">
    <div style="display:flex;align-items:center;gap:14px">
      <img src="https://costalogistics.vercel.app/logo-costalogistics.png" style="height:32px;background:#fff;border-radius:5px;padding:3px 9px;object-fit:contain" />
      <div>
        <div style="color:#fff;font-size:17px;font-weight:700;letter-spacing:0.03em">PLANIFICACIÓN MARÍTIMA</div>
        <div style="color:rgba(255,255,255,0.55);font-size:11px;margin-top:2px">Aguaje #${aguaje?.numero || ''} / ${aguaje?.anio || new Date().getFullYear()}</div>
      </div>
    </div>
    <div style="text-align:right">
      <div style="color:#fff;font-size:13px;font-weight:600">${d.fecha}</div>
      ${d.tipo_despacho === 'externo' ? '<div style="margin-top:5px;font-size:9px;color:#0B1E33;background:#fff;padding:2px 9px;border-radius:3px;display:inline-block;letter-spacing:0.06em;font-weight:600">SERVICIO EXTERNO</div>' : ''}
    </div>
  </div>

  <div style="margin-bottom:22px">
    <div style="font-size:9px;font-weight:700;color:#9ca3af;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px">Planificación</div>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:18px;padding-bottom:14px;border-bottom:1px solid #e5e7eb">
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Cliente</div><div style="font-size:13px;font-weight:600;color:#111827">${d.clientes?.nombre || '—'}</div></div>
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Fecha</div><div style="font-size:13px;font-weight:600;color:#111827">${d.fecha}</div></div>
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Lbs programadas</div><div style="font-size:13px;font-weight:600;color:#111827">${(d.lbs_programadas || 0).toLocaleString()}</div></div>
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Bins</div><div style="font-size:13px;font-weight:600;color:#111827">${d.bins_programados || '—'}</div></div>
    </div>
    ${d.tipo_despacho === 'externo' ? `
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-top:14px">
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Origen</div><div style="font-size:13px;font-weight:600;color:#111827">${d.destino_externo || '—'}</div></div>
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Piscinas</div><div style="font-size:13px;font-weight:600;color:#111827">${d.piscinas_externo || '—'}</div></div>
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Muelle</div><div style="font-size:13px;font-weight:600;color:#111827">${d.muelle || '—'}</div></div>
    </div>
    ` : ''}
  </div>

  ${fincasListado.length > 0 ? `
  <div style="margin-bottom:22px">
    <div style="font-size:9px;font-weight:700;color:#9ca3af;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px">Fincas y piscinas</div>
    <table style="width:100%;border-collapse:collapse">
      <thead>
        <tr>
          <th style="text-align:left;padding:6px 0;font-size:9px;color:#c1c5cb;text-transform:uppercase;letter-spacing:0.06em;border-bottom:1px solid #e5e7eb">Finca</th>
          <th style="text-align:left;padding:6px 0;font-size:9px;color:#c1c5cb;text-transform:uppercase;letter-spacing:0.06em;border-bottom:1px solid #e5e7eb">Piscinas</th>
          <th style="text-align:right;padding:6px 0;font-size:9px;color:#c1c5cb;text-transform:uppercase;letter-spacing:0.06em;border-bottom:1px solid #e5e7eb">Lbs programadas</th>
        </tr>
      </thead>
      <tbody>
        ${fincasListado.map(f => `
        <tr style="border-bottom:1px solid #f1f1f1">
          <td style="padding:8px 0;font-size:12px;font-weight:600;color:#111827">${f.nombre}</td>
          <td style="padding:8px 0;font-size:11px;color:#6b7280">${f.piscinas || '—'}</td>
          <td style="padding:8px 0;font-size:12px;text-align:right;color:#111827">${f.lbs ? Number(f.lbs).toLocaleString() : '—'}</td>
        </tr>
        `).join('')}
      </tbody>
    </table>
  </div>
  ` : ''}

  <div style="font-size:9px;font-weight:700;color:#9ca3af;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:12px">Marítimos — ${maritimos.length} gabarra${maritimos.length !== 1 ? 's' : ''}</div>

  ${gabarrasHTML}

  <div style="background:#0B1E33;border-radius:8px;padding:16px 20px;margin-top:10px">
    <div style="color:rgba(255,255,255,0.55);font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px">
      Total despacho — ${todosCarros.length} carros · ${totalGeneral.lbs.toLocaleString()} lbs · ${totalGeneral.bins} bins
    </div>
    <div style="color:#fff;font-size:12px">${matText(totalGeneral)}</div>
  </div>

  <div style="margin-top:24px;font-size:9px;color:#c1c5cb;text-align:center">
    Generado el ${new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })} — CostaLogistics
  </div>

  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`

    const ventana = window.open('', '_blank')
    ventana.document.write(html)
    ventana.document.close()
  }

  function generarPDFTerrestre(d, dts, liqs, aguaje) {
    const fmt = n => `$${(n || 0).toFixed(2)}`
    const liqAprobada = liqs.filter(l => l.aprobada)
    const hayLiqAprobada = liqAprobada.length > 0
    const lbsRecibidasTotalGeneral = dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).flatMap(dt => dt.guias || []).reduce((s, g) => s + (g.lbs_recibidas || 0), 0)

    const matText = (obj) => {
      const items = [
        ['Sacos hielo', obj.sacos_hielo], ['Sellos cable', obj.sellos_cable],
        ['Sellos plástico', obj.sellos_plastico], ['Fajas', obj.fajas],
        ['Kavetas cal.', obj.kavetas_caladas], ['Kavetas cón.', obj.kavetas_conicas],
        ['Metabisulfito', obj.meta_entregado], ['Sal (kg)', obj.sal_entregada],
      ].filter(([_, v]) => v > 0)
      return items.length ? items.map(([l, v]) => `${l} ${v}`).join(' · ') : ''
    }

    const guiasHTML = dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).map(dt => {
      const guias = dt.guias || []
      const binsTotal = guias.reduce((s, g) => s + (g.bins || 0), 0)
      return `
        <div style="border:1px solid #e5e7eb;border-radius:8px;margin-bottom:12px;overflow:hidden;page-break-inside:avoid">
          <div style="background:#0B1E33;padding:12px 16px;display:flex;align-items:center;justify-content:space-between">
            <div>
              <span style="font-size:13px;font-weight:700;color:#fff;text-transform:uppercase">${dt.transportistas?.chofer_nombre || '—'}</span>
              <span style="margin-left:10px;font-size:12px;color:rgba(255,255,255,0.6);font-family:monospace;text-transform:uppercase">${placaDe(dt) || '—'}</span>
              <div style="font-size:10px;color:rgba(255,255,255,0.5);margin-top:3px">${[dt.transportistas?.chofer_cedula ? `CI ${dt.transportistas.chofer_cedula}` : null, dt.transportistas?.chofer_celular || null].filter(Boolean).join(' · ')}</div>
            </div>
            <span style="background:rgba(255,255,255,0.15);color:#fff;font-size:11px;padding:3px 10px;border-radius:20px">${binsTotal} bins</span>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:11px">
            <thead>
              <tr style="border-bottom:1px solid #e5e7eb">
                <th style="padding:7px 16px;text-align:left;font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.05em">No. Guía</th>
                <th style="padding:7px 16px;text-align:left;font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.05em">Finca</th>
                <th style="padding:7px 16px;text-align:right;font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.05em">Bins</th>
                <th style="padding:7px 16px;text-align:right;font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.05em">Lbs programadas</th>
                <th style="padding:7px 16px;text-align:right;font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.05em">Lbs recibidas</th>
              </tr>
            </thead>
            <tbody>
              ${guias.map((g, i) => `
                <tr style="border-bottom:1px solid #f1f1f1">
                  <td style="padding:6px 16px;font-weight:600;color:#0C447C">#${g.numero_guia}</td>
                  <td style="padding:6px 16px;color:#374151">${g.fincas?.nombre || g.finca_id || '—'}${g.piscinas?.numero ? ` P.${g.piscinas.numero}` : ''}</td>
                  <td style="padding:6px 16px;text-align:right;color:#6b7280">${g.bins || 0}</td>
                  <td style="padding:6px 16px;text-align:right;color:#9ca3af">${(g.lbs_programadas || 0).toLocaleString()}</td>
                  <td style="padding:6px 16px;text-align:right;font-weight:500;color:${g.lbs_recibidas ? '#15803d' : '#dc2626'}">${g.lbs_recibidas ? g.lbs_recibidas.toLocaleString() : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          ${matText(dt) ? `<div style="padding:9px 16px;border-top:1px solid #e5e7eb;font-size:11px;color:#6b7280">${matText(dt)}</div>` : ''}
          ${dt.observacion?.trim() ? `<div style="padding:9px 16px;border-top:1px solid #e5e7eb;font-size:11px;color:#b45309"><strong>Observación:</strong> ${escHtml(dt.observacion.trim())}</div>` : ''}
        </div>
      `
    }).join('')

    const liqHTML = hayLiqAprobada ? `
      <div style="margin-top:18px;page-break-inside:avoid">
        <div style="font-size:9px;font-weight:700;color:#9ca3af;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:12px">Liquidación — Aprobada</div>
        ${liqAprobada.map(l => {
          const bruto = (l.bins_transportados * l.tarifa_bin) + l.trasbordo + (l.bins_adicionales * l.tarifa_bin) + l.standby
          return `
            <div style="border:1px solid #e5e7eb;border-radius:8px;padding:14px 16px;margin-bottom:10px">
              <div style="font-size:12px;font-weight:600;color:#0B1E33;text-transform:uppercase;margin-bottom:12px">${l.transportistas?.chofer_nombre} — ${placaDe(l)}</div>
              <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:12px">
                ${[
                  ['Bins transportados', l.bins_transportados],
                  ['Tarifa (USD/bin)', fmt(l.tarifa_bin)],
                  ['Trasbordo ($)', fmt(l.trasbordo)],
                  ['Bins adicionales', l.bins_adicionales],
                  ['Stand by ($)', fmt(l.standby)],
                  ['Viático ($)', fmt(l.viatico)],
                  ['Bins no devueltos', l.bins_no_devueltos],
                  ['Desc. kavetas ($)', fmt(l.descuento_kavetas)],
                ].map(([label, value]) => `
                  <div>
                    <div style="font-size:9px;color:#c1c5cb;margin-bottom:2px">${label}</div>
                    <div style="font-size:12px;color:#111827">${value}</div>
                  </div>
                `).join('')}
              </div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;border-top:1px solid #e5e7eb;padding-top:10px">
                <div><div style="font-size:9px;color:#c1c5cb">Total bruto</div><div style="font-size:13px;font-weight:600;color:#111827">${fmt(bruto)}</div></div>
                <div><div style="font-size:9px;color:#c1c5cb">Descuentos</div><div style="font-size:13px;font-weight:600;color:#111827">${fmt(l.total_descuentos)}</div></div>
                <div><div style="font-size:9px;color:#c1c5cb">Total a pagar</div><div style="font-size:15px;font-weight:700;color:#0B1E33">${fmt(l.total_pagar)}</div></div>
              </div>
              ${l.trayecto_origen ? `<div style="margin-top:8px;font-size:11px;color:#6b7280">Trayecto: ${l.trayecto_origen} → ${l.trayecto_destino}</div>` : ''}
              ${l.observacion ? `<div style="margin-top:4px;font-size:11px;color:#b45309"><strong>Observación:</strong> ${escHtml(l.observacion)}</div>` : ''}
            </div>
          `
        }).join('')}
        <div style="background:#0B1E33;border-radius:8px;padding:14px 18px;display:flex;justify-content:space-between;align-items:center">
          <span style="color:rgba(255,255,255,0.6);font-size:12px">Total general a pagar</span>
          <span style="color:#fff;font-size:18px;font-weight:700">${fmt(liqAprobada.reduce((s, l) => s + (l.total_pagar || 0), 0))}</span>
        </div>
      </div>
    ` : ''

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Transporte Terrestre — ${d.clientes?.nombre} ${d.fecha}</title>
  <style>
    @page { margin: 22mm 18mm; }
    body { font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #111827; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
    * { box-sizing: border-box; }
  </style>
</head>
<body>
  <div style="background:#0B1E33;border-radius:8px;padding:16px 22px;margin-bottom:26px;display:flex;align-items:center;justify-content:space-between">
    <div style="display:flex;align-items:center;gap:14px">
      <img src="https://costalogistics.vercel.app/logo-costalogistics.png" style="height:32px;background:#fff;border-radius:5px;padding:3px 9px;object-fit:contain" />
      <div>
        <div style="color:#fff;font-size:17px;font-weight:700;letter-spacing:0.03em">TRANSPORTE TERRESTRE</div>
        <div style="color:rgba(255,255,255,0.55);font-size:11px;margin-top:2px">Aguaje #${aguaje?.numero || ''} / ${aguaje?.anio || new Date().getFullYear()}</div>
      </div>
    </div>
    <div style="text-align:right">
      <div style="color:#fff;font-size:13px;font-weight:600">${d.fecha}</div>
      ${hayLiqAprobada ? '<div style="margin-top:5px;font-size:9px;color:#0B1E33;background:#fff;padding:2px 9px;border-radius:3px;display:inline-block;letter-spacing:0.06em;font-weight:600">LIQUIDACIÓN APROBADA</div>' : '<div style="margin-top:5px;font-size:9px;color:#fff;border:1px solid rgba(255,255,255,0.4);padding:2px 9px;border-radius:3px;display:inline-block;letter-spacing:0.06em">LIQUIDACIÓN PENDIENTE</div>'}
    </div>
  </div>

  <div style="margin-bottom:22px">
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:18px">
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Cliente</div><div style="font-size:13px;font-weight:600;color:#111827;text-transform:uppercase">${d.clientes?.nombre || '—'}</div></div>
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Fecha</div><div style="font-size:13px;font-weight:600;color:#111827">${d.fecha}</div></div>
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Lbs programadas</div><div style="font-size:13px;font-weight:600;color:#111827">${(d.lbs_programadas || 0).toLocaleString()}</div></div>
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Lbs recibidas</div><div style="font-size:13px;font-weight:600;color:#15803d">${lbsRecibidasTotalGeneral.toLocaleString()}</div></div>
      <div><div style="font-size:9px;color:#c1c5cb;margin-bottom:3px">Transportistas</div><div style="font-size:13px;font-weight:600;color:#111827">${dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).length}</div></div>
    </div>
  </div>

  <div style="font-size:9px;font-weight:700;color:#9ca3af;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:12px">Guías de transporte</div>
  ${guiasHTML}
  ${liqHTML}

  <div style="margin-top:24px;font-size:9px;color:#c1c5cb;text-align:center">
    Generado el ${new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' })} — CostaLogistics
  </div>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`

    const ventana = window.open('', '_blank')
    ventana.document.write(html)
    ventana.document.close()
  }

  async function confirmarArrastre(numero) {
    await supabaseCL.from('guias_arrastre_ok').insert({ aguaje_id: aguajeId, numero_guia: numero, confirmado_por: perfil?.id || null })
    setGuiasDuplicadas(prev => prev.filter(g => !(g.tipo === 'revisar' && g.numero === numero)))
  }

  if (loading) return <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Cargando despachos...</div>
  if (despachos.length === 0) return <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>No hay despachos en este aguaje todavia.</div>

  return (
    <div>
      {[
        { tipo: 'error', bg: '#fef2f2', bd: '#fca5a5', tx: '#dc2626', chip: '#fee2e2', det: '#991b1b', titulo: 'Número de guía repetido el MISMO día — no debe repetirse' },
        { tipo: 'revisar', bg: '#fffbeb', bd: '#fcd34d', tx: '#b45309', chip: '#fef3c7', det: '#92400e', titulo: 'Mismo número de guía en otro día — revisar (¿arrastre del día anterior o error?)' },
      ].map(nivel => {
        const items = guiasDuplicadas.filter(g => g.tipo === nivel.tipo)
        if (!items.length) return null
        return (
          <div key={nivel.tipo} style={{ background: nivel.bg, border: `1px solid ${nivel.bd}`, borderRadius: '10px', padding: '12px 16px', marginBottom: '12px', display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
            <span style={{ fontSize: '18px' }}>⚠️</span>
            <div>
              <div style={{ fontSize: '13px', fontWeight: '700', color: nivel.tx }}>{nivel.titulo}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
                {items.map((g, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ background: nivel.chip, color: nivel.tx, fontSize: '11px', fontWeight: '600', padding: '2px 8px', borderRadius: '20px', whiteSpace: 'nowrap' }}>
                      Guía #{g.numero} · {g.veces} veces
                    </span>
                    {g.ubicaciones.map((u, j) => (
                      <span key={j} style={{ fontSize: '11px', color: nivel.det }}>{u.fecha} · {u.cliente}{j < g.ubicaciones.length - 1 ? '  |' : ''}</span>
                    ))}
                    {nivel.tipo === 'revisar' && (
                      <button onClick={() => confirmarArrastre(g.numero)}
                        style={{ marginLeft: '4px', background: '#fff', border: `1px solid ${nivel.bd}`, color: nivel.tx, fontSize: '10px', fontWeight: '600', padding: '2px 8px', borderRadius: '6px', cursor: 'pointer', whiteSpace: 'nowrap' }}>✓ es arrastre, ocultar</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )
      })}
      <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '12px 16px', marginBottom: '12px', display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ fontSize: '11px', fontWeight: '600', color: '#374151', alignSelf: 'center', marginRight: '4px' }}>Filtros:</div>
        <div style={{ minWidth: '120px' }}>
          <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '3px' }}>Fecha</div>
          <select style={{ ...inp, fontSize: '12px' }} value={filtroFecha} onChange={e => setFiltroFecha(e.target.value)}>
            <option value="">Todas</option>
            {fechasUnicas.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
        <div style={{ minWidth: '160px' }}>
          <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '3px' }}>Cliente</div>
          <select style={{ ...inp, fontSize: '12px' }} value={filtroCliente} onChange={e => setFiltroCliente(e.target.value)}>
            <option value="">Todos</option>
            {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </div>
        <div style={{ minWidth: '140px' }}>
          <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '3px' }}>Finca</div>
          <select style={{ ...inp, fontSize: '12px' }} value={filtroFinca} onChange={e => setFiltroFinca(e.target.value)}>
            <option value="">Todas</option>
            {fincas.map(f => <option key={f.id} value={f.id}>{f.nombre}</option>)}
          </select>
        </div>
        <div style={{ minWidth: '130px' }}>
          <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '3px' }}>Estado</div>
          <select style={{ ...inp, fontSize: '12px' }} value={filtroEstado} onChange={e => setFiltroEstado(e.target.value)}>
            <option value="">Todos</option>
            <option value="planificado">Planificado</option>
            <option value="despachado">Despachado</option>
            <option value="finalizado">Finalizado</option>
          </select>
        </div>
        {hayFiltros && (
          <button onClick={() => { setFiltroFecha(''); setFiltroCliente(''); setFiltroFinca(''); setFiltroEstado('') }}
            style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '6px 12px', borderRadius: '7px', fontSize: '11px', cursor: 'pointer', alignSelf: 'flex-end' }}>
            ✕ Limpiar
          </button>
        )}
        <div style={{ marginLeft: 'auto', alignSelf: 'center', fontSize: '11px', color: '#9ca3af' }}>
          {despachosFiltrados.length} de {despachos.length} despachos
        </div>
      </div>

      <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
          <thead>
            <tr style={{ background: '#f9fafb' }}>
              {['', 'Fecha', 'Cliente', 'Finca', 'Gabarra', 'Lbs prog.', 'Lbs recib.', 'Dif.', 'Transp.', 'Estado', ''].map((h, i) => (
                <th key={i} style={{ padding: '10px 10px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {despachosFiltrados.length === 0 ? (
              <tr><td colSpan={11} style={{ padding: '30px', textAlign: 'center', color: '#9ca3af', fontStyle: 'italic' }}>No hay despachos con los filtros aplicados</td></tr>
            ) : despachosFiltrados.map(d => {
              const { bg, color } = estadoColor(d.estado)
              const abierto = expandido === d.id
              const enEdicion = editandoDespacho === d.id
              const dts = transportistasPorDespacho[d.id] || []
              const liqs = liqPorDespacho[d.id] || []
              const maritimos = maritimoPorDespacho[d.id] || []
              const choferes = choferesMaritimosPorDespacho[d.id] || []
              const lbsRecibidas = dts.flatMap(dt => dt.guias).reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
              const dif = dts.length > 0 ? lbsRecibidas - (d.lbs_programadas || 0) : null
              const todasAprobadas = liqs.length > 0 && liqs.every(l => l.aprobada)
              const nombresGabarras = maritimos.map(m => m.gabarras?.nombre).filter(Boolean)
              const labelGabarra = nombresGabarras.length === 0 ? null : nombresGabarras.length === 1 ? nombresGabarras[0] : 'Varios'
              const esPacific = nombresGabarras.some(n => n?.includes('PACIFIC'))

              return (
                <>
                  <tr key={d.id} style={{ borderBottom: abierto ? 'none' : '0.5px solid #f3f4f6', background: abierto ? '#f0f9ff' : 'transparent', cursor: 'pointer' }} onClick={() => toggleExpandido(d.id)}>
                    <td style={{ padding: '8px 10px', color: '#9ca3af', fontSize: '11px' }}>{abierto ? '▼' : '▶'}</td>
                    <td style={{ padding: '8px 10px', color: '#6b7280', whiteSpace: 'nowrap' }}>{d.fecha}</td>
                    <td style={{ padding: '8px 10px', fontWeight: '500' }}>{d.clientes?.nombre || <span style={{ color: '#9ca3af' }}>—</span>}</td>
                    <td style={{ padding: '8px 10px', color: '#374151' }}>
                      {d.tipo_despacho === 'externo'
                        ? (d.destino_externo || '—')
                        : [d.fincas?.nombre ? `${d.fincas.nombre}${d.piscinas?.numero ? ` P.${d.piscinas.numero}` : ''}` : null,
                          ...((d.fincas_adicionales || []).map(f => `${f.finca_nombre}${formatPiscinas(f) ? ` ${formatPiscinas(f)}` : ''}`))
                        ].filter(Boolean).join(' / ') || '—'}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      {labelGabarra ? <span style={{ background: esPacific ? '#EAF3DE' : '#E6F1FB', color: esPacific ? '#27500A' : '#0C447C', fontSize: '11px', padding: '2px 7px', borderRadius: '20px' }}>{labelGabarra}</span> : <span style={{ color: '#9ca3af', fontSize: '11px' }}>—</span>}
                    </td>
                    <td style={{ padding: '8px 10px' }}>{d.lbs_programadas?.toLocaleString()}</td>
                    <td style={{ padding: '8px 10px', color: lbsRecibidas > 0 ? '#111827' : '#9ca3af', fontStyle: lbsRecibidas > 0 ? 'normal' : 'italic' }}>{lbsRecibidas > 0 ? lbsRecibidas.toLocaleString() : 'Pendiente'}</td>
                    <td style={{ padding: '8px 10px', fontWeight: '500', color: dif !== null ? difColor(d.lbs_programadas, lbsRecibidas) : '#9ca3af' }}>{dif !== null ? (dif >= 0 ? '+' : '') + dif.toLocaleString() : '—'}</td>
                    <td style={{ padding: '8px 10px' }}>
                      <span style={{ background: dts.length > 0 ? '#EAF3DE' : '#f3f4f6', color: dts.length > 0 ? '#27500A' : '#9ca3af', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', fontWeight: '500' }}>{dts.length} camion{dts.length !== 1 ? 'es' : ''}</span>
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <span style={{ background: bg, color, display: 'inline-block', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', fontWeight: '500' }}>{d.estado ? d.estado.charAt(0).toUpperCase() + d.estado.slice(1) : 'Planificado'}</span>
                        {d.tipo_despacho === 'externo' && <span style={{ background: '#FAEEDA', color: '#633806', display: 'inline-block', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', fontWeight: '500' }}>Externo</span>}
                      </div>
                    </td>
                    <td style={{ padding: '8px 10px' }} onClick={e => e.stopPropagation()}>
                      {!soloLectura && <button onClick={() => borrarDespacho(d)} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>✕</button>}
                    </td>
                  </tr>

                  {abierto && (
                    <tr key={d.id + '-det'}>
                      <td colSpan={11} style={{ padding: '0', background: '#f8faff', borderBottom: '0.5px solid #e5e7eb' }}>
                        <div style={{ padding: '16px 20px' }}>
                          {!enEdicion ? (
                            <>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px', marginBottom: '16px' }}>
                                <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '16px 18px' }}>
                                  <div style={{ fontSize: '11px', fontWeight: '600', color: '#0C447C', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '14px' }}>Planificacion</div>
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                                    {[
                                      { label: 'Cliente', value: d.clientes?.nombre || '—' },
                                      { label: 'Fecha', value: d.fecha || '—' },
                                      { label: 'Lbs programadas', value: d.lbs_programadas?.toLocaleString() || '—' },
                                      { label: 'Bins', value: d.bins_programados || '—' },
                                      ...(d.tipo_despacho === 'externo' ? [
                                        { label: 'Origen', value: d.destino_externo || '—' },
                                        { label: 'Piscinas', value: d.piscinas_externo || '—' },
                                        { label: 'Muelle', value: d.muelle || '—' },
                                      ] : []),
                                    ].map((item, i) => (
                                      <div key={i}>
                                        <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '3px' }}>{item.label}</div>
                                        <div style={{ fontSize: '13px', color: '#111827', fontWeight: '500', textTransform: item.label === 'Cliente' ? 'uppercase' : 'none' }}>{item.value}</div>
                                      </div>
                                    ))}
                                  </div>
                                  {d.tipo_despacho !== 'externo' && (
                                    <div style={{ borderTop: '0.5px solid #e5e7eb', paddingTop: '12px' }}>
                                      <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '8px' }}>Finca</div>
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        {[
                                          d.finca_id ? { nombre: d.fincas?.nombre || d.finca_id, piscinas: d.piscinas?.numero ? `P.${d.piscinas.numero}` : '', lbs: d.finca_principal_lbs || null } : null,
                                          ...((d.fincas_adicionales || []).map(f => ({ nombre: f.finca_nombre || f.finca_id, piscinas: formatPiscinas(f), lbs: f.lbs_programadas || null })))
                                        ].filter(Boolean).map((f, fi) => (
                                          <div key={fi} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'nowrap' }}>
                                            <span style={{ fontSize: '13px', fontWeight: '500', color: '#0C447C', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{f.nombre}</span>
                                            {f.piscinas && <span style={{ fontSize: '10px', color: '#9ca3af', whiteSpace: 'nowrap' }}>{f.piscinas}</span>}
                                            {f.lbs && <span style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '2px 9px', borderRadius: '20px', whiteSpace: 'nowrap' }}>{parseFloat(f.lbs).toLocaleString()} lbs</span>}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                                <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '14px' }}>
                                  <div style={{ fontSize: '10px', fontWeight: '600', color: '#022847', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <span>Maritimos</span>
                                    {!soloLectura && (
                                      <button onClick={e => { e.stopPropagation(); setAgregandoMaritimo(agregandoMaritimo === d.id ? null : d.id) }}
                                        style={{ background: '#022847', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: '6px', fontSize: '10px', cursor: 'pointer' }}>
                                        {agregandoMaritimo === d.id ? 'Cancelar' : '+ Gabarra'}
                                      </button>
                                    )}
                                  </div>
                                  {agregandoMaritimo === d.id && (
                                    <FormMaritimoInline
                                      despachoId={d.id}
                                      gabarras={gabarras}
                                      maritimosExistentes={maritimos}
                                      transportistas={transportistas}
                                      tipoDespacho={d.tipo_despacho}
                                      fincas={fincas}
                                      lbsProgramadasDespacho={d.lbs_programadas || 0}
                                      onGuardado={() => { setAgregandoMaritimo(null); cargarDespachos() }}
                                      onCancelar={() => setAgregandoMaritimo(null)} />
                                  )}
                                  {maritimos.length === 0 && agregandoMaritimo !== d.id && (
                                    <div style={{ fontSize: '12px', color: '#9ca3af', fontStyle: 'italic' }}>Sin datos maritimos</div>
                                  )}
                                  {maritimos.map((tm, i) => {
                                    const carros = (carrosMaritimosPorDespacho[d.id] || []).filter(c => c.gabarra_parent_id === tm.id)
                                    const totalLbs = carros.reduce((s, c) => s + (c.lbs_programadas || 0), 0)
                                    const totalBins = carros.reduce((s, c) => s + (c.bins_total || 0), 0)
                                    const totalMat = {
                                      sacos_hielo: carros.reduce((s, c) => s + (c.sacos_hielo || 0), 0),
                                      sellos_cable: carros.reduce((s, c) => s + (c.sellos_cable || 0), 0),
                                      sellos_plastico: carros.reduce((s, c) => s + (c.sellos_plastico || 0), 0),
                                      sello_botella: carros.reduce((s, c) => s + (c.sello_botella || 0), 0),
                                      fajas: carros.reduce((s, c) => s + (c.fajas || 0), 0),
                                      kavetas_caladas: carros.reduce((s, c) => s + (c.kavetas_caladas || 0), 0),
                                      kavetas_conicas: carros.reduce((s, c) => s + (c.kavetas_conicas || 0), 0),
                                      meta_entregado: carros.reduce((s, c) => s + (c.meta_entregado || 0), 0),
                                      sal_entregada: carros.reduce((s, c) => s + (c.sal_entregada || 0), 0),
                                    }
                                    const matTexto = (obj) => {
                                      const items = [
                                        { l: 'Sacos hielo', v: obj.sacos_hielo },
                                        { l: 'Sellos cable', v: obj.sellos_cable },
                                        { l: 'Sellos plástico', v: obj.sellos_plastico },
                                        { l: 'Sellos botella', v: obj.sello_botella },
                                        { l: 'Fajas', v: obj.fajas },
                                        { l: 'Kavetas cal.', v: obj.kavetas_caladas },
                                        { l: 'Kavetas cón.', v: obj.kavetas_conicas },
                                        { l: 'Metabisulfito', v: obj.meta_entregado },
                                        { l: 'Sal (kg)', v: obj.sal_entregada },
                                      ].filter(x => x.v > 0)
                                      return items.length ? items.map(x => `${x.l} ${x.v}`).join(' · ') : 'Sin materiales'
                                    }
                                    return (
                                      <div key={i} style={{ border: '0.5px solid #e5e7eb', borderRadius: '10px', overflow: 'hidden', marginBottom: '10px' }}>
                                        <div onClick={() => setGabarrasColapsadas(prev => ({ ...prev, [tm.id]: !prev[tm.id] }))}
                                          style={{ background: '#022847', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)' }}>{gabarrasColapsadas[tm.id] ? '▶' : '▼'}</span>
                                            <span style={{ fontSize: '13px', fontWeight: '600', color: '#fff', textTransform: 'uppercase', letterSpacing: '0.03em' }}>{tm.gabarras?.nombre}</span>
                                            <span style={{ background: 'rgba(255,255,255,0.15)', color: '#fff', fontSize: '11px', padding: '2px 10px', borderRadius: '20px' }}>
                                              {carros.length} carro{carros.length !== 1 ? 's' : ''} · {totalLbs.toLocaleString()} lbs · {totalBins} bins
                                            </span>
                                          </div>
                                          {!soloLectura && (
                                            <div style={{ display: 'flex', gap: '4px' }} onClick={e => e.stopPropagation()}>
                                              <button onClick={() => setEditandoGabarra(editandoGabarra === tm.id ? null : tm.id)}
                                                style={{ background: 'none', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', padding: '3px 9px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>
                                                {editandoGabarra === tm.id ? 'Cancelar' : 'Editar'}
                                              </button>
                                              <button onClick={async () => {
                                                if (!window.confirm('¿Seguro que quieres eliminar esta gabarra? Esta acción no se puede deshacer.')) return
                                                const motivo = window.prompt('Motivo de la eliminación (opcional):') || null
                                                await supabaseCL.from('despacho_transportistas').delete().eq('gabarra_parent_id', tm.id)
                                                await supabaseCL.from('despacho_transportistas').delete().eq('id', tm.id)
                                                if (motivo) {
                                                  await supabaseCL.from('historial_cambios').insert({ tabla: 'despacho_transportistas', registro_id: tm.id, campo: '(motivo eliminación gabarra)', valor_anterior: motivo, modificado_por: perfil?.id || null, modificado_at: new Date().toISOString(), aguaje_id: aguajeId })
                                                }
                                                cargarDespachos()
                                              }} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.3)', color: '#fca5a5', padding: '3px 9px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                                            </div>
                                          )}
                                        </div>
                                        {!gabarrasColapsadas[tm.id] && tm.observacion && <div style={{ padding: '8px 14px 0 14px', fontSize: '11px', color: '#d97706', fontStyle: 'italic' }}>⚠ {tm.observacion}</div>}
                                        {!gabarrasColapsadas[tm.id] && editandoGabarra === tm.id && (
                                          <div style={{ padding: '10px 14px 0 14px' }}>
                                            <FormMaritimoInline
                                              despachoId={d.id}
                                              gabarras={gabarras}
                                              maritimosExistentes={maritimos}
                                              transportistas={transportistas}
                                              tipoDespacho={d.tipo_despacho}
                                              fincas={fincas}
                                              lbsProgramadasDespacho={d.lbs_programadas || 0}
                                              gabarraExistente={tm}
                                              carrosExistentes={(carrosMaritimosPorDespacho[d.id] || []).filter(c => c.gabarra_parent_id === tm.id)}
                                              onGuardado={() => { setEditandoGabarra(null); cargarDespachos() }}
                                              onCancelar={() => setEditandoGabarra(null)} />
                                          </div>
                                        )}
                                        {!gabarrasColapsadas[tm.id] && (() => {
                                          const gruposPorFinca = []
                                          carros.forEach(c => {
                                            const key = c.finca_id || c.origen_externo || '__sin_finca__'
                                            let grupo = gruposPorFinca.find(g => g.key === key)
                                            if (!grupo) {
                                              grupo = { key, nombre: c.fincas?.nombre || c.origen_externo || 'Sin finca', piscina: c.piscinas?.numero || c.piscinas_externo, carros: [] }
                                              gruposPorFinca.push(grupo)
                                            }
                                            grupo.carros.push(c)
                                          })
                                          return gruposPorFinca.map((grupo, gi) => {
                                            const lbsFinca = grupo.carros.reduce((s, c) => s + (c.lbs_programadas || 0), 0)
                                            const binsFinca = grupo.carros.reduce((s, c) => s + (c.bins_total || 0), 0)
                                            return (
                                              <div key={gi}>
                                                <div style={{ background: '#f8faff', padding: '8px 14px', display: 'flex', alignItems: 'center', gap: '8px', borderTop: '0.5px solid #e5e7eb' }}>
                                                  <span style={{ fontSize: '11px', fontWeight: '700', color: '#0C447C', textTransform: 'uppercase', letterSpacing: '0.03em' }}>{grupo.nombre}</span>
                                                  {grupo.piscina && <span style={{ fontSize: '10px', color: '#9ca3af' }}>P.{grupo.piscina}</span>}
                                                  <span style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '10px', padding: '2px 9px', borderRadius: '20px' }}>{grupo.carros.length} carro{grupo.carros.length !== 1 ? 's' : ''} · {lbsFinca.toLocaleString()} lbs · {binsFinca} bins</span>
                                                </div>
                                                {grupo.carros.map((c, ci) => (
                                                  <div key={ci} style={{ padding: '10px 14px', borderTop: '0.5px solid #f1f1f1' }}>
                                                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                                                      <div>
                                                        <span style={{ fontSize: '13px', fontWeight: '600', color: '#022847', textTransform: 'uppercase' }}>{placaDe(c)}</span>
                                                        <span style={{ marginLeft: '8px', fontSize: '13px', color: '#374151', textTransform: 'uppercase' }}>{c.chofer_nombre_despacho || c.transportistas?.chofer_nombre}</span>
                                                      </div>
                                                      <span style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '3px 10px', borderRadius: '20px', whiteSpace: 'nowrap' }}>{c.bins_total || 0} bins · {(c.lbs_programadas || 0).toLocaleString()} lbs</span>
                                                    </div>
                                                    <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '4px' }}>{matTexto(c)}</div>
                                                    {c.observacion && <div style={{ marginTop: '4px', fontSize: '11px', color: '#d97706', fontStyle: 'italic' }}>⚠ {c.observacion}</div>}
                                                  </div>
                                                ))}
                                              </div>
                                            )
                                          })
                                        })()}
                                        {!gabarrasColapsadas[tm.id] && carros.length > 0 && (
                                          <div style={{ padding: '10px 14px', background: '#f9fafb', borderTop: '0.5px solid #e5e7eb' }}>
                                            <div style={{ fontSize: '10px', fontWeight: '600', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: '3px' }}>Total gabarra</div>
                                            <div style={{ fontSize: '11px', color: '#6b7280' }}>{matTexto(totalMat)}</div>
                                          </div>
                                        )}
                                      </div>
                                    )
                                  })}
                                  {(() => {
                                    const todosCarros = maritimos.flatMap(tm => (carrosMaritimosPorDespacho[d.id] || []).filter(c => c.gabarra_parent_id === tm.id))
                                    if (todosCarros.length === 0) return null
                                    const total = {
                                      bins: todosCarros.reduce((s, c) => s + (c.bins_total || 0), 0),
                                      lbs: todosCarros.reduce((s, c) => s + (c.lbs_programadas || 0), 0),
                                      sacos_hielo: todosCarros.reduce((s, c) => s + (c.sacos_hielo || 0), 0),
                                      sellos_cable: todosCarros.reduce((s, c) => s + (c.sellos_cable || 0), 0),
                                      sellos_plastico: todosCarros.reduce((s, c) => s + (c.sellos_plastico || 0), 0),
                                      sello_botella: todosCarros.reduce((s, c) => s + (c.sello_botella || 0), 0),
                                      fajas: todosCarros.reduce((s, c) => s + (c.fajas || 0), 0),
                                      kavetas_caladas: todosCarros.reduce((s, c) => s + (c.kavetas_caladas || 0), 0),
                                      kavetas_conicas: todosCarros.reduce((s, c) => s + (c.kavetas_conicas || 0), 0),
                                      meta_entregado: todosCarros.reduce((s, c) => s + (c.meta_entregado || 0), 0),
                                      sal_entregada: todosCarros.reduce((s, c) => s + (c.sal_entregada || 0), 0),
                                    }
                                    const items = [
                                      { l: 'Sacos hielo', v: total.sacos_hielo },
                                      { l: 'Sellos cable', v: total.sellos_cable },
                                      { l: 'Sellos plástico', v: total.sellos_plastico },
                                      { l: 'Sellos botella', v: total.sello_botella },
                                      { l: 'Fajas', v: total.fajas },
                                      { l: 'Kavetas cal.', v: total.kavetas_caladas },
                                      { l: 'Kavetas cón.', v: total.kavetas_conicas },
                                      { l: 'Metabisulfito', v: total.meta_entregado },
                                      { l: 'Sal (kg)', v: total.sal_entregada },
                                    ].filter(x => x.v > 0)
                                    return (
                                      <div style={{ background: '#022847', borderRadius: '10px', padding: '12px 14px', marginTop: '10px' }}>
                                        <div style={{ fontSize: '10px', fontWeight: '600', color: 'rgba(255,255,255,0.55)', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: '6px' }}>
                                          Total despacho — {todosCarros.length} carros · {total.lbs.toLocaleString()} lbs · {total.bins} bins
                                        </div>
                                        <div style={{ fontSize: '12px', color: '#fff' }}>{items.length ? items.map(x => `${x.l} ${x.v}`).join(' · ') : 'Sin materiales'}</div>
                                      </div>
                                    )
                                  })()}
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                                {!soloLectura && (<button onClick={() => abrirEdicionDespacho(d)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#374151', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Editar planificacion</button>)}
                                {maritimos.length > 0 && (
                                  <button onClick={() => generarPDFDespacho(d, maritimos, carrosMaritimosPorDespacho, aguaje)}
                                    style={{ background: '#022847', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>
                                    🖨 Imprimir planificación
                                  </button>
                                )}
                              </div>
                            </>
                          ) : (
                            <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '16px', marginBottom: '16px' }}>
                              <div style={{ fontSize: '10px', fontWeight: '600', color: '#0D6CB0', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '14px' }}>Editar planificacion</div>
                              {/* Cliente, Fecha, Aguaje */}
                              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                                <div><label style={lbl}>Cliente</label>
                                  <select style={inp} value={editValues.cliente_id} onChange={e => setEditValues(v => ({ ...v, cliente_id: e.target.value }))}>
                                    <option value="">Sin cliente</option>
                                    {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                                  </select>
                                </div>
                                <div><label style={lbl}>Fecha</label><input type="date" style={inp} value={editValues.fecha} onChange={e => setEditValues(v => ({ ...v, fecha: e.target.value }))} /></div>
                                <div><label style={lbl}>Aguaje</label>
                                  <select style={inp} value={editValues.aguaje_id} onChange={e => setEditValues(v => ({ ...v, aguaje_id: e.target.value }))}>
                                    {aguajesDisponibles.map(ag => (
                                      <option key={ag.id} value={ag.id}>Aguaje #{ag.numero} / {ag.anio} {ag.estado === 'cerrado' ? '🔒' : '●'}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                              {/* Fincas unificadas */}
                              <div style={{ background: '#f0f4f8', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px' }}>
                                <div style={{ fontSize: '11px', fontWeight: '600', color: '#022847', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Fincas y piscinas</div>
                                {editFincasList.length > 0 && (
                                  <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '8px', fontSize: '12px' }}>
                                    <thead>
                                      <tr style={{ background: '#022847' }}>
                                        {['Finca', 'Piscinas', 'Lbs', ''].map((h, i) => (
                                          <th key={i} style={{ padding: '7px 10px', color: '#B5D4F4', fontWeight: '600', fontSize: '10px', textAlign: i === 2 ? 'right' : 'left' }}>{h}</th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {editFincasList.map((f, i) => (
                                        <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#f8faff', borderBottom: '0.5px solid #e5e7eb' }}>
                                          <td style={{ padding: '8px 10px', fontWeight: '600', color: '#022847' }}>{f.finca_nombre}</td>
                                          <td style={{ padding: '8px 10px' }}>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                                              {f.piscinas.map(p => (
                                                <div key={p.id} style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                  P.{p.numero}
                                                  <button onClick={() => setEditFincasList(prev => prev.map((x, xi) => xi !== i ? x : { ...x, piscinas: x.piscinas.filter(pp => pp.id !== p.id) }))} style={{ background: 'none', border: 'none', color: '#0C447C', cursor: 'pointer', fontSize: '11px', padding: '0' }}>✕</button>
                                                </div>
                                              ))}
                                              {(piscinasPorFincaEdit[f.finca_id] || []).filter(p => !f.piscinas.find(fp => fp.id === p.id)).length > 0 && (
                                                <select style={{ fontSize: '11px', padding: '2px 6px', borderRadius: '6px', border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }} value=""
                                                  onChange={e => {
                                                    const p = piscinasPorFincaEdit[f.finca_id]?.find(x => x.id === e.target.value)
                                                    if (!p) return
                                                    setEditFincasList(prev => prev.map((x, xi) => xi !== i ? x : { ...x, piscinas: [...x.piscinas, { id: p.id, numero: parseInt(p.numero) }].sort((a, b) => a.numero - b.numero) }))
                                                  }}>
                                                  <option value="">+ Piscina</option>
                                                  {(piscinasPorFincaEdit[f.finca_id] || []).filter(p => !f.piscinas.find(fp => fp.id === p.id)).map(p => (
                                                    <option key={p.id} value={p.id}>P.{p.numero}</option>
                                                  ))}
                                                </select>
                                              )}
                                            </div>
                                          </td>
                                          <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                                            <input type="number" style={{ ...inp, width: '100px', textAlign: 'right' }} value={f.lbs_programadas} onChange={e => setEditFincasList(prev => prev.map((x, xi) => xi !== i ? x : { ...x, lbs_programadas: e.target.value }))} placeholder="—" />
                                          </td>
                                          <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                                            <button onClick={() => { const next = editFincasList.filter((_, xi) => xi !== i); setEditFincasList(next); editFincasListRef.current = next }} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '2px 8px', borderRadius: '5px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                                          </td>
                                        </tr>
                                      ))}
                                      <tr style={{ background: '#f0f4f8', borderTop: '1px solid #e5e7eb' }}>
                                        <td colSpan={2} style={{ padding: '8px 10px', fontSize: '11px', color: '#6b7280' }}>Total calculado</td>
                                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: '700', color: '#022847' }}>
                                          {editFincasList.reduce((s, f) => s + (parseFloat(f.lbs_programadas) || 0), 0).toLocaleString()}
                                        </td>
                                        <td />
                                      </tr>
                                    </tbody>
                                  </table>
                                )}
                                {editAgregandoFinca ? (
                                  <div style={{ background: '#fff', borderRadius: '8px', padding: '12px', border: '0.5px solid #B5D4F4', marginBottom: '8px' }}>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                                      <div>
                                        <label style={lbl}>Finca *</label>
                                        <SearchSelect
                                          options={fincas.filter(f => !editFincasList.find(fl => fl.finca_id === f.id))}
                                          value={editFincaForm.finca_id}
                                          onChange={v => { setEditFincaForm(f => ({ ...f, finca_id: v, piscinas: [] })); cargarPiscinasFincaEdit(v) }}
                                          placeholder="Buscar finca..."
                                          renderOption={f => f.nombre}
                                          renderValue={f => f.nombre} />
                                      </div>
                                      <div>
                                        <label style={lbl}>Piscinas</label>
                                        <SearchSelect
                                          options={(piscinasPorFincaEdit[editFincaForm.finca_id] || []).filter(p => !editFincaForm.piscinas.find(s => s.id === p.id))}
                                          value=""
                                          onChange={v => {
                                            const p = (piscinasPorFincaEdit[editFincaForm.finca_id] || []).find(x => x.id === v)
                                            if (p) setEditFincaForm(f => ({ ...f, piscinas: [...f.piscinas, { id: p.id, numero: parseInt(p.numero) }].sort((a, b) => a.numero - b.numero) }))
                                          }}
                                          placeholder="Agregar piscina..."
                                          renderOption={p => `P.${p.numero}`}
                                          renderValue={p => `P.${p.numero}`}
                                          disabled={!editFincaForm.finca_id} />
                                        {editFincaForm.piscinas.length > 0 && (
                                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                                            {editFincaForm.piscinas.map(p => (
                                              <div key={p.id} style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '2px 8px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                P.{p.numero}
                                                <button onClick={() => setEditFincaForm(f => ({ ...f, piscinas: f.piscinas.filter(x => x.id !== p.id) }))} style={{ background: 'none', border: 'none', color: '#0C447C', cursor: 'pointer', fontSize: '11px', padding: '0' }}>✕</button>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                      <div>
                                        <label style={lbl}>Lbs programadas</label>
                                        <input type="number" style={inp} value={editFincaForm.lbs_programadas} onChange={e => setEditFincaForm(f => ({ ...f, lbs_programadas: e.target.value }))} placeholder="ej. 22000" />
                                      </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: '6px' }}>
                                      <button onClick={() => {
                                        if (!editFincaForm.finca_id) { alert('Selecciona una finca'); return }
                                        const f = fincas.find(x => x.id === editFincaForm.finca_id)
                                        const next = [...editFincasList, { finca_id: editFincaForm.finca_id, finca_nombre: f?.nombre || '', piscinas: editFincaForm.piscinas, lbs_programadas: editFincaForm.lbs_programadas }]; setEditFincasList(next); editFincasListRef.current = next
                                        setEditFincaForm({ finca_id: '', piscinas: [], lbs_programadas: '' })
                                        setEditAgregandoFinca(false)
                                      }} style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Agregar finca</button>
                                      <button onClick={() => { setEditAgregandoFinca(false); setEditFincaForm({ finca_id: '', piscinas: [], lbs_programadas: '' }) }} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '7px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
                                    </div>
                                  </div>
                                ) : (
                                  <button onClick={() => setEditAgregandoFinca(true)} style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>+ Agregar finca</button>
                                )}
                                {editFincasList.length > 0 && (
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '12px', paddingTop: '12px', borderTop: '0.5px solid #e5e7eb' }}>
                                    <div>
                                      <label style={lbl}>Lbs totales (editable)</label>
                                      <input type="number" style={inp} value={editValues.lbs_programadas} onChange={e => { setEditValues(v => ({ ...v, lbs_programadas: e.target.value })); setLbsEditadoManualmente(true) }} placeholder={editFincasList.reduce((s, f) => s + (parseFloat(f.lbs_programadas) || 0), 0) || ''} />
                                    </div>
                                    <div>
                                      <label style={lbl}>Bins (auto, corregible)</label>
                                      <input type="number" style={inp} value={editValues.bins_programados} onChange={e => { setEditValues(v => ({ ...v, bins_programados: e.target.value })); setBinsEditadoManualmente(true) }} placeholder="calculado" />
                                    </div>
                                  </div>
                                )}
                                {editFincasList.length === 0 && (
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '12px' }}>
                                    <div>
                                      <label style={lbl}>Lbs programadas</label>
                                      <input type="number" style={inp} value={editValues.lbs_programadas} onChange={e => setEditValues(v => ({ ...v, lbs_programadas: e.target.value }))} />
                                    </div>
                                    <div>
                                      <label style={lbl}>Bins</label>
                                      <input type="number" style={inp} value={editValues.bins_programados} onChange={e => setEditValues(v => ({ ...v, bins_programados: e.target.value }))} />
                                    </div>
                                  </div>
                                )}
                              </div>
                              <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                                <button onClick={() => guardarEdicionDespacho(d)} style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '9px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>Guardar cambios</button>
                                <button onClick={() => setEditandoDespacho(null)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '9px 14px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>Cancelar</button>
                              </div>
                            </div>
                          )}

                          <div style={{ borderTop: '0.5px solid #e5e7eb', paddingTop: '16px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                              <div style={{ fontSize: '12px', fontWeight: '600', color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Transportistas terrestres ({dts.length})</div>
                              {!soloLectura && mostrandoFormTransp !== d.id && (
                                <div style={{ display: 'flex', gap: '8px' }}>
                                  <button onClick={() => { setMostrandoFormTransp(d.id); setEditandoTransp(null) }} style={{ background: '#0369a1', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>+ Agregar transportista</button>
                                  <button onClick={() => setMostrandoLogisticaPropia(d.id)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>{logisticaPropiaData[d.id] ? 'Editar logística cliente' : '🚚 Logística cliente'}</button>
                                </div>
                              )}
                            </div>
                            {mostrandoFormTransp === d.id && !editandoTransp && (<FormTransportista despacho={d} transportistas={transportistas} fincas={fincas} aguajeNuevo={aguajeNuevo} onGuardado={() => { setMostrandoFormTransp(null); cargarDespachos() }} onCancelar={() => setMostrandoFormTransp(null)} />)}
                            {dts.length === 0 && mostrandoFormTransp !== d.id && (<div style={{ fontSize: '12px', color: '#9ca3af', fontStyle: 'italic', marginBottom: '12px' }}>Sin transportistas terrestres registrados</div>)}
                            {dts.map(dt => {
                              const colapsado = transportistasColapsados[dt.id]
                              return (
                              <div key={dt.id} style={{ border: '0.5px solid #e5e7eb', borderRadius: '10px', overflow: 'hidden', marginBottom: '10px', background: '#fff' }}>
                                {editandoTransp === dt.id ? (
                                  <div style={{ padding: '14px' }}>
                                    {dt.tipo === 'logistica_propia_chofer' ? (
                                      <FormLogisticaPropia despacho={d} transportistas={transportistas} fincas={fincas} datosExistentes={logisticaPropiaData[d.id] || null} choferesExistentes={dts.filter(x => x.tipo === 'logistica_propia_chofer')} onGuardado={() => { setEditandoTransp(null); cargarDespachos() }} onCancelar={() => setEditandoTransp(null)} />
                                    ) : (
                                      <FormTransportista despacho={d} transportistaExistente={dt} transportistas={transportistas} fincas={fincas} modoMateriales={modoMateriales} aguajeNuevo={aguajeNuevo} onGuardado={() => { setEditandoTransp(null); cargarDespachos() }} onCancelar={() => setEditandoTransp(null)} />
                                    )}
                                  </div>
                                ) : (
                                  <>
                                    <div onClick={() => setTransportistasColapsados(prev => ({ ...prev, [dt.id]: !prev[dt.id] }))}
                                      style={{ background: '#fff', padding: '12px 16px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', cursor: 'pointer' }}>
                                      <div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                          <span style={{ fontSize: '10px', color: '#9ca3af' }}>{colapsado ? '▶' : '▼'}</span>
                                          <span style={{ fontWeight: '600', fontSize: '14px', color: '#0B1E33', textTransform: 'uppercase' }}>{dt.transportistas?.chofer_nombre}</span>
                                          <span style={{ fontSize: '12px', color: '#9ca3af', fontFamily: 'monospace', textTransform: 'uppercase' }}>{placaDe(dt)}</span>
                                          <span style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '3px 10px', borderRadius: '20px' }}>{dt.bins_total || 0} bins</span>
                                          {(() => {
                                            const lbsRecibidasDt = (dt.guias || []).reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
                                            return lbsRecibidasDt > 0 && <span style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '3px 10px', borderRadius: '20px' }}>{lbsRecibidasDt.toLocaleString()} lbs</span>
                                          })()}
                                          {dt.tipo === 'logistica_propia_chofer' && <span style={{ background: '#EAF3DE', color: '#27500A', fontSize: '10px', padding: '2px 8px', borderRadius: '20px' }}>Externo</span>}
                                          {dt.es_logistica_cliente && <span style={{ background: '#ecfeff', color: '#0e5566', fontSize: '10px', padding: '2px 8px', borderRadius: '20px', fontWeight: '600' }}>Logística cliente</span>}
                                        </div>
                                        <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '4px', marginLeft: '18px' }}>
                                          {[dt.transportistas?.chofer_cedula ? `CI ${dt.transportistas.chofer_cedula}` : null, dt.transportistas?.chofer_celular || null].filter(Boolean).join(' · ')}
                                        </div>
                                      </div>
                                      {(!soloLectura || (modoMateriales && dt.tipo !== 'logistica_propia_chofer')) && (
                                        <div style={{ display: 'flex', gap: '6px' }} onClick={e => e.stopPropagation()}>
                                          <button onClick={() => setEditandoTransp(dt.id)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>{modoMateriales ? 'Editar materiales' : 'Editar'}</button>
                                          {!soloLectura && (
                                          <button onClick={async () => { if (!window.confirm(`Eliminar a ${dt.transportistas?.chofer_nombre}? Se borrarán sus guias.`)) return; await supabaseCL.from('guias').delete().eq('despacho_transportista_id', dt.id); await supabaseCL.from('liquidacion_despacho').delete().eq('despacho_id', d.id).eq('transportista_id', dt.transportista_id); await supabaseCL.from('despacho_transportistas').delete().eq('id', dt.id); cargarDespachos() }} style={{ background: 'none', border: '1px solid #fca5a5', color: '#dc2626', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                    {!colapsado && (
                                      <>
                                        {dt.guias?.length > 0 && (
                                          <>
                                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                              <thead>
                                                <tr>
                                                  <th style={{ textAlign: 'left', padding: '4px 16px', fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '500' }}>Guia</th>
                                                  <th style={{ textAlign: 'left', padding: '4px 16px', fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '500' }}>Finca</th>
                                                  <th style={{ textAlign: 'right', padding: '4px 16px', fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '500' }}>Bins</th>
                                                  <th style={{ textAlign: 'right', padding: '4px 16px', fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '500' }}>Lbs prog.</th>
                                                  <th style={{ textAlign: 'right', padding: '4px 16px', fontSize: '9px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '500' }}>Lbs recibidas</th>
                                                </tr>
                                              </thead>
                                              <tbody>
                                                {dt.guias.map((g, gi) => {
                                                  const progNum = parseFloat(g.lbs_programadas) || 0
                                                  const recNum = g.lbs_recibidas
                                                  const difiere = recNum !== null && progNum > 0 && recNum !== progNum
                                                  return (
                                                    <tr key={gi} style={{ borderTop: gi > 0 ? '0.5px solid #e5e7eb' : 'none' }}>
                                                      <td style={{ padding: '8px 16px', fontSize: '13px', fontWeight: '600', color: '#0C447C' }}>#{g.numero_guia}</td>
                                                      <td style={{ padding: '8px 16px', fontSize: '13px', color: '#374151', textTransform: 'uppercase' }}>{g.fincas?.nombre || g.origen_externo || '—'}{g.piscinas?.numero ? ` P.${g.piscinas.numero}` : (g.piscinas_externo ? ` ${g.piscinas_externo}` : '')}</td>
                                                      <td style={{ padding: '8px 16px', fontSize: '13px', textAlign: 'right', color: '#9ca3af' }}>{g.bins}</td>
                                                      <td style={{ padding: '8px 16px', fontSize: '13px', textAlign: 'right', color: difiere ? '#dc2626' : '#9ca3af' }}>{progNum > 0 ? progNum.toLocaleString() : '—'}</td>
                                                      <td style={{ padding: '8px 16px', fontSize: '13px', textAlign: 'right', fontWeight: '600', color: recNum !== null ? '#15803d' : '#dc2626' }}>{recNum !== null ? recNum.toLocaleString() : 'Sin lbs'}</td>
                                                    </tr>
                                                  )
                                                })}
                                              </tbody>
                                            </table>
                                            {dt.guias.filter(g => g.observacion).map((g, gi) => (
                                              <div key={gi} style={{ padding: '8px 16px', borderTop: '0.5px solid #e5e7eb', fontSize: '11px', color: '#b45309' }}>⚠ Guia #{g.numero_guia}: {g.observacion}</div>
                                            ))}
                                          </>
                                        )}
                                        {(() => {
                                          const items = [
                                            { l: 'Sacos hielo', v: dt.sacos_hielo }, { l: 'Sellos cable', v: dt.sellos_cable },
                                            { l: 'Sellos plastico', v: dt.sellos_plastico }, { l: 'Sellos botella', v: dt.sello_botella },
                                            { l: 'Fajas', v: dt.fajas }, { l: 'Kavetas cal.', v: dt.kavetas_caladas },
                                            { l: 'Kavetas con.', v: dt.kavetas_conicas }, { l: 'Metabisulfito', v: dt.meta_entregado },
                                            { l: 'Sal (kg)', v: dt.sal_entregada },
                                          ].filter(x => x.v > 0)
                                          return items.length > 0 && (
                                            <div style={{ padding: '10px 16px', borderTop: '0.5px solid #e5e7eb', fontSize: '11px', color: '#6b7280', background: '#fff' }}>
                                              {items.map(x => `${x.l} ${x.v}`).join(' · ')}
                                            </div>
                                          )
                                        })()}
                                        {dt.tipo === 'logistica_propia_chofer' && logisticaPropiaData[d.id] && (() => {
                                          const lp = logisticaPropiaData[d.id]
                                          const items = [
                                            { l: 'Sacos hielo', v: lp?.sacos_hielo }, { l: 'Sellos cable', v: lp?.sellos_cable },
                                            { l: 'Sellos plastico', v: lp?.sellos_plastico }, { l: 'Sellos botella', v: lp?.sello_botella },
                                            { l: 'Fajas', v: lp?.fajas }, { l: 'Kavetas cal.', v: lp?.kavetas_caladas },
                                            { l: 'Kavetas con.', v: lp?.kavetas_conicas }, { l: 'Metabisulfito', v: lp?.meta_entregado },
                                            { l: 'Sal (kg)', v: lp?.sal_entregada },
                                          ].filter(x => x.v > 0)
                                          return (
                                            <div style={{ padding: '10px 16px', borderTop: '0.5px solid #e5e7eb' }}>
                                              {items.length > 0 && <div style={{ fontSize: '11px', color: '#27500A' }}>{items.map(x => `${x.l} ${x.v}`).join(' · ')}</div>}
                                              {lp?.observacion && (<div style={{ marginTop: '4px', fontSize: '12px', color: '#d97706', fontStyle: 'italic' }}>⚠ {lp.observacion}</div>)}
                                            </div>
                                          )
                                        })()}
                                        {dt.observacion && <div style={{ padding: '10px 16px', borderTop: '0.5px solid #e5e7eb', fontSize: '12px', color: '#d97706', fontStyle: 'italic' }}>⚠ {dt.observacion}</div>}
                                      </>
                                    )}
                                  </>
                                )}
                              </div>
                              )
                            })}
                          </div>

                          {/* Conciliación de MATERIALES EXTERNOS (solo material de CostaMarket) */}
                          {d.tipo_despacho === 'externo' && matExtPorDespacho[d.id] && (() => {
                            const me = matExtPorDespacho[d.id]
                            const carros = (carrosMaritimosPorDespacho[d.id] || [])
                            const camposE = [
                              { label: 'Sacos hielo', plan: 'sacos_hielo', ent: 'sacos_hielo_entregado', dev: 'sacos_hielo_devuelto', dan: 'sacos_hielo_danado' },
                              { label: 'Sellos cable', plan: 'sellos_cable', ent: 'sellos_cable_entregado', dev: 'sellos_cable_devuelto', dan: 'sellos_cable_danado' },
                              { label: 'Sellos plástico', plan: 'sellos_plastico', ent: 'sellos_plastico_entregado', dev: 'sellos_plastico_devuelto', dan: 'sellos_plastico_danado' },
                              { label: 'Sellos botella', plan: 'sello_botella', ent: 'sellos_botella_entregado', dev: 'sellos_botella_devuelto', dan: 'sellos_botella_danado' },
                              { label: 'Metabisulfito', plan: 'meta_entregado', ent: 'meta_entregado', dev: 'meta_devuelto', dan: 'meta_danado' },
                              { label: 'Sal', plan: 'sal_entregada', ent: 'sal_entregada', dev: 'sal_devuelta', dan: 'sal_danado' },
                            ]
                            const filasE = camposE.map(c => {
                              const plan = carros.reduce((s, x) => s + (parseInt(x[c.plan]) || 0), 0)
                              const ent = parseInt(me[c.ent]) || 0
                              const dev = parseInt(me[c.dev]) || 0
                              const dan = parseInt(me[c.dan]) || 0
                              return { label: c.label, plan, ent, dev, dan, dif: plan - ent - dev - dan }
                            }).filter(f => f.plan || f.ent || f.dev || f.dan)
                            if (!filasE.length) return null
                            const hayDif = filasE.some(f => f.dif !== 0)
                            return (
                              <div style={{ marginTop: '16px', marginBottom: '16px', background: '#fff', border: `0.5px solid ${hayDif ? '#fca5a5' : '#86efac'}`, borderRadius: '10px', overflow: 'hidden' }}>
                                <div style={{ padding: '10px 14px', background: hayDif ? '#fef2f2' : '#f0fdf4' }}>
                                  <div style={{ fontSize: '12px', fontWeight: '600', color: hayDif ? '#dc2626' : '#15803d', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                    {hayDif ? '⚠ Conciliación materiales externos (CostaMarket) — hay diferencias' : '✓ Conciliación materiales externos (CostaMarket) — cuadra'}
                                  </div>
                                </div>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                                  <thead><tr style={{ background: '#f9fafb' }}>
                                    {['Material', 'Planificado', 'Entregado', 'Devuelto', 'Dañado', 'Diferencia'].map((h, i) => (
                                      <th key={i} style={{ padding: '8px 14px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                                    ))}
                                  </tr></thead>
                                  <tbody>
                                    {filasE.map((f, i) => (
                                      <tr key={i} style={{ borderBottom: '0.5px solid #f3f4f6', background: f.dif !== 0 ? '#fef9f9' : '#fff' }}>
                                        <td style={{ padding: '7px 14px', fontWeight: '500', color: '#374151' }}>{f.label}</td>
                                        <td style={{ padding: '7px 14px', textAlign: 'right' }}>{f.plan}</td>
                                        <td style={{ padding: '7px 14px', textAlign: 'right' }}>{f.ent}</td>
                                        <td style={{ padding: '7px 14px', textAlign: 'right', color: f.dev ? '#dc2626' : '#9ca3af' }}>{f.dev || '—'}</td>
                                        <td style={{ padding: '7px 14px', textAlign: 'right', color: f.dan ? '#b45309' : '#9ca3af' }}>{f.dan || '—'}</td>
                                        <td style={{ padding: '7px 14px', textAlign: 'right', fontWeight: '600', color: f.dif === 0 ? '#15803d' : f.dif > 0 ? '#dc2626' : '#0D6CB0' }}>{f.dif === 0 ? '✓' : f.dif > 0 ? `−${f.dif} falta` : `+${-f.dif} de más`}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )
                          })()}

                          {(() => {
                            if (d.tipo_despacho === 'externo') return null
                            const carrosMaritimos = (carrosMaritimosPorDespacho[d.id] || [])
                            const hayMaritimo = carrosMaritimos.length > 0
                            const hayTerrestre = dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).length > 0
                            if (!hayMaritimo || !hayTerrestre) return null
                            const campos = [
                              { label: 'Bins', mKey: 'bins_total', tKey: 'bins_total', soloInfo: false },
                              { label: 'Sacos hielo', mKey: 'sacos_hielo', tKey: 'sacos_hielo' },
                              { label: 'Sellos cable', mKey: 'sellos_cable', tKey: 'sellos_cable' },
                              { label: 'Sellos plástico', mKey: 'sellos_plastico', tKey: 'sellos_plastico' },
                              { label: 'Sellos botella', mKey: 'sello_botella', tKey: 'sello_botella' },
                              { label: 'Fajas', mKey: 'fajas', tKey: 'fajas', soloInfo: true },
                              { label: 'Kavetas caladas', mKey: 'kavetas_caladas', tKey: 'kavetas_caladas' },
                              { label: 'Kavetas cónicas', mKey: 'kavetas_conicas', tKey: 'kavetas_conicas' },
                              { label: 'Metabisulfito', mKey: 'meta_entregado', tKey: 'meta_entregado' },
                              { label: 'Sal', mKey: 'sal_entregada', tKey: 'sal_entregada' },
                            ]
                            const planificado = {}
                            const despachado = {}
                            const DEVOLUCION_MAP = {
                              sacos_hielo: 'sacos_hielo_devueltos',
                              sellos_cable: 'sellos_cable_devueltos',
                              sellos_plastico: 'sellos_plastico_devueltos',
                              sello_botella: 'sellos_botella_devueltos',
                              fajas: 'fajas_devueltas',
                              kavetas_caladas: 'kavetas_caladas_devueltas',
                              kavetas_conicas: 'kavetas_conicas_devueltas',
                              meta_entregado: 'meta_devuelto',
                              sal_entregada: 'sal_devuelta',
                            }
                            campos.forEach(c => {
                              if (c.mKey === 'bins_total') {
                                planificado[c.mKey] = carrosMaritimos.reduce((s, x) => s + (parseInt(x.bins_total) || 0), 0)
                                despachado[c.tKey] = dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).flatMap(dt => dt.guias || []).reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
                              } else {
                                planificado[c.mKey] = carrosMaritimos.reduce((s, x) => s + (parseInt(x[c.mKey]) || 0), 0)
                                despachado[c.tKey] = dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).reduce((s, x) => s + (parseInt(x[c.tKey]) || 0), 0)
                              }
                            })
                            const devuelto = {}
                            campos.forEach(c => {
                              if (c.mKey === 'bins_total') {
                                devuelto[c.mKey] = dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).reduce((s, x) => s + (parseInt(x.bins_devueltos) || 0), 0)
                              } else {
                                const devKey = DEVOLUCION_MAP[c.tKey]
                                devuelto[c.mKey] = devKey ? dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).reduce((s, x) => s + (parseInt(x[devKey]) || 0), 0) : 0
                              }
                            })
                            const DANO_MAP = {
                              sellos_cable: 'sellos_cable_danados',
                              sellos_plastico: 'sellos_plastico_danados',
                              sello_botella: 'sellos_botella_danados',
                              fajas: 'fajas_danadas',
                            }
                            const danado = {}
                            campos.forEach(c => {
                              const danKey = DANO_MAP[c.tKey]
                              danado[c.mKey] = danKey ? dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).reduce((s, x) => s + (parseInt(x[danKey]) || 0), 0) : 0
                            })
                            const DEVF_MAP = {
                              bins_total: { dev: 'bins_devueltos' },
                              sacos_hielo: { dev: 'sacos_hielo_devueltos' },
                              sellos_cable: { dev: 'sellos_cable_devueltos', dan: 'sellos_cable_danados' },
                              sellos_plastico: { dev: 'sellos_plastico_devueltos', dan: 'sellos_plastico_danados' },
                              sello_botella: { dev: 'sellos_botella_devueltos', dan: 'sellos_botella_danados' },
                              fajas: { dev: 'fajas_devueltas', dan: 'fajas_danadas' },
                              kavetas_caladas: { dev: 'kavetas_caladas_devueltas' },
                              kavetas_conicas: { dev: 'kavetas_conicas_devueltas' },
                              meta_entregado: { dev: 'meta_devuelto' },
                              sal_entregada: { dev: 'sal_devuelta' },
                            }
                            const devFincaRows = devFincaPorDespacho[d.id] || []
                            const nombreDeFinca = fid => (fincas.find(x => x.id === fid)?.nombre) || fid
                            const reparteEntero = (total, ids, peso) => {
                              const res = {}; ids.forEach(id => { res[id] = 0 })
                              const sumP = ids.reduce((s, id) => s + (peso[id] || 0), 0)
                              if (sumP <= 0 || total <= 0) return res
                              const raw = ids.map(id => ({ id, exact: total * (peso[id] || 0) / sumP }))
                              raw.forEach(r => { res[r.id] = Math.floor(r.exact) })
                              let resto = total - raw.reduce((s, r) => s + Math.floor(r.exact), 0)
                              raw.sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)))
                              for (let i = 0; i < resto && raw.length; i++) res[raw[i % raw.length].id]++
                              return res
                            }
                            const filas = campos.filter(c => planificado[c.mKey] > 0 || despachado[c.tKey] > 0 || devuelto[c.mKey] > 0 || danado[c.mKey] > 0).map(c => ({
                              label: c.label,
                              mKey: c.mKey,
                              plan: planificado[c.mKey],
                              desp: despachado[c.tKey],
                              dev: devuelto[c.mKey],
                              dan: danado[c.mKey],
                              // Los dañados cuentan como utilizados: explican parte de la diferencia.
                              dif: planificado[c.mKey] - (despachado[c.tKey] + devuelto[c.mKey] + danado[c.mKey]),
                              soloInfo: c.soloInfo || false,
                            }))
                            if (!filas.length) return null
                            const hayDiferencia = filas.some(f => f.dif !== 0 && !f.soloInfo)
                            return (
                              <div style={{ marginTop: '16px', marginBottom: '16px', background: '#fff', border: `0.5px solid ${hayDiferencia ? '#fca5a5' : '#86efac'}`, borderRadius: '10px', overflow: 'hidden' }}>
                                <div style={{ padding: '10px 14px', background: hayDiferencia ? '#fef2f2' : '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                  <div style={{ fontSize: '12px', fontWeight: '600', color: hayDiferencia ? '#dc2626' : '#15803d', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                    {hayDiferencia ? '⚠ Conciliación de materiales — hay diferencias' : '✓ Conciliación de materiales — todo cuadra'}
                                  </div>
                                </div>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                                  <thead>
                                    <tr style={{ background: '#f9fafb' }}>
                                      {['Material', 'Planificado', 'Despachado', 'Devuelto', 'Dañado', 'Diferencia'].map((h, i) => (
                                    <th key={i} style={{ padding: '8px 14px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                                  ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {filas.map((f, i) => {
                                      const mapa = DEVF_MAP[f.mKey]
                                      // Despachado por finca: bins exacto (guías); los demás no se capturan por finca → reparto entero por lo planificado.
                                      const idsDet = devFincaRows.map(r => r.finca_id)
                                      const pesoPlan = {}; idsDet.forEach(fid => { pesoPlan[fid] = carrosMaritimos.filter(c => c.finca_id === fid).reduce((s, c) => s + (parseInt(c[f.mKey]) || 0), 0) })
                                      // Agrupar por finca: un despacho puede tener varios transportistas de la misma finca.
                                      const fidsDet = [...new Set(devFincaRows.map(r => r.finca_id))]
                                      const detalle = mapa ? fidsDet.map(fid => {
                                        const rowsFid = devFincaRows.filter(r => r.finca_id === fid)
                                        const planF = pesoPlan[fid]
                                        // Despachado por finca: bins = guías de la finca; sacos/sellos = lo USADO capturado por finca (suma de sus transportistas).
                                        const usoCol = { sacos_hielo: 'sacos_hielo_usado', sellos_cable: 'sellos_cable_usado', sellos_plastico: 'sellos_plastico_usado', sello_botella: 'sello_botella_usado', fajas: 'fajas_usado' }[f.mKey]
                                        const usarUsado = aguajeNuevo
                                        const despF = f.mKey === 'bins_total'
                                          ? dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).flatMap(dt => dt.guias || []).filter(g => g.finca_id === fid).reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
                                          : (usoCol && usarUsado ? rowsFid.reduce((s, r) => s + (parseInt(r[usoCol]) || 0), 0) : pesoPlan[fid])
                                        return {
                                          finca: nombreDeFinca(fid),
                                          plan: planF,
                                          desp: despF,
                                          dev: mapa.dev ? rowsFid.reduce((s, r) => s + (parseInt(r[mapa.dev]) || 0), 0) : null,
                                          dan: mapa.dan ? rowsFid.reduce((s, r) => s + (parseInt(r[mapa.dan]) || 0), 0) : null,
                                        }
                                      }).filter(x => (x.dev || 0) > 0 || (x.dan || 0) > 0 || (x.plan || 0) > 0) : []
                                      const key = `${d.id}|${f.mKey}`
                                      const abierto = !!conciExpand[key]
                                      return (
                                      <Fragment key={i}>
                                      <tr style={{ borderBottom: '0.5px solid #f3f4f6', background: f.dif !== 0 ? '#fef9f9' : '#fff' }}>
                                        <td style={{ padding: '7px 14px', fontWeight: '500', color: '#374151' }}>
                                          {detalle.length > 0 && <span onClick={() => setConciExpand(p => ({ ...p, [key]: !p[key] }))} style={{ cursor: 'pointer', color: '#0369a1', marginRight: 6, display: 'inline-block', width: 12, transform: abierto ? 'rotate(90deg)' : 'none' }}>▸</span>}
                                          {f.label}
                                        </td>
                                        <td style={{ padding: '7px 14px', textAlign: 'right', color: '#6b7280' }}>{f.plan}</td>
                                        <td style={{ padding: '7px 14px', textAlign: 'right', color: '#374151' }}>{f.desp}</td>
                                        <td style={{ padding: '7px 14px', textAlign: 'right', color: f.dev > 0 ? '#dc2626' : '#9ca3af' }}>{f.dev > 0 ? `−${f.dev}` : '—'}</td>
                                        <td style={{ padding: '7px 14px', textAlign: 'right', color: f.dan > 0 ? '#b45309' : '#9ca3af' }}>{f.dan > 0 ? `−${f.dan}` : '—'}</td>
                                        <td style={{ padding: '7px 14px', textAlign: 'right', fontWeight: '600', color: f.soloInfo ? '#15803d' : f.dif > 0 ? '#dc2626' : f.dif < 0 ? '#d97706' : '#15803d' }}>
                                          {f.soloInfo ? '✓' : f.dif > 0 ? `−${f.dif} falta` : f.dif < 0 ? `+${Math.abs(f.dif)} sobra` : '✓'}
                                        </td>
                                      </tr>
                                      {abierto && detalle.map((dt2, j) => (
                                        <tr key={`${i}-${j}`} style={{ background: '#f8fafc', borderBottom: '0.5px solid #f3f4f6' }}>
                                          <td style={{ padding: '5px 14px 5px 32px', color: '#6b7280', fontSize: '11px' }}>↳ {dt2.finca}</td>
                                          <td style={{ padding: '5px 14px', textAlign: 'right', color: '#94a3b8', fontSize: '11px' }}>{dt2.plan || '·'}</td>
                                          <td style={{ padding: '5px 14px', textAlign: 'right', color: dt2.desp === null ? '#cbd5e1' : '#64748b', fontSize: '11px' }}>{dt2.desp === null ? '' : dt2.desp || '·'}</td>
                                          <td style={{ padding: '5px 14px', textAlign: 'right', color: dt2.dev ? '#dc2626' : '#cbd5e1', fontSize: '11px' }}>{dt2.dev === null ? '' : dt2.dev > 0 ? `−${dt2.dev}` : '—'}</td>
                                          <td style={{ padding: '5px 14px', textAlign: 'right', color: dt2.dan ? '#b45309' : '#cbd5e1', fontSize: '11px' }}>{dt2.dan === null ? '' : dt2.dan > 0 ? `−${dt2.dan}` : '—'}</td>
                                          <td></td>
                                        </tr>
                                      ))}
                                      </Fragment>
                                      )
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )
                          })()}
                          {mostrandoLogisticaPropia === d.id && (<FormLogisticaPropia despacho={d} transportistas={transportistas} fincas={fincas} datosExistentes={logisticaPropiaData[d.id] || null} choferesExistentes={dts.filter(dt => dt.tipo === 'logistica_propia_chofer')} onGuardado={() => { setMostrandoLogisticaPropia(null); cargarDespachos() }} onCancelar={() => setMostrandoLogisticaPropia(null)} />)}

                          {dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).length > 0 && (
                            <div id={`despacho-liq-${d.id}`} style={{ borderTop: '0.5px solid #e5e7eb', paddingTop: '16px', marginTop: '16px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                                <div style={{ fontSize: '12px', fontWeight: '600', color: '#713f12', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                  Liquidacion transportistas
                                  {todasAprobadas && <span style={{ marginLeft: '8px', background: '#EAF3DE', color: '#27500A', fontSize: '10px', padding: '2px 8px', borderRadius: '20px' }}>✓ Aprobada</span>}
                                </div>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                  {dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente).length > 0 && (
                                    <button onClick={() => generarPDFTerrestre(d, dts, liqs, aguaje)}
                                      style={{ background: '#0369a1', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>
                                      🖨 Imprimir terrestre
                                    </button>
                                  )}
                                  {!soloLectura && !mostrandoLiq && (<button onClick={() => setMostrandoLiq(d.id)} style={{ background: '#713f12', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>{liqs.length > 0 ? 'Editar liquidacion' : '+ Crear liquidacion'}</button>)}
                                </div>
                              </div>
                              {mostrandoLiq === d.id ? (
                                <FormLiquidacionDespacho despacho={d} transportistasDespacho={dts.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente)} fincas={fincas} onGuardado={() => { setMostrandoLiq(null); cargarDespachos(); onLiquidacionGuardada?.() }} onCancelar={() => setMostrandoLiq(null)} />
                              ) : liqs.length > 0 ? (
                                <div>
                                  {liqs.map((l, i) => (
                                      <div key={i} style={{ background: '#fefce8', border: '0.5px solid #fde047', borderRadius: '8px', padding: '12px', marginBottom: '8px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                                          <span style={{ fontSize: '12px', fontWeight: '600', color: '#713f12' }}>{l.transportistas?.chofer_nombre} — {placaDe(l)}</span>
                                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                            {l.aprobada
                                              ? <span style={{ background: '#EAF3DE', color: '#27500A', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>✓ Aprobada</span>
                                              : <span style={{ background: '#fef2f2', color: '#991b1b', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>Pendiente aprobacion</span>}
                                            {!soloLectura && (
                                              <button onClick={async () => {
                                                await supabaseCL.from('liquidacion_despacho').update({ aprobada: true, aprobada_por: perfil?.id, aprobada_at: new Date().toISOString() }).eq('id', l.id)
                                                const { data: pendientes } = await supabaseCL.from('liquidacion_despacho').select('id').eq('despacho_id', d.id).eq('aprobada', false)
                                                if (!pendientes?.length) await supabaseCL.from('despachos').update({ estado: 'finalizado' }).eq('id', d.id)
                                                cargarDespachos()
                                                onLiquidacionGuardada?.()
                                              }}
                                                style={{ background: l.aprobada ? '#e5e7eb' : '#15803d', color: l.aprobada ? '#6b7280' : '#fff', border: 'none', padding: '3px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>
                                                {l.aprobada ? '✓ Aprobada' : '✓ Aprobar'}
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '8px' }}>
                                          {[
                                            { label: 'Bins transportados', value: l.bins_transportados },
                                            { label: 'Tarifa (USD/bin)', value: fmt(l.tarifa_bin) },
                                            { label: 'Trasbordo ($)', value: fmt(l.trasbordo) },
                                            { label: 'Bins adicionales', value: l.bins_adicionales },
                                            { label: 'Stand by ($)', value: fmt(l.standby) },
                                            { label: 'Viático ($)', value: fmt(l.viatico) },
                                            { label: 'Bins no devueltos', value: l.bins_no_devueltos },
                                            { label: 'Desc. kavetas ($)', value: fmt(l.descuento_kavetas) },
                                          ].map((item, idx) => (
                                            <div key={idx}>
                                              <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>{item.label}</div>
                                              <div style={{ fontSize: '12px', color: '#111827' }}>{item.value}</div>
                                            </div>
                                          ))}
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', background: '#fff', borderRadius: '6px', padding: '8px 10px' }}>
                                          <div><div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>Total bruto</div><div style={{ fontSize: '13px', fontWeight: '600', color: '#15803d' }}>{fmt((l.bins_transportados * l.tarifa_bin) + l.trasbordo + (l.bins_adicionales * l.tarifa_bin) + l.standby)}</div></div>
                                          <div><div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>Descuentos</div><div style={{ fontSize: '13px', fontWeight: '600', color: '#dc2626' }}>{fmt(l.total_descuentos)}</div></div>
                                          <div><div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>Total a pagar</div><div style={{ fontSize: '15px', fontWeight: '700', color: '#022847' }}>{fmt(l.total_pagar)}</div></div>
                                        </div>
                                        {l.observacion && <div style={{ marginTop: '6px', fontSize: '11px', color: '#d97706', fontStyle: 'italic' }}>⚠ {l.observacion}</div>}
                                        {l.trayecto_origen && <div style={{ marginTop: '6px', fontSize: '11px', color: '#633806' }}>Trayecto: {l.trayecto_origen} → {l.trayecto_destino}</div>}
                                      </div>
                                    ))}
                                  <div style={{ background: '#022847', borderRadius: '8px', padding: '11px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                                    <span style={{ color: '#B5D4F4', fontSize: '13px', fontWeight: '500' }}>Total general a pagar</span>
                                    <span style={{ color: '#fff', fontSize: '18px', fontWeight: '700' }}>{fmt(liqs.reduce((s, l) => s + (l.total_pagar || 0), 0))}</span>
                                  </div>
                                </div>
                              ) : (<div style={{ fontSize: '12px', color: '#9ca3af', fontStyle: 'italic' }}>Sin liquidacion — crear cuando esten todos los transportistas completos</div>)}
                            </div>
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
    </div>
  )
}
