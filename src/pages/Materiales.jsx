import { useState, useEffect, useMemo } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useNavigate, useLocation } from 'react-router-dom'

// Mismos campos y misma lógica que la conciliación de TablaDespachos, para que cuadre.
// key sirve tanto para planificado (carro marítimo) como para despachado (terrestre).
const CAMPOS = [
  { label: 'Bins',            key: 'bins_total',     dev: 'bins_devueltos',           esBins: true },
  { label: 'Sacos hielo',     key: 'sacos_hielo',    dev: 'sacos_hielo_devueltos' },
  { label: 'Sellos cable',    key: 'sellos_cable',   dev: 'sellos_cable_devueltos' },
  { label: 'Sellos plástico', key: 'sellos_plastico',dev: 'sellos_plastico_devueltos' },
  { label: 'Sellos botella',  key: 'sello_botella',  dev: 'sellos_botella_devueltos' },
  { label: 'Fajas',           key: 'fajas',          dev: 'fajas_devueltas' },
  { label: 'Kavetas caladas', key: 'kavetas_caladas',dev: 'kavetas_caladas_devueltas' },
  { label: 'Kavetas cónicas', key: 'kavetas_conicas',dev: 'kavetas_conicas_devueltas' },
  { label: 'Metabisulfito',   key: 'meta_entregado', dev: 'meta_devuelto' },
  { label: 'Sal (kg)',        key: 'sal_entregada',  dev: 'sal_devuelta' },
]

const fmtN = n => (Math.round((n || 0) * 100) / 100).toLocaleString('es-EC')
const fmtFecha = f => {
  if (!f) return ''
  const [y, m, d] = f.split('T')[0].split('-')
  return `${d}/${m}`
}

