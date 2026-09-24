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

// Control de Sellos: solo sellos + fajas, con devuelto y dañado.
const SELLOS_CAMPOS = [
  { label: 'Sellos cable',    key: 'sellos_cable',    dev: 'sellos_cable_devueltos',    dan: 'sellos_cable_danados',    porBin: 4,    desde: 'maritimo' },
  { label: 'Sellos plástico', key: 'sellos_plastico', dev: 'sellos_plastico_devueltos', dan: 'sellos_plastico_danados', porBin: 4,    desde: 'maritimo' },
  { label: 'Sellos botella',  key: 'sello_botella',   dev: 'sellos_botella_devueltos',  dan: 'sellos_botella_danados',  porBin: null, desde: 'maritimo' },
  { label: 'Fajas',           key: 'fajas',           dev: 'fajas_devueltas',           dan: 'fajas_danadas',           porBin: null, desde: 'terrestre', utilBruto: true },
]

// Cobro de devoluciones a las fincas: solo Bins y Sacos de hielo.
// base: 'dev' = se cobra lo devuelto · 'aire' = se cobra lo no devuelto (planif − despach − devuelto)
const COBRO_CAMPOS = [
  { label: 'Bins',             key: 'bins_total',     tarifa: 5,    base: 'dev' },
  { label: 'Sacos de hielo',   key: 'sacos_hielo',    tarifa: 0.80, base: 'aire' },
  { label: 'Sellos cable',     key: 'sellos_cable',   tarifa: 0.28, base: 'aire' },
  { label: 'Sellos plástico',  key: 'sellos_plastico', tarifa: 0.11, base: 'aire' },
  { label: 'Sellos botella',   key: 'sello_botella',  tarifa: 0.42, base: 'aire' },
  { label: 'Fajas',            key: 'fajas',          tarifa: 0.11, base: 'aire' },
]

