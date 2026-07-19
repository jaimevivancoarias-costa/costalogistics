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

// Cobro de devoluciones a las fincas: solo Bins y Sacos de hielo.
// base: 'dev' = se cobra lo devuelto · 'aire' = se cobra lo no devuelto (planif − despach − devuelto)
const COBRO_CAMPOS = [
  { label: 'Bins',            key: 'bins_total',  tarifa: 5,    base: 'dev' },
  { label: 'Sacos de hielo',  key: 'sacos_hielo', tarifa: 0.80, base: 'aire' },
]
const fmtUSD = n => '$ ' + (Math.round((n || 0) * 100) / 100).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const _r2 = n => Math.round((n || 0) * 100) / 100
const _csvDL = (rows, name) => {
  const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  URL.revokeObjectURL(url)
}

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
  const [filtroFinca, setFiltroFinca] = useState('')
  const [filtroMaterial, setFiltroMaterial] = useState('')
  const [colapsadas, setColapsadas] = useState({})
  const [subvista, setSubvista] = useState('materiales')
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
    setFiltroFinca('')
    setFiltroMaterial('')
    setColapsadas({})
    const { data: desps } = await supabaseCL.from('despachos')
      .select('id, fecha, cliente_id, clientes(id, nombre), fincas(id, nombre)')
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

  const fincasAguaje = useMemo(() => {
    const m = {}
    despachos.forEach(d => { if (d.fincas?.id) m[d.fincas.id] = d.fincas.nombre || d.fincas.id })
    return Object.entries(m).sort((a, b) => a[1].localeCompare(b[1]))
  }, [despachos])

  const despFiltrados = useMemo(
    () => despachos.filter(d =>
      (!filtroCliente || d.cliente_id === filtroCliente) &&
      (!filtroFinca || d.fincas?.id === filtroFinca)),
    [despachos, filtroCliente, filtroFinca]
  )

  const { porFecha, finalRows, cobroFincas, cobroTotalGeneral, totBinsDev, totSacosDev } = useMemo(() => {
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

    // ── Cobro de devoluciones por finca (solo Bins y Sacos de hielo) ──
    // Se atribuye por la finca del despacho. Se cobra únicamente lo devuelto.
    const fMap = {}
    despFiltrados.forEach(d => {
      const fid = d.fincas?.id || '_sin'
      if (!fMap[fid]) fMap[fid] = { id: fid, nombre: d.fincas?.nombre || 'Sin finca', fechas: {} }
      const ff = fMap[fid].fechas
      if (!ff[d.fecha]) ff[d.fecha] = {}
      COBRO_CAMPOS.forEach(c => {
        const v = calc[d.id][c.key]
        const acc = ff[d.fecha][c.key] || (ff[d.fecha][c.key] = { plan: 0, desp: 0, dev: 0 })
        acc.plan += v.plan; acc.desp += v.desp; acc.dev += v.dev
      })
    })
    let cobroTotalGeneral = 0
    const cobroFincas = Object.values(fMap).map(f => {
      const fechas = Object.keys(f.fechas).sort()
      let cobroFinca = 0, devBins = 0, devSacos = 0
      const filas = fechas.map(fe => {
        const mats = COBRO_CAMPOS.map(c => {
          const v = f.fechas[fe][c.key] || { plan: 0, desp: 0, dev: 0 }
          const aire = Math.max(0, v.plan - v.desp - v.dev)
          // Bins: se cobra lo devuelto. Sacos de hielo: se cobra lo que quedó "al aire" (no devuelto).
          const cobrable = c.base === 'aire' ? aire : v.dev
          const cobro = cobrable * c.tarifa
          if (c.key === 'bins_total') devBins += cobrable; else devSacos += cobrable
          cobroFinca += cobro
          return { key: c.key, label: c.label, tarifa: c.tarifa, plan: v.plan, desp: v.desp, dev: v.dev, aire, cobrable, cobro }
        }).filter(m => m.plan || m.desp || m.dev)
        return { fecha: fe, mats }
      }).filter(fl => fl.mats.length)
      cobroTotalGeneral += cobroFinca
      return { ...f, filas, cobroFinca, devBins, devSacos }
    }).filter(f => f.cobroFinca > 0).sort((a, b) => b.cobroFinca - a.cobroFinca)

    const totBinsDev = cobroFincas.reduce((s, f) => s + f.devBins, 0)
    const totSacosDev = cobroFincas.reduce((s, f) => s + f.devSacos, 0)

    return { porFecha, finalRows, cobroFincas, cobroTotalGeneral, totBinsDev, totSacosDev }
  }, [despFiltrados, dts, guias])

  const toggle = f => setColapsadas(p => ({ ...p, [f]: !p[f] }))
  const aguajeSel = aguajes.find(a => a.id === aguajeId)
  const nombreCliente = filtroCliente ? (clientesAguaje.find(c => c[0] === filtroCliente)?.[1] || '') : 'Todos los clientes'
  const etiquetaAguaje = aguajeSel ? `Aguaje ${aguajeSel.numero} - ${aguajeSel.anio}` : 'aguaje'

  // ── Exportaciones del cobro por finca (una finca o todas) ──
  function exportarCobroExcel(lista = cobroFincas, sufijo = 'todas') {
    const tb = lista.reduce((s, f) => s + f.devBins, 0)
    const ts = lista.reduce((s, f) => s + f.devSacos, 0)
    const tg = lista.reduce((s, f) => s + f.cobroFinca, 0)
    const rows = [['Cobro de devoluciones por finca', etiquetaAguaje]]
    rows.push(['Se cobra solo lo devuelto · Bins $5,00 · Sacos de hielo $0,80'])
    rows.push([])
    rows.push(['Finca', 'Fecha', 'Material', 'Planificado', 'Despachado', 'Devuelto', 'Tarifa', 'A cobrar'])
    lista.forEach(f => {
      f.filas.forEach(fl => fl.mats.forEach(m => {
        rows.push([f.nombre, fmtFecha(fl.fecha), m.label, m.plan, m.desp, m.dev, _r2(m.tarifa), _r2(m.cobro)])
      }))
      rows.push([`${f.nombre} — Subtotal`, '', '', '', '', `${f.devBins} bins / ${f.devSacos} sacos`, '', _r2(f.cobroFinca)])
      rows.push([])
    })
    rows.push(['TOTAL bins devueltos', '', '', '', '', tb, 5, _r2(tb * 5)])
    rows.push(['TOTAL sacos de hielo devueltos', '', '', '', '', ts, 0.80, _r2(ts * 0.80)])
    rows.push(['TOTAL GENERAL A COBRAR', '', '', '', '', '', '', _r2(tg)])
    _csvDL(rows, `Cobro_devoluciones_${sufijo}_${etiquetaAguaje.replace(/[^\w]+/g, '_')}.csv`)
  }

  function exportarCobroPDF(lista = cobroFincas) {
    const tb = lista.reduce((s, f) => s + f.devBins, 0)
    const ts = lista.reduce((s, f) => s + f.devSacos, 0)
    const tg = lista.reduce((s, f) => s + f.cobroFinca, 0)
    const filasHTML = lista.map(f => `
      <tr class="fh"><td colspan="7">${f.nombre}</td><td class="r">${fmtUSD(f.cobroFinca)}</td></tr>
      ${f.filas.map(fl => fl.mats.map((m, i) => `
        <tr>
          <td>${i === 0 ? fmtFecha(fl.fecha) : ''}</td>
          <td>${m.label}</td>
          <td class="r">${m.plan || '·'}</td>
          <td class="r">${m.desp || '·'}</td>
          <td class="r">${m.dev || '—'}</td>
          <td class="r">${m.aire || '0'}</td>
          <td class="r">${fmtUSD(m.tarifa)}</td>
          <td class="r">${m.cobro ? fmtUSD(m.cobro) : '—'}</td>
        </tr>`).join('')).join('')}
      <tr class="sub"><td colspan="4">Subtotal ${f.nombre}</td><td class="r" colspan="2">${f.devBins} bins dev · ${f.devSacos} sacos al aire</td><td></td><td class="r">${fmtUSD(f.cobroFinca)}</td></tr>
    `).join('')
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cobro devoluciones ${etiquetaAguaje}</title>
      <style>
        body{font-family:Arial,sans-serif;color:#0b1f33;margin:28px;font-size:12px}
        h1{font-size:17px;color:#022847;margin:0 0 2px}
        .sub2{color:#5b6b7b;font-size:11px;margin:0 0 14px}
        table{width:100%;border-collapse:collapse}
        th{background:#022847;color:#fff;padding:6px 8px;text-align:left;font-size:11px}
        th.r,td.r{text-align:right}
        td{padding:5px 8px;border-bottom:0.5px solid #eef2f6}
        tr.fh td{background:#e8f0f8;color:#0C447C;font-weight:bold;border-top:1px solid #c4d6ea}
        tr.sub td{background:#f4f8fc;font-weight:bold;color:#0C447C}
        tfoot td{padding:7px 8px;font-size:12px}
        tfoot tr.t1 td{background:#eef4fa;color:#0C447C}
        tfoot tr.tg td{background:#022847;color:#fff;font-weight:bold;font-size:13px}
      </style></head><body>
      <h1>Cobro de devoluciones por finca</h1>
      <p class="sub2">${etiquetaAguaje} · Bins: lo devuelto × ${fmtUSD(5)} · Sacos de hielo: lo no devuelto (al aire) × ${fmtUSD(0.80)}</p>
      <table>
        <thead><tr><th>Fecha</th><th>Material</th><th class="r">Planif.</th><th class="r">Despach.</th><th class="r">Devuelto</th><th class="r">Al aire</th><th class="r">Tarifa</th><th class="r">A cobrar</th></tr></thead>
        <tbody>${filasHTML}</tbody>
        <tfoot>
          <tr class="t1"><td colspan="5">Total bins devueltos</td><td class="r">${tb}</td><td class="r">${fmtUSD(5)}</td><td class="r">${fmtUSD(tb * 5)}</td></tr>
          <tr class="t1"><td colspan="5">Total sacos de hielo al aire (no devueltos)</td><td class="r">${ts}</td><td class="r">${fmtUSD(0.80)}</td><td class="r">${fmtUSD(ts * 0.80)}</td></tr>
          <tr class="tg"><td colspan="7">TOTAL GENERAL A COBRAR</td><td class="r">${fmtUSD(tg)}</td></tr>
        </tfoot>
      </table></body></html>`
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(html); w.document.close(); w.focus()
    setTimeout(() => w.print(), 300)
  }

  // Estilos
  const _bl = '0.5px solid #e4ebf2'
  const thNum = { textAlign: 'right', padding: '7px 12px', fontWeight: 500, borderLeft: _bl }
  const cellP = { textAlign: 'right', padding: '6px 12px', color: '#185FA5', borderLeft: _bl }
  const cellD = { textAlign: 'right', padding: '6px 12px', fontWeight: 500, color: '#022847', borderLeft: _bl }
  const cellV = dev => ({ textAlign: 'right', padding: '6px 12px', color: dev ? '#A32D2D' : '#c9ced4', borderLeft: _bl })
  const cellA = aire => ({ textAlign: 'right', padding: '6px 16px', borderLeft: _bl, fontWeight: aire ? 600 : 400, color: aire > 0 ? '#B45309' : aire < 0 ? '#A32D2D' : '#c9ced4' })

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
        </div>

        {/* Sub-vistas: Materiales / Cobro por finca */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          {[['materiales', 'Materiales'], ['cobro', 'Cobro por finca']].map(([id, label]) => (
            <button key={id} onClick={() => setSubvista(id)}
              style={{ padding: '8px 16px', borderRadius: 8, border: subvista === id ? '1px solid #022847' : '0.5px solid #e5e7eb',
                background: subvista === id ? '#022847' : '#fff', color: subvista === id ? '#fff' : '#374151',
                fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>
              {label}
            </button>
          ))}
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
            <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Finca</label>
            <select value={filtroFinca} onChange={e => setFiltroFinca(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 13, minWidth: 200, background: '#fff' }}>
              <option value="">Todas las fincas</option>
              {fincasAguaje.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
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

        {subvista === 'materiales' && (loading ? (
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
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: '34%' }} /><col style={{ width: '16%' }} /><col style={{ width: '16%' }} /><col style={{ width: '16%' }} /><col style={{ width: '18%' }} />
              </colgroup>
              <thead>
                <tr style={{ background: '#eef4fa', color: '#0C447C' }}>
                  <th style={{ textAlign: 'left', padding: '7px 16px', fontWeight: 500 }}>Material</th>
                  <th style={thNum}>Planif.</th>
                  <th style={thNum}>Despach.</th>
                  <th style={thNum}>Devuelto</th>
                  <th style={{ ...thNum, paddingRight: 16 }}>Al aire</th>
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
                        <td colSpan={5} style={{ padding: '7px 16px', fontSize: 12, fontWeight: 500, color: '#022847' }}>
                          <span style={{ display: 'inline-block', width: 14, transform: abierto ? 'rotate(90deg)' : 'none' }}>▸</span>
                          <span style={{ marginLeft: 6 }}>{fmtFecha(fecha)}</span>
                          {!abierto && (
                            <span style={{ float: 'right', color: '#0C447C', fontWeight: 400 }}>
                              {rows.length} material{rows.length > 1 ? 'es' : ''}
                            </span>
                          )}
                        </td>
                      </tr>
                      {abierto && rows.map(m => {
                        const sinAire = m.key === 'fajas'
                        const aire = m.plan - m.desp - m.dev
                        return (
                        <tr key={fecha + m.key} style={{ borderTop: '0.5px solid #f0f0f0' }}>
                          <td style={{ padding: '6px 16px 6px 30px' }}>{m.label}</td>
                          <td style={cellP}>{m.plan ? fmtN(m.plan) : '·'}</td>
                          <td style={cellD}>{m.desp ? fmtN(m.desp) : '·'}</td>
                          <td style={cellV(m.dev)}>{m.dev ? fmtN(m.dev) : '—'}</td>
                          <td style={cellA(sinAire ? 0 : aire)}>{sinAire ? '—' : (aire ? fmtN(aire) : '0')}</td>
                        </tr>
                        )
                      })}
                    </Fragment>
                  )
                })}

                <tr style={{ background: '#064979' }}>
                  <td colSpan={5} style={{ padding: '9px 16px', fontSize: 13, fontWeight: 500, color: '#fff' }}>Σ  TOTAL FINAL — {nombreCliente}</td>
                </tr>
                {finalRows.filter(m => !filtroMaterial || m.key === filtroMaterial).map(m => {
                  const sinAire = m.key === 'fajas'
                  const aire = m.plan - m.desp - m.dev
                  return (
                  <tr key={'f' + m.key} style={{ background: '#f4f8fc', borderTop: '0.5px solid #e5e7eb' }}>
                    <td style={{ padding: '8px 16px', fontWeight: 500 }}>{m.label}</td>
                    <td style={{ ...cellP, padding: '8px 12px', fontWeight: 500 }}>{fmtN(m.plan)}</td>
                    <td style={{ ...cellD, padding: '8px 12px' }}>{fmtN(m.desp)}</td>
                    <td style={{ ...cellV(m.dev), padding: '8px 12px' }}>{m.dev ? fmtN(m.dev) : '—'}</td>
                    <td style={{ ...cellA(sinAire ? 0 : aire), padding: '8px 16px' }}>{sinAire ? '—' : (aire ? fmtN(aire) : '0')}</td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ))}

        {/* ── Panel: Cobro de devoluciones por finca ── */}
        {subvista === 'cobro' && (loading ? (
          <div style={{ padding: 60, textAlign: 'center', color: '#6b7280' }}>Cargando…</div>
        ) : cobroFincas.length === 0 ? (
          <div style={{ padding: 60, textAlign: 'center', color: '#6b7280', background: '#fff', borderRadius: 12, border: '1px solid #eee' }}>
            No hay devoluciones de bins ni sacos de hielo para cobrar en {aguajeSel ? `el aguaje ${aguajeSel.numero}` : 'este aguaje'}.
          </div>
        ) : (
          <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: 12, overflow: 'hidden' }}>
            <div style={{ background: '#022847', color: '#fff', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Cobro de devoluciones por finca</div>
                <div style={{ fontSize: 11.5, opacity: 0.85, marginTop: 3 }}>
                  {etiquetaAguaje} · Bins: lo devuelto × {fmtUSD(5)} · Sacos de hielo: lo no devuelto (al aire) × {fmtUSD(0.80)}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => exportarCobroPDF()}
                  style={{ padding: '7px 13px', borderRadius: 8, border: '1px solid #fff', background: '#fff', color: '#022847', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' }}>
                  PDF general
                </button>
              </div>
            </div>

            {cobroFincas.map(f => (
              <div key={f.id} style={{ borderTop: '1px solid #e5e7eb' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#e8f0f8', padding: '8px 16px', gap: 10, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: '#0C447C' }}>{f.nombre}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button onClick={() => exportarCobroPDF([f])}
                      style={{ padding: '4px 10px', borderRadius: 6, border: '0.5px solid #9db8d4', background: '#fff', color: '#0C447C', fontSize: 11.5, fontWeight: 500, cursor: 'pointer' }}>
                      PDF
                    </button>
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: '#022847', minWidth: 90, textAlign: 'right' }}>{fmtUSD(f.cobroFinca)}</span>
                  </div>
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, tableLayout: 'fixed' }}>
                  <colgroup>
                    <col style={{ width: '14%' }} /><col style={{ width: '20%' }} /><col style={{ width: '11%' }} /><col style={{ width: '11%' }} /><col style={{ width: '11%' }} /><col style={{ width: '11%' }} /><col style={{ width: '9%' }} /><col style={{ width: '13%' }} />
                  </colgroup>
                  <thead>
                    <tr style={{ background: '#eff4f9', color: '#0C447C' }}>
                      <th style={{ textAlign: 'left', padding: '5px 16px', fontWeight: 500 }}>Fecha</th>
                      <th style={{ textAlign: 'left', padding: '5px 12px', fontWeight: 500 }}>Material</th>
                      <th style={{ textAlign: 'right', padding: '5px 12px', fontWeight: 500 }}>Planif.</th>
                      <th style={{ textAlign: 'right', padding: '5px 12px', fontWeight: 500 }}>Despach.</th>
                      <th style={{ textAlign: 'right', padding: '5px 12px', fontWeight: 500 }}>Devuelto</th>
                      <th style={{ textAlign: 'right', padding: '5px 12px', fontWeight: 500 }}>Al aire</th>
                      <th style={{ textAlign: 'right', padding: '5px 12px', fontWeight: 500 }}>Tarifa</th>
                      <th style={{ textAlign: 'right', padding: '5px 16px', fontWeight: 500 }}>A cobrar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.filas.map(fl => fl.mats.map((m, i) => {
                      const drvDev = m.base === 'dev', drvAire = m.base === 'aire'
                      return (
                      <tr key={fl.fecha + m.key} style={{ borderTop: '0.5px solid #f0f2f5' }}>
                        <td style={{ padding: '5px 16px', color: '#374151' }}>{i === 0 ? fmtFecha(fl.fecha) : ''}</td>
                        <td style={{ padding: '5px 12px' }}>{m.label}</td>
                        <td style={{ textAlign: 'right', padding: '5px 12px', color: '#185FA5', borderLeft: _bl }}>{m.plan ? fmtN(m.plan) : '·'}</td>
                        <td style={{ textAlign: 'right', padding: '5px 12px', color: '#022847', borderLeft: _bl }}>{m.desp ? fmtN(m.desp) : '·'}</td>
                        <td style={{ textAlign: 'right', padding: '5px 12px', color: m.dev ? '#A32D2D' : '#c9ced4', borderLeft: _bl, fontWeight: drvDev ? 600 : 400, background: drvDev ? '#fdf4f4' : 'transparent' }}>{m.dev ? fmtN(m.dev) : '—'}</td>
                        <td style={{ textAlign: 'right', padding: '5px 12px', color: m.aire ? '#B45309' : '#c9ced4', borderLeft: _bl, fontWeight: drvAire ? 600 : 400, background: drvAire ? '#fdf6ec' : 'transparent' }}>{m.aire ? fmtN(m.aire) : '0'}</td>
                        <td style={{ textAlign: 'right', padding: '5px 12px', color: '#6b7280', borderLeft: _bl }}>{fmtUSD(m.tarifa)}</td>
                        <td style={{ textAlign: 'right', padding: '5px 16px', fontWeight: 600, color: m.cobro ? '#0C447C' : '#c9ced4', borderLeft: _bl }}>{m.cobro ? fmtUSD(m.cobro) : '—'}</td>
                      </tr>
                      )
                    }))}
                    <tr style={{ background: '#f4f8fc', borderTop: '0.5px solid #d3e2f0' }}>
                      <td colSpan={2} style={{ padding: '6px 16px', fontWeight: 600, color: '#0C447C' }}>Subtotal {f.nombre}</td>
                      <td colSpan={4} style={{ textAlign: 'right', padding: '6px 12px', fontSize: 12, color: '#0C447C' }}>{f.devBins} bins dev. · {f.devSacos} sacos al aire</td>
                      <td></td>
                      <td style={{ textAlign: 'right', padding: '6px 16px', fontWeight: 700, color: '#022847' }}>{fmtUSD(f.cobroFinca)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}

            {/* Totales generales */}
            <div style={{ borderTop: '2px solid #022847' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 16px', background: '#eef4fa', fontSize: 13 }}>
                <span style={{ color: '#0C447C' }}>Total bins devueltos: <b>{fmtN(totBinsDev)}</b> × {fmtUSD(5)}</span>
                <span style={{ fontWeight: 600, color: '#0C447C' }}>{fmtUSD(totBinsDev * 5)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 16px', background: '#f4f8fc', fontSize: 13, borderTop: '0.5px solid #e5e7eb' }}>
                <span style={{ color: '#0C447C' }}>Total sacos de hielo al aire (no devueltos): <b>{fmtN(totSacosDev)}</b> × {fmtUSD(0.80)}</span>
                <span style={{ fontWeight: 600, color: '#0C447C' }}>{fmtUSD(totSacosDev * 0.80)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#022847', color: '#fff', padding: '11px 16px' }}>
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>Σ  TOTAL GENERAL A COBRAR{filtroFinca ? '' : ' — todas las fincas'}</span>
                <span style={{ fontSize: 16, fontWeight: 700 }}>{fmtUSD(cobroTotalGeneral)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
