import { useState, useEffect, Fragment } from 'react'
import { supabaseCL } from '../lib/supabase'
import { placaDe } from '../lib/placa'
import { useNavigate } from 'react-router-dom'
import { useLocation } from 'react-router-dom'
import { ingresoTerrestre, costoTransporte } from '../lib/reportes'

// Trae filas por lotes de IDs, para evitar el tope de filas del servidor
// (Supabase corta resultados grandes aunque el cliente pida .limit alto).
async function fetchIn(table, select, ids, col = 'despacho_id', size = 50) {
  if (!ids || !ids.length) return []
  const chunks = []
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size))
  const res = await Promise.all(chunks.map(c =>
    supabaseCL.from(table).select(select).in(col, c).limit(100000)
  ))
  return res.flatMap(r => r.data || [])
}

// Semáforo de % cumplimiento: recibir menos de lo programado es normal en camarón,
// así que el rojo se reserva para lo realmente bajo. >85 verde, 70–85 ámbar, <70 rojo.
const colorCumpl = pct => {
  const p = parseFloat(pct)
  return p >= 85 ? '#15803d' : p >= 70 ? '#d97706' : '#dc2626'
}

// Materiales externos: columnas + tarifa por defecto + precio (concepto de precios_materiales).
const MAT_EXT_PL = [
  { ent: 'sacos_hielo_entregado',     dev: 'sacos_hielo_devuelto',     dan: 'sacos_hielo_danado',     danCobra: 'sacos_hielo_danado_cobra',     tcol: 'sacos_hielo',     def: 0.80, pcio: 'sacos_hielo' },
  { ent: 'sellos_cable_entregado',    dev: 'sellos_cable_devuelto',    dan: 'sellos_cable_danado',    danCobra: 'sellos_cable_danado_cobra',    tcol: 'sellos_cable',    def: 0.28, pcio: 'sellos_cable' },
  { ent: 'sellos_plastico_entregado', dev: 'sellos_plastico_devuelto', dan: 'sellos_plastico_danado', danCobra: 'sellos_plastico_danado_cobra', tcol: 'sellos_plastico', def: 0.11, pcio: 'sellos_plastico' },
  { ent: 'sellos_botella_entregado',  dev: 'sellos_botella_devuelto',  dan: 'sellos_botella_danado',  danCobra: 'sellos_botella_danado_cobra',  tcol: 'sellos_botella',  def: 0.42, pcio: 'sellos_botella' },
  { ent: 'meta_entregado',            dev: 'meta_devuelto',            dan: 'meta_danado',            danCobra: 'meta_danado_cobra',            tcol: 'meta',            def: 0,    pcio: 'metabisulfito' },
  { ent: 'sal_entregada',             dev: 'sal_devuelta',             dan: 'sal_danado',             danCobra: 'sal_danado_cobra',             tcol: 'sal',             def: 0,    pcio: null },
]

// P&L de los despachos EXTERNOS por cliente. Ingreso = cobro materiales (ent−dev−dañado_no_cobrado)×tarifa + flete (lbs×tarifa_externa).
// Costo = material (entregado×precio) + transporte propio (liq, no logística cliente). Utilidad → Avaloil; materiales → CostaMarket.
function plExterno(despsExt, guias, dts, liqs, matExtData, tarifasExt, preciosMap) {
  const pctAdmin = (preciosMap.gastos_admin || 0) / 100
  const dtById = {}; dts.forEach(x => { dtById[x.id] = x })
  const meByDesp = {}; (matExtData || []).forEach(r => { meByDesp[r.despacho_id] = r })
  const byCliente = {}
  despsExt.forEach(d => { (byCliente[d.cliente_id] = byCliente[d.cliente_id] || []).push(d) })
  const out = {}
  Object.entries(byCliente).forEach(([cid, desps]) => {
    const ids = new Set(desps.map(d => d.id))
    const gC = (guias || []).filter(g => ids.has(g.despacho_id))
    const liqC = (liqs || []).filter(l => ids.has(l.despacho_id))
    const tarExt = (tarifasExt || []).find(t => t.cliente_id === cid) || {}
    // Flete = Σ lbs_recibidas × tarifa_externa (solo choferes propios, no logística cliente)
    let flete = 0
    gC.forEach(g => {
      const dtG = dtById[g.despacho_transportista_id]
      if (!dtG || dtG.es_logistica_cliente) return
      flete += (g.lbs_recibidas || 0) * (parseFloat(dtG.tarifa_externa) || 0)
    })
    // Cobro y costo de materiales
    let cobroMat = 0, costoMat = 0
    desps.forEach(d => {
      const me = meByDesp[d.id]; if (!me) return
      MAT_EXT_PL.forEach(m => {
        const ent = parseFloat(me[m.ent]) || 0, dev = parseFloat(me[m.dev]) || 0, dan = parseFloat(me[m.dan]) || 0
        const cobrable = Math.max(0, ent - dev - (me[m.danCobra] ? 0 : dan))
        const tv = tarExt[m.tcol]
        const tarifa = (tv === null || tv === undefined || tv === '') ? m.def : parseFloat(tv)
        cobroMat += cobrable * (tarifa || 0)
        if (m.pcio) costoMat += ent * (preciosMap[m.pcio] || 0)
      })
    })
    // Transporte propio (costo): liquidaciones cuyo transportista NO es logística cliente
    const costoTransp = liqC.reduce((s, l) => {
      const dtL = dts.find(x => x.despacho_id === l.despacho_id && x.transportista_id === l.transportista_id)
      if (dtL && dtL.es_logistica_cliente) return s
      return s + costoTransporte(l)
    }, 0)
    const ingreso = cobroMat + flete
    const admin = ingreso * pctAdmin
    const utilidad = ingreso - costoMat - costoTransp - admin
    out[cid] = { ingreso, cobroMat, flete, costoMat, costoTransp, admin, utilidad, cm: costoMat, av: utilidad + costoTransp, total_general: costoMat + costoTransp + utilidad }
  })
  return out
}