// Cobro de MATERIALES EXTERNOS (material puesto por CostaMarket en despachos externos). Se cobra al cliente.
// A cobrar = (entregado − devuelto) × tarifa. Tarifa editable por cliente/aguaje.
const MAT_EXT_COBRO = [
  { key: 'sacos_hielo',     label: 'Sacos de hielo',  ent: 'sacos_hielo_entregado',     dev: 'sacos_hielo_devuelto',  dan: 'sacos_hielo_danado',     danCobra: 'sacos_hielo_danado_cobra',     tcol: 'sacos_hielo',     def: 0.80 },
  { key: 'sellos_cable',    label: 'Sellos cable',    ent: 'sellos_cable_entregado',    dev: 'sellos_cable_devuelto', dan: 'sellos_cable_danado',    danCobra: 'sellos_cable_danado_cobra',    tcol: 'sellos_cable',    def: 0.28 },
  { key: 'sellos_plastico', label: 'Sellos plástico', ent: 'sellos_plastico_entregado', dev: 'sellos_plastico_devuelto', dan: 'sellos_plastico_danado', danCobra: 'sellos_plastico_danado_cobra', tcol: 'sellos_plastico', def: 0.11 },
  { key: 'sello_botella',   label: 'Sellos botella',  ent: 'sellos_botella_entregado',  dev: 'sellos_botella_devuelto', dan: 'sellos_botella_danado',  danCobra: 'sellos_botella_danado_cobra',  tcol: 'sellos_botella',  def: 0.42 },
  { key: 'meta',            label: 'Metabisulfito',   ent: 'meta_entregado',            dev: 'meta_devuelto',         dan: 'meta_danado',            danCobra: 'meta_danado_cobra',            tcol: 'meta',            def: 0 },
  { key: 'sal',             label: 'Sal',             ent: 'sal_entregada',             dev: 'sal_devuelta',          dan: 'sal_danado',             danCobra: 'sal_danado_cobra',             tcol: 'sal',             def: 0 },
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

// Descarga un .xls real (tabla HTML) para que Excel lo abra con columnas y números, sin líos de comas/punto y coma.
const _xlsDL = (rows, name) => {
  const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const isNum = v => v !== '' && v !== null && v !== undefined && typeof v !== 'boolean' && String(v).trim() !== '' && !isNaN(v)
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 1)
  const body = rows.map(r => {
    if (!r.length) return '<tr><td>&nbsp;</td></tr>'
    if (r.length === 1) return `<tr><td colspan="${maxCols}" style="background:#022847;color:#fff;font-weight:bold;padding:6px 8px;font-size:13px">${esc(r[0])}</td></tr>`
    const esHeader = r.every(c => !isNum(c)) && r.filter(c => c !== '').length > 1
    const esTotal = String(r[0]).toUpperCase().startsWith('TOTAL')
    return '<tr>' + r.map(c => {
      const st = `border:0.5px solid #d0d7de;padding:4px 8px;${isNum(c) ? 'text-align:right;' : ''}${esHeader ? 'background:#dbe7f3;font-weight:bold;' : ''}${esTotal ? 'background:#eaf1f9;font-weight:bold;' : ''}`
      return `<td style="${st}">${esc(c)}</td>`
    }).join('') + '</tr>'
  }).join('')
  const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>table{border-collapse:collapse;font-family:Arial;font-size:11px}</style></head><body><table>${body}</table></body></html>`
  const blob = new Blob(['﻿' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name.replace(/\.csv$/i, '') + '.xls'; a.click()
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
  const [devFincaData, setDevFincaData] = useState([])
  const [matExtData, setMatExtData] = useState([])
  const [tarifasExt, setTarifasExt] = useState([])
  const [invAgSel, setInvAgSel] = useState(null)      // Control de Sellos: ids de aguajes a combinar (null = solo el aguaje actual)
  const [invMultiData, setInvMultiData] = useState(null) // datos combinados de esos aguajes
  const [invAgDrop, setInvAgDrop] = useState(false)
  const [invAgEdit, setInvAgEdit] = useState(null)    // en modo combinado: a qué aguaje se agregan entradas/físico/fecha
  const [invMultiRefresh, setInvMultiRefresh] = useState(0) // fuerza recargar los datos combinados tras editar
  const [fincasMap, setFincasMap] = useState({})
  const [filtroCliente, setFiltroCliente] = useState('')
  const [filtroFinca, setFiltroFinca] = useState('')
  const [filtroMaterial, setFiltroMaterial] = useState([])   // lista de keys; vacío = todos
  const [filtroMatDrop, setFiltroMatDrop] = useState(false)
  const [cobroExtBase, setCobroExtBase] = useState('aire')   // 'aire' = entregado−devuelto (lo usado) · 'entregado' = todo lo entregado
  const matFiltrado = k => filtroMaterial.length === 0 || filtroMaterial.includes(k)
  const [colapsadas, setColapsadas] = useState({})
  const [subvista, setSubvista] = useState('materiales')
  const [loading, setLoading] = useState(true)
  // Control de Sellos
  const [matSel, setMatSel] = useState(SELLOS_CAMPOS.map(c => c.key))
  const [matDropOpen, setMatDropOpen] = useState(false)
  const [invDesde, setInvDesde] = useState('')
  const [invHasta, setInvHasta] = useState('')
  const [invFechasSel, setInvFechasSel] = useState(null)
  const [entradas, setEntradas] = useState([]) // { id, material_key, cantidad, nota }
  const [nuevaEntrada, setNuevaEntrada] = useState({}) // material_key -> cantidad
  const [fisico, setFisico] = useState({}) // material_key -> cantidad (conteo físico del aguaje)

  useEffect(() => { cargarInicial() }, [])
  useEffect(() => { if (aguajeId) cargarAguaje(aguajeId) }, [aguajeId])

  // Control de Sellos: carga combinada de varios aguajes (para cortes sumados).
  useEffect(() => {
    if (!invAgSel || !invAgSel.length) { setInvMultiData(null); return }
    let vivo = true
    ;(async () => {
      const [{ data: entr }, { data: fis }, { data: desps }] = await Promise.all([
        supabaseCL.from('sellos_entradas').select('material_key, cantidad').in('aguaje_id', invAgSel),
        supabaseCL.from('sellos_fisico').select('material_key, cantidad').in('aguaje_id', invAgSel),
        supabaseCL.from('despachos').select('id, fecha, cliente_id, tipo_despacho, clientes(id, nombre), fincas(id, nombre)').in('aguaje_id', invAgSel).limit(100000),
      ])
      if (!vivo) return
      const ids = (desps || []).map(d => d.id)
      let dt = [], g = []
      if (ids.length) {
        const [{ data: dtd }, { data: gd }] = await Promise.all([
          supabaseCL.from('despacho_transportistas').select('despacho_id, tipo, bins_total, sacos_hielo, sellos_cable, sellos_plastico, sello_botella, fajas, sellos_cable_devueltos, sellos_plastico_devueltos, sellos_botella_devueltos, fajas_devueltas, sellos_cable_danados, sellos_plastico_danados, sellos_botella_danados, fajas_danadas').in('despacho_id', ids).limit(100000),
          supabaseCL.from('guias').select('despacho_id, bins, lbs_programadas, lbs_recibidas').in('despacho_id', ids).limit(100000),
        ])
        dt = dtd || []; g = gd || []
      }
      const inicial = {}; (entr || []).forEach(e => { inicial[e.material_key] = (inicial[e.material_key] || 0) + (parseFloat(e.cantidad) || 0) })
      const fisico = {}; (fis || []).forEach(r => { fisico[r.material_key] = (fisico[r.material_key] || 0) + (parseFloat(r.cantidad) || 0) })
      if (vivo) setInvMultiData({ despachos: desps || [], dts: dt, guias: g, inicial, fisico })
    })()
    return () => { vivo = false }
  }, [invAgSel, invMultiRefresh])

  async function cargarInicial() {
    const { data: ags } = await supabaseCL.from('aguajes').select('*')
      .order('anio', { ascending: false }).order('numero', { ascending: false })
    setAguajes(ags || [])
    supabaseCL.from('fincas').select('id, nombre').then(({ data }) => {
      const m = {}; (data || []).forEach(f => { m[f.id] = f.nombre }); setFincasMap(m)
    })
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
    setFiltroMaterial([])
    setColapsadas({})
    setInvDesde(''); setInvHasta(''); setInvFechasSel(null)
    supabaseCL.from('sellos_entradas').select('id, material_key, cantidad, nota').eq('aguaje_id', id).order('creado_at')
      .then(({ data }) => setEntradas(data || []))
    supabaseCL.from('sellos_fisico').select('material_key, cantidad').eq('aguaje_id', id)
      .then(({ data }) => { const m = {}; (data || []).forEach(r => { m[r.material_key] = r.cantidad }); setFisico(m) })
    // Materiales externos (material puesto por CostaMarket en despachos externos) + sus tarifas por cliente.
    supabaseCL.from('materiales_externos').select('*, despachos!inner(cliente_id, fecha, aguaje_id, clientes(nombre))').eq('despachos.aguaje_id', id)
      .then(({ data }) => setMatExtData(data || []))
    supabaseCL.from('tarifas_materiales_externos').select('*').eq('aguaje_id', id)
      .then(({ data }) => setTarifasExt(data || []))
    const { data: desps } = await supabaseCL.from('despachos')
      .select('id, fecha, cliente_id, tipo_despacho, clientes(id, nombre), fincas(id, nombre)')
      .eq('aguaje_id', id).order('fecha').limit(100000)
    setDespachos(desps || [])
    if (desps?.length) {
      const ids = desps.map(d => d.id)
      const [{ data: dt }, { data: g }, { data: df }] = await Promise.all([
        supabaseCL.from('despacho_transportistas')
          .select('despacho_id, tipo, finca_id, bins_total, bins_devueltos, sacos_hielo, sacos_hielo_devueltos, sellos_cable, sellos_cable_devueltos, sellos_cable_danados, sellos_plastico, sellos_plastico_devueltos, sellos_plastico_danados, sello_botella, sellos_botella_devueltos, sellos_botella_danados, fajas, fajas_devueltas, fajas_danadas, kavetas_caladas, kavetas_caladas_devueltas, kavetas_conicas, kavetas_conicas_devueltas, meta_entregado, meta_devuelto, sal_entregada, sal_devuelta')
          .in('despacho_id', ids).limit(100000),
        supabaseCL.from('guias').select('despacho_id, finca_id, bins, lbs_programadas, lbs_recibidas').in('despacho_id', ids).limit(100000),
        supabaseCL.from('devoluciones_finca').select('despacho_id, finca_id, bins_devueltos, sacos_hielo_devueltos, sellos_cable_devueltos, sellos_plastico_devueltos, sellos_botella_devueltos, fajas_devueltas, sacos_hielo_usado, sellos_cable_usado, sellos_plastico_usado, sello_botella_usado, fajas_usado, sellos_cable_danados, sellos_plastico_danados, sellos_botella_danados, fajas_danadas').in('despacho_id', ids).limit(100000),
      ])
      setDts(dt || [])
      setDevFincaData(df || [])
      setGuias(g || [])
    } else {
      setDts([]); setGuias([]); setDevFincaData([])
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
      d.tipo_despacho !== 'externo' &&   // los externos van SOLO en su carril (Cobro externos + "+N ext" en sellos)
      (!filtroCliente || d.cliente_id === filtroCliente) &&
      (!filtroFinca || d.fincas?.id === filtroFinca)),
    [despachos, filtroCliente, filtroFinca]
  )

  const { porFecha, finalRows, cobroFincas, cobroTotalGeneral, cobroTotales } = useMemo(() => {
    const cobroCampos = COBRO_CAMPOS.filter(c => matFiltrado(c.key))
    // El reparto por finca aplica desde el aguaje 18 (2026) en adelante; los anteriores quedan como siempre.
    const _agSel = aguajes.find(a => a.id === aguajeId)
    const nuevoAguaje = !!_agSel && (Number(_agSel.anio) > 2026 || (Number(_agSel.anio) === 2026 && Number(_agSel.numero) >= 18))
    // Reparto entero (mayor resto) de un total entre fincas según un peso; suma exacta sin decimales.
    const reparte = (total, ids, peso) => {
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
    // El cobro se calcula sobre TODOS los despachos del cliente (sin filtrar por finca principal),
    // porque un despacho puede llevar varias fincas. El filtro de finca se aplica luego a las tarjetas.
    const despCobro = despachos.filter(d => !filtroCliente || d.cliente_id === filtroCliente)
    // Pre-cálculo por despacho: plan (carro marítimo), desp (terrestre / guías para bins), dev (terrestre devueltos)
    const calc = {}
    despCobro.forEach(d => {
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
    // Exacto por finca cuando el despacho tiene detalle en devoluciones_finca; si no, cae a la finca principal (como antes).
    const fMap = {}
    const nombreFinca = fid => fincasMap[fid] || (despFiltrados.find(d => d.fincas?.id === fid)?.fincas?.nombre) || 'Sin finca'
    const addFinca = (fid, fecha, key, plan, desp, dev, dan = 0) => {
      const id = fid || '_sin'
      if (!fMap[id]) fMap[id] = { id, nombre: fid ? nombreFinca(fid) : 'Sin finca', fechas: {} }
      const ff = fMap[id].fechas
      if (!ff[fecha]) ff[fecha] = {}
      const acc = ff[fecha][key] || (ff[fecha][key] = { plan: 0, desp: 0, dev: 0, dan: 0 })
      acc.plan += plan; acc.desp += desp; acc.dev += dev; acc.dan += dan
    }
    despCobro.forEach(d => {
      // Los despachos EXTERNOS (material puesto por CostaMarket) NO van al cobro por finca — tienen su propio reporte.
      if (d.tipo_despacho === 'externo') return
      const dfRows = devFincaData.filter(x => x.despacho_id === d.id)
      const carros = dts.filter(x => x.despacho_id === d.id && x.tipo === 'maritimo_carro')
      const gs = guias.filter(x => x.despacho_id === d.id)
      const fincasIds = [...new Set([...carros.map(c => c.finca_id).filter(Boolean), ...gs.map(g => g.finca_id).filter(Boolean), ...dfRows.map(r => r.finca_id).filter(Boolean)])]
      if (nuevoAguaje && fincasIds.length) {
        // Desde el 09/09/2026: reparto por finca (usado por finca + devoluciones por finca).
        cobroCampos.forEach(c => {
          const planF = {}; fincasIds.forEach(fid => { planF[fid] = carros.filter(x => x.finca_id === fid).reduce((s, x) => s + (parseInt(x[c.key]) || 0), 0) })
          const devCol = { bins_total: 'bins_devueltos', sacos_hielo: 'sacos_hielo_devueltos', sellos_cable: 'sellos_cable_devueltos', sellos_plastico: 'sellos_plastico_devueltos', sello_botella: 'sellos_botella_devueltos', fajas: 'fajas_devueltas' }[c.key]
          const usoCol = { sacos_hielo: 'sacos_hielo_usado', sellos_cable: 'sellos_cable_usado', sellos_plastico: 'sellos_plastico_usado', sello_botella: 'sello_botella_usado', fajas: 'fajas_usado' }[c.key]
          const danCol = { sellos_cable: 'sellos_cable_danados', sellos_plastico: 'sellos_plastico_danados', sello_botella: 'sellos_botella_danados', fajas: 'fajas_danadas' }[c.key]
          // Suma TODAS las filas por finca (un despacho puede tener varios transportistas de la misma finca).
          const usoF = fid => usoCol ? dfRows.filter(r => r.finca_id === fid).reduce((s, r) => s + (parseInt(r[usoCol]) || 0), 0) : 0
          const devF = fid => dfRows.filter(r => r.finca_id === fid).reduce((s, r) => s + (parseInt(r[devCol]) || 0), 0)
          const danF = fid => danCol ? dfRows.filter(r => r.finca_id === fid).reduce((s, r) => s + (parseInt(r[danCol]) || 0), 0) : 0
          if (c.key === 'bins_total') {
            fincasIds.forEach(fid => addFinca(fid, d.fecha, c.key, planF[fid], gs.filter(g => g.finca_id === fid).reduce((s, g) => s + (parseInt(g.bins) || 0), 0), devF(fid), 0))
          } else {
            fincasIds.forEach(fid => addFinca(fid, d.fecha, c.key, planF[fid], usoF(fid), devF(fid), danF(fid)))
          }
        })
      } else {
        // Despachos anteriores al 09/09/2026 (o sin finca): cobro de siempre, a la finca principal, con el devuelto del terrestre.
        cobroCampos.forEach(c => { const v = calc[d.id][c.key]; addFinca(d.fincas?.id, d.fecha, c.key, v.plan, v.desp, v.dev) })
      }
    })
    const cobroFincas = Object.values(fMap).filter(f => !filtroFinca || f.id === filtroFinca).map(f => {
      const fechas = Object.keys(f.fechas).sort()
      let cobroFinca = 0
      const cobrablePorMat = {}
      const filas = fechas.map(fe => {
        const mats = cobroCampos.map(c => {
          const v = f.fechas[fe][c.key] || { plan: 0, desp: 0, dev: 0 }
          // Al aire (no devuelto) = Planificado − Despachado − Devuelto − Dañado (mínimo 0). En aguajes viejos, dañado = 0.
          const aire = Math.max(0, v.plan - v.desp - v.dev - (v.dan || 0))
          const cobrable = c.base === 'aire' ? aire : v.dev
          const cobro = cobrable * c.tarifa
          cobrablePorMat[c.key] = (cobrablePorMat[c.key] || 0) + cobrable
          cobroFinca += cobro
          return { key: c.key, label: c.label, tarifa: c.tarifa, base: c.base, plan: v.plan, desp: v.desp, dev: v.dev, aire, cobrable, cobro }
        }).filter(m => m.plan || m.desp || m.dev)
        return { fecha: fe, mats }
      }).filter(fl => fl.mats.length)
      return { ...f, filas, cobroFinca, cobrablePorMat }
    }).filter(f => f.cobroFinca > 0).sort((a, b) => b.cobroFinca - a.cobroFinca)
    const cobroTotalGeneral = cobroFincas.reduce((s, f) => s + f.cobroFinca, 0)

    const cobroTotales = cobroCampos.map(c => ({
      key: c.key, label: c.label, tarifa: c.tarifa, base: c.base,
      cantidad: cobroFincas.reduce((s, f) => s + (f.cobrablePorMat[c.key] || 0), 0),
    })).filter(t => t.cantidad > 0)

    return { porFecha, finalRows, cobroFincas, cobroTotalGeneral, cobroTotales }
  }, [despFiltrados, dts, guias, devFincaData, fincasMap, filtroMaterial, aguajes, aguajeId])

  // ── Inventario ──
  // Base activa del Control de Sellos: uno o varios aguajes combinados. Un solo control (invAgSel).
  const invUsaMulti = !!(invAgSel && invAgSel.length && invMultiData)
  const invDespsBase = invUsaMulti ? invMultiData.despachos.filter(d => d.tipo_despacho !== 'externo') : despFiltrados
  const invFechasDisp = useMemo(() => [...new Set(invDespsBase.map(d => d.fecha))].sort(), [invDespsBase])
  const invFechasActivas = useMemo(
    () => (invFechasSel && invFechasSel.size) ? invFechasDisp.filter(f => invFechasSel.has(f)) : invFechasDisp,
    [invFechasDisp, invFechasSel]
  )
  const invHayCorte = invFechasActivas.length > 0 && invFechasActivas.length < invFechasDisp.length

  // Cálculo del cuadre de sellos, reutilizable (para un aguaje o varios combinados).
  const calcInv = (desps, dtsArg, guiasArg) => {
    const rows = desps.map(d => {
      const gs = guiasArg.filter(g => g.despacho_id === d.id)
      const terr = dtsArg.filter(x => x.despacho_id === d.id && x.tipo === 'terrestre')
      const carros = dtsArg.filter(x => x.despacho_id === d.id && x.tipo === 'maritimo_carro')
      const lbs_prog = gs.reduce((s, g) => s + (parseFloat(g.lbs_programadas) || 0), 0)
      const lbs_recib = gs.reduce((s, g) => s + (parseFloat(g.lbs_recibidas) || 0), 0)
      // Bins con producto = los que van con el transporte terrestre (los mismos que se le pagan al transportista).
      const bins = terr.reduce((s, x) => s + (parseInt(x.bins_total) || 0), 0)
      const mats = {}
      matSel.forEach(k => {
        const c = SELLOS_CAMPOS.find(x => x.key === k)
        // Despachado (columna) = siempre lo del marítimo (carros). El terrestre se usa para fajas (lo que realmente salió).
        const despMar = carros.reduce((s, x) => s + (parseInt(x[c.key]) || 0), 0)
        const despTer = terr.reduce((s, x) => s + (parseInt(x[c.key]) || 0), 0)
        const desp = despMar
        const dev = terr.reduce((s, x) => s + (parseInt(x[c.dev]) || 0), 0)
        const dan = terr.reduce((s, x) => s + (parseInt(x[c.dan]) || 0), 0)
        // Cable y plástico son excluyentes. Un despacho es "provisional" hasta que tenga terrestre con producto (bins > 0).
        // salida = lo que realmente descuenta del saldo (Saldo = Inicial − salida + Devuelto).
        let util, faltante, provisional = false, salida
        if (c.porBin) {
          if (desp === 0) { util = dan; faltante = null; salida = 0 }                                  // ese material no se despachó (excluyente)
          else if (bins > 0) { util = bins * c.porBin + dan; faltante = dev - (desp - util); salida = desp } // real: terrestre con producto
          else { util = desp; faltante = null; provisional = true; salida = desp }                    // provisional: todo lo despachado se asume utilizado
        } else if (c.utilBruto) {
          // Fajas: Despachado = marítimo (plan), Utilizado = terrestre (lo que salió con el camión). Saldo descuenta por el terrestre.
          util = despTer + dan; faltante = null; salida = despTer
        } else {
          util = desp - dev + dan; faltante = null; salida = desp
        }
        mats[k] = { desp, dev, dan, bins: (c.porBin && desp > 0 && bins > 0) ? bins : null, util, faltante, provisional, salida }
      })
      return { id: d.id, fecha: d.fecha, cliente: d.clientes?.nombre || '', finca: d.fincas?.nombre || '', lbs_prog, lbs_recib, dif: lbs_recib - lbs_prog, bins, mats }
    })
    const tot = { lbs_prog: 0, lbs_recib: 0, bins: 0, mats: {} }
    matSel.forEach(k => tot.mats[k] = { desp: 0, dev: 0, dan: 0, bins: 0, util: 0, utilProv: 0, salida: 0, faltante: null })
    rows.forEach(r => {
      tot.lbs_prog += r.lbs_prog; tot.lbs_recib += r.lbs_recib; tot.bins += r.bins
      matSel.forEach(k => { const m = r.mats[k]; const t = tot.mats[k]; t.desp += m.desp; t.dev += m.dev; t.dan += m.dan; t.bins += (m.bins || 0); t.util += m.util; t.salida += m.salida; if (m.provisional) t.utilProv += m.util })
    })
    matSel.forEach(k => {
      const c = SELLOS_CAMPOS.find(x => x.key === k); const t = tot.mats[k]
      // Faltante total solo si ya hay algún despacho real (con bins de producto). Los provisionales aportan 0 (desp − util = 0).
      t.faltante = (c.porBin && t.desp > 0 && t.bins > 0) ? t.dev - (t.desp - t.util) : null
      if (!c.porBin || t.desp === 0 || t.bins === 0) t.bins = null
    })
    tot.dif = tot.lbs_recib - tot.lbs_prog
    return { rows, tot }
  }
  const inv = useMemo(() => {
    const activas = new Set(invFechasActivas)
    const desps = invDespsBase.filter(d => activas.has(d.fecha))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.clientes?.nombre || '').localeCompare(b.clientes?.nombre || ''))
    const dtsA = invUsaMulti ? invMultiData.dts : dts
    const guiasA = invUsaMulti ? invMultiData.guias : guias
    return calcInv(desps, dtsA, guiasA)
  }, [invDespsBase, invUsaMulti, invMultiData, guias, dts, matSel, invFechasActivas])

  // Inicial (entradas) por material del aguaje
  const inicialPorMat = useMemo(() => {
    const m = {}
    entradas.forEach(e => { m[e.material_key] = (m[e.material_key] || 0) + (parseFloat(e.cantidad) || 0) })
    return m
  }, [entradas])

  // ── Cobro de materiales externos (al cliente) ──
  const tarifaExtDe = (cid, tcol, def) => {
    const t = tarifasExt.find(x => x.cliente_id === cid)
    const v = t?.[tcol]
    return (v === null || v === undefined || v === '') ? def : parseFloat(v)
  }
  const cobroExt = useMemo(() => {
    const porCliente = {}
    matExtData.forEach(r => {
      const cid = r.despachos?.cliente_id
      const nombre = r.despachos?.clientes?.nombre || 'Sin cliente'
      if (!porCliente[cid]) porCliente[cid] = { cliente_id: cid, nombre, mats: {}, nDesp: 0 }
      porCliente[cid].nDesp++
      MAT_EXT_COBRO.forEach(m => {
        const acc = porCliente[cid].mats[m.key] || (porCliente[cid].mats[m.key] = { ent: 0, dev: 0, dan: 0, danNoCobra: 0 })
        const ent = parseFloat(r[m.ent]) || 0, dev = parseFloat(r[m.dev]) || 0, dan = parseFloat(r[m.dan]) || 0
        acc.ent += ent; acc.dev += dev; acc.dan += dan
        if (!r[m.danCobra]) acc.danNoCobra += dan  // el dañado no marcado "cobrar" no entra al cobro
      })
    })
    let totalGeneral = 0
    const clientes = Object.values(porCliente)
      .filter(c => !filtroCliente || c.cliente_id === filtroCliente)
      .map(c => {
        let totalCliente = 0
        const filas = MAT_EXT_COBRO.filter(m => matFiltrado(m.key)).map(m => {
          const { ent, dev, dan, danNoCobra } = c.mats[m.key] || { ent: 0, dev: 0, dan: 0, danNoCobra: 0 }
          const aire = Math.max(0, ent - dev)                       // no devuelto (incluye dañado)
          // Base de cobro: 'aire' = entregado − devuelto (lo usado) · 'entregado' = todo lo entregado. El dañado no marcado no se cobra.
          const cobrable = cobroExtBase === 'entregado'
            ? Math.max(0, ent - danNoCobra)
            : Math.max(0, ent - dev - danNoCobra)
          const tarifa = tarifaExtDe(c.cliente_id, m.tcol, m.def)
          const cobro = cobrable * tarifa
          totalCliente += cobro
          return { ...m, ent, dev, dan, aire, cobrable, tarifa, cobro }
        }).filter(f => f.ent || f.dev || f.dan)
        totalGeneral += totalCliente
        return { ...c, filas, totalCliente }
      }).filter(c => c.filas.length).sort((a, b) => b.totalCliente - a.totalCliente)
    return { clientes, totalGeneral }
  }, [matExtData, tarifasExt, filtroMaterial, filtroCliente, cobroExtBase])

  // Aporte de los materiales externos al inventario (Control de Sellos): descuentan el mismo stock, marcados aparte.
  const extInv = useMemo(() => {
    const cols = {
      sellos_cable:    { ent: 'sellos_cable_entregado',    dev: 'sellos_cable_devuelto' },
      sellos_plastico: { ent: 'sellos_plastico_entregado', dev: 'sellos_plastico_devuelto' },
      sello_botella:   { ent: 'sellos_botella_entregado',  dev: 'sellos_botella_devuelto' },
    }
    const map = {}
    const rows = matExtData.filter(r => !filtroCliente || r.despachos?.cliente_id === filtroCliente)
    Object.entries(cols).forEach(([k, c]) => {
      map[k] = { desp: 0, dev: 0 }
      rows.forEach(r => { map[k].desp += parseFloat(r[c.ent]) || 0; map[k].dev += parseFloat(r[c.dev]) || 0 })
    })
    return map
  }, [matExtData, filtroCliente])

  // Vista de materiales externos para la pestaña "Materiales" (Planificado marítimo vs Entregado/Devuelto/Al aire).
  const matExtMateriales = useMemo(() => {
    const rows = matExtData.filter(r => !filtroCliente || r.despachos?.cliente_id === filtroCliente)
    if (!rows.length) return null
    const despIds = new Set(rows.map(r => r.despacho_id))
    const planCol = { sacos_hielo: 'sacos_hielo', sellos_cable: 'sellos_cable', sellos_plastico: 'sellos_plastico', sello_botella: 'sello_botella', meta: 'meta_entregado', sal: 'sal_entregada' }
    const carros = dts.filter(x => despIds.has(x.despacho_id) && x.tipo === 'maritimo_carro')
    // Llave interna equivalente (para sumar en la misma fila del material)
    const ikeyMap = { sacos_hielo: 'sacos_hielo', sellos_cable: 'sellos_cable', sellos_plastico: 'sellos_plastico', sello_botella: 'sello_botella', meta: 'meta_entregado', sal: 'sal_entregada' }
    const filas = MAT_EXT_COBRO.map(m => {
      const plan = carros.reduce((s, x) => s + (parseInt(x[planCol[m.key]]) || 0), 0)
      const desp = rows.reduce((s, r) => s + (parseFloat(r[m.ent]) || 0), 0)
      const dev = rows.reduce((s, r) => s + (parseFloat(r[m.dev]) || 0), 0)
      const dan = rows.reduce((s, r) => s + (parseFloat(r[m.dan]) || 0), 0)
      return { ikey: ikeyMap[m.key], label: m.label, plan, desp, dev, dan, aire: plan - desp - dev - dan }
    }).filter(f => f.plan || f.desp || f.dev || f.dan)
    return filas.length ? filas : null
  }, [matExtData, dts, filtroCliente])

  // TOTAL FINAL con el material externo SUMADO en la misma fila (badge "ext"), y filas que solo son externas.
  const finalRowsConExt = useMemo(() => {
    const extMap = {}
    ;(matExtMateriales || []).forEach(f => { extMap[f.ikey] = f })
    const usados = new Set()
    const merged = finalRows.map(m => {
      const e = extMap[m.key]; usados.add(m.key)
      if (!e) return { ...m, dan: 0, ext: null }
      return { ...m, plan: m.plan + e.plan, desp: m.desp + e.desp, dev: m.dev + e.dev, dan: e.dan, ext: e }
    })
    ;(matExtMateriales || []).forEach(f => {
      if (!usados.has(f.ikey)) merged.push({ key: f.ikey, label: f.label, plan: f.plan, desp: f.desp, dev: f.dev, dan: f.dan, ext: f, soloExt: true })
    })
    return merged
  }, [finalRows, matExtMateriales])

  async function guardarTarifaExt(clienteId, tcol, valor) {
    const v = valor === '' ? 0 : (parseFloat(valor) || 0)
    const existente = tarifasExt.find(t => t.cliente_id === clienteId)
    if (existente?.id) {
      await supabaseCL.from('tarifas_materiales_externos').update({ [tcol]: v }).eq('id', existente.id)
      setTarifasExt(prev => prev.map(t => t.id === existente.id ? { ...t, [tcol]: v } : t))
    } else {
      const { data } = await supabaseCL.from('tarifas_materiales_externos')
        .insert({ aguaje_id: aguajeId, cliente_id: clienteId, [tcol]: v }).select().single()
      if (data) setTarifasExt(prev => [...prev, data])
    }
  }

  async function agregarEntrada(materialKey, agId = aguajeId) {
    const cantidad = parseFloat(nuevaEntrada[materialKey]) || 0
    if (!cantidad) return
    const { data } = await supabaseCL.from('sellos_entradas')
      .insert({ aguaje_id: agId, material_key: materialKey, cantidad }).select().single()
    if (data && agId === aguajeId) setEntradas(prev => [...prev, data])
    setNuevaEntrada(p => ({ ...p, [materialKey]: '' }))
    setInvMultiRefresh(n => n + 1)
  }
  async function quitarEntrada(id) {
    await supabaseCL.from('sellos_entradas').delete().eq('id', id)
    setEntradas(prev => prev.filter(e => e.id !== id))
    setInvMultiRefresh(n => n + 1)
  }
  async function guardarFisico(materialKey, valor, agId = aguajeId) {
    const cantidad = parseFloat(valor) || 0
    if (agId === aguajeId) setFisico(p => ({ ...p, [materialKey]: cantidad }))
    await supabaseCL.from('sellos_fisico').upsert(
      { aguaje_id: agId, material_key: materialKey, cantidad },
      { onConflict: 'aguaje_id,material_key' }
    )
    setInvMultiRefresh(n => n + 1)
  }
  async function guardarFechaConteo(fecha, agId = aguajeId) {
    const v = fecha || null
    setAguajes(prev => prev.map(a => a.id === agId ? { ...a, fecha_conteo_sellos: v } : a))
    const { error } = await supabaseCL.from('aguajes').update({ fecha_conteo_sellos: v }).eq('id', agId)
    if (error) alert('No se guardó la fecha: ' + error.message + '\\n\\n(¿Corriste el ALTER que agrega la columna fecha_conteo_sellos a aguajes?)')
  }

  function exportarInventarioPDF(invData, matCols, ddmm) {
    const ag = aguajes.find(a => a.id === aguajeId)
    const cli = filtroCliente ? (clientesAguaje.find(c => c[0] === filtroCliente)?.[1] || '') : 'Todos los clientes'
    const fechas = invData.rows.map(r => r.fecha)
    const rango = fechas.length ? `${ddmm(fechas[0])} — ${ddmm(fechas[fechas.length - 1])}` : ''
    const th = (t, cs, st) => `<th${cs ? ` colspan="${cs}"` : ''}${st ? ` style="${st}"` : ''}>${t}</th>`
    const gb = i => i % 2 ? '#0b5566' : '#0e7490'
    const matHdr = matCols.map((c, i) => th(c.label.toUpperCase(), 5, `background:${gb(i)};border-left:2px solid #fff`)).join('')
    const matSub = matCols.map((c, i) => ['Desp.', 'Devu.', 'Dañad.', 'Util.', 'Falt.'].map((h, j) => `<th style="background:${gb(i)}${j === 0 ? ';border-left:2px solid #fff' : ''}">${h}</th>`).join('')).join('')
    const fFalt = f => f === null ? '—' : f > 0 ? '+' + f : String(f)
    const cFalt = f => f === null || f === 0 ? '#bbb' : f < 0 ? '#b91c1c' : '#0D6CB0'
    const filas = invData.rows.map((r, ri) => `<tr class="${ri % 2 ? 'alt' : ''}">
      <td>${ddmm(r.fecha)}</td><td>${r.cliente}</td><td class="fi">${r.finca}</td>
      <td class="r lb">${fmtN(r.lbs_prog)}</td><td class="r">${fmtN(r.lbs_recib)}</td><td class="r" style="color:${r.dif < 0 ? '#b91c1c' : '#15803d'}">${fmtN(r.dif)}</td>
      <td class="r" style="border-left:1.5px solid #dfe6ee;color:#0e7490;font-weight:bold">${fmtN(r.bins)}</td>
      ${matCols.map(c => { const m = r.mats[c.key]; return `<td class="r g">${m.desp || ''}</td><td class="r" style="color:${m.dev ? '#b91c1c' : '#bbb'}">${m.dev || 0}</td><td class="r" style="color:${m.dan ? '#b45309' : '#bbb'}">${m.dan || 0}</td><td class="r u"${m.provisional ? ' style="color:#9aa5b1;font-style:italic"' : ''}>${m.util}${m.provisional ? ' <span style="font-size:7px">pend</span>' : ''}</td><td class="r" style="color:${cFalt(m.faltante)}">${fFalt(m.faltante)}</td>` }).join('')}
    </tr>`).join('')
    const totm = matCols.map(c => { const m = invData.tot.mats[c.key]; return `<td class="r g">${m.desp}</td><td class="r">${m.dev}</td><td class="r">${m.dan}</td><td class="r u2">${m.util}</td><td class="r">${fFalt(m.faltante)}</td>` }).join('')
    const inicialHTML = matCols.map(c => `<tr><td>${c.label}</td><td class="r"><b>${fmtN(inicialPorMat[c.key] || 0)}</b></td></tr>`).join('')
    const cuadre = matCols.map(c => { const m = invData.tot.mats[c.key]; const ini = inicialPorMat[c.key] || 0; const saldo = ini - m.desp + m.dev; const fis = fisico[c.key]; const tf = fis !== undefined && fis !== ''; const desc = tf ? (parseFloat(fis) || 0) - saldo : null; const falt = m.faltante; return `<tr><td><b>${c.label}</b></td><td class="r"><b>${fmtN(ini)}</b></td><td class="r">${m.desp}</td><td class="r" style="color:#0e7490">${m.bins === null ? '—' : fmtN(m.bins)}</td><td class="r"><b>${m.util}</b>${m.utilProv ? ` <span style="font-size:8px;color:#9aa5b1">(${fmtN(m.utilProv)} pend)</span>` : ''}</td><td class="r" style="color:#15803d">${m.dev}</td><td class="r" style="font-weight:bold;color:${cFalt(falt)}">${falt === null ? '—' : falt > 0 ? '+' + fmtN(falt) : fmtN(falt)}</td><td class="r" style="font-weight:bold">${fmtN(saldo)}</td><td class="r">${tf ? fmtN(parseFloat(fis) || 0) : '—'}</td><td class="r" style="font-weight:bold;color:${desc === null ? '#999' : desc === 0 ? '#15803d' : '#b91c1c'}">${desc === null ? '—' : (desc > 0 ? '+' : '') + fmtN(desc)}</td></tr>` }).join('')
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Control de Sellos</title>
      <style>body{font-family:Arial,Helvetica,sans-serif;color:#1a2733;margin:22px;font-size:10px}
      h1{font-size:16px;color:#022847;margin:0 0 2px}.s{color:#5b6b7b;font-size:10px;margin:0 0 14px}
      .sec{font-size:11px;font-weight:bold;color:#022847;text-transform:uppercase;letter-spacing:.04em;margin:18px 0 6px;border-left:3px solid #0e7490;padding-left:8px}
      table{width:100%;border-collapse:collapse}
      th{background:#022847;color:#fff;padding:5px 6px;font-size:9px;font-weight:600}
      td{padding:4px 6px;border-bottom:0.5px solid #eef2f6}.r{text-align:right}.fi{color:#555}
      tr.alt td{background:#f7f9fb}td.g{border-left:1.5px solid #dfe6ee}td.lb{border-left:1.5px solid #dfe6ee;color:#185FA5}
      td.u{font-weight:bold;color:#0C447C;background:#eef4fa}tr.alt td.u{background:#e6eef8}
      tfoot td{background:#064979;color:#fff;font-weight:bold;font-size:10px}tfoot td.u2{background:#0C447C}
      .mini{width:auto}.mini th,.mini td{padding:4px 14px}
      @media print{@page{size:A4 landscape;margin:1cm}}</style></head><body>
      <h1>Control de Sellos — ${cli}</h1><p class="s">Aguaje #${ag?.numero} / ${ag?.anio}${rango ? ` · ${rango}` : ''}${ag?.fecha_conteo_sellos ? ` · Conteo físico: ${ddmm(ag.fecha_conteo_sellos)}` : ''}</p>
      <div class="sec">Inventario inicial (aguaje)</div>
      <table class="mini"><thead><tr><th>Material</th><th>Inicial + reposiciones</th></tr></thead><tbody>${inicialHTML}</tbody></table>
      <div class="sec">Detalle por despacho</div>
      <table><thead>
        <tr>${th('DESPACHO', 3)}${th('LIBRAS', 3, 'border-left:2px solid #fff')}${th('BINS', 1, 'border-left:2px solid #fff')}${matHdr}</tr>
        <tr>${['Fecha', 'Cliente', 'Finca'].map(h => th(h)).join('')}${['Prog.', 'Recib.', 'Dif.'].map((h, j) => `<th${j === 0 ? ' style="border-left:2px solid #fff"' : ''}>${h}</th>`).join('')}<th style="border-left:2px solid #fff">Prod.</th>${matSub}</tr>
      </thead><tbody>${filas}</tbody>
      <tfoot><tr><td colspan="3">TOTAL</td><td class="r">${fmtN(invData.tot.lbs_prog)}</td><td class="r">${fmtN(invData.tot.lbs_recib)}</td><td class="r">${fmtN(invData.tot.dif)}</td><td class="r">${fmtN(invData.tot.bins)}</td>${totm}</tr></tfoot>
      </table>
      <div class="sec">Cuadre de sellos · Utilizado = Bins × sellos/bin + Dañados · Faltante: rojo = no devolvieron todo, + azul = devolvieron de más, 0 = cuadra · Saldo = Inicial − Despachado + Devuelto · Descuadre = Físico − Saldo</div>
      <table><thead><tr>${['Material', 'Inicial', 'Despachado', 'Bins', 'Utilizado', 'Devuelto', 'Faltante', 'Saldo', 'Físico', 'Descuadre'].map(h => th(h)).join('')}</tr></thead><tbody>${cuadre}</tbody></table>
      </body></html>`
    const w = window.open('', '_blank'); if (!w) return
    w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 300)
  }

  function exportarMaterialesExcel() {
    const dd = f => f.split('T')[0].split('-').reverse().join('/')
    const rows = [[`Materiales — ${nombreCliente} — ${etiquetaAguaje}`], [], ['Fecha', 'Material', 'Planificado', 'Despachado', 'Devuelto', 'Al aire']]
    porFecha.forEach(({ fecha, mats }) => {
      mats.filter(m => matFiltrado(m.key)).forEach(m => {
        rows.push([dd(fecha), m.label, m.plan, m.desp, m.dev, m.key === 'fajas' ? '' : (m.plan - m.desp - m.dev)])
      })
    })
    rows.push([], [`TOTAL FINAL — ${nombreCliente}`])
    finalRows.filter(m => matFiltrado(m.key)).forEach(m => rows.push(['', m.label, m.plan, m.desp, m.dev, m.key === 'fajas' ? '' : (m.plan - m.desp - m.dev)]))
    _xlsDL(rows, `Materiales_${etiquetaAguaje.replace(/[^\w]+/g, '_')}`)
  }

  function exportarInventarioExcel(invData, matCols, ddmm) {
    const ag = aguajes.find(a => a.id === aguajeId)
    const cliTxt = filtroCliente ? (clientesAguaje.find(c => c[0] === filtroCliente)?.[1] || '') : 'Todos los clientes'
    const rows = [[`Control de Sellos — ${cliTxt} — Aguaje ${ag?.numero}/${ag?.anio}`], []]
    rows.push(['Inventario inicial + reposiciones'], ['Material', 'Inicial'])
    matCols.forEach(c => rows.push([c.label, inicialPorMat[c.key] || 0]))
    rows.push([], ['Detalle por despacho'])
    const head = ['Fecha', 'Cliente', 'Finca', 'Lbs Prog', 'Lbs Recib', 'Dif', 'Bins']
    matCols.forEach(c => head.push(`${c.label} Desp`, `${c.label} Devuel`, `${c.label} Dañad`, `${c.label} Utiliz`, `${c.label} Falt`))
    rows.push(head)
    invData.rows.forEach(r => {
      const row = [ddmm(r.fecha), r.cliente, r.finca, r.lbs_prog, r.lbs_recib, r.dif, r.bins]
      matCols.forEach(c => { const m = r.mats[c.key]; row.push(m.desp, m.dev, m.dan, m.util, m.faltante === null ? '' : m.faltante) })
      rows.push(row)
    })
    const totRow = ['TOTAL', '', '', invData.tot.lbs_prog, invData.tot.lbs_recib, invData.tot.dif, invData.tot.bins]
    matCols.forEach(c => { const m = invData.tot.mats[c.key]; totRow.push(m.desp, m.dev, m.dan, m.util, m.faltante === null ? '' : m.faltante) })
    rows.push(totRow, [], ['Cuadre de sellos'])
    rows.push(['Material', 'Inicial', 'Despachado', 'Bins', 'Utilizado', 'Devuelto', 'Faltante', 'Saldo', 'Físico', 'Descuadre'])
    matCols.forEach(c => {
      const m = invData.tot.mats[c.key]; const ini = inicialPorMat[c.key] || 0; const saldo = ini - m.desp + m.dev
      const fis = fisico[c.key]; const tf = fis !== undefined && fis !== ''
      rows.push([c.label, ini, m.desp, m.bins === null ? '' : m.bins, m.util, m.dev, m.faltante === null ? '' : m.faltante, saldo, tf ? (parseFloat(fis) || 0) : '', tf ? (parseFloat(fis) || 0) - saldo : ''])
    })
    _xlsDL(rows, `Control_de_sellos_${ag ? ag.numero + '_' + ag.anio : ''}`)
  }

  const toggle = f => setColapsadas(p => ({ ...p, [f]: !p[f] }))
  const aguajeSel = aguajes.find(a => a.id === aguajeId)
  const nombreCliente = filtroCliente ? (clientesAguaje.find(c => c[0] === filtroCliente)?.[1] || '') : 'Todos los clientes'
  const etiquetaAguaje = aguajeSel ? `Aguaje ${aguajeSel.numero} - ${aguajeSel.anio}` : 'aguaje'

  // ── Exportaciones del cobro por finca (una finca o todas) ──
  function exportarCobroExcel(lista = cobroFincas, sufijo = 'todas') {
    const tg = lista.reduce((s, f) => s + f.cobroFinca, 0)
    const rows = [['Cobro de devoluciones por finca', etiquetaAguaje]]
    rows.push(['Bins: devuelto × tarifa · Sacos y sellos: no devuelto (al aire) × tarifa'])
    rows.push([])
    rows.push(['Finca', 'Fecha', 'Material', 'Planificado', 'Despachado', 'Devuelto', 'Al aire', 'Tarifa', 'A cobrar'])
    lista.forEach(f => {
      f.filas.forEach(fl => fl.mats.forEach(m => {
        rows.push([f.nombre, fmtFecha(fl.fecha), m.label, m.plan, m.desp, m.dev, m.aire, _r2(m.tarifa), _r2(m.cobro)])
      }))
      cobroTotales.filter(t => (f.cobrablePorMat[t.key] || 0) > 0).forEach(t => {
        rows.push([`${f.nombre} — ${t.label} ${t.base === 'dev' ? 'devueltos' : 'no devueltos'}`, '', '', '', '', '', f.cobrablePorMat[t.key], _r2(t.tarifa), _r2(f.cobrablePorMat[t.key] * t.tarifa)])
      })
      rows.push([`${f.nombre} — Subtotal`, '', '', '', '', '', '', '', _r2(f.cobroFinca)])
      rows.push([])
    })
    cobroTotales.forEach(t => rows.push([`TOTAL ${t.label} ${t.base === 'dev' ? 'devueltos' : 'no devueltos'}`, '', '', '', '', '', t.cantidad, _r2(t.tarifa), _r2(t.cantidad * t.tarifa)]))
    rows.push(['TOTAL GENERAL A COBRAR', '', '', '', '', '', '', '', _r2(tg)])
    _xlsDL(rows, `Cobro_devoluciones_${sufijo}_${etiquetaAguaje.replace(/[^\w]+/g, '_')}`)
  }

  function exportarCobroPDF(lista = cobroFincas) {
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
      ${cobroTotales.filter(t => (f.cobrablePorMat[t.key] || 0) > 0).map(t => `<tr class="sb"><td colspan="7">${t.label} ${t.base === 'dev' ? 'devueltos' : 'no devueltos (al aire)'}: <b>${fmtN(f.cobrablePorMat[t.key])}</b> × ${fmtUSD(t.tarifa)}</td><td class="r">${fmtUSD(f.cobrablePorMat[t.key] * t.tarifa)}</td></tr>`).join('')}
      <tr class="sub"><td colspan="7">Subtotal ${f.nombre}</td><td class="r">${fmtUSD(f.cobroFinca)}</td></tr>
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
        tr.sb td{background:#f4f8fc;color:#0C447C;font-size:11px}
        tr.sub td{background:#e8f0f8;font-weight:bold;color:#022847;border-top:0.5px solid #d3e2f0}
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
          ${cobroTotales.map(t => `<tr class="t1"><td colspan="5">Total ${t.label.toLowerCase()} ${t.base === 'dev' ? 'devueltos' : 'no devueltos (al aire)'}</td><td class="r">${t.cantidad}</td><td class="r">${fmtUSD(t.tarifa)}</td><td class="r">${fmtUSD(t.cantidad * t.tarifa)}</td></tr>`).join('')}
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
          {[['materiales', 'Materiales'], ['cobro', 'Cobro por finca'], ['inventario', 'Control de Sellos'], ['cobro_ext', 'Cobro externos']].map(([id, label]) => (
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
          {subvista !== 'inventario' && (
          <div>
            <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Aguaje</label>
            <select value={aguajeId || ''} onChange={e => setAguajeId(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 13, minWidth: 160, background: '#fff' }}>
              {aguajes.map(a => (
                <option key={a.id} value={a.id}>Aguaje {a.numero} — {a.anio}{a.estado === 'borrador' || a.estado === 'reabierto' ? ' (activo)' : ''}</option>
              ))}
            </select>
          </div>
          )}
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
          {subvista !== 'inventario' && (
          <div style={{ position: 'relative' }}>
            <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Material</label>
            <button onClick={() => setFiltroMatDrop(o => !o)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 13, minWidth: 180, background: '#fff', textAlign: 'left', cursor: 'pointer', color: '#1a2733' }}>
              {filtroMaterial.length === 0 ? 'Todos los materiales' : `${filtroMaterial.length} material(es)`} ▾
            </button>
            {filtroMatDrop && (
              <div style={{ position: 'absolute', zIndex: 40, top: '100%', left: 0, marginTop: 4, background: '#fff', border: '1px solid #d1d5db', borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,0.15)', padding: 6, minWidth: 200, maxHeight: 300, overflowY: 'auto' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>
                  <input type="checkbox" checked={filtroMaterial.length === 0} onChange={() => setFiltroMaterial([])} /> Todos los materiales
                </label>
                {finalRows.map(m => (
                  <label key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', fontSize: 13, cursor: 'pointer' }}>
                    <input type="checkbox" checked={filtroMaterial.includes(m.key)} onChange={e => setFiltroMaterial(prev => e.target.checked ? [...prev, m.key] : prev.filter(x => x !== m.key))} />
                    {m.label}
                  </label>
                ))}
              </div>
            )}
          </div>
          )}
        </div>

        {subvista === 'materiales' && (loading ? (
          <div style={{ padding: 60, textAlign: 'center', color: '#6b7280' }}>Cargando materiales…</div>
        ) : (!finalRows.length && !matExtMateriales) ? (
          <div style={{ padding: 60, textAlign: 'center', color: '#6b7280', background: '#fff', borderRadius: 12, border: '1px solid #eee' }}>
            No hay materiales registrados para {nombreCliente} en {aguajeSel ? `el aguaje ${aguajeSel.numero}` : 'este aguaje'}.
          </div>
        ) : (
          <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: 12, overflow: 'hidden' }}>
            <div style={{ background: '#022847', color: '#fff', padding: '11px 16px', fontSize: 15, fontWeight: 500, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <span>{nombreCliente} · Aguaje {aguajeSel?.numero} — {aguajeSel?.anio}</span>
              <button onClick={exportarMaterialesExcel} style={{ padding: '7px 13px', borderRadius: 8, border: '1px solid #1E7C4B', background: '#1E7C4B', color: '#fff', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' }}>⬇ Excel</button>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: '28%' }} /><col style={{ width: '14%' }} /><col style={{ width: '14%' }} /><col style={{ width: '14%' }} /><col style={{ width: '14%' }} /><col style={{ width: '16%' }} />
              </colgroup>
              <thead>
                <tr style={{ background: '#eef4fa', color: '#0C447C' }}>
                  <th style={{ textAlign: 'left', padding: '7px 16px', fontWeight: 500 }}>Material</th>
                  <th style={thNum}>Planif.</th>
                  <th style={thNum}>Despach.</th>
                  <th style={thNum}>Devuelto</th>
                  <th style={thNum}>Dañado</th>
                  <th style={{ ...thNum, paddingRight: 16 }}>Al aire</th>
                </tr>
              </thead>
              <tbody>
                {porFecha.map(({ fecha, mats }) => {
                  const rows = mats.filter(m => matFiltrado(m.key))
                  if (!rows.length) return null
                  const abierto = !colapsadas[fecha]
                  return (
                    <Fragment key={fecha}>
                      <tr onClick={() => toggle(fecha)}
                        style={{ background: '#dfeaf5', cursor: 'pointer', borderTop: '1px solid #b9cde0' }}>
                        <td colSpan={6} style={{ padding: '7px 16px', fontSize: 12, fontWeight: 500, color: '#022847' }}>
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
                          <td style={{ textAlign: 'right', padding: '6px 12px', color: '#c9ced4' }}>—</td>
                          <td style={cellA(sinAire ? 0 : aire)}>{sinAire ? '—' : (aire ? fmtN(aire) : '0')}</td>
                        </tr>
                        )
                      })}
                    </Fragment>
                  )
                })}

                {!!finalRowsConExt.length && (
                <tr style={{ background: '#064979' }}>
                  <td colSpan={6} style={{ padding: '9px 16px', fontSize: 13, fontWeight: 500, color: '#fff' }}>Σ  TOTAL FINAL — {nombreCliente}</td>
                </tr>)}
                {finalRowsConExt.filter(m => matFiltrado(m.key)).map(m => {
                  const sinAire = m.key === 'fajas'
                  const aire = m.plan - m.desp - m.dev - (m.dan || 0)
                  const e = m.ext
                  return (
                  <tr key={'f' + m.key} style={{ background: '#f4f8fc', borderTop: '0.5px solid #e5e7eb' }}>
                    <td style={{ padding: '8px 16px', fontWeight: 500 }}>{m.label}
                      {e && <span style={{ fontSize: 9.5, background: '#EAF3DE', color: '#27500A', padding: '1px 6px', borderRadius: 20, fontWeight: 600, marginLeft: 6 }}>ext</span>}
                      {e && <div style={{ fontSize: 10, color: '#27500A', marginTop: 2 }}>incl. externo: entregó {fmtN(e.desp)}{e.dev ? `, dev ${fmtN(e.dev)}` : ''}{e.dan ? `, dañó ${fmtN(e.dan)}` : ''}</div>}
                    </td>
                    <td style={{ ...cellP, padding: '8px 12px', fontWeight: 500 }}>{fmtN(m.plan)}</td>
                    <td style={{ ...cellD, padding: '8px 12px' }}>{fmtN(m.desp)}</td>
                    <td style={{ ...cellV(m.dev), padding: '8px 12px' }}>{m.dev ? fmtN(m.dev) : '—'}</td>
                    <td style={{ textAlign: 'right', padding: '8px 12px', color: m.dan ? '#b45309' : '#c9ced4' }}>{m.dan ? fmtN(m.dan) : '—'}</td>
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
                  {etiquetaAguaje} · Bins: devuelto × {fmtUSD(5)} · Sacos y sellos: no devuelto (al aire) × su tarifa
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', position: 'relative' }}>
                <button onClick={() => exportarCobroExcel()}
                  style={{ padding: '7px 13px', borderRadius: 8, border: '1px solid #1E7C4B', background: '#1E7C4B', color: '#fff', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' }}>
                  ⬇ Excel
                </button>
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
                    {cobroTotales.filter(t => (f.cobrablePorMat[t.key] || 0) > 0).map((t, ti) => (
                      <tr key={t.key} style={{ background: ti % 2 ? '#f4f8fc' : '#eff4f9', borderTop: ti === 0 ? '0.5px solid #d3e2f0' : 'none' }}>
                        <td colSpan={7} style={{ padding: '5px 16px', fontSize: 12, color: '#0C447C' }}>{t.label} {t.base === 'dev' ? 'devueltos' : 'no devueltos (al aire)'}: <b>{fmtN(f.cobrablePorMat[t.key])}</b> × {fmtUSD(t.tarifa)}</td>
                        <td style={{ textAlign: 'right', padding: '5px 16px', fontWeight: 600, color: '#0C447C' }}>{fmtUSD(f.cobrablePorMat[t.key] * t.tarifa)}</td>
                      </tr>
                    ))}
                    <tr style={{ background: '#e8f0f8', borderTop: '0.5px solid #d3e2f0' }}>
                      <td colSpan={7} style={{ padding: '6px 16px', fontWeight: 700, color: '#022847' }}>Subtotal {f.nombre}</td>
                      <td style={{ textAlign: 'right', padding: '6px 16px', fontWeight: 700, color: '#022847' }}>{fmtUSD(f.cobroFinca)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}

            {/* Totales generales */}
            <div style={{ borderTop: '2px solid #022847' }}>
              {cobroTotales.map((t, ti) => (
                <div key={t.key} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 16px', background: ti % 2 ? '#f4f8fc' : '#eef4fa', fontSize: 13, borderTop: ti ? '0.5px solid #e5e7eb' : 'none' }}>
                  <span style={{ color: '#0C447C' }}>Total {t.label.toLowerCase()} {t.base === 'dev' ? 'devueltos' : 'no devueltos (al aire)'}: <b>{fmtN(t.cantidad)}</b> × {fmtUSD(t.tarifa)}</span>
                  <span style={{ fontWeight: 600, color: '#0C447C' }}>{fmtUSD(t.cantidad * t.tarifa)}</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#022847', color: '#fff', padding: '11px 16px' }}>
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>Σ  TOTAL GENERAL A COBRAR{filtroFinca ? '' : ' — todas las fincas'}</span>
                <span style={{ fontSize: 16, fontWeight: 700 }}>{fmtUSD(cobroTotalGeneral)}</span>
              </div>
            </div>
          </div>
        ))}

        {/* ── Panel: Inventario ── */}
        {subvista === 'inventario' && (loading ? (
          <div style={{ padding: 60, textAlign: 'center', color: '#6b7280' }}>Cargando…</div>
        ) : (() => {
          const ddmm = f => { const p = f.split('T')[0].split('-'); return `${p[2]}/${p[1]}` }
          const setRango = (desde, hasta) => {
            setInvDesde(desde); setInvHasta(hasta)
            if (desde && hasta) { const lo = desde <= hasta ? desde : hasta, hi = desde <= hasta ? hasta : desde; setInvFechasSel(new Set(invFechasDisp.filter(f => f >= lo && f <= hi))) }
          }
          const toggleFecha = fe => { const base = new Set(invFechasActivas); base.has(fe) ? base.delete(fe) : base.add(fe); setInvFechasSel(base) }
          const matCols = matSel.map(k => SELLOS_CAMPOS.find(c => c.key === k)).filter(Boolean)
          const cNum = { textAlign: 'right', padding: '5px 8px' }
          const bl = '0.5px solid #e4ebf2'
          // Un solo control de aguaje (invAgSel). inv ya combina/aplica corte.
          const multiOn = invUsaMulti
          const invAct = inv
          const iniAct = multiOn ? invMultiData.inicial : inicialPorMat
          const fisAct = multiOn ? invMultiData.fisico : fisico
          // En modo combinado, a qué aguaje se agregan entradas/físico/fecha.
          const invAgTarget = multiOn ? (invAgSel.includes(invAgEdit) ? invAgEdit : invAgSel[0]) : aguajeId
          const agTargetObj = aguajes.find(a => a.id === invAgTarget)
          const toggleAg = id => setInvAgSel(prev => {
            const base = prev && prev.length ? [...prev] : (aguajeId ? [aguajeId] : [])
            const i = base.indexOf(id)
            if (i >= 0) base.splice(i, 1); else base.push(id)
            return base.length ? base : null
          })
          return (
          <div>
            {/* Controles */}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
              <div style={{ position: 'relative' }}>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Material (varios)</label>
                <button onClick={() => setMatDropOpen(o => !o)} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #0e7490', background: '#fff', color: '#0e5566', fontSize: 13, fontWeight: 500, cursor: 'pointer', minWidth: 180, textAlign: 'left' }}>
                  {matSel.length ? `${matSel.length} seleccionado(s)` : 'Elegir materiales'} ▾
                </button>
                {matDropOpen && (
                  <div style={{ position: 'absolute', zIndex: 30, top: '100%', left: 0, marginTop: 4, background: '#fff', border: '1px solid #d1d5db', borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,0.12)', padding: 6, minWidth: 200, maxHeight: 280, overflowY: 'auto' }}>
                    {SELLOS_CAMPOS.map(c => (
                      <label key={c.key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', fontSize: 13, cursor: 'pointer' }}>
                        <input type="checkbox" checked={matSel.includes(c.key)} onChange={e => setMatSel(prev => e.target.checked ? [...prev, c.key] : prev.filter(x => x !== c.key))} />
                        {c.label}
                      </label>
                    ))}
                  </div>
                )}
              </div>
              {invFechasDisp.length > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: 8, padding: '8px 12px' }}>
                  <span style={{ fontSize: 12, fontWeight: 500, color: '#022847' }}>Corte</span>
                  <select value={invDesde} onChange={e => setRango(e.target.value, invHasta)} style={{ padding: '5px 8px', border: '1px solid #d1d5db', borderRadius: 7, fontSize: 12 }}><option value="">—</option>{invFechasDisp.map(f => <option key={f} value={f}>{ddmm(f)}</option>)}</select>
                  <span style={{ fontSize: 11, color: '#6b7280' }}>a</span>
                  <select value={invHasta} onChange={e => setRango(invDesde, e.target.value)} style={{ padding: '5px 8px', border: '1px solid #d1d5db', borderRadius: 7, fontSize: 12 }}><option value="">—</option>{invFechasDisp.map(f => <option key={f} value={f}>{ddmm(f)}</option>)}</select>
                  <button onClick={() => { setInvFechasSel(null); setInvDesde(''); setInvHasta('') }} style={{ padding: '5px 10px', border: '1px solid #0D6CB0', background: invHayCorte ? '#fff' : '#0D6CB0', color: invHayCorte ? '#0D6CB0' : '#fff', borderRadius: 7, fontSize: 12, cursor: 'pointer', fontWeight: 500 }}>Todos</button>
                </div>
              )}
              <div style={{ position: 'relative' }}>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Aguajes (combinar)</label>
                <button onClick={() => setInvAgDrop(o => !o)} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #0e7490', background: multiOn ? '#0e7490' : '#fff', color: multiOn ? '#fff' : '#0e5566', fontSize: 13, fontWeight: 500, cursor: 'pointer', minWidth: 160, textAlign: 'left' }}>
                  {multiOn ? `${invAgSel.length} aguajes` : 'Solo este aguaje'} ▾
                </button>
                {invAgDrop && (
                  <div style={{ position: 'absolute', zIndex: 30, top: '100%', left: 0, marginTop: 4, background: '#fff', border: '1px solid #d1d5db', borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,0.12)', padding: 6, minWidth: 210, maxHeight: 300, overflowY: 'auto' }}>
                    <div style={{ fontSize: 10, color: '#6b7280', padding: '2px 8px 6px' }}>Marca varios para sumar inicial, físico y movimientos.</div>
                    {aguajes.map(a => {
                      const checked = multiOn ? invAgSel.includes(a.id) : a.id === aguajeId
                      return (
                        <label key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', fontSize: 13, cursor: 'pointer' }}>
                          <input type="checkbox" checked={checked} onChange={() => toggleAg(a.id)} />
                          Aguaje {a.numero} — {a.anio}
                        </label>
                      )
                    })}
                    {multiOn && <button onClick={() => setInvAgSel(null)} style={{ marginTop: 4, width: '100%', padding: '5px', border: '1px solid #d1d5db', borderRadius: 6, background: '#f9fafb', fontSize: 12, cursor: 'pointer' }}>Volver a un aguaje</button>}
                  </div>
                )}
              </div>
              <div style={{ flex: 1 }} />
              <button onClick={() => exportarInventarioExcel(invAct, matCols, ddmm)} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#1E7C4B', color: '#fff', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' }}>⬇ Excel</button>
              <button onClick={() => exportarInventarioPDF(invAct, matCols, ddmm)} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#022847', color: '#fff', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' }}>🖨 Imprimir PDF</button>
            </div>

            {/* Inventario inicial + reposiciones (al inicio) */}
            <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: 12, overflow: 'hidden', marginBottom: 14 }}>
              <div style={{ background: '#0e7490', color: '#fff', padding: '9px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>Inventario inicial + reposiciones</div>
                  <div style={{ fontSize: 11, opacity: 0.9 }}>Cantidad entregada al inicio del aguaje (y reposiciones). De aquí se resta lo utilizado.</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  {multiOn && (
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 10, opacity: 0.85, marginBottom: 3 }}>Editar aguaje</div>
                      <select value={invAgTarget} onChange={e => setInvAgEdit(e.target.value)} style={{ border: '1px solid #cbd5e1', borderRadius: 6, padding: '4px 8px', fontSize: 12, color: '#111827' }}>
                        {invAgSel.map(id => { const a = aguajes.find(x => x.id === id); return a ? <option key={id} value={id}>Aguaje {a.numero} — {a.anio}</option> : null })}
                      </select>
                    </div>
                  )}
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 10, opacity: 0.85, marginBottom: 3 }}>Fecha del conteo físico</div>
                    <input type="date" defaultValue={agTargetObj?.fecha_conteo_sellos || ''} key={`fc-${invAgTarget}`} onBlur={e => guardarFechaConteo(e.target.value, invAgTarget)}
                      style={{ border: '1px solid #cbd5e1', borderRadius: 6, padding: '4px 8px', fontSize: 12, color: '#111827' }} />
                  </div>
                  <span style={{ fontSize: 11.5, background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.5)', padding: '3px 10px', borderRadius: 20, fontWeight: 600 }}>{multiOn ? `${invAgSel.length} aguajes combinados` : `Aguaje ${aguajeSel?.numero} — ${aguajeSel?.anio}`}</span>
                </div>
              </div>
              {matCols.map(c => {
                const total = iniAct[c.key] || 0
                const misEntradas = entradas.filter(e => e.material_key === c.key)
                return (
                  <div key={c.key} style={{ borderTop: '0.5px solid #e5e7eb', padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#0C447C', minWidth: 120 }}>{c.label}</span>
                    <span style={{ fontSize: 13 }}>Total: <b>{fmtN(total)}</b></span>
                    {!multiOn && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1 }}>
                      {misEntradas.map(e => (
                        <span key={e.id} style={{ fontSize: 11.5, background: '#eef4fa', color: '#0C447C', padding: '3px 8px', borderRadius: 20, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          +{fmtN(e.cantidad)}
                          <button onClick={() => quitarEntrada(e.id)} style={{ border: 'none', background: 'none', color: '#0C447C', cursor: 'pointer', fontSize: 12, padding: 0, lineHeight: 1 }}>×</button>
                        </span>
                      ))}
                    </div>)}
                    {multiOn && <span style={{ fontSize: 11, color: '#6b7280', flex: 1 }}>Agregando a: Aguaje {agTargetObj?.numero}</span>}
                    <input type="number" value={nuevaEntrada[c.key] ?? ''} onChange={e => setNuevaEntrada(p => ({ ...p, [c.key]: e.target.value }))} placeholder="cantidad"
                      style={{ width: 90, border: '1px solid #9db8d4', borderRadius: 6, padding: '5px 8px', fontSize: 12 }} />
                    <button onClick={() => agregarEntrada(c.key, invAgTarget)} style={{ padding: '5px 12px', borderRadius: 6, border: 'none', background: '#022847', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 500 }}>+ Agregar</button>
                  </div>
                )
              })}
            </div>

            {/* Resumen lbs */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 14 }}>
              {[['Lbs programadas', invAct.tot.lbs_prog, '#022847'], ['Lbs recibidas', invAct.tot.lbs_recib, '#022847'], ['Diferencia', invAct.tot.dif, invAct.tot.dif < 0 ? '#A32D2D' : '#15803d']].map(([lbl, val, col]) => (
                <div key={lbl} style={{ background: '#f4f6f8', borderRadius: 8, padding: '10px 14px' }}>
                  <div style={{ fontSize: 11, color: '#6b7280' }}>{lbl}</div>
                  <div style={{ fontSize: 20, fontWeight: 600, color: col }}>{fmtN(val)}</div>
                </div>
              ))}
            </div>

            {!matCols.length ? (
              <div style={{ padding: 40, textAlign: 'center', color: '#6b7280', background: '#fff', borderRadius: 12, border: '1px solid #eee' }}>Elige uno o varios materiales para ver el inventario.</div>
            ) : (<>
            {/* Leyenda de la columna Faltante */}
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: 10, padding: '9px 14px', marginBottom: 12, fontSize: 12.5 }}>
              <span style={{ fontWeight: 600, color: '#022847' }}>Faltante:</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: '#A32D2D', display: 'inline-block' }} /><b style={{ color: '#A32D2D' }}>−</b> no devolvieron todo (falta)</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: '#0D6CB0', display: 'inline-block' }} /><b style={{ color: '#0D6CB0' }}>+</b> devolvieron de más</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: '#c9ced4', display: 'inline-block' }} /><span style={{ color: '#6b7280' }}>0 = cuadra</span></span>
            </div>

            {/* Tabla principal */}
            <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: 12, overflow: 'auto', marginBottom: 16 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                <thead>
                  <tr style={{ background: '#022847', color: '#fff' }}>
                    <th colSpan={3} style={{ padding: '6px 8px', textAlign: 'left', fontSize: 10, fontWeight: 500 }}>DESPACHO</th>
                    <th colSpan={3} style={{ padding: '6px 8px', textAlign: 'center', fontSize: 10, fontWeight: 500, borderLeft: '1px solid #1e4d8c' }}>LIBRAS</th>
                    <th style={{ padding: '6px 8px', textAlign: 'center', fontSize: 10, fontWeight: 500, borderLeft: '1px solid #1e4d8c' }}>BINS</th>
                    {matCols.map((c, gi) => <th key={c.key} colSpan={5} style={{ padding: '6px 8px', textAlign: 'center', fontSize: 10, fontWeight: 500, borderLeft: '2px solid #fff', background: gi % 2 ? '#0b5566' : '#0e7490' }}>{c.label.toUpperCase()}</th>)}
                  </tr>
                  <tr style={{ background: '#eef4fa', color: '#0C447C', fontSize: 9.5 }}>
                    <th style={{ padding: '5px 8px', textAlign: 'left', fontWeight: 600 }}>Fecha</th>
                    <th style={{ padding: '5px 8px', textAlign: 'left', fontWeight: 600 }}>Cliente</th>
                    <th style={{ padding: '5px 8px', textAlign: 'left', fontWeight: 600 }}>Finca</th>
                    <th style={{ ...cNum, fontWeight: 600, borderLeft: bl }}>Prog.</th><th style={{ ...cNum, fontWeight: 600 }}>Recib.</th><th style={{ ...cNum, fontWeight: 600 }}>Dif.</th>
                    <th style={{ ...cNum, fontWeight: 600, borderLeft: bl }}>Prod.</th>
                    {matCols.map(c => <Fragment key={c.key}><th style={{ ...cNum, fontWeight: 600, borderLeft: '1.5px solid #d3e0ea' }}>Desp.</th><th style={{ ...cNum, fontWeight: 600 }}>Devuel.</th><th style={{ ...cNum, fontWeight: 600, color: '#b45309' }}>Dañad.</th><th style={{ ...cNum, fontWeight: 600, background: '#e6eef8' }}>Utiliz.</th><th style={{ ...cNum, fontWeight: 600 }}>Falt.</th></Fragment>)}
                  </tr>
                </thead>
                <tbody>
                  {invAct.rows.map((r, i) => (
                    <tr key={r.id} style={{ background: i % 2 ? '#f7f9fb' : '#fff', borderTop: '0.5px solid #f0f2f5' }}>
                      <td style={{ padding: '5px 8px' }}>{ddmm(r.fecha)}</td>
                      <td style={{ padding: '5px 8px' }}>{r.cliente}</td>
                      <td style={{ padding: '5px 8px' }}>{r.finca}</td>
                      <td style={{ ...cNum, color: '#185FA5', borderLeft: bl }}>{fmtN(r.lbs_prog)}</td><td style={cNum}>{fmtN(r.lbs_recib)}</td><td style={{ ...cNum, color: r.dif < 0 ? '#A32D2D' : '#15803d' }}>{r.dif > 0 ? '+' : ''}{fmtN(r.dif)}</td>
                      <td style={{ ...cNum, fontWeight: 600, color: '#0e7490', borderLeft: bl }}>{fmtN(r.bins)}</td>
                      {matCols.map(c => { const m = r.mats[c.key]; return <Fragment key={c.key}><td style={{ ...cNum, borderLeft: '1.5px solid #d3e0ea' }}>{m.desp || ''}</td><td style={{ ...cNum, color: m.dev ? '#A32D2D' : '#d1d5db' }}>{m.dev || 0}</td><td style={{ ...cNum, color: m.dan ? '#b45309' : '#d1d5db' }}>{m.dan || 0}</td><td style={{ ...cNum, fontWeight: 600, color: m.provisional ? '#9aa5b1' : '#0C447C', fontStyle: m.provisional ? 'italic' : 'normal', background: i % 2 ? '#eaf1f9' : '#f2f6fb' }}>{m.util}{m.provisional ? <span style={{ fontSize: 8, marginLeft: 2, color: '#9aa5b1' }}>·pend</span> : ''}</td><td style={{ ...cNum, fontWeight: 600, color: m.faltante === null || m.faltante === 0 ? '#d1d5db' : m.faltante < 0 ? '#A32D2D' : '#0D6CB0' }} title={m.faltante > 0 ? 'Devolvieron de más' : ''}>{m.faltante === null ? '—' : m.faltante > 0 ? '+' + m.faltante : m.faltante}</td></Fragment> })}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background: '#064979', color: '#fff', fontWeight: 700 }}>
                    <td colSpan={3} style={{ padding: '7px 8px' }}>TOTAL</td>
                    <td style={{ ...cNum, borderLeft: '1px solid #1e4d8c' }}>{fmtN(invAct.tot.lbs_prog)}</td><td style={cNum}>{fmtN(invAct.tot.lbs_recib)}</td><td style={{ ...cNum, color: '#F09595' }}>{fmtN(invAct.tot.dif)}</td>
                    <td style={{ ...cNum, borderLeft: '1px solid #1e4d8c' }}>{fmtN(invAct.tot.bins)}</td>
                    {matCols.map(c => { const m = invAct.tot.mats[c.key]; return <Fragment key={c.key}><td style={{ ...cNum, borderLeft: '2px solid #1e4d8c' }}>{m.desp}</td><td style={cNum}>{m.dev}</td><td style={cNum}>{m.dan}</td><td style={{ ...cNum, background: '#0C447C' }}>{m.util}</td><td style={cNum}>{m.faltante === null ? '—' : m.faltante > 0 ? '+' + m.faltante : m.faltante}</td></Fragment> })}
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Cuadre de sellos */}
            <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ background: '#022847', color: '#fff', padding: '9px 16px' }}>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>Cuadre de sellos</div>
                <div style={{ fontSize: 11, opacity: 0.85 }}>Utilizado = Bins × sellos/bin + Dañados (cable/plástico) · Faltante: rojo = no devolvieron todo, azul (+) = devolvieron de más, 0 = cuadra · Saldo = Inicial − Despachado + Devuelto · Descuadre = Físico − Saldo</div>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <thead><tr style={{ background: '#eef4fa', color: '#0C447C' }}>
                  <th style={{ textAlign: 'left', padding: '6px 16px', fontWeight: 500 }}>Material</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px', fontWeight: 500 }}>Inicial</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px', fontWeight: 500 }}>Despachado</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px', fontWeight: 500 }}>Bins</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px', fontWeight: 500 }}>Utilizado</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px', fontWeight: 500 }}>Devuelto</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px', fontWeight: 500 }}>Faltante</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px', fontWeight: 500 }}>Saldo</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px', fontWeight: 500 }}>Físico</th>
                  <th style={{ textAlign: 'right', padding: '6px 16px', fontWeight: 500 }}>Descuadre</th>
                </tr></thead>
                <tbody>
                  {matCols.map(c => {
                    const m = invAct.tot.mats[c.key]
                    const ini = iniAct[c.key] || 0
                    const ext = multiOn ? { desp: 0, dev: 0 } : (extInv[c.key] || { desp: 0, dev: 0 })
                    const despTot = m.desp + ext.desp
                    const devTot = m.dev + ext.dev
                    const saldo = ini - despTot + devTot
                    const saldoSinExt = ini - m.desp + m.dev
                    const netExt = -ext.desp + ext.dev
                    const fis = fisAct[c.key]
                    const tieneFis = fis !== undefined && fis !== ''
                    const descuadre = tieneFis ? (parseFloat(fis) || 0) - saldo : null
                    const falt = m.faltante
                    const subExt = { fontSize: 9.5, color: '#27500A', marginTop: 2 }
                    return (
                      <tr key={c.key} style={{ borderTop: '0.5px solid #f0f2f5' }}>
                        <td style={{ padding: '8px 16px', fontWeight: 500 }}>{c.label}</td>
                        <td style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 600 }}>{fmtN(ini)}</td>
                        <td style={{ textAlign: 'right', padding: '8px 10px', color: '#022847' }}>
                          {fmtN(despTot)}
                          {ext.desp > 0 && <div style={subExt}>{fmtN(m.desp)} + {fmtN(ext.desp)} ext</div>}
                        </td>
                        <td style={{ textAlign: 'right', padding: '8px 10px', color: m.bins ? '#0e7490' : '#c9ced4' }}>{m.bins === null ? '—' : fmtN(m.bins)}</td>
                        <td style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 600, color: '#0C447C' }}>{fmtN(m.util)}{m.utilProv ? <span style={{ fontSize: 9.5, fontWeight: 500, color: '#9aa5b1', marginLeft: 4 }}>({fmtN(m.utilProv)} pend)</span> : ''}</td>
                        <td style={{ textAlign: 'right', padding: '8px 10px', color: devTot ? '#15803d' : '#c9ced4' }}>
                          {fmtN(devTot)}
                          {ext.dev > 0 && <div style={subExt}>{fmtN(m.dev)} + {fmtN(ext.dev)} ext</div>}
                        </td>
                        <td style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 600, color: falt === null || falt === 0 ? '#c9ced4' : falt < 0 ? '#A32D2D' : '#0D6CB0' }} title={falt > 0 ? 'Devolvieron de más' : ''}>{falt === null ? '—' : falt > 0 ? '+' + fmtN(falt) : fmtN(falt)}</td>
                        <td style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 700, color: saldo < 0 ? '#A32D2D' : '#022847' }}>
                          {fmtN(saldo)}
                          {netExt !== 0 && <div style={subExt}>{fmtN(saldoSinExt)} {netExt < 0 ? '−' : '+'} {fmtN(Math.abs(netExt))} ext</div>}
                        </td>
                        <td style={{ textAlign: 'right', padding: '8px 10px' }}>
                          {multiOn
                            ? <span style={{ fontWeight: 600 }}>{tieneFis ? fmtN(fis) : '—'}</span>
                            : <input key={`fis-${aguajeId}`} type="number" defaultValue={fis ?? ''} onBlur={e => guardarFisico(c.key, e.target.value)}
                                style={{ width: 72, textAlign: 'right', border: '1px solid #9db8d4', borderRadius: 6, padding: '4px 8px', fontSize: 12 }} />}
                        </td>
                        <td style={{ textAlign: 'right', padding: '8px 16px', fontWeight: 700, color: descuadre === null ? '#c9ced4' : descuadre === 0 ? '#15803d' : '#A32D2D' }}>{descuadre === null ? '—' : (descuadre > 0 ? '+' : '') + fmtN(descuadre)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            </>)}
          </div>
          )
        })())}

        {subvista === 'cobro_ext' && (loading ? (
          <div style={{ textAlign: 'center', padding: 40, color: '#6b7280' }}>Cargando…</div>
        ) : cobroExt.clientes.length === 0 ? (
          <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: 12, padding: 32, textAlign: 'center', color: '#6b7280', fontSize: 13 }}>
            No hay materiales externos registrados en {aguajeSel ? `el aguaje ${aguajeSel.numero}` : 'este aguaje'}. Se registran en el despacho externo, en "Editar transportista".
          </div>
        ) : (
          <div>
            <div style={{ background: '#022847', borderRadius: '12px 12px 0 0', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>Cobro de materiales externos</div>
                <div style={{ color: '#B5D4F4', fontSize: 11 }}>Se cobra al cliente · tarifa editable</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ color: '#B5D4F4', fontSize: 10, marginBottom: 3 }}>Cobrar sobre</div>
                  <select value={cobroExtBase} onChange={e => setCobroExtBase(e.target.value)}
                    style={{ padding: '5px 8px', borderRadius: 7, border: '1px solid #1e4d8c', fontSize: 12, background: '#064979', color: '#fff' }}>
                    <option value="aire">Entregado − Devuelto (lo usado)</option>
                    <option value="entregado">Solo Entregado (todo)</option>
                  </select>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ color: '#B5D4F4', fontSize: 10 }}>Total general</div>
                  <div style={{ color: '#fde047', fontSize: 18, fontWeight: 700 }}>{fmtUSD(cobroExt.totalGeneral)}</div>
                </div>
              </div>
            </div>
            {cobroExt.clientes.map(c => (
              <div key={c.cliente_id} style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderTop: 'none' }}>
                <div style={{ background: '#E6F1FB', padding: '9px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#022847' }}>{c.nombre} <span style={{ fontSize: 11, color: '#0C447C', fontWeight: 400 }}>· {c.nDesp} despacho(s) externo(s)</span></div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: '#022847' }}>{fmtUSD(c.totalCliente)}</div>
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead><tr style={{ background: '#f4f7fa', color: '#6b7280' }}>
                    <th style={{ textAlign: 'left', padding: '6px 14px', fontWeight: 500 }}>Material</th>
                    <th style={{ textAlign: 'right', padding: '6px 14px', fontWeight: 500 }}>Entregado</th>
                    <th style={{ textAlign: 'right', padding: '6px 14px', fontWeight: 500 }}>Devuelto</th>
                    <th style={{ textAlign: 'right', padding: '6px 14px', fontWeight: 500 }}>Dañado</th>
                    <th style={{ textAlign: 'right', padding: '6px 14px', fontWeight: 500 }}>A cobrar (u)</th>
                    <th style={{ textAlign: 'right', padding: '6px 14px', fontWeight: 500 }}>Tarifa</th>
                    <th style={{ textAlign: 'right', padding: '6px 14px', fontWeight: 500 }}>A cobrar</th>
                  </tr></thead>
                  <tbody>
                    {c.filas.map(f => (
                      <tr key={f.key} style={{ borderTop: '0.5px solid #f0f2f5' }}>
                        <td style={{ padding: '7px 14px', fontWeight: 500 }}>{f.label}</td>
                        <td style={{ padding: '7px 14px', textAlign: 'right' }}>{fmtN(f.ent)}</td>
                        <td style={{ padding: '7px 14px', textAlign: 'right', color: f.dev ? '#A32D2D' : '#c9ced4' }}>{fmtN(f.dev)}</td>
                        <td style={{ padding: '7px 14px', textAlign: 'right', color: f.dan ? '#b45309' : '#c9ced4' }}>{fmtN(f.dan)}</td>
                        <td style={{ padding: '7px 14px', textAlign: 'right', fontWeight: 600, color: f.cobrable ? '#B45309' : '#c9ced4' }}>{fmtN(f.cobrable)}</td>
                        <td style={{ padding: '7px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>$ <input key={`${c.cliente_id}-${f.tcol}`} type="number" step="0.0001" defaultValue={f.tarifa || ''} placeholder="0.0000" onBlur={e => guardarTarifaExt(c.cliente_id, f.tcol, e.target.value)} style={{ width: 64, textAlign: 'right', border: '1px solid #9db8d4', borderRadius: 6, padding: '3px 6px', fontSize: 12 }} /></td>
                        <td style={{ padding: '7px 14px', textAlign: 'right', fontWeight: 600 }}>{fmtUSD(f.cobro)}</td>
                      </tr>
                    ))}
                    <tr style={{ background: '#e8edf2', fontWeight: 600 }}>
                      <td colSpan={6} style={{ padding: '7px 14px', textAlign: 'right' }}>Subtotal {c.nombre}</td>
                      <td style={{ padding: '7px 14px', textAlign: 'right' }}>{fmtUSD(c.totalCliente)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