export default function Materiales() {
  const navigate = useNavigate()
  const location = useLocation()
  const [aguajes, setAguajes] = useState([])
  const [aguajeId, setAguajeId] = useState(null)
  const [despachos, setDespachos] = useState([])
  const [dts, setDts] = useState([])
  const [guias, setGuias] = useState([])
  const [filtroCliente, setFiltroCliente] = useState('')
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

  const fechas = useMemo(
    () => [...new Set(despFiltrados.map(d => d.fecha))].sort(),
    [despFiltrados]
  )

  // Cálculo por despacho: plan (carro marítimo), desp (terrestre / guías para bins), dev (terrestre devueltos)
  const { porFecha, totales, camposVisibles } = useMemo(() => {
    const porFecha = {}   // fecha -> key -> {plan,desp,dev}
    const totales = {}    // key -> {plan,desp,dev}
    fechas.forEach(f => { porFecha[f] = {}; CAMPOS.forEach(c => porFecha[f][c.key] = { plan: 0, desp: 0, dev: 0 }) })
    CAMPOS.forEach(c => totales[c.key] = { plan: 0, desp: 0, dev: 0 })

    despFiltrados.forEach(d => {
      const carros = dts.filter(x => x.despacho_id === d.id && x.tipo === 'maritimo_carro')
      const terr = dts.filter(x => x.despacho_id === d.id && x.tipo === 'terrestre')
      const binsDesp = guias.filter(g => g.despacho_id === d.id).reduce((s, g) => s + (parseInt(g.bins) || 0), 0)
      CAMPOS.forEach(c => {
        const plan = carros.reduce((s, x) => s + (parseInt(x[c.key]) || 0), 0)
        const desp = c.esBins ? binsDesp : terr.reduce((s, x) => s + (parseInt(x[c.key]) || 0), 0)
        const dev = terr.reduce((s, x) => s + (parseInt(x[c.dev]) || 0), 0)
        const celda = porFecha[d.fecha][c.key]
        celda.plan += plan; celda.desp += desp; celda.dev += dev
        totales[c.key].plan += plan; totales[c.key].desp += desp; totales[c.key].dev += dev
      })
    })
    const camposVisibles = CAMPOS.filter(c => totales[c.key].plan || totales[c.key].desp || totales[c.key].dev)
    return { porFecha, totales, camposVisibles }
  }, [despFiltrados, fechas, dts, guias])

  const aguajeSel = aguajes.find(a => a.id === aguajeId)
  const nombreCliente = filtroCliente ? (clientesAguaje.find(c => c[0] === filtroCliente)?.[1] || '') : 'Todos los clientes'

  // Estilos de celda
  const th = { padding: '8px 10px', fontSize: '12px', fontWeight: 600, color: '#fff', background: '#022847', textAlign: 'center', whiteSpace: 'nowrap' }
  const sub = { padding: '5px 8px', fontSize: '10px', fontWeight: 600, textAlign: 'center', background: '#0D6CB0', color: '#fff', borderLeft: '1px solid rgba(255,255,255,.15)' }
  const matCell = { padding: '7px 10px', fontSize: '12px', fontWeight: 600, color: '#022847', background: '#fff', position: 'sticky', left: 0, borderRight: '2px solid #e5e7eb', whiteSpace: 'nowrap', zIndex: 1 }
  const num = { padding: '7px 8px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #f0f0f0' }

  return (
    <div style={{ minHeight: '100vh', background: '#f6f7f9', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      <div style={{ background: '#022847', height: 6 }} />
      <div style={{ maxWidth: 1400, margin: '0 auto', padding: '20px 24px' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
          <button onClick={() => navigate('/')}
            style={{ padding: '8px 14px', borderRadius: 8, border: '0.5px solid #e5e7eb', background: '#fff', fontSize: 13, cursor: 'pointer', color: '#374151' }}>
            ← Volver
          </button>
          <h1 style={{ fontSize: 20, fontWeight: 700, color: '#022847', margin: 0 }}>Materiales</h1>
          <span style={{ fontSize: 13, color: '#6b7280' }}>por aguaje y despacho</span>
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
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 13, minWidth: 200, background: '#fff' }}>
              <option value="">Todos los clientes</option>
              {clientesAguaje.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
            </select>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 60, textAlign: 'center', color: '#6b7280' }}>Cargando materiales…</div>
        ) : !camposVisibles.length ? (
          <div style={{ padding: 60, textAlign: 'center', color: '#6b7280', background: '#fff', borderRadius: 12, border: '1px solid #eee' }}>
            No hay materiales registrados para {nombreCliente} en {aguajeSel ? `el aguaje ${aguajeSel.numero}` : 'este aguaje'}.
          </div>
        ) : (
          <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #eee', overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #eee', fontSize: 14, fontWeight: 600, color: '#022847' }}>
              {nombreCliente} · Aguaje {aguajeSel?.numero} — {aguajeSel?.anio}
              <span style={{ fontSize: 12, fontWeight: 400, color: '#6b7280', marginLeft: 8 }}>
                (P = Planificado · D = Despachado · Dv = Devuelto)
              </span>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 600 }}>
                <thead>
                  <tr>
                    <th rowSpan={2} style={{ ...matCell, ...th, background: '#022847', textAlign: 'left', zIndex: 3 }}>Material</th>
                    {fechas.map(f => (
                      <th key={f} colSpan={3} style={{ ...th, borderLeft: '2px solid #fff' }}>{fmtFecha(f)}</th>
                    ))}
                    <th colSpan={3} style={{ ...th, background: '#064979', borderLeft: '3px solid #fff' }}>TOTAL</th>
                  </tr>
                  <tr>
                    {fechas.map(f => (
                      ['P', 'D', 'Dv'].map((s, i) => <th key={f + s} style={{ ...sub, borderLeft: i === 0 ? '2px solid #fff' : sub.borderLeft }}>{s}</th>)
                    ))}
                    {['P', 'D', 'Dv'].map((s, i) => <th key={'t' + s} style={{ ...sub, background: '#064979', borderLeft: i === 0 ? '3px solid #fff' : sub.borderLeft }}>{s}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {camposVisibles.map((c, ri) => {
                    const t = totales[c.key]
                    const dif = t.plan - (t.desp + t.dev)
                    return (
                      <tr key={c.key} style={{ background: ri % 2 ? '#fafbfc' : '#fff' }}>
                        <td style={{ ...matCell, background: ri % 2 ? '#fafbfc' : '#fff' }}>{c.label}</td>
                        {fechas.map(f => {
                          const cel = porFecha[f][c.key]
                          return [
                            <td key={f + 'p'} style={{ ...num, borderLeft: '2px solid #eef1f4', color: '#0D6CB0' }}>{cel.plan ? fmtN(cel.plan) : '·'}</td>,
                            <td key={f + 'd'} style={{ ...num, fontWeight: 600, color: '#022847' }}>{cel.desp ? fmtN(cel.desp) : '·'}</td>,
                            <td key={f + 'v'} style={{ ...num, color: cel.dev ? '#b91c1c' : '#c9ced4' }}>{cel.dev ? fmtN(cel.dev) : '·'}</td>,
                          ]
                        })}
                        <td style={{ ...num, borderLeft: '3px solid #cdd6df', background: '#eef4fa', color: '#0D6CB0', fontWeight: 600 }}>{fmtN(t.plan)}</td>
                        <td style={{ ...num, background: '#eef4fa', color: '#022847', fontWeight: 700 }}>{fmtN(t.desp)}</td>
                        <td style={{ ...num, background: '#eef4fa', color: t.dev ? '#b91c1c' : '#c9ced4', fontWeight: 600 }}>{t.dev ? fmtN(t.dev) : '·'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