export default function Dashboard() {
  const navigate = useNavigate()
  const location = useLocation()
  const [panel, setPanel] = useState('ytd')
  const [aguajes, setAguajes] = useState([])
  const [aguajeSeleccionado, setAguajeSeleccionado] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingYTD, setLoadingYTD] = useState(true)
  const [despachos, setDespachos] = useState([])
  const [guias, setGuias] = useState([])
  const [dts, setDts] = useState([])
  const [liqs, setLiqs] = useState([])
  const [tarifas, setTarifas] = useState([])
  const [clientes, setClientes] = useState([])
  const [precios, setPrecios] = useState([])
  const [matExtDash, setMatExtDash] = useState([])       // materiales_externos del aguaje (detalle)
  const [tarifasExtDash, setTarifasExtDash] = useState([]) // tarifas_materiales_externos del aguaje (detalle)
  const [ytdData, setYtdData] = useState([])
  // Operacional — guías expandidas
  const [despExpandido, setDespExpandido] = useState(null)
  // Liquidaciones — colapsables por cliente+fecha
  const [liqExpandidos, setLiqExpandidos] = useState({})
  const [filtroCliente, setFiltroCliente] = useState('')
  const [filtroFinca, setFiltroFinca] = useState('')
  const [filtroZona, setFiltroZona] = useState('')
  const [costoExpandido, setCostoExpandido] = useState(null)
  const [ytdPorCliente, setYtdPorCliente] = useState([])
  const [rankAguajes, setRankAguajes] = useState([])
  const [rankFiltroAbierto, setRankFiltroAbierto] = useState(false)
  const [rankCliExp, setRankCliExp] = useState(null)

  useEffect(() => { cargarInicial() }, [])
  useEffect(() => { if (aguajeSeleccionado) cargarAguaje(aguajeSeleccionado) }, [aguajeSeleccionado])
  
  async function cargarInicial() {
    const [{ data: ags }, { data: prec }, { data: cl }] = await Promise.all([
      supabaseCL.from('aguajes').select('*').order('anio', { ascending: false }).order('numero', { ascending: false }),
      supabaseCL.from('precios_materiales').select('*').eq('activo', true),
      supabaseCL.from('clientes').select('id, nombre, repone_meta_sal, externo').eq('activo', true).order('nombre'),
    ])
    // Dashboard arranca desde el aguaje 13 de 2026 (fue cuando se empezó a llenar el sistema)
    const AGUAJE_MIN = 13, ANIO_MIN = 2026
    const agsF = (ags || []).filter(a => Number(a.anio) !== ANIO_MIN || Number(a.numero) >= AGUAJE_MIN)
    setAguajes(agsF)
    setPrecios(prec || [])
    setClientes(cl || [])
    const params = new URLSearchParams(location.search)
    const aguajeParam = params.get('aguaje')
    const activo = agsF?.find(a => a.estado === 'borrador' || a.estado === 'reabierto')
    const sel = aguajeParam ? agsF?.find(a => a.id === aguajeParam) : (activo || agsF?.[0])
    if (sel) setAguajeSeleccionado(sel.id)
    await cargarYTD(agsF, prec || [], cl || [])
  }

  async function cargarAguaje(aguajeId) {
    setLoading(true)
    const anio = new Date().getFullYear()
    const idsAgAnio = aguajes.filter(a => a.anio === anio || a.anio === String(anio)).map(a => a.id)
    let dq = supabaseCL.from('despachos').select('*, clientes(id, nombre), fincas(id, nombre, zona), piscinas(numero)').order('fecha')
    dq = aguajeId === 'TODOS' ? dq.in('aguaje_id', idsAgAnio) : dq.eq('aguaje_id', aguajeId)
    const { data: desps } = await dq.limit(100000)
    setDespachos(desps || [])
    if (desps?.length) {
      const ids = desps.map(d => d.id)
      let tq = supabaseCL.from('tarifas_cliente_aguaje').select('*')
      tq = aguajeId === 'TODOS' ? tq.in('aguaje_id', idsAgAnio) : tq.eq('aguaje_id', aguajeId)
      let teq = supabaseCL.from('tarifas_materiales_externos').select('*')
      teq = aguajeId === 'TODOS' ? teq.in('aguaje_id', idsAgAnio) : teq.eq('aguaje_id', aguajeId)
      const [g, dt, liq, { data: tar }, meRes, teRes] = await Promise.all([
        fetchIn('guias', '*, fincas(id, nombre, zona), piscinas(numero), despacho_transportistas(placa_despacho, transportistas(placa, chofer_nombre))', ids),
        fetchIn('despacho_transportistas', '*, tipo', ids),
        fetchIn('liquidacion_despacho', '*, transportistas(chofer_nombre, placa)', ids),
        tq.limit(100000),
        supabaseCL.from('materiales_externos').select('*').in('despacho_id', ids),
        teq.limit(100000),
      ])
      setGuias(g)
      setDts(dt)
      setLiqs(liq)
      setTarifas(tar || [])
      setMatExtDash(meRes?.data || [])
      setTarifasExtDash(teRes?.data || [])
    } else {
      setGuias([]); setDts([]); setLiqs([]); setTarifas([]); setMatExtDash([]); setTarifasExtDash([])
    }
    setLoading(false)
  }

  async function cargarYTD(ags, prec, clientesList = []) {
    setLoadingYTD(true)
    const externoSet = new Set((clientesList || []).filter(c => c.externo).map(c => c.id))
    const anioActual = new Date().getFullYear()
    const aguajesAnio = ags.filter(a => a.anio === anioActual || a.anio === String(anioActual))
    if (!aguajesAnio.length) { setYtdData([]); setLoadingYTD(false); return }

    const agIds = aguajesAnio.map(a => a.id)
    const { data: despAll } = await supabaseCL
      .from('despachos').select('*, clientes(id, nombre), fincas(id, nombre, zona)')
      .in('aguaje_id', agIds).limit(100000)
    const idsAll = (despAll || []).map(d => d.id)
    let gAll = [], dtAll = [], liqAll = [], tarAll = [], meAll = [], teAll = []
    if (idsAll.length) {
      const [g, dt, liq, { data: tar }, meRes, { data: te }] = await Promise.all([
        fetchIn('guias', 'lbs_recibidas, bins, fincas(zona), despacho_id, despacho_transportista_id', idsAll),
        fetchIn('despacho_transportistas', 'id, despacho_id, transportista_id, tipo, es_logistica_cliente, externo, standby_cliente, tarifa_externa, bins_total, sacos_hielo, sacos_hielo_devueltos, kavetas_caladas, kavetas_caladas_devueltas, kavetas_conicas, kavetas_conicas_devueltas, sellos_cable, sellos_cable_devueltos, sellos_plastico, sellos_plastico_devueltos, sello_botella, sellos_botella_devueltos, fajas, fajas_devueltas, meta_entregado, meta_devuelto', idsAll),
        fetchIn('liquidacion_despacho', 'despacho_id, transportista_id, total_pagar, viatico, standby', idsAll),
        supabaseCL.from('tarifas_cliente_aguaje').select('*').in('aguaje_id', agIds).limit(100000),
        fetchIn('materiales_externos', '*', idsAll),
        supabaseCL.from('tarifas_materiales_externos').select('*').in('aguaje_id', agIds).limit(100000),
      ])
      gAll = g; dtAll = dt; liqAll = liq; tarAll = tar || []; meAll = meRes; teAll = te || []
    }
    const preciosMap = Object.fromEntries((prec || []).map(p => [p.concepto, parseFloat(p.precio_unitario) || 0]))
    const pctAdmin = preciosMap.gastos_admin / 100
    const despByAg = {}
    ;(despAll || []).forEach(d => { (despByAg[d.aguaje_id] = despByAg[d.aguaje_id] || []).push(d) })
    const porClienteYTD = {}
    const resultados = aguajesAnio.map(ag => {
      const desps = despByAg[ag.id] || []
      if (!desps.length) return { aguaje: ag, lbs_prog: 0, lbs_recib: 0, bins: 0, total_liq: 0, ingreso_bruto: 0, utilidad: 0, total_materiales: 0, total_cm: 0, total_av: 0, total_pacific: 0, maritimo_cm: 0, num_despachos: 0, clientes_ids: [] }
      // Los clientes externos (venta/servicio externo) se excluyen de todos los cálculos
      const externoDespIds = new Set(desps.filter(d => externoSet.has(d.cliente_id)).map(d => d.id))
      const despsMain = desps.filter(d => !externoSet.has(d.cliente_id))
      const idset = new Set(desps.map(d => d.id))
      const g = gAll.filter(x => idset.has(x.despacho_id) && !externoDespIds.has(x.despacho_id))
      const dt = dtAll.filter(x => idset.has(x.despacho_id) && !externoDespIds.has(x.despacho_id))
      const liq = liqAll.filter(x => idset.has(x.despacho_id) && !externoDespIds.has(x.despacho_id))
      const tar = tarAll.filter(t => t.aguaje_id === ag.id)
      const lbs_prog = despsMain.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
      const lbs_recib = (g || []).reduce((s, x) => s + (x.lbs_recibidas || 0), 0)
      const bins = (g || []).reduce((s, x) => s + (x.bins || 0), 0)
      const total_liq = (liq || []).reduce((s, x) => s + (x.total_pagar || 0), 0)
      const clientes_ids = [...new Set(despsMain.map(d => d.cliente_id).filter(Boolean))]
      let ingreso_bruto = 0, utilidad = 0, total_materiales = 0, total_cm = 0, total_av = 0, total_pacific = 0, maritimo_cm_total = 0
      const plExtAg = plExterno(desps.filter(d => d.tipo_despacho === 'externo' && !externoSet.has(d.cliente_id)), gAll, dtAll, liqAll, meAll, teAll, preciosMap)

      clientes_ids.forEach(clienteId => {
        const despsC = desps.filter(d => d.cliente_id === clienteId && d.tipo_despacho !== 'externo')
        const despIdsC = despsC.map(d => d.id)
        const tarifa = (tar || []).find(t => t.cliente_id === clienteId) || tarAll.find(t => t.cliente_id === clienteId)
        const tarifa_t = tarifa?.tarifa_terrestre_usd_lb || 0
        const tarifa_m = tarifa?.tarifa_maritima_usd_lb || 0
        const guiasC = (g || []).filter(x => despIdsC.includes(x.despacho_id))
        const lbsC = guiasC.reduce((s, x) => s + (x.lbs_recibidas || 0), 0)
        const dtsC = (dt || []).filter(x => despIdsC.includes(x.despacho_id) && x.tipo === 'terrestre')
        const liqC = (liq || []).filter(x => despIdsC.includes(x.despacho_id))
        const ib = despsC.reduce((s, d) => {
          const tOv = d.tarifa_terrestre_override !== null && d.tarifa_terrestre_override !== undefined
          return s + ingresoTerrestre({
            guias: guiasC.filter(x => x.despacho_id === d.id),
            dts: dt.filter(x => x.despacho_id === d.id),
            liqs: liqC.filter(x => x.despacho_id === d.id),
            tarifa: tOv ? parseFloat(d.tarifa_terrestre_override) : tarifa_t,
          })
        }, 0)
        const mat = dtsC.reduce((s, x) => s +
          (x.sacos_hielo || 0) * preciosMap.sacos_hielo +
          (x.bins_total || 0) * (preciosMap.bins + preciosMap.bodega_bins) +
          (x.kavetas_caladas || 0) * preciosMap.kavetas_caladas +
          (x.kavetas_conicas || 0) * preciosMap.kavetas_conicas +
          (x.sellos_cable || 0) * preciosMap.sellos_cable +
          (x.sellos_plastico || 0) * preciosMap.sellos_plastico +
          (x.sello_botella || 0) * preciosMap.sellos_botella +
          (x.fajas || 0) * preciosMap.fajas +
          (x.meta_entregado || 0) * preciosMap.metabisulfito, 0)
        const transp = liqC.reduce((s, x) => s + costoTransporte(x), 0)
        const izaje_t = 6.00 * parseFloat(tarifa?.izaje_cantidad || 0)
        const reverso_t = parseFloat(tarifa?.reverso_izaje || 0)
        // El 1% de gastos administrativos se resta ANTES de repartir 50/50
        const util = (ib - (mat + izaje_t) - transp) - (ib * pctAdmin) + reverso_t
        const lbs_jambeli = guiasC.filter(x => x.fincas?.zona !== 'Puna').reduce((s, x) => s + (x.lbs_recibidas || 0), 0)
        const lbs_puna = guiasC.filter(x => x.fincas?.zona === 'Puna').reduce((s, x) => s + (x.lbs_recibidas || 0), 0)
        const mar_cm = lbs_jambeli * tarifa_m
        const mar_pac = lbs_puna * tarifa_m
        const pe = plExtAg[clienteId] || { ingreso: 0, costoMat: 0, costoTransp: 0, utilidad: 0, cm: 0, av: 0 }
        ingreso_bruto += ib + pe.ingreso
        utilidad += util + pe.utilidad
        total_materiales += mat + pe.costoMat
        total_cm += util * 0.5 + mat + izaje_t + mar_cm + pe.cm   // CostaMarket = terrestre + marítimo Jambelí + material externo
        total_av += util * 0.5 + transp + pe.av                   // Avaloil = transporte + 1/2 utilidad + utilidad externa
        total_pacific += mar_pac
        maritimo_cm_total += mar_cm
        if (!porClienteYTD[clienteId]) porClienteYTD[clienteId] = { id: clienteId, nombre: (clientesList.find(c => c.id === clienteId)?.nombre) || '—', aguajes: {} }
        porClienteYTD[clienteId].aguajes[ag.id] = { agId: ag.id, agNum: ag.numero, ingreso: ib + pe.ingreso, utilidad: util + pe.utilidad, lbs: lbsC, despachos: despsC.length }
      })

      const activo = ag.estado === 'borrador' || ag.estado === 'reabierto'
      const pendientes = activo ? despsMain.filter(d => d.estado !== 'finalizado').length : 0
      return { aguaje: ag, lbs_prog, lbs_recib, bins, total_liq, ingreso_bruto, utilidad, total_materiales, total_cm, total_av, total_pacific, maritimo_cm: maritimo_cm_total, num_despachos: despsMain.length, clientes_ids, activo, pendientes }
    })
    setYtdData(resultados)
    setYtdPorCliente(Object.values(porClienteYTD))
    setLoadingYTD(false)
  }

  // ── Computar resumen del aguaje seleccionado ──────────────────────────────
  function computarResumen() {
    const despachos = despachosFiltrados
    const guias = guiasFiltradas
    const dts = dtsFiltrados
    // Placa del viaje (si la corrigieron en el despacho); si no, la de la ficha
    const placaLiq = l => dts.find(x => x.despacho_id === l.despacho_id && x.transportista_id === l.transportista_id && x.placa_despacho)?.placa_despacho || l.transportistas?.placa || '—'
    const liqs = liqsFiltradas
    const preciosMap = Object.fromEntries(precios.map(p => [p.concepto, parseFloat(p.precio_unitario) || 0]))
    const pctAdmin = preciosMap.gastos_admin / 100
    const tarByKey = {}
    tarifas.forEach(t => { tarByKey[`${t.cliente_id}|${t.aguaje_id}`] = t })
    const despAg = {}
    despachos.forEach(d => { despAg[d.id] = d.aguaje_id })
    const tarCli = (cid, aid) => tarByKey[`${cid}|${aid}`] || tarifas.find(t => t.cliente_id === cid)
    const clienteIds = [...new Set(despachos.map(d => d.cliente_id).filter(Boolean))]
    const esExterno = cid => !!clientes.find(c => c.id === cid)?.externo
    const externoDespIds = new Set(despachos.filter(d => esExterno(d.cliente_id)).map(d => d.id))
    const despPendientes = despachos.filter(d => d.estado !== 'finalizado' && !esExterno(d.cliente_id))
    // P&L de despachos con logística externa (tipo_despacho='externo') de clientes NO marcados externo → se integran al P&L del cliente.
    const plExt = plExterno(despachos.filter(d => d.tipo_despacho === 'externo' && !esExterno(d.cliente_id)), guias, dts, liqs, matExtDash, tarifasExtDash, preciosMap)

    const porCliente = clienteIds.map(clienteId => {
      const cliente = clientes.find(c => c.id === clienteId)
      // Los externos NO entran al P&L terrestre normal; se suman aparte con plExt.
      const despsC = despachos.filter(d => d.cliente_id === clienteId && d.tipo_despacho !== 'externo')
      const despIdsC = despsC.map(d => d.id)
      const tarifa = tarifas.find(t => t.cliente_id === clienteId)
      const tarifa_t = tarifa?.tarifa_terrestre_usd_lb || 0
      const tarifa_m = tarifa?.tarifa_maritima_usd_lb || 0
      const guiasC = guias.filter(g => despIdsC.includes(g.despacho_id))
      const dtsC = dts.filter(dt => despIdsC.includes(dt.despacho_id) && dt.tipo === 'terrestre')
      const liqsC = liqs.filter(l => despIdsC.includes(l.despacho_id))
      const lbs_programadas = despsC.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
      const lbs_recibidas = guiasC.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
      const bins_total = dtsC.reduce((s, dt) => s + (dt.bins_total || 0), 0)
      const cant = {
        sacos_hielo: dtsC.reduce((s, dt) => s + (dt.sacos_hielo || 0), 0),
        bins: bins_total,
        kavetas_caladas: dtsC.reduce((s, dt) => s + (dt.kavetas_caladas || 0), 0),
        kavetas_conicas: dtsC.reduce((s, dt) => s + (dt.kavetas_conicas || 0), 0),
        sellos_cable: dtsC.reduce((s, dt) => s + (dt.sellos_cable || 0), 0),
        sellos_plastico: dtsC.reduce((s, dt) => s + (dt.sellos_plastico || 0), 0),
        sellos_botella: dtsC.reduce((s, dt) => s + (dt.sello_botella || 0), 0),
        fajas: dtsC.reduce((s, dt) => s + (dt.fajas || 0), 0),
        metabisulfito: dtsC.reduce((s, dt) => s + (dt.meta_entregado || 0), 0),
      }
      const costos = {
        sacos_hielo: cant.sacos_hielo * preciosMap.sacos_hielo,
        bins: cant.bins * preciosMap.bins,
        bodega_bins: cant.bins * preciosMap.bodega_bins,
        kavetas_caladas: cant.kavetas_caladas * preciosMap.kavetas_caladas,
        kavetas_conicas: cant.kavetas_conicas * preciosMap.kavetas_conicas,
        sellos_cable: cant.sellos_cable * preciosMap.sellos_cable,
        sellos_plastico: cant.sellos_plastico * preciosMap.sellos_plastico,
        sellos_botella: cant.sellos_botella * preciosMap.sellos_botella,
        fajas: cant.fajas * preciosMap.fajas,
        metabisulfito: cant.metabisulfito * preciosMap.metabisulfito,
      }
      const sellos_total = costos.sellos_cable + costos.sellos_plastico + costos.sellos_botella + costos.fajas
      const total_materiales = Object.values(costos).reduce((s, v) => s + v, 0)
      const total_transporte = liqsC.reduce((s, l) => s + costoTransporte(l), 0)
      const ingreso_bruto = despsC.reduce((s, d) => {
        const tOv = d.tarifa_terrestre_override !== null && d.tarifa_terrestre_override !== undefined
        const tt = tarCli(clienteId, d.aguaje_id)?.tarifa_terrestre_usd_lb || tarifa_t
        return s + ingresoTerrestre({
          guias: guiasC.filter(g => g.despacho_id === d.id),
          dts: dts.filter(x => x.despacho_id === d.id),
          liqs: liqsC.filter(l => l.despacho_id === d.id),
          tarifa: tOv ? parseFloat(d.tarifa_terrestre_override) : tt,
        })
      }, 0)
      const tarifasCli = tarifas.filter(t => t.cliente_id === clienteId)
      const izaje_total = tarifasCli.reduce((s, t) => s + 6.00 * parseFloat(t.izaje_cantidad || 0), 0)
      const reverso_izaje_val = tarifasCli.reduce((s, t) => s + parseFloat(t.reverso_izaje || 0), 0)
      const gastos_admin = ingreso_bruto * pctAdmin
      // El 1% de gastos administrativos se resta ANTES de repartir 50/50
      const utilidad = (ingreso_bruto - (total_materiales + izaje_total) - total_transporte) - gastos_admin + reverso_izaje_val
      const maritimoDetalle = []
      guiasC.forEach(g => {
        const lbs = g.lbs_recibidas || 0
        if (!lbs) return
        const tm = tarCli(clienteId, despAg[g.despacho_id])?.tarifa_maritima_usd_lb || tarifa_m
        const zona = g.fincas?.zona === 'Puna' ? 'Puna' : 'Jambeli'
        const finca = g.fincas?.nombre || 'Sin finca'
        const ex = maritimoDetalle.find(x => x.zona === zona && x.finca === finca)
        if (ex) { ex.lbs += lbs; ex.total += lbs * tm }
        else maritimoDetalle.push({ zona, finca, lbs, total: lbs * tm })
      })
      const maritimo_cm = maritimoDetalle.filter(z => z.zona === 'Jambeli').reduce((s, z) => s + z.total, 0)
      const maritimo_pacific = maritimoDetalle.filter(z => z.zona === 'Puna').reduce((s, z) => s + z.total, 0)
      const total_cm_int = utilidad * 0.5 + total_materiales + izaje_total + maritimo_cm   // CostaMarket = terrestre + marítimo Jambelí
      const total_av_int = utilidad * 0.5 + total_transporte
      const total_pacific = maritimo_pacific
      // Sumar el P&L externo del cliente (utilidad → Avaloil; materiales → CostaMarket)
      const pe = plExt[clienteId] || { ingreso: 0, costoMat: 0, costoTransp: 0, admin: 0, utilidad: 0, cm: 0, av: 0, total_general: 0 }
      const ingreso_bruto_f = ingreso_bruto + pe.ingreso
      const total_materiales_f = total_materiales + pe.costoMat
      const total_transporte_f = total_transporte + pe.costoTransp
      const gastos_admin_f = gastos_admin + pe.admin
      const utilidad_f = utilidad + pe.utilidad
      const total_cm = total_cm_int + pe.cm
      const total_av = total_av_int + pe.av
      const total_general = total_cm + total_av + maritimo_pacific

      // Liquidaciones por fecha
      const liqPorFecha = {}
      despsC.forEach(d => {
        const liqsD = liqs.filter(l => l.despacho_id === d.id)
        if (!liqsD.length) return
        const key = d.fecha
        if (!liqPorFecha[key]) liqPorFecha[key] = { fecha: d.fecha, guias: 0, bins: 0, lbs_recib: 0, transportistas: [], total: 0 }
        const guiasD = guias.filter(g => g.despacho_id === d.id)
        liqPorFecha[key].guias += guiasD.length
        liqPorFecha[key].bins += guiasD.reduce((s, g) => s + (g.bins || 0), 0)
        liqPorFecha[key].lbs_recib += guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
        liqPorFecha[key].total += liqsD.reduce((s, l) => s + (l.total_pagar || 0), 0)
        liqsD.forEach(l => {
          const ex = liqPorFecha[key].transportistas.find(t => t.nombre === l.transportistas?.chofer_nombre)
          if (ex) { ex.bins += l.bins_transportados || 0; ex.total += l.total_pagar || 0 }
          else liqPorFecha[key].transportistas.push({ nombre: l.transportistas?.chofer_nombre || '—', placa: placaLiq(l), bins: l.bins_transportados || 0, total: l.total_pagar || 0 })
        })
      })

      return {
        cliente, tarifa_t, tarifa_m, cant,
        lbs_programadas, lbs_recibidas, bins_total,
        ingreso_bruto: ingreso_bruto_f, total_materiales: total_materiales_f, total_transporte: total_transporte_f,
        gastos_admin: gastos_admin_f, utilidad: utilidad_f,
        total_cm, total_av, total_pacific, total_general,
        maritimo_cm, maritimo_pacific, ext: pe,
        liqPorFecha: Object.values(liqPorFecha).sort((a, b) => a.fecha.localeCompare(b.fecha)),
      }
    })

    // Liquidaciones globales por cliente → fecha → transportistas
    const liqPorClienteFecha = {}
    despachos.forEach(d => {
      if (externoDespIds.has(d.id)) return
      const liqsD = liqs.filter(l => l.despacho_id === d.id)
      if (!liqsD.length) return
      const cid = d.cliente_id
      const nombre = d.clientes?.nombre || '—'
      if (!liqPorClienteFecha[cid]) liqPorClienteFecha[cid] = { cliente: nombre, total: 0, fechas: {} }
      const guiasD = guias.filter(g => g.despacho_id === d.id)
      const fecha = d.fecha
      if (!liqPorClienteFecha[cid].fechas[fecha]) liqPorClienteFecha[cid].fechas[fecha] = { fecha, guias: 0, bins: 0, lbs_recib: 0, transportistas: [], total: 0 }
      liqPorClienteFecha[cid].fechas[fecha].guias += guiasD.length
      liqPorClienteFecha[cid].fechas[fecha].bins += guiasD.reduce((s, g) => s + (g.bins || 0), 0)
      liqPorClienteFecha[cid].fechas[fecha].lbs_recib += guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
      liqPorClienteFecha[cid].fechas[fecha].total += liqsD.reduce((s, l) => s + (l.total_pagar || 0), 0)
      liqPorClienteFecha[cid].total += liqsD.reduce((s, l) => s + (l.total_pagar || 0), 0)
      liqsD.forEach(l => {
        const ex = liqPorClienteFecha[cid].fechas[fecha].transportistas.find(t => t.nombre === l.transportistas?.chofer_nombre)
        if (ex) { ex.bins += l.bins_transportados || 0; ex.total += l.total_pagar || 0 }
        else liqPorClienteFecha[cid].fechas[fecha].transportistas.push({ nombre: l.transportistas?.chofer_nombre || '—', placa: placaLiq(l), bins: l.bins_transportados || 0, total: l.total_pagar || 0 })
      })
    })
    const liqPorCliente = Object.values(liqPorClienteFecha).sort((a, b) => b.total - a.total).map(c => ({ ...c, fechas: Object.values(c.fechas).sort((a, b) => a.fecha.localeCompare(b.fecha)) }))

    const externosPC = porCliente.filter(dc => dc.cliente?.externo)
    const porClienteMain = porCliente.filter(dc => !dc.cliente?.externo)
    const guiasMain = guias.filter(g => !externoDespIds.has(g.despacho_id))
    const liqsMain = liqs.filter(l => !externoDespIds.has(l.despacho_id))
    const despMain = despachos.filter(d => !externoDespIds.has(d.id))

    const total_lbs_prog = despMain.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
    const total_lbs_recib = guiasMain.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
    const total_bins = guiasMain.reduce((s, g) => s + (g.bins || 0), 0)
    const total_guias = guiasMain.length
    const total_despachos = despMain.length
    const total_liquidaciones = liqsMain.reduce((s, l) => s + (l.total_pagar || 0), 0)
    const total_ingreso_bruto = porClienteMain.reduce((s, dc) => s + dc.ingreso_bruto, 0)
    const total_materiales = porClienteMain.reduce((s, dc) => s + dc.total_materiales, 0)
    const total_transporte = porClienteMain.reduce((s, dc) => s + dc.total_transporte, 0)
    const total_gastos_admin = porClienteMain.reduce((s, dc) => s + dc.gastos_admin, 0)
    const total_utilidad = porClienteMain.reduce((s, dc) => s + dc.utilidad, 0)
    const total_cm = porClienteMain.reduce((s, dc) => s + dc.total_cm, 0)
    const total_av = porClienteMain.reduce((s, dc) => s + dc.total_av, 0)
    const total_pacific = porClienteMain.reduce((s, dc) => s + dc.total_pacific, 0)
    const total_general = porClienteMain.reduce((s, dc) => s + dc.total_general, 0)

    // Ventas/servicios externos — se muestran aparte, no entran en la P&L
    const externosResumen = {
      clientes: externosPC.map(e => ({
        nombre: e.cliente?.nombre,
        despachos: despachos.filter(d => d.cliente_id === e.cliente?.id).length,
        lbs_recibidas: e.lbs_recibidas, bins: e.bins_total,
        materiales: e.total_materiales, transporte: e.total_transporte,
      })),
      despachos: despachos.filter(d => externoDespIds.has(d.id)).length,
      lbs_recibidas: externosPC.reduce((s, e) => s + e.lbs_recibidas, 0),
      bins: externosPC.reduce((s, e) => s + e.bins_total, 0),
      materiales: externosPC.reduce((s, e) => s + e.total_materiales, 0),
      transporte: externosPC.reduce((s, e) => s + e.total_transporte, 0),
    }

    return {
      despPendientes, porCliente: porClienteMain, liqPorCliente, externosResumen,
      total_lbs_prog, total_lbs_recib, total_bins, total_guias, total_despachos,
      total_liquidaciones, total_ingreso_bruto, total_materiales, total_transporte,
      total_gastos_admin, total_utilidad, total_cm, total_av, total_pacific, total_general,
    }
  }

  const fmt = n => (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const fmtN = n => (n || 0).toLocaleString()
  const fmtLbs = n => (n || 0).toLocaleString('es-EC')
  const _r2 = n => Math.round((n || 0) * 100) / 100
  const _csvDL = (rows, name) => {
    const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = name; a.click()
    URL.revokeObjectURL(url)
  }
  const exportarExcel = () => {
    const rows = [['Aguaje', 'Despachos', 'Clientes', 'Lbs programadas', 'Lbs recibidas', 'Cumplimiento %', 'Bins', 'Liquidado', 'CostaMarket', 'Avaloil', 'Pacific']]
    ;[...ytdData].sort((a, b) => a.aguaje.numero - b.aguaje.numero).forEach(x => {
      const cumpl = x.lbs_prog > 0 ? ((x.lbs_recib / x.lbs_prog) * 100).toFixed(1) : ''
      rows.push([`#${x.aguaje.numero}`, x.num_despachos, x.clientes_ids.length, x.lbs_prog, x.lbs_recib, cumpl, x.bins, _r2(x.total_liq), _r2(x.total_cm), _r2(x.total_av), _r2(x.total_pacific)])
    })
    rows.push(['TOTAL', ytdDespachos, ytdClientesSet.size, ytdLbsProg, ytdLbsRecib, ytdLbsProg > 0 ? ((ytdLbsRecib / ytdLbsProg) * 100).toFixed(1) : '', ytdBins, _r2(ytdLiq), _r2(ytdCM), _r2(ytdAV), _r2(ytdPacific)])
    rows.push([])
    rows.push(['RANKING DE CLIENTES (año, todos los aguajes)'])
    rows.push(['#', 'Cliente', 'Despachos', 'Ingreso', 'Utilidad', 'Margen %'])
    ytdPorCliente.map(cli => {
      const ags = Object.values(cli.aguajes)
      return { nombre: cli.nombre, despachos: ags.reduce((s, a) => s + a.despachos, 0), ingreso: ags.reduce((s, a) => s + a.ingreso, 0), utilidad: ags.reduce((s, a) => s + a.utilidad, 0) }
    }).sort((a, b) => b.utilidad - a.utilidad).forEach((c, i) => {
      rows.push([i + 1, c.nombre, c.despachos, _r2(c.ingreso), _r2(c.utilidad), c.ingreso > 0 ? ((c.utilidad / c.ingreso) * 100).toFixed(1) : ''])
    })
    _csvDL(rows, `Dashboard_YTD_${new Date().getFullYear()}.csv`)
  }
  const exportarPDF = () => window.print()
  const aguajeSel = aguajeSeleccionado === 'TODOS' ? { numero: 'Todos', anio: new Date().getFullYear() } : aguajes.find(a => a.id === aguajeSeleccionado)
  const fincasDisponibles = [...new Map(guias.filter(g => g.fincas).map(g => [g.fincas.id, g.fincas])).values()].sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''))
  const despachosFiltrados = despachos.filter(d => !filtroCliente || d.cliente_id === filtroCliente)
  const _despIdsF = despachosFiltrados.map(d => d.id)
  const guiasFiltradas = guias.filter(g => _despIdsF.includes(g.despacho_id) && (!filtroFinca || g.fincas?.id === filtroFinca) && (!filtroZona || (filtroZona === 'Puna' ? g.fincas?.zona === 'Puna' : g.fincas?.zona !== 'Puna')))
  const dtsFiltrados = dts.filter(dt => _despIdsF.includes(dt.despacho_id))
  const liqsFiltradas = liqs.filter(l => _despIdsF.includes(l.despacho_id))
  const hayFiltros = filtroCliente || filtroFinca || filtroZona
  const rd = (!loading && despachos !== undefined) ? computarResumen() : null

  const ytdLbsProg = ytdData.reduce((s, x) => s + x.lbs_prog, 0)
  const ytdLbsRecib = ytdData.reduce((s, x) => s + x.lbs_recib, 0)
  const ytdBins = ytdData.reduce((s, x) => s + x.bins, 0)
  const ytdLiq = ytdData.reduce((s, x) => s + x.total_liq, 0)
  const ytdDespachos = ytdData.reduce((s, x) => s + x.num_despachos, 0)
  const ytdCM = ytdData.reduce((s, x) => s + x.total_cm, 0)
  const ytdAV = ytdData.reduce((s, x) => s + x.total_av, 0)
  const ytdPacific = ytdData.reduce((s, x) => s + x.total_pacific, 0)
  const ytdClientesSet = new Set(ytdData.flatMap(x => x.clientes_ids))
  const maxYtdLbs = Math.max(...ytdData.map(x => x.lbs_recib), 1)
  const anioActual = new Date().getFullYear()
  const aguajesCerrados = ytdData.filter(x => x.aguaje.estado === 'cerrado').length
  const aguajesTotal = ytdData.length

  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      {/* Topbar */}
      <div style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" style={{ height: '32px', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>Dashboard</div>
            <div style={{ color: '#85B7EB', fontSize: '11px' }}>Resumen operacional {anioActual}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <select value={aguajeSeleccionado || ''} onChange={e => setAguajeSeleccionado(e.target.value)}
            style={{ background: '#064979', color: '#fff', border: '1px solid #374151', padding: '5px 10px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
            <option value="TODOS">📊 Todos los aguajes (acumulado)</option>
            {aguajes.map(a => <option key={a.id} value={a.id}>Aguaje #{a.numero} / {a.anio}</option>)}
          </select>
          <button onClick={() => navigate('/')}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>← Volver</button>
        </div>
      </div>

      <div style={{ padding: '20px', maxWidth: '1400px', margin: '0 auto' }}>
        {/* Sub-paneles */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
          {[
            { id: 'ytd', label: '📈 YTD' },
            { id: 'operacional', label: '📊 Operacional + Liquidaciones' },
            { id: 'costos', label: '💰 Materiales y costos' },
            { id: 'facturacion', label: '📄 Facturación' },
          ].map(p => (
            <button key={p.id} onClick={() => setPanel(p.id)}
              style={{ padding: '8px 16px', borderRadius: '8px', border: '0.5px solid #e5e7eb', fontSize: '13px', cursor: 'pointer', fontWeight: panel === p.id ? '600' : '400', background: panel === p.id ? '#022847' : '#fff', color: panel === p.id ? '#fff' : '#374151' }}>
              {p.label}
            </button>
          ))}
        </div>
        <div style={{ fontSize: '12px', color: '#9ca3af', marginTop: '-10px', marginBottom: '16px' }}>
          Datos al {new Date().toLocaleDateString('es-EC', { day: '2-digit', month: 'long', year: 'numeric' })} · actualizado en vivo desde la base
        </div>

        {panel !== 'ytd' && (
          <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap', alignItems: 'flex-end', background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '12px 16px' }}>
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#022847', alignSelf: 'center', marginRight: '4px' }}>Filtros</div>
            <div>
              <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Cliente</div>
              <select value={filtroCliente} onChange={e => setFiltroCliente(e.target.value)} style={{ background: '#fff', border: '1px solid #d1d5db', padding: '6px 10px', borderRadius: '8px', fontSize: '12px', color: '#374151', minWidth: '150px', cursor: 'pointer' }}>
                <option value="">Todos</option>
                {clientes.filter(c => despachos.some(d => d.cliente_id === c.id)).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </div>
            <div>
              <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Finca</div>
              <select value={filtroFinca} onChange={e => setFiltroFinca(e.target.value)} style={{ background: '#fff', border: '1px solid #d1d5db', padding: '6px 10px', borderRadius: '8px', fontSize: '12px', color: '#374151', minWidth: '150px', cursor: 'pointer' }}>
                <option value="">Todas</option>
                {fincasDisponibles.map(f => <option key={f.id} value={f.id}>{f.nombre}</option>)}
              </select>
            </div>
            <div>
              <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Zona</div>
              <select value={filtroZona} onChange={e => setFiltroZona(e.target.value)} style={{ background: '#fff', border: '1px solid #d1d5db', padding: '6px 10px', borderRadius: '8px', fontSize: '12px', color: '#374151', minWidth: '150px', cursor: 'pointer' }}>
                <option value="">Todas</option>
                <option value="Jambeli">Jambelí</option>
                <option value="Puna">Puná</option>
              </select>
            </div>
            {hayFiltros && (
              <button onClick={() => { setFiltroCliente(''); setFiltroFinca(''); setFiltroZona('') }}
                style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '7px 14px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
                Limpiar filtros
              </button>
            )}
          </div>
        )}

        {/* ── YTD ─────────────────────────────────────────────────────────────── */}
        {panel === 'ytd' && (
          <div>
            {loadingYTD ? (
              <div style={{ padding: '60px', textAlign: 'center', color: '#6b7280' }}>Cargando datos del año...</div>
            ) : (
              <>
                {/* Botones de exportar */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginBottom: '12px' }}>
                  <button onClick={exportarExcel}
                    style={{ background: '#fff', border: '1px solid #d1d5db', borderRadius: '8px', padding: '7px 14px', fontSize: '12px', color: '#022847', cursor: 'pointer', fontWeight: '500' }}>↓ Excel</button>
                  <button onClick={exportarPDF}
                    style={{ background: '#fff', border: '1px solid #d1d5db', borderRadius: '8px', padding: '7px 14px', fontSize: '12px', color: '#022847', cursor: 'pointer', fontWeight: '500' }}>↓ PDF</button>
                </div>
                {/* Cards acumulado año — fila 1 */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '12px' }}>
                  {[
                    { label: 'Lbs recibidas YTD', value: fmtLbs(ytdLbsRecib), sub: `de ${fmtLbs(ytdLbsProg)} programadas`, bg: '#022847', textColor: '#fff', subC: '#B5D4F4' },
                    { label: 'Bins transportados YTD', value: fmtN(ytdBins), sub: `${ytdDespachos} despachos generados`, bg: '#f0f4f8', textColor: '#022847', subC: '#6b7280' },
                    { label: 'Total liquidado YTD', value: `$ ${fmt(ytdLiq)}`, sub: 'Transportistas', bg: '#f0f4f8', textColor: '#022847', subC: '#6b7280' },
                    { label: 'Clientes atendidos YTD', value: ytdClientesSet.size, sub: `${aguajesCerrados} aguajes cerrados de ${aguajesTotal}`, bg: '#f0f4f8', textColor: '#022847', subC: '#6b7280' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: m.subC, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{m.label}</div>
                      <div style={{ fontSize: '22px', fontWeight: '700', color: m.textColor }}>{m.value}</div>
                      <div style={{ fontSize: '11px', color: m.subC, marginTop: '4px' }}>{m.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Aguajes del año — progress */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '16px 20px', marginBottom: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <div style={{ fontSize: '13px', fontWeight: '600', color: '#022847' }}>Aguajes {anioActual}</div>
                    <div style={{ fontSize: '12px', color: '#6b7280' }}>
                      <span style={{ fontWeight: '700', color: '#022847' }}>{aguajesCerrados}</span> cerrados · <span style={{ fontWeight: '700', color: '#0D6CB0' }}>{aguajesTotal - aguajesCerrados}</span> en curso · <span style={{ color: '#9ca3af' }}>{aguajesTotal} total</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {ytdData.sort((a, b) => a.aguaje.numero - b.aguaje.numero).map((x, i) => {
                      const isActivo = x.aguaje.estado === 'borrador' || x.aguaje.estado === 'reabierto'
                      const isCerrado = x.aguaje.estado === 'cerrado'
                      return (
                        <div key={i} onClick={() => { setAguajeSeleccionado(x.aguaje.id); setPanel('operacional') }}
                          style={{ padding: '6px 14px', borderRadius: '20px', fontSize: '12px', fontWeight: '600', cursor: 'pointer',
                            background: isActivo ? '#022847' : isCerrado ? '#EAF3DE' : '#f0f4f8',
                            color: isActivo ? '#fff' : isCerrado ? '#27500A' : '#6b7280',
                            border: `1px solid ${isActivo ? '#022847' : isCerrado ? '#86efac' : '#e5e7eb'}` }}>
                          #{x.aguaje.numero}
                          {isActivo && <span style={{ marginLeft: '4px', fontSize: '10px', opacity: 0.8 }}>●</span>}
                          {isCerrado && <span style={{ marginLeft: '4px', fontSize: '10px' }}>✓</span>}
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Cards por entidad */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}>
                  {[
                    { label: 'CostaMarket YTD', value: `$ ${fmt(ytdCM)}`, bg: '#022847', textColor: '#fff', subC: '#B5D4F4', sub: 'Terrestre + marítimo Jambeli' },
                    { label: 'Avaloil YTD', value: `$ ${fmt(ytdAV)}`, bg: '#064979', textColor: '#fff', subC: '#B5D4F4', sub: 'Servicio de transporte' },
                    { label: 'Pacific YTD', value: `$ ${fmt(ytdPacific)}`, bg: '#EAF3DE', textColor: '#15803d', subC: '#6b7280', sub: 'Marítimo Puna' },
                    { label: 'Total facturado YTD', value: `$ ${fmt(ytdCM + ytdAV + ytdPacific)}`, bg: 'linear-gradient(135deg, #0D6CB0 0%, #064979 100%)', textColor: '#fff', subC: '#B5D4F4', sub: 'CostaMarket + Avaloil + Pacific' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: m.subC, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{m.label}</div>
                      <div style={{ fontSize: '22px', fontWeight: '700', color: m.textColor }}>{m.value}</div>
                      <div style={{ fontSize: '11px', color: m.subC, marginTop: '4px' }}>{m.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Gráfica lbs por aguaje con deltas */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '20px', marginBottom: '16px' }}>
                  <div style={{ fontSize: '13px', fontWeight: '600', color: '#022847', marginBottom: '4px' }}>Lbs recibidas por aguaje</div>
                  <div style={{ fontSize: '11px', color: '#9ca3af', marginBottom: '20px' }}>Clic para ir al aguaje · barra azul claro = programadas · barra sólida = recibidas</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px', height: '200px', overflowX: 'auto', paddingBottom: '8px' }}>
                    {ytdData.sort((a, b) => a.aguaje.numero - b.aguaje.numero).map((x, i) => {
                      const hProg = maxYtdLbs > 0 ? (x.lbs_prog / maxYtdLbs * 160) : 0
                      const hRecib = maxYtdLbs > 0 ? (x.lbs_recib / maxYtdLbs * 160) : 0
                      const pct = x.lbs_prog > 0 ? ((x.lbs_recib / x.lbs_prog) * 100).toFixed(1) : 0
                      const delta = x.lbs_recib - x.lbs_prog
                      const barColor = colorCumpl(pct)
                      const isSelected = x.aguaje.id === aguajeSeleccionado
                      return (
                        <div key={i} onClick={() => { setAguajeSeleccionado(x.aguaje.id); setPanel('operacional') }}
                          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', cursor: 'pointer', minWidth: '72px', flex: '1' }}>
                          {/* Delta */}
                          <div style={{ fontSize: '9px', fontWeight: '600', color: delta >= 0 ? '#15803d' : '#6b7280', textAlign: 'center' }}>
                            {delta >= 0 ? '+' : ''}{fmtLbs(delta)}
                          </div>
                          {/* % cumplimiento */}
                          <div style={{ fontSize: '10px', fontWeight: '700', color: barColor }}>{pct}%</div>
                          {/* Barras */}
                          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '3px', height: '140px' }}>
                            <div style={{ width: '22px', background: '#0D6CB0', opacity: 0.2, borderRadius: '4px 4px 0 0', height: `${hProg}px` }} />
                            <div style={{ width: '22px', background: isSelected ? '#022847' : barColor, borderRadius: '4px 4px 0 0', height: `${hRecib}px`, boxShadow: isSelected ? '0 0 0 2px #022847' : 'none' }} />
                          </div>
                          <div style={{ fontSize: '10px', color: isSelected ? '#022847' : '#6b7280', fontWeight: isSelected ? '700' : '400', textAlign: 'center' }}>
                            #{x.aguaje.numero}
                          </div>
                          <div style={{ fontSize: '9px', color: '#9ca3af', textAlign: 'center' }}>{fmtLbs(x.lbs_recib)}</div>
                          {/* Despachos */}
                          <div style={{ fontSize: '9px', color: '#B5D4F4', background: '#022847', borderRadius: '10px', padding: '1px 6px', textAlign: 'center' }}>
                            {x.num_despachos} desp.
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <div style={{ display: 'flex', gap: '16px', fontSize: '11px', justifyContent: 'flex-end', marginTop: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><div style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#0D6CB0', opacity: 0.2 }} /><span style={{ color: '#6b7280' }}>Programadas</span></div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><div style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#0D6CB0' }} /><span style={{ color: '#6b7280' }}>Recibidas</span></div>
                  </div>
                </div>

                {/* Tabla resumen YTD */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 18px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                    Resumen por aguaje — {anioActual}
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['Aguaje', 'Despachos', 'Clientes', 'Lbs prog.', 'Lbs recib.', 'Delta', '% Cumpl.', 'Bins', 'Liquidado', 'CostaMarket', 'Avaloil', 'Pacific'].map((h, i) => (
                          <th key={i} style={{ padding: '10px 12px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ytdData.sort((a, b) => a.aguaje.numero - b.aguaje.numero).map((x, i) => {
                        const pct = x.lbs_prog > 0 ? ((x.lbs_recib / x.lbs_prog) * 100).toFixed(1) : 0
                        const pctColor = colorCumpl(pct)
                        const delta = x.lbs_recib - x.lbs_prog
                        const isSelected = x.aguaje.id === aguajeSeleccionado
                        return (
                          <tr key={i} onClick={() => setAguajeSeleccionado(x.aguaje.id)}
                            style={{ borderBottom: '0.5px solid #f3f4f6', background: isSelected ? '#f0f9ff' : i % 2 === 0 ? '#fff' : '#f9fafb', cursor: 'pointer', borderLeft: isSelected ? '3px solid #0D6CB0' : '3px solid transparent' }}>
                            <td style={{ padding: '10px 12px', fontWeight: '600', color: '#022847' }}>
                              Aguaje #{x.aguaje.numero}
                              {(x.aguaje.estado === 'borrador' || x.aguaje.estado === 'reabierto') && (
                                <span style={{ marginLeft: '6px', background: '#E6F1FB', color: '#0C447C', fontSize: '10px', padding: '1px 6px', borderRadius: '20px' }}>Activo</span>
                              )}
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>{x.num_despachos}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>{x.clientes_ids.length}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>{fmtLbs(x.lbs_prog)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>{fmtLbs(x.lbs_recib)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '600', color: delta >= 0 ? '#15803d' : '#6b7280' }}>
                              {delta >= 0 ? '+' : ''}{fmtLbs(delta)}
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '600', color: pctColor }}>{pct}%</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>{fmtN(x.bins)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>$ {fmt(x.total_liq)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>$ {fmt(x.total_cm)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>$ {fmt(x.total_av)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>$ {fmt(x.total_pacific)}</td>
                          </tr>
                        )
                      })}
                      <tr style={{ background: '#022847' }}>
                        <td style={{ padding: '10px 12px', color: '#fff', fontWeight: '700' }}>TOTAL {anioActual}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{ytdDespachos}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{ytdClientesSet.size}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtLbs(ytdLbsProg)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtLbs(ytdLbsRecib)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', color: ytdLbsRecib >= ytdLbsProg ? '#86efac' : '#fca5a5' }}>
                          {ytdLbsRecib - ytdLbsProg >= 0 ? '+' : ''}{fmtLbs(ytdLbsRecib - ytdLbsProg)}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>
                          {ytdLbsProg > 0 ? ((ytdLbsRecib / ytdLbsProg) * 100).toFixed(1) : 0}%
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtN(ytdBins)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>$ {fmt(ytdLiq)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>$ {fmt(ytdCM)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>$ {fmt(ytdAV)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>$ {fmt(ytdPacific)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* ── TENDENCIA DE UTILIDAD % ──────────────────────────────── */}
                {(() => {
                  const serie = [...ytdData].sort((a, b) => a.aguaje.numero - b.aguaje.numero)
                    .filter(x => x.ingreso_bruto > 0)
                    .map(x => ({ num: x.aguaje.numero, m: (x.utilidad / x.ingreso_bruto) * 100 }))
                  if (serie.length < 2) return null
                  const W = 620, H = 175, pl = 36, pr = 16, pt = 18, pb = 26
                  const iw = W - pl - pr, ih = H - pt - pb
                  const ms = serie.map(s => s.m)
                  const maxM = Math.max(...ms, 5), minM = Math.min(...ms, 0)
                  const xAt = i => pl + (i / (serie.length - 1)) * iw
                  const yAt = m => pt + ih - ((m - minM) / (maxM - minM || 1)) * ih
                  const pts = serie.map((s, i) => `${xAt(i)},${yAt(s.m)}`).join(' ')
                  const prom = ms.reduce((a, b) => a + b, 0) / ms.length
                  return (
                    <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '12px', overflow: 'hidden', marginTop: '16px' }}>
                      <div style={{ padding: '12px 16px', borderBottom: '0.5px solid #e5e7eb', fontSize: '14px', fontWeight: '600', color: '#022847', display: 'flex', justifyContent: 'space-between' }}>
                        <span>Tendencia de utilidad %</span>
                        <span style={{ fontSize: '11px', fontWeight: '400', color: '#9ca3af' }}>margen por aguaje · promedio {prom.toFixed(0)}%</span>
                      </div>
                      <div style={{ padding: '12px 8px' }}>
                        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
                          <line x1={pl} y1={yAt(0)} x2={W - pr} y2={yAt(0)} stroke="#e5e7eb" strokeWidth="1" strokeDasharray="3 3" />
                          <line x1={pl} y1={yAt(prom)} x2={W - pr} y2={yAt(prom)} stroke="#d1d5db" strokeWidth="1" />
                          <polyline points={pts} fill="none" stroke="#0D6CB0" strokeWidth="2" />
                          {serie.map((s, i) => (
                            <g key={i}>
                              <circle cx={xAt(i)} cy={yAt(s.m)} r="3.5" fill={s.m >= 0 ? '#15803d' : '#dc2626'} />
                              <text x={xAt(i)} y={yAt(s.m) - 8} fontSize="9" fill="#6b7280" textAnchor="middle">{s.m.toFixed(0)}%</text>
                              <text x={xAt(i)} y={H - 8} fontSize="9" fill="#9ca3af" textAnchor="middle">#{s.num}</text>
                            </g>
                          ))}
                        </svg>
                      </div>
                    </div>
                  )
                })()}

                {/* ── ALERTAS ACCIONABLES ─────────────────────────────────────── */}
                {(() => {
                  const alertas = []
                  ytdData.forEach(x => {
                    const cumpl = x.lbs_prog > 0 ? (x.lbs_recib / x.lbs_prog) * 100 : 100
                    if (x.pendientes > 0) alertas.push({ id: x.aguaje.id, panel: 'operacional', sev: 'alta', txt: `Aguaje #${x.aguaje.numero}: ${x.pendientes} despacho${x.pendientes !== 1 ? 's' : ''} sin finalizar — números incompletos` })
                    if (x.utilidad < 0) alertas.push({ id: x.aguaje.id, panel: 'costos', sev: 'alta', txt: `Aguaje #${x.aguaje.numero}: utilidad negativa ($ ${fmt(x.utilidad)}) — ver desglose de costos por cliente` })
                    if (x.lbs_prog > 0 && cumpl < 70) alertas.push({ id: x.aguaje.id, panel: 'operacional', sev: 'media', txt: `Aguaje #${x.aguaje.numero}: cumplimiento ${cumpl.toFixed(0)}% — recepción muy por debajo de lo programado` })
                  })
                  const sevColor = { alta: { bg: '#fef2f2', bd: '#fca5a5', tx: '#dc2626' }, media: { bg: '#fffbeb', bd: '#fcd34d', tx: '#b45309' } }
                  if (!alertas.length) {
                    return (
                      <div style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '12px', padding: '14px 18px', marginTop: '16px' }}>
                        <span style={{ fontSize: '13px', fontWeight: '600', color: '#15803d' }}>Todo en orden — sin alertas en el año</span>
                      </div>
                    )
                  }
                  return (
                    <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '12px', padding: '14px 18px', marginTop: '16px' }}>
                      <div style={{ fontSize: '13px', fontWeight: '700', color: '#022847', marginBottom: '10px' }}>
                        Requiere atención <span style={{ fontWeight: '400', color: '#9ca3af' }}>· {alertas.length}</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {alertas.map((a, i) => {
                          const c = sevColor[a.sev]
                          return (
                            <div key={i} onClick={() => { setAguajeSeleccionado(a.id); setPanel(a.panel) }}
                              style={{ background: c.bg, border: `1px solid ${c.bd}`, borderRadius: '8px', padding: '8px 12px', display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12px', color: c.tx, fontWeight: '500' }}>
                              <span>{a.txt}</span>
                              <span style={{ marginLeft: 'auto', fontSize: '11px', color: '#9ca3af' }}>ver →</span>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )
                })()}

                {/* ── RANKING DE RENTABILIDAD (GRÁFICO + FILTRO DE AGUAJES) ────── */}
                {ytdPorCliente.length > 0 && (() => {
                  const selSet = new Set(rankAguajes)
                  const enSel = agId => selSet.size === 0 || selSet.has(agId)
                  const aguajesLista = [...ytdData].sort((a, b) => a.aguaje.numero - b.aguaje.numero)
                  const clientes = ytdPorCliente.map(cli => {
                    const ags = Object.values(cli.aguajes).filter(a => enSel(a.agId))
                    return {
                      id: cli.id, nombre: cli.nombre,
                      ingreso: ags.reduce((s, a) => s + a.ingreso, 0),
                      utilidad: ags.reduce((s, a) => s + a.utilidad, 0),
                      despachos: ags.reduce((s, a) => s + a.despachos, 0),
                      agsDetalle: ags.sort((a, b) => a.agNum - b.agNum),
                    }
                  }).filter(c => c.despachos > 0).sort((a, b) => b.utilidad - a.utilidad)
                  const maxUtil = Math.max(...clientes.map(c => Math.abs(c.utilidad)), 1)
                  const aguajesRank = aguajesLista.filter(x => enSel(x.aguaje.id) && x.num_despachos > 0)
                    .map(x => ({ num: x.aguaje.numero, id: x.aguaje.id, utilidad: x.utilidad, ingreso: x.ingreso_bruto }))
                    .sort((a, b) => b.utilidad - a.utilidad)
                  const maxUtilAg = Math.max(...aguajesRank.map(a => Math.abs(a.utilidad)), 1)
                  const toggleAg = id => setRankAguajes(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
                  return (
                    <div style={{ marginTop: '16px' }}>
                      {/* Filtro de aguajes */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px', position: 'relative', zIndex: 10 }}>
                        <span style={{ fontSize: '13px', color: '#6b7280' }}>Aguajes:</span>
                        <div onClick={() => setRankFiltroAbierto(!rankFiltroAbierto)}
                          style={{ background: '#fff', border: '1px solid #d1d5db', borderRadius: '8px', padding: '7px 12px', fontSize: '13px', color: '#022847', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {selSet.size === 0 ? 'Todos' : `${selSet.size} seleccionado${selSet.size !== 1 ? 's' : ''}`} <span style={{ color: '#9ca3af' }}>▾</span>
                        </div>
                        {rankFiltroAbierto && (
                          <div style={{ position: 'absolute', top: '40px', left: '70px', zIndex: 20, background: '#fff', border: '1px solid #e5e7eb', borderRadius: '10px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)', padding: '8px', maxHeight: '280px', overflowY: 'auto', minWidth: '190px' }}>
                            <div onClick={() => setRankAguajes([])} style={{ padding: '7px 10px', fontSize: '13px', cursor: 'pointer', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: selSet.size === 0 ? '600' : '400', color: '#022847' }}>
                              <input type="checkbox" readOnly checked={selSet.size === 0} /> Todos
                            </div>
                            {aguajesLista.map(x => (
                              <div key={x.aguaje.id} onClick={() => toggleAg(x.aguaje.id)} style={{ padding: '7px 10px', fontSize: '13px', cursor: 'pointer', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '8px', color: '#374151' }}>
                                <input type="checkbox" readOnly checked={selSet.has(x.aguaje.id)} /> Aguaje #{x.aguaje.numero}
                              </div>
                            ))}
                          </div>
                        )}
                        {selSet.size > 0 && <span onClick={() => setRankAguajes([])} style={{ fontSize: '12px', color: '#0D6CB0', cursor: 'pointer' }}>limpiar</span>}
                      </div>

                      {/* Ranking de clientes */}
                      <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '12px', overflow: 'hidden', marginBottom: '14px' }}>
                        <div style={{ padding: '12px 16px', borderBottom: '0.5px solid #e5e7eb', fontSize: '14px', fontWeight: '600', color: '#022847' }}>Ranking de clientes por utilidad</div>
                        <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                          {clientes.map((c, i) => {
                            const margen = c.ingreso > 0 ? ((c.utilidad / c.ingreso) * 100).toFixed(0) : null
                            const w = Math.max(2, (Math.abs(c.utilidad) / maxUtil) * 100)
                            const pos = c.utilidad >= 0
                            const exp = rankCliExp === c.id
                            return (
                              <Fragment key={c.id}>
                                <div onClick={() => setRankCliExp(exp ? null : c.id)} style={{ cursor: 'pointer' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                                    <span style={{ fontWeight: '500', color: '#022847' }}>{i + 1} · {c.nombre}</span>
                                    <span style={{ fontWeight: '500', color: pos ? '#15803d' : '#dc2626' }}>$ {fmt(c.utilidad)}{margen !== null ? ` · ${margen}%` : ''}</span>
                                  </div>
                                  <div style={{ height: '16px', background: '#eef2f6', borderRadius: '4px', overflow: 'hidden' }}>
                                    <div style={{ width: `${w}%`, height: '100%', background: pos ? '#1D9E75' : '#E24B4A', borderRadius: '4px' }} />
                                  </div>
                                </div>
                                {exp && (
                                  <div style={{ background: '#fafbfc', border: '0.5px solid #eef2f6', borderRadius: '8px' }}>
                                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                                      <thead><tr style={{ color: '#9ca3af' }}>
                                        {['Aguaje', 'Ingreso', 'Utilidad', 'Margen'].map((h, hi) => <th key={hi} style={{ padding: '6px 14px', textAlign: hi === 0 ? 'left' : 'right', fontWeight: '500' }}>{h}</th>)}
                                      </tr></thead>
                                      <tbody>
                                        {c.agsDetalle.map(a => {
                                          const m = a.ingreso > 0 ? ((a.utilidad / a.ingreso) * 100).toFixed(0) : null
                                          return (
                                            <tr key={a.agId}>
                                              <td style={{ padding: '5px 14px', color: '#374151' }}>#{a.agNum}</td>
                                              <td style={{ padding: '5px 14px', textAlign: 'right', color: '#374151' }}>$ {fmt(a.ingreso)}</td>
                                              <td style={{ padding: '5px 14px', textAlign: 'right', color: a.utilidad >= 0 ? '#15803d' : '#dc2626' }}>$ {fmt(a.utilidad)}</td>
                                              <td style={{ padding: '5px 14px', textAlign: 'right', color: '#6b7280' }}>{m === null ? '—' : m + '%'}</td>
                                            </tr>
                                          )
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </Fragment>
                            )
                          })}
                        </div>
                        <div style={{ padding: '8px 16px', borderTop: '0.5px solid #eef2f6', fontSize: '11px', color: '#9ca3af' }}>Clic en un cliente para ver cómo le fue aguaje por aguaje</div>
                      </div>

                      {/* Ranking de aguajes */}
                      <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '12px', overflow: 'hidden' }}>
                        <div style={{ padding: '12px 16px', borderBottom: '0.5px solid #e5e7eb', fontSize: '14px', fontWeight: '600', color: '#022847' }}>Ranking de aguajes por utilidad</div>
                        <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                          {aguajesRank.map(a => {
                            const margen = a.ingreso > 0 ? ((a.utilidad / a.ingreso) * 100).toFixed(0) : null
                            const w = Math.max(2, (Math.abs(a.utilidad) / maxUtilAg) * 100)
                            const pos = a.utilidad >= 0
                            return (
                              <div key={a.id} onClick={() => setAguajeSeleccionado(a.id)} style={{ cursor: 'pointer' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                                  <span style={{ fontWeight: '500', color: '#022847' }}>Aguaje #{a.num}</span>
                                  <span style={{ fontWeight: '500', color: pos ? '#15803d' : '#dc2626' }}>$ {fmt(a.utilidad)}{margen !== null ? ` · ${margen}%` : ''}</span>
                                </div>
                                <div style={{ height: '14px', background: '#eef2f6', borderRadius: '4px', overflow: 'hidden' }}>
                                  <div style={{ width: `${w}%`, height: '100%', background: pos ? '#185FA5' : '#E24B4A', borderRadius: '4px' }} />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  )
                })()}
              </>
            )}
          </div>
        )}

        {/* Alerta pendientes paneles 2-5 */}
        {panel !== 'ytd' && rd?.despPendientes?.length > 0 && (
          <div style={{ background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '10px', padding: '14px 18px', marginBottom: '16px', display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <span style={{ fontSize: '20px' }}>⚠️</span>
            <div>
              <div style={{ fontSize: '13px', fontWeight: '700', color: '#dc2626' }}>
                {rd.despPendientes.length} despacho{rd.despPendientes.length !== 1 ? 's' : ''} sin finalizar — números incompletos
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                {rd.despPendientes.map((d, i) => (
                  <span key={i} style={{ background: '#fee2e2', color: '#dc2626', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>
                    {d.fecha} · {d.clientes?.nombre} · {d.estado}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {loading && panel !== 'ytd' && (
          <div style={{ padding: '60px', textAlign: 'center', color: '#6b7280' }}>Cargando aguaje #{aguajeSel?.numero}...</div>
        )}

        {!loading && rd && (
          <>
            {/* ── OPERACIONAL ───────────────────────────────────────────────── */}
            {panel === 'operacional' && (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
                  {[
                    { label: 'Total despachos', value: rd.total_despachos, sub: `${rd.porCliente.length} clientes`, icon: '📦' },
                    { label: 'Lbs programadas', value: fmtLbs(rd.total_lbs_prog), sub: '', icon: '📋' },
                    { label: 'Lbs recibidas', value: fmtLbs(rd.total_lbs_recib), sub: `${rd.total_lbs_prog > 0 ? ((rd.total_lbs_recib / rd.total_lbs_prog) * 100).toFixed(1) : 0}% cumplimiento`, icon: '✅' },
                    { label: 'Bins transportados', value: fmtN(rd.total_bins), sub: `${rd.total_guias} guías generadas`, icon: '🚛' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: '#fff', borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <div style={{ fontSize: '11px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{m.label}</div>
                        <span style={{ fontSize: '18px' }}>{m.icon}</span>
                      </div>
                      <div style={{ fontSize: '24px', fontWeight: '700', color: '#022847' }}>{m.value}</div>
                      {m.sub && <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '4px' }}>{m.sub}</div>}
                    </div>
                  ))}
                </div>

                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 18px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Resumen por cliente — Aguaje #{aguajeSel?.numero}</span>
                    <span style={{ fontSize: '11px', color: '#9ca3af', fontWeight: '400' }}>Doble clic en una fila para ver guías</span>
                  </div>

                  {rd.porCliente.sort((a, b) => b.lbs_recibidas - a.lbs_recibidas).map((dc, ci) => {
                    const despsC = despachosFiltrados.filter(d => d.cliente_id === dc.cliente?.id)
                    const guiasC = guiasFiltradas.filter(g => despsC.some(d => d.id === g.despacho_id))
                    const pct = dc.lbs_programadas > 0 ? ((dc.lbs_recibidas / dc.lbs_programadas) * 100).toFixed(1) : 0
                    const pctColor = colorCumpl(pct)
                    const dif = dc.lbs_recibidas - dc.lbs_programadas
                    const isExpanded = despExpandido === dc.cliente?.id

                    return (
                      <div key={ci}>
                        {/* Fila cliente */}
                        <div onDoubleClick={() => setDespExpandido(isExpanded ? null : dc.cliente?.id)}
                          style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr', gap: '0', borderBottom: '0.5px solid #f3f4f6', background: isExpanded ? '#f0f9ff' : ci % 2 === 0 ? '#fff' : '#f9fafb', cursor: 'pointer', borderLeft: isExpanded ? '3px solid #0D6CB0' : '3px solid transparent' }}>
                          {[
                            { val: dc.cliente?.nombre, style: { padding: '11px 14px', fontWeight: '600', color: '#022847', fontSize: '12px' } },
                            { val: despsC.length, style: { padding: '11px 14px', textAlign: 'right', fontSize: '12px', color: '#374151' } },
                            { val: guiasC.length, style: { padding: '11px 14px', textAlign: 'right', fontSize: '12px', color: '#374151' } },
                            { val: fmtLbs(dc.lbs_programadas), style: { padding: '11px 14px', textAlign: 'right', fontSize: '12px', color: '#374151' } },
                            { val: fmtLbs(dc.lbs_recibidas), style: { padding: '11px 14px', textAlign: 'right', fontSize: '12px', color: '#374151' } },
                            { val: `${pct}%`, style: { padding: '11px 14px', textAlign: 'right', fontSize: '12px', fontWeight: '600', color: pctColor } },
                            { val: fmtN(dc.bins_total), style: { padding: '11px 14px', textAlign: 'right', fontSize: '12px', color: '#374151' } },
                            { val: `${dif >= 0 ? '+' : ''}${fmtLbs(dif)}`, style: { padding: '11px 14px', textAlign: 'right', fontSize: '12px', fontWeight: '500', color: dif >= 0 ? '#15803d' : '#6b7280' } },
                          ].map((cell, i) => <div key={i} style={cell.style}>{cell.val}</div>)}
                        </div>

                        {/* Guías expandidas */}
                        {isExpanded && (
                          <div style={{ background: '#f8fafc', borderBottom: '1px solid #e5e7eb' }}>
                            <div style={{ padding: '10px 14px', fontSize: '11px', fontWeight: '600', color: '#0D6CB0', borderBottom: '0.5px solid #e5e7eb' }}>
                              Guías de {dc.cliente?.nombre}
                            </div>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                              <thead>
                                <tr style={{ background: '#e8edf2' }}>
                                  {['No. Guía', 'Fecha', 'Finca', 'Placa', 'Lbs prog.', 'Lbs recib.', 'Diferencia', 'Bins'].map((h, i) => (
                                    <th key={i} style={{ padding: '7px 12px', textAlign: i >= 4 ? 'right' : 'left', fontWeight: '600', color: '#374151', fontSize: '10px', borderBottom: '0.5px solid #d1d5db' }}>{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {guiasC.sort((a, b) => {
                                  const da = despachos.find(d => d.id === a.despacho_id)
                                  const db = despachos.find(d => d.id === b.despacho_id)
                                  return (da?.fecha || '').localeCompare(db?.fecha || '')
                                }).map((g, gi) => {
                                  const desp = despachos.find(d => d.id === g.despacho_id)
                                  const difG = (g.lbs_recibidas || 0) - (g.lbs_programadas || 0)
                                  const placa = placaDe(g.despacho_transportistas) || '—'
                                  return (
                                    <tr key={gi} style={{ background: gi % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '0.5px solid #f3f4f6' }}>
                                      <td style={{ padding: '7px 12px', fontWeight: '600', color: '#0369a1' }}>#{g.numero_guia}</td>
                                      <td style={{ padding: '7px 12px', color: '#374151' }}>{desp?.fecha || '—'}</td>
                                      <td style={{ padding: '7px 12px', color: '#374151' }}>{g.fincas?.nombre}{g.piscinas?.numero ? ` P.${g.piscinas.numero}` : ''}</td>
                                      <td style={{ padding: '7px 12px', fontFamily: 'monospace', color: '#6b7280' }}>{placa}</td>
                                      <td style={{ padding: '7px 12px', textAlign: 'right' }}>{fmtLbs(g.lbs_programadas)}</td>
                                      <td style={{ padding: '7px 12px', textAlign: 'right' }}>{fmtLbs(g.lbs_recibidas)}</td>
                                      <td style={{ padding: '7px 12px', textAlign: 'right', fontWeight: '500', color: difG >= 0 ? '#15803d' : '#6b7280' }}>{difG >= 0 ? '+' : ''}{fmtLbs(difG)}</td>
                                      <td style={{ padding: '7px 12px', textAlign: 'right' }}>{fmtN(g.bins)}</td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )
                  })}

                  {/* Fila total */}
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr', background: '#022847' }}>
                    {[
                      { val: 'TOTAL', style: { padding: '10px 14px', color: '#fff', fontWeight: '700', fontSize: '12px' } },
                      { val: rd.total_despachos, style: { padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700', fontSize: '12px' } },
                      { val: rd.total_guias, style: { padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700', fontSize: '12px' } },
                      { val: fmtLbs(rd.total_lbs_prog), style: { padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700', fontSize: '12px' } },
                      { val: fmtLbs(rd.total_lbs_recib), style: { padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700', fontSize: '12px' } },
                      { val: `${rd.total_lbs_prog > 0 ? ((rd.total_lbs_recib / rd.total_lbs_prog) * 100).toFixed(1) : 0}%`, style: { padding: '10px 14px', textAlign: 'right', color: '#fde047', fontWeight: '700', fontSize: '12px' } },
                      { val: fmtN(rd.total_bins), style: { padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700', fontSize: '12px' } },
                      { val: `${rd.total_lbs_recib - rd.total_lbs_prog >= 0 ? '+' : ''}${fmtLbs(rd.total_lbs_recib - rd.total_lbs_prog)}`, style: { padding: '10px 14px', textAlign: 'right', fontWeight: '700', fontSize: '12px', color: rd.total_lbs_recib >= rd.total_lbs_prog ? '#86efac' : '#fca5a5' } },
                    ].map((cell, i) => <div key={i} style={cell.style}>{cell.val}</div>)}
                  </div>

                  {/* Headers encima de la tabla — los ponemos aquí como referencia visual */}
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr', background: '#f9fafb', borderTop: '0.5px solid #e5e7eb' }}>
                    {['Cliente', 'Despachos', 'Guías', 'Lbs prog.', 'Lbs recib.', '% Cumpl.', 'Bins', 'Diferencia'].map((h, i) => (
                      <div key={i} style={{ padding: '8px 14px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '10px' }}>{h}</div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── LIQUIDACIONES ─────────────────────────────────────────────── */}
            {panel === 'operacional' && (
              // ↓ Liquidaciones de transportistas (unificado, al final del operacional)
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '20px' }}>
                  {[
                    { label: 'Total liquidado transportistas', value: `$ ${fmt(rd.total_liquidaciones)}`, bg: '#022847', textColor: '#fff', subC: '#B5D4F4' },
                    { label: 'Total guías', value: rd.total_guias, bg: '#f0f4f8', textColor: '#022847', subC: '#6b7280' },
                    { label: 'Total bins', value: fmtN(rd.total_bins), bg: '#f0f4f8', textColor: '#022847', subC: '#6b7280' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: m.subC, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{m.label}</div>
                      <div style={{ fontSize: '26px', fontWeight: '700', color: m.textColor }}>{m.value}</div>
                    </div>
                  ))}
                </div>

                {/* Por cliente → colapsable → por fecha → transportistas */}
                {rd.liqPorCliente.map((grupo, gi) => {
                  const isOpen = liqExpandidos[gi] !== false // default abierto
                  return (
                    <div key={gi} style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', marginBottom: '10px', overflow: 'hidden' }}>
                      {/* Header cliente — clickeable para colapsar */}
                      <div onClick={() => setLiqExpandidos(prev => ({ ...prev, [gi]: !isOpen }))}
                        style={{ padding: '14px 18px', background: '#022847', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                          <span style={{ color: '#fff', fontWeight: '700', fontSize: '14px' }}>{grupo.cliente}</span>
                          <span style={{ color: '#B5D4F4', fontSize: '11px' }}>{grupo.fechas.length} despacho{grupo.fechas.length !== 1 ? 's' : ''}</span>
                        </div>
                        <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                          <span style={{ color: '#fde047', fontWeight: '700', fontSize: '16px' }}>$ {fmt(grupo.total)}</span>
                          <span style={{ color: '#B5D4F4', fontSize: '14px', transition: 'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
                        </div>
                      </div>

                      {/* Fechas colapsables */}
                      {isOpen && grupo.fechas.map((fecha, fi) => (
                        <div key={fi} style={{ borderBottom: fi < grupo.fechas.length - 1 ? '0.5px solid #f3f4f6' : 'none' }}>
                          {/* Sub-header fecha */}
                          <div style={{ padding: '10px 18px', background: '#064979', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                              <span style={{ color: '#fff', fontWeight: '600', fontSize: '12px' }}>{fecha.fecha}</span>
                              <span style={{ color: '#B5D4F4', fontSize: '11px' }}>{fecha.guias} guías · {fmtN(fecha.bins)} bins · {fmtLbs(fecha.lbs_recib)} lbs</span>
                            </div>
                            <span style={{ color: '#fde047', fontWeight: '600', fontSize: '13px' }}>$ {fmt(fecha.total)}</span>
                          </div>

                          {/* Transportistas */}
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                            <thead>
                              <tr style={{ background: '#f9fafb' }}>
                                {['Transportista', 'Placa', 'Bins', 'Total a pagar'].map((h, i) => (
                                  <th key={i} style={{ padding: '7px 18px', textAlign: i >= 2 ? 'right' : 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {fecha.transportistas.map((t, ti) => (
                                <tr key={ti} style={{ borderBottom: '0.5px solid #f9fafb', background: ti % 2 === 0 ? '#fff' : '#fafafa' }}>
                                  <td style={{ padding: '8px 18px', fontWeight: '500', color: '#374151' }}>{t.nombre}</td>
                                  <td style={{ padding: '8px 18px', fontFamily: 'monospace', color: '#6b7280' }}>{t.placa}</td>
                                  <td style={{ padding: '8px 18px', textAlign: 'right', color: '#374151' }}>{fmtN(t.bins)}</td>
                                  <td style={{ padding: '8px 18px', textAlign: 'right', fontWeight: '600', color: '#022847' }}>$ {fmt(t.total)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  )
                })}

                {/* Total general */}
                <div style={{ background: '#022847', borderRadius: '12px', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
                  <div style={{ color: '#B5D4F4', fontSize: '13px', fontWeight: '600' }}>TOTAL GENERAL — AGUAJE #{aguajeSel?.numero}</div>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#fde047' }}>$ {fmt(rd.total_liquidaciones)}</div>
                </div>
              </div>
            )}

            {/* ── COSTOS ────────────────────────────────────────────────────── */}
            {panel === 'costos' && (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '12px' }}>
                  {[
                    { label: 'Ingreso bruto logística terrestre', value: `$ ${fmt(rd.total_ingreso_bruto)}`, sub: `${fmtLbs(rd.total_lbs_recib)} lbs · flete + stand by`, bg: '#022847', textColor: '#fff', subC: '#B5D4F4' },
                    { label: 'Total costos materiales', value: `$ ${fmt(rd.total_materiales)}`, sub: `${rd.total_ingreso_bruto > 0 ? ((rd.total_materiales / rd.total_ingreso_bruto) * 100).toFixed(1) : 0}% del ingreso`, bg: '#f0f4f8', textColor: '#022847', subC: '#6b7280' },
                    { label: 'Total transporte terrestre', value: `$ ${fmt(rd.total_transporte)}`, sub: `${rd.total_ingreso_bruto > 0 ? ((rd.total_transporte / rd.total_ingreso_bruto) * 100).toFixed(1) : 0}% del ingreso`, bg: '#f0f4f8', textColor: '#022847', subC: '#6b7280' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: m.subC, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{m.label}</div>
                      <div style={{ fontSize: '22px', fontWeight: '700', color: m.textColor }}>{m.value}</div>
                      <div style={{ fontSize: '11px', color: m.subC, marginTop: '4px' }}>{m.sub}</div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '12px' }}>
                  {[
                    { label: 'Gastos administrativos (1%)', value: `$ ${fmt(rd.total_gastos_admin)}`, bg: '#fefce8', textColor: '#713f12', subC: '#a16207', sub: '' },
                    { label: 'Utilidad neta operacional', value: `$ ${fmt(rd.total_utilidad)}`, sub: `${rd.total_ingreso_bruto > 0 ? ((rd.total_utilidad / rd.total_ingreso_bruto) * 100).toFixed(1) : 0}% del ingreso`, bg: rd.total_utilidad >= 0 ? '#f0fdf4' : '#fef2f2', textColor: rd.total_utilidad >= 0 ? '#15803d' : '#dc2626', subC: '#6b7280' },
                    { label: 'Utilidad 50/50 por entidad', value: `$ ${fmt(rd.total_utilidad / 2)} c/u`, sub: 'CostaMarket · Avaloil', bg: '#f0f9ff', textColor: '#0D6CB0', subC: '#6b7280' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: m.subC, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{m.label}</div>
                      <div style={{ fontSize: '22px', fontWeight: '700', color: m.textColor }}>{m.value}</div>
                      {m.sub && <div style={{ fontSize: '11px', color: m.subC, marginTop: '4px' }}>{m.sub}</div>}
                    </div>
                  ))}
                </div>

                {/* Tabla por cliente */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 18px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                    Desglose de costos por cliente
                  </div>
                  {(() => {
                    const negs = rd.porCliente.filter(dc => dc.utilidad < 0)
                    if (!negs.length) return null
                    return (
                      <div style={{ background: '#fef2f2', borderBottom: '1px solid #fca5a5', padding: '10px 18px', fontSize: '12px', color: '#dc2626' }}>
                        <span style={{ fontWeight: '700' }}>Pérdida en: </span>
                        {negs.map((dc, i) => <span key={i}>{i > 0 ? ' · ' : ''}{dc.cliente?.nombre} $ {fmt(dc.utilidad)}</span>)}
                        <span style={{ color: '#9ca3af', marginLeft: '8px' }}>· clic en la fila para ver por qué</span>
                      </div>
                    )
                  })()}
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['Cliente', 'Ingreso terrestre', 'Materiales', 'Transporte', 'Gastos admin', 'Utilidad', '%'].map((h, i) => (
                          <th key={i} style={{ padding: '10px 14px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rd.porCliente.sort((a, b) => b.ingreso_bruto - a.ingreso_bruto).map((dc, i) => {
                        const pct = dc.ingreso_bruto > 0 ? ((dc.utilidad / dc.ingreso_bruto) * 100).toFixed(1) : 0
                        const neg = dc.utilidad < 0
                        const abierto = costoExpandido === dc.cliente?.id
                        const sinTarifa = (dc.tarifa_t || 0) === 0
                        return (
                          <Fragment key={i}>
                          <tr onClick={() => setCostoExpandido(abierto ? null : dc.cliente?.id)}
                            style={{ borderBottom: '0.5px solid #f3f4f6', background: neg ? '#fef2f2' : (i % 2 === 0 ? '#fff' : '#f9fafb'), cursor: 'pointer', borderLeft: neg ? '3px solid #dc2626' : '3px solid transparent' }}>
                            <td style={{ padding: '10px 14px', fontWeight: '600', color: '#022847' }}>{dc.cliente?.nombre}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>$ {fmt(dc.ingreso_bruto)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#dc2626' }}>$ {fmt(dc.total_materiales)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#dc2626' }}>$ {fmt(dc.total_transporte)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#6b7280' }}>$ {fmt(dc.gastos_admin)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: '600', color: dc.utilidad >= 0 ? '#15803d' : '#dc2626' }}>$ {fmt(dc.utilidad)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#6b7280' }}>{pct}%</td>
                          </tr>
                          {abierto && (
                            <tr style={{ background: '#fafbfc', borderBottom: '0.5px solid #e5e7eb' }}>
                              <td colSpan={7} style={{ padding: '14px 18px' }}>
                                <div style={{ fontSize: '12px', fontWeight: '700', color: '#022847', marginBottom: '8px' }}>Por qué — {dc.cliente?.nombre}</div>
                                <div style={{ maxWidth: '460px', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span style={{ color: '#374151' }}>Ingreso terrestre (flete + stand by) · {fmtLbs(dc.lbs_recibidas)} lbs · $ {(dc.tarifa_t || 0).toFixed(4)}/lb</span>
                                    <span style={{ fontWeight: '600', color: '#022847' }}>$ {fmt(dc.ingreso_bruto)}</span>
                                  </div>
                                  {sinTarifa && (
                                    <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '6px', padding: '6px 10px', color: '#b45309', fontSize: '11px' }}>
                                      Este cliente no tiene tarifa terrestre configurada → su ingreso sale en $0. Configúrala en la pestaña Tarifas y la utilidad se corrige.
                                    </div>
                                  )}
                                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dc2626' }}><span>(−) Materiales</span><span>$ {fmt(dc.total_materiales)}</span></div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dc2626' }}><span>(−) Transporte</span><span>$ {fmt(dc.total_transporte)}</span></div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6b7280' }}><span>(−) Gastos admin</span><span>$ {fmt(dc.gastos_admin)}</span></div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #e5e7eb', paddingTop: '5px', fontWeight: '700', color: dc.utilidad >= 0 ? '#15803d' : '#dc2626' }}><span>= Utilidad</span><span>$ {fmt(dc.utilidad)}</span></div>
                                </div>
                              </td>
                            </tr>
                          )}
                          </Fragment>
                        )
                      })}
                      <tr style={{ background: '#022847' }}>
                        <td style={{ padding: '10px 14px', color: '#fff', fontWeight: '700' }}>TOTAL</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>$ {fmt(rd.total_ingreso_bruto)}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fca5a5', fontWeight: '700' }}>$ {fmt(rd.total_materiales)}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fca5a5', fontWeight: '700' }}>$ {fmt(rd.total_transporte)}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#B5D4F4', fontWeight: '700' }}>$ {fmt(rd.total_gastos_admin)}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>$ {fmt(rd.total_utilidad)}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>
                          {rd.total_ingreso_bruto > 0 ? ((rd.total_utilidad / rd.total_ingreso_bruto) * 100).toFixed(1) : 0}%
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Material gastado por aguaje (año) */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden', marginTop: '16px' }}>
                  <div style={{ padding: '14px 18px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                    Material gastado por aguaje — {anioActual}
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['Aguaje', 'Bins', 'Material gastado', '% del ingreso'].map((h, i) => (
                          <th key={i} style={{ padding: '10px 14px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ytdData.sort((a, b) => a.aguaje.numero - b.aguaje.numero).map((x, i) => (
                        <tr key={i} onClick={() => setAguajeSeleccionado(x.aguaje.id)} style={{ borderBottom: '0.5px solid #f3f4f6', background: x.aguaje.id === aguajeSeleccionado ? '#f0f9ff' : i % 2 === 0 ? '#fff' : '#f9fafb', cursor: 'pointer' }}>
                          <td style={{ padding: '10px 14px', fontWeight: '600', color: '#022847' }}>Aguaje #{x.aguaje.numero}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right', color: '#374151' }}>{fmtN(x.bins)}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right', color: '#dc2626', fontWeight: '600' }}>$ {fmt(x.total_materiales)}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right', color: '#6b7280' }}>{x.ingreso_bruto > 0 ? ((x.total_materiales / x.ingreso_bruto) * 100).toFixed(1) : 0}%</td>
                        </tr>
                      ))}
                      <tr style={{ background: '#022847' }}>
                        <td style={{ padding: '10px 14px', color: '#fff', fontWeight: '700' }}>TOTAL {anioActual}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtN(ytdBins)}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fca5a5', fontWeight: '700' }}>$ {fmt(ytdData.reduce((s, x) => s + (x.total_materiales || 0), 0))}</td>
                        <td style={{ padding: '10px 14px' }} />
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Cantidades de materiales por cliente (aguaje actual) */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden', marginTop: '16px' }}>
                  <div style={{ padding: '14px 18px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                    Cantidades de materiales por cliente — Aguaje #{aguajeSel?.numero}
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['Cliente', 'Bins', 'Sacos hielo', 'Sellos', 'Kavetas caladas', 'Kavetas cónicas', 'Metabisulfito'].map((h, i) => (
                          <th key={i} style={{ padding: '10px 14px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rd.porCliente.map((dc, i) => {
                        const c = dc.cant || {}
                        const sellos = (c.sellos_cable || 0) + (c.sellos_plastico || 0) + (c.sellos_botella || 0) + (c.fajas || 0)
                        return (
                          <tr key={i} style={{ borderBottom: '0.5px solid #f3f4f6', background: i % 2 === 0 ? '#fff' : '#f9fafb' }}>
                            <td style={{ padding: '10px 14px', fontWeight: '600', color: '#022847' }}>{dc.cliente?.nombre}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmtN(c.bins)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmtN(c.sacos_hielo)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmtN(sellos)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmtN(c.kavetas_caladas)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmtN(c.kavetas_conicas)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmtN(c.metabisulfito)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* ── VENTAS EXTERNAS ──────────────────────────────────────── */}
                {rd.externosResumen?.clientes?.length > 0 && (
                  <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden', marginTop: '16px' }}>
                    <div style={{ padding: '14px 18px', borderBottom: '0.5px solid #e5e7eb', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: '#022847' }}>Ventas externas — Aguaje #{aguajeSel?.numero}</span>
                      <span style={{ fontSize: '11px', color: '#9ca3af' }}>Fuera del cálculo de utilidad · falta registrar el ingreso</span>
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ background: '#f9fafb' }}>
                          {['Cliente', 'Despachos', 'Lbs recibidas', 'Bins', 'Material (costo)'].map((h, i) => (
                            <th key={i} style={{ padding: '10px 14px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rd.externosResumen.clientes.map((e, i) => (
                          <tr key={i} style={{ borderBottom: '0.5px solid #f3f4f6', background: i % 2 === 0 ? '#fff' : '#f9fafb' }}>
                            <td style={{ padding: '10px 14px', fontWeight: '600', color: '#022847' }}>{e.nombre}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#374151' }}>{e.despachos}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#374151' }}>{fmtLbs(e.lbs_recibidas)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#374151' }}>{fmtN(e.bins)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#6b7280' }}>$ {fmt(e.materiales)}</td>
                          </tr>
                        ))}
                        <tr style={{ background: '#f0f4f8' }}>
                          <td style={{ padding: '10px 14px', fontWeight: '700', color: '#022847' }}>TOTAL EXTERNAS</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: '700', color: '#022847' }}>{rd.externosResumen.despachos}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: '700', color: '#022847' }}>{fmtLbs(rd.externosResumen.lbs_recibidas)}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: '700', color: '#022847' }}>{fmtN(rd.externosResumen.bins)}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: '700', color: '#022847' }}>$ {fmt(rd.externosResumen.materiales)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── FACTURACIÓN ───────────────────────────────────────────────── */}
            {panel === 'facturacion' && (
              <div>
                {/* Card total general destacado */}
                <div style={{ background: 'linear-gradient(135deg, #022847 0%, #064979 100%)', borderRadius: '14px', padding: '20px 24px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '11px', color: '#B5D4F4', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>Total General Aguaje #{aguajeSel?.numero}</div>
                    <div style={{ fontSize: '32px', fontWeight: '700', color: '#fde047' }}>$ {fmt(rd.total_general)}</div>
                    <div style={{ fontSize: '11px', color: '#B5D4F4', marginTop: '6px' }}>
                      Logística terrestre $ {fmt(rd.total_ingreso_bruto)} + marítimo $ {fmt(rd.porCliente.reduce((s, dc) => s + dc.maritimo_cm + dc.maritimo_pacific, 0))}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '11px', color: '#B5D4F4', marginBottom: '4px' }}>Desglose marítimo</div>
                    <div style={{ fontSize: '13px', color: '#fff', fontWeight: '500' }}>
                      Jambeli $ {fmt(rd.porCliente.reduce((s, dc) => s + dc.maritimo_cm, 0))}
                    </div>
                    <div style={{ fontSize: '13px', color: '#86efac', fontWeight: '500' }}>
                      Puna $ {fmt(rd.porCliente.reduce((s, dc) => s + dc.maritimo_pacific, 0))}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
                  {[
                    { label: 'Facturado total', value: `$ ${fmt(rd.total_general)}`, sub: 'CostaMarket + Avaloil + Pacific', bg: 'linear-gradient(135deg, #0D6CB0 0%, #064979 100%)', textColor: '#fff', subC: '#B5D4F4' },
                    { label: 'Total CostaMarket', value: `$ ${fmt(rd.total_cm)}`, sub: 'Terrestre (utilidad/2 + materiales)', bg: '#022847', textColor: '#fff', subC: '#B5D4F4' },
                    { label: 'Total Avaloil', value: `$ ${fmt(rd.total_av)}`, sub: 'Servicio de transporte', bg: '#064979', textColor: '#fff', subC: '#B5D4F4' },
                    { label: 'Total Pacific', value: `$ ${fmt(rd.total_pacific)}`, sub: 'Marítimo Puna', bg: '#EAF3DE', textColor: '#15803d', subC: '#6b7280' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: m.subC, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{m.label}</div>
                      <div style={{ fontSize: '20px', fontWeight: '700', color: m.textColor }}>{m.value}</div>
                      <div style={{ fontSize: '11px', color: m.subC, marginTop: '4px' }}>{m.sub}</div>
                    </div>
                  ))}
                </div>

                {rd.porCliente.sort((a, b) => (b.total_cm + b.total_av + b.total_pacific) - (a.total_cm + a.total_av + a.total_pacific)).map((dc, i) => (
                  <div key={i} style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', marginBottom: '12px', overflow: 'hidden' }}>
                    <div style={{ padding: '14px 18px', background: '#f0f4f8', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '0.5px solid #e5e7eb' }}>
                      <div>
                        <div style={{ fontSize: '15px', fontWeight: '700', color: '#022847' }}>{dc.cliente?.nombre}</div>
                        <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>
                          {fmtLbs(dc.lbs_recibidas)} lbs · tarifa $ {dc.tarifa_t.toFixed(4)}/lb
                          {dc.tarifa_m > 0 && ` · marítima $ ${dc.tarifa_m.toFixed(4)}/lb`}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '10px', color: '#9ca3af', marginBottom: '2px' }}>Total general cliente</div>
                        <div style={{ fontSize: '20px', fontWeight: '700', color: '#022847' }}>$ {fmt(dc.total_general)}</div>
                        <div style={{ fontSize: '10px', color: '#6b7280', marginTop: '2px' }}>
                          Terrestre $ {fmt(dc.ingreso_bruto)} + marítimo $ {fmt(dc.maritimo_cm + dc.maritimo_pacific)}
                        </div>
                      </div>
                    </div>
                    <div style={{ padding: '16px 18px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: dc.total_pacific > 0 ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)', gap: '10px' }}>
                        <div style={{ background: '#E6F1FB', borderRadius: '10px', padding: '12px 14px' }}>
                          <div style={{ fontSize: '10px', color: '#0C447C', fontWeight: '700', textTransform: 'uppercase', marginBottom: '6px' }}>CostaMarket</div>
                          <div style={{ fontSize: '18px', fontWeight: '700', color: '#022847' }}>$ {fmt(dc.total_cm)}</div>
                          <div style={{ fontSize: '10px', color: '#6b7280', marginTop: '4px' }}>
                            Utilidad $ {fmt(dc.utilidad * 0.5)} + materiales $ {fmt(dc.total_materiales)} (terrestre)
                          </div>
                        </div>
                        <div style={{ background: '#f0f4f8', borderRadius: '10px', padding: '12px 14px' }}>
                          <div style={{ fontSize: '10px', color: '#374151', fontWeight: '700', textTransform: 'uppercase', marginBottom: '6px' }}>Avaloil</div>
                          <div style={{ fontSize: '18px', fontWeight: '700', color: '#022847' }}>$ {fmt(dc.total_av)}</div>
                          <div style={{ fontSize: '10px', color: '#6b7280', marginTop: '4px' }}>
                            Utilidad $ {fmt(dc.utilidad * 0.5)} + transporte $ {fmt(dc.total_transporte)}
                          </div>
                        </div>
                        {dc.total_pacific > 0 && (
                          <div style={{ background: '#EAF3DE', borderRadius: '10px', padding: '12px 14px' }}>
                            <div style={{ fontSize: '10px', color: '#27500A', fontWeight: '700', textTransform: 'uppercase', marginBottom: '6px' }}>Pacific</div>
                            <div style={{ fontSize: '18px', fontWeight: '700', color: '#15803d' }}>$ {fmt(dc.total_pacific)}</div>
                            <div style={{ fontSize: '10px', color: '#6b7280', marginTop: '4px' }}>Marítimo Puna</div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {/* Total general final */}
                <div style={{ background: '#022847', borderRadius: '12px', padding: '18px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
                  <div style={{ color: '#B5D4F4', fontSize: '13px', fontWeight: '600' }}>TOTAL GENERAL — AGUAJE #{aguajeSel?.numero}</div>
                  <div style={{ display: 'flex', gap: '32px', alignItems: 'center' }}>
                    {[
                      { label: 'CostaMarket', value: rd.total_cm },
                      { label: 'Avaloil', value: rd.total_av },
                      ...(rd.total_pacific > 0 ? [{ label: 'Pacific', value: rd.total_pacific }] : []),
                    ].map((e, i) => (
                      <div key={i} style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '10px', color: '#B5D4F4', marginBottom: '2px' }}>{e.label}</div>
                        <div style={{ fontSize: '16px', fontWeight: '700', color: '#fff' }}>$ {fmt(e.value)}</div>
                      </div>
                    ))}
                    <div style={{ textAlign: 'right', borderLeft: '1px solid #064979', paddingLeft: '32px' }}>
                      <div style={{ fontSize: '10px', color: '#B5D4F4', marginBottom: '2px' }}>TOTAL GENERAL</div>
                      <div style={{ fontSize: '22px', fontWeight: '700', color: '#fde047' }}>$ {fmt(rd.total_general)}</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
