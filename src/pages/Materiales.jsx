import { useState, useEffect, useMemo, Fragment } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useNavigate, useLocation } from 'react-router-dom'

// Mismos campos y misma lógica que la conciliación de TablaDespachos, para que cuadre.
// key sirve tanto para planificado (carro marítimo) como para despachado (terrestre).
const CAMPOS = [
  { label: 'Bins',            key: 'bins_total',      dev: 'bins_devueltos',           esBins: true },
  { label: 'Sacos hielo',     key: 'sacos_hielo',     dev: 'sacos_hielo_devueltos' },
  { label: 'Sellos cable',    key: 'sellos_cable',    dev: 'sellos_cable_devueltos' },
  { label: 'Sellos plástico', key: 'sellos_plastico', dev: 'sellos_plastico_devueltos' },
  { label: 'Sellos botella',  key: 'sello_botella',   dev: 'sellos_botella_devueltos' },
  { label: 'Fajas',           key: 'fajas',           dev: 'fajas_devueltas' },
  { label: 'Kavetas caladas', key: 'kavetas_caladas', dev: 'kavetas_caladas_devueltas' },
  { label: 'Kavetas cónicas', key: 'kavetas_conicas', dev: 'kavetas_conicas_devueltas' },
  { label: 'Metabisulfito',   key: 'meta_entregado',  dev: 'meta_devuelto' },
  { label: 'Sal (kg)',        key: 'sal_entregada',   dev: 'sal_devuelta' },
]

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const fmtN = n => (Math.round((n || 0) * 100) / 100).toLocaleString('es-EC')
const fmtFecha = f => {
  if (!f) return ''
  const [y, m, d] = f.split('T')[0].split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return `${DIAS[dt.getDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

export default function Materiales({ embed = false }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [aguajes, setAguajes] = useState([])
  const [aguajeId, setAguajeId] = useState(null)
  const [despachos, setDespachos] = useState([])
  const [dts, setDts] = useState([])
  const [guias, setGuias] = useState([])
  const [filtroCliente, setFiltroCliente] = useState('')
  const [filtroMaterial, setFiltroMaterial] = useState('')
  const [colapsadas, setColapsadas] = useState({})
  const [loading, setLoading] = useState(true)

  useEffect(() => { cargarInicial() }, [])
  useEffect(() => { if (aguajeId) cargarAguaje(aguajeId) }, [aguajeId])

  async function cargarInicial() {
    const { data: ags } = await supabaseCL.from('aguajes').select('*')
      .order('anio', { ascending: false }).order('numero', { ascending: false })
    setAguajes(ags || [])
    const params = new URLSearchParams(location.search)
    const agParam = params.get('aguaje')
    const activo = ags?.find(a => a.estado === 'borrador' || a.estado === 'reabierto')
    const sel = (agParam && ags?.find(a => a.id === agParam)) || activo || ags?.[0]
    if (sel) setAguajeId(sel.id)
    else setLoading(false)
  }

  async function cargarAguaje(id) {
    setLoading(true)
    setFiltroCliente('')
    setFiltroMaterial('')
    setColapsadas({})
    const { data: desps } = await supabaseCL.from('despachos')
      .select('id, fecha, cliente_id, clientes(id, nombre)')
      .eq('aguaje_id', id).order('fecha').limit(100000)
    setDespachos(desps || [])
    if (desps?.length) {
      const ids = desps.map(d => d.id)
      const [{ data: dt }, { data: g }] = await Promise.all([
        supabaseCL.from('despacho_transportistas')
          .select('despacho_id, tipo, bins_total, bins_devueltos, sacos_hielo, sacos_hielo_devueltos, sellos_cable, sellos_cable_devueltos, sellos_plastico, sellos_plastico_devueltos, sello_botella, sellos_botella_devueltos, fajas, fajas_devueltas, kavetas_caladas, kavetas_caladas_devueltas, kavetas_conicas, kavetas_conicas_devueltas, meta_entregado, meta_devuelto, sal_entregada, sal_devuelta')
          .in('despacho_id', ids).limit(100000),
        supabaseCL.from('guias').select('despacho_id, bins').in('despacho_id', ids).limit(100000),
      ])
      setDts(dt || [])
      setGuias(g || [])
    } else {
      setDts([]); setGuias([])
    }
    setLoading(false)
  }

  const clientesAguaje = useMemo(() => {
    const m = {}
    despachos.forEach(d => { if (d.cliente_id) m[d.cliente_id] = d.clientes?.nombre || d.cliente_id })
    return Object.entries(m).sort((a, b) => a[1].localeCompare(b[1]))
  }, [despachos])

  const despFiltrados = useMemo(
    () => despachos.filter(d => !filtroCliente || d.cliente_id === filtroCliente),
    [despachos, filtroCliente]
  )

  const { porFecha, finalRows } = useMemo(() => {
    // Pre-cálculo por despacho: plan (carro marítimo), desp (terrestre / guías para bins), dev (terrestre devueltos)
    const calc = {}
    despFiltrados.forEach(d => {
      const carros = dts.filter(x => x.despacho_id === d.id && x.tipo === 'maritimo_carro')
      const terr = dts.filter(x => x.despacho_id === d.id && x.tipo === 'terrestre')
      const binsDesp = guias.filter(g => g.despacho_id === d.id).reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
      const r = {}
      CAMPOS.forEach(c => {
        r[c.key] = {
          plan: carros.reduce((s, x) => s + (parseInt(x[c.key]) || 0), 0),
          desp: c.esBins ? binsDesp : terr.reduce((s, x) => s + (parseInt(x[c.key]) || 0), 0),
          dev: terr.reduce((s, x) => s + (parseInt(x[c.dev]) || 0), 0),
        }
      })
      calc[d.id] = r
    })

    const fechas = [...new Set(despFiltrados.map(d => d.fecha))].sort()
    const totalFinal = {}
    CAMPOS.forEach(c => totalFinal[c.key] = { plan: 0, desp: 0, dev: 0 })

    const porFecha = fechas.map(f => {
      const dps = despFiltrados.filter(d => d.fecha === f)
      const mats = CAMPOS.map(c => {
        let plan = 0, desp = 0, dev = 0
        dps.forEach(d => { const v = calc[d.id][c.key]; plan += v.plan; desp += v.desp; dev += v.dev })
        totalFinal[c.key].plan += plan; totalFinal[c.key].desp += desp; totalFinal[c.key].dev += dev
        return { key: c.key, label: c.label, plan, desp, dev }
      }).filter(m => m.plan || m.desp || m.dev)
      const totalDia = mats.reduce((a, m) => ({ plan: a.plan + m.plan, desp: a.desp + m.desp, dev: a.dev + m.dev }), { plan: 0, desp: 0, dev: 0 })
      return { fecha: f, mats, totalDia }
    })

    const finalRows = CAMPOS.map(c => ({ key: c.key, label: c.label, ...totalFinal[c.key] })).filter(m => m.plan || m.desp || m.dev)
    return { porFecha, finalRows }
  }, [despFiltrados, dts, guias])

  const toggle = f => setColapsadas(p => ({ ...p, [f]: !p[f] }))
  const aguajeSel = aguajes.find(a => a.id === aguajeId)
  const nombreCliente = filtroCliente ? (clientesAguaje.find(c => c[0] === filtroCliente)?.[1] || '') : 'Todos los clientes'

  // Estilos
  const thNum = { textAlign: 'right', padding: '7px 12px', fontWeight: 500 }
  const cellP = { textAlign: 'right', padding: '6px 12px', color: '#185FA5' }
  const cellD = { textAlign: 'right', padding: '6px 12px', fontWeight: 500, color: '#022847' }
  const cellV = dev => ({ textAlign: 'right', padding: '6px 16px', color: dev ? '#A32D2D' : '#c9ced4' })

  return (
    <div style={embed ? { fontFamily: 'system-ui, -apple-system, sans-serif' } : { minHeight: '100vh', background: '#f6f7f9', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      {!embed && <div style={{ background: '#022847', height: 6 }} />}
      <div style={embed ? {} : { maxWidth: 760, margin: '0 auto', padding: '20px 24px' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
          {!embed && (
            <button onClick={() => navigate('/')}
              style={{ padding: '8px 14px', borderRadius: 8, border: '0.5px solid #e5e7eb', background: '#fff', fontSize: 13, cursor: 'pointer', color: '#374151' }}>
              ← Volver
            </button>
          )}
          {!embed && <h1 style={{ fontSize: 20, fontWeight: 700, color: '#022847', margin: 0 }}>Materiales</h1>}
          <span style={{ fontSize: 13, color: '#6b7280' }}>por aguaje y fecha</span>
        </div>

        {/* Filtros */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
          <div>
            <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Aguaje</label>
            <select value={aguajeId || ''} onChange={e => setAguajeId(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 13, minWidth: 160, background: '#fff' }}>
              {aguajes.map(a => (
                <option key={a.id} value={a.id}>Aguaje {a.numero} — {a.anio}{a.estado === 'borrador' || a.estado === 'reabierto' ? ' (activo)' : ''}</option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Cliente</label>
            <select value={filtroCliente} onChange={e => setFiltroCliente(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 13, minWidth: 220, background: '#fff' }}>
              <option value="">Todos los clientes</option>
              {clientesAguaje.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Material</label>
            <select value={filtroMaterial} onChange={e => setFiltroMaterial(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 13, minWidth: 180, background: '#fff' }}>
              <option value="">Todos los materiales</option>
              {finalRows.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 60, textAlign: 'center', color: '#6b7280' }}>Cargando materiales…</div>
        ) : !finalRows.length ? (
          <div style={{ padding: 60, textAlign: 'center', color: '#6b7280', background: '#fff', borderRadius: 12, border: '1px solid #eee' }}>
            No hay materiales registrados para {nombreCliente} en {aguajeSel ? `el aguaje ${aguajeSel.numero}` : 'este aguaje'}.
          </div>
        ) : (
          <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: 12, overflow: 'hidden' }}>
            <div style={{ background: '#022847', color: '#fff', padding: '11px 16px', fontSize: 15, fontWeight: 500 }}>
              {nombreCliente} · Aguaje {aguajeSel?.numero} — {aguajeSel?.anio}
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#eef4fa', color: '#0C447C' }}>
                  <th style={{ textAlign: 'left', padding: '7px 16px', fontWeight: 500 }}>Material</th>
                  <th style={thNum}>Planif.</th>
                  <th style={thNum}>Despach.</th>
                  <th style={{ ...thNum, paddingRight: 16 }}>Devuelto</th>
                </tr>
              </thead>
              <tbody>
                {porFecha.map(({ fecha, mats }) => {
                  const rows = mats.filter(m => !filtroMaterial || m.key === filtroMaterial)
                  if (!rows.length) return null
                  const abierto = !colapsadas[fecha]
                  return (
                    <Fragment key={fecha}>
                      <tr onClick={() => toggle(fecha)}
                        style={{ background: '#dfeaf5', cursor: 'pointer', borderTop: '1px solid #b9cde0' }}>
                        <td colSpan={4} style={{ padding: '7px 16px', fontSize: 12, fontWeight: 500, color: '#022847' }}>
                          <span style={{ display: 'inline-block', width: 14, transform: abierto ? 'rotate(90deg)' : 'none' }}>▸</span>
                          <span style={{ marginLeft: 6 }}>{fmtFecha(fecha)}</span>
                          {!abierto && (
                            <span style={{ float: 'right', color: '#0C447C', fontWeight: 400 }}>
                              {rows.length} material{rows.length > 1 ? 'es' : ''}
                            </span>
                          )}
                        </td>
                      </tr>
                      {abierto && rows.map(m => (
                        <tr key={fecha + m.key} style={{ borderTop: '0.5px solid #f0f0f0' }}>
                          <td style={{ padding: '6px 16px 6px 30px' }}>{m.label}</td>
                          <td style={cellP}>{m.plan ? fmtN(m.plan) : '·'}</td>
                          <td style={cellD}>{m.desp ? fmtN(m.desp) : '·'}</td>
                          <td style={cellV(m.dev)}>{m.dev ? fmtN(m.dev) : '—'}</td>
                        </tr>
                      ))}
                    </Fragment>
                  )
                })}

                <tr style={{ background: '#064979' }}>
                  <td colSpan={4} style={{ padding: '9px 16px', fontSize: 13, fontWeight: 500, color: '#fff' }}>Σ  TOTAL FINAL — {nombreCliente}</td>
                </tr>
                {finalRows.filter(m => !filtroMaterial || m.key === filtroMaterial).map(m => (
                  <tr key={'f' + m.key} style={{ background: '#f4f8fc', borderTop: '0.5px solid #e5e7eb' }}>
                    <td style={{ padding: '8px 16px', fontWeight: 500 }}>{m.label}</td>
                    <td style={{ ...cellP, padding: '8px 12px', fontWeight: 500 }}>{fmtN(m.plan)}</td>
                    <td style={{ ...cellD, padding: '8px 12px' }}>{fmtN(m.desp)}</td>
                    <td style={{ ...cellV(m.dev), padding: '8px 16px' }}>{m.dev ? fmtN(m.dev) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
