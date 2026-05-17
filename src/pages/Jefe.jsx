import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useNavigate } from 'react-router-dom'
import TablaDespachos from '../components/TablaDespachos'
import CatalogosInline from '../components/CatalogosInline'

export default function Jefe() {
  const { perfil, signOut } = useAuth()
  const navigate = useNavigate()
  const [aguajeActivo, setAguajeActivo] = useState(null)
  const [tarifas, setTarifas] = useState([])
  const [clientes, setClientes] = useState([])
  const [loading, setLoading] = useState(true)
  const [vista, setVista] = useState('despachos')
  const [editandoTarifa, setEditandoTarifa] = useState(null)
  const [tarifaValues, setTarifaValues] = useState({})
  const [notificaciones, setNotificaciones] = useState([])
  const [mostrandoNotif, setMostrandoNotif] = useState(false)
  const [dashDespachos, setDashDespachos] = useState([])
  const [dashGuias, setDashGuias] = useState([])
  const [dashDTs, setDashDTs] = useState([])
  const [dashLiqs, setDashLiqs] = useState([])
  const [dashTarifas, setDashTarifas] = useState([])
  const [clienteSeleccionado, setClienteSeleccionado] = useState(null)
  const [fechaSeleccionada, setFechaSeleccionada] = useState(null)
  const [loadingDash, setLoadingDash] = useState(false)
  const [liqClienteId, setLiqClienteId] = useState('')
  const [liqViendo, setLiqViendo] = useState(false)
  // Detalle costos
  const [dcClienteId, setDcClienteId] = useState('')
  const [dcViendo, setDcViendo] = useState(false)
  const [precios, setPrecios] = useState([])
  const [editandoPrecios, setEditandoPrecios] = useState(false)
  const [preciosEdit, setPreciosEdit] = useState({})
  const [savingPrecios, setSavingPrecios] = useState(false)
  const [dashGabarras, setDashGabarras] = useState([])

  useEffect(() => { cargarDatos() }, [])

  async function cargarDatos() {
    const { data: ag } = await supabaseCL
      .from('aguajes').select('*')
      .in('estado', ['borrador', 'reabierto'])
      .order('created_at', { ascending: false }).limit(1)
    const aguaje = ag?.[0] || null
    setAguajeActivo(aguaje)
    if (aguaje) {
      await Promise.all([
        cargarTarifas(aguaje.id),
        cargarNotificaciones(aguaje.id),
        cargarDashboard(aguaje.id),
      ])
    }
    const [{ data: cl }, { data: prec }] = await Promise.all([
      supabaseCL.from('clientes').select('id, nombre, repone_meta_sal').eq('activo', true).order('nombre'),
      supabaseCL.from('precios_materiales').select('*').eq('activo', true).order('concepto'),
    ])
    setClientes(cl || [])
    setPrecios(prec || [])
    setLoading(false)
  }

  async function cargarDashboard(aguajeId) {
    setLoadingDash(true)
    const { data: desps } = await supabaseCL
      .from('despachos')
      .select(`*, clientes(id, nombre), fincas(id, nombre, zona), piscinas(numero)`)
      .eq('aguaje_id', aguajeId).order('fecha')
    setDashDespachos(desps || [])
    if (desps?.length) {
      const ids = desps.map(d => d.id)
      const [{ data: guias }, { data: dts }, { data: liqs }, { data: tars }, { data: gabs }] = await Promise.all([
        supabaseCL.from('guias').select('*, fincas(id, nombre, zona), piscinas(numero), despacho_transportista_id, despacho_transportistas(transportistas(placa, chofer_nombre), meta_entregado, sal_entregada)').in('despacho_id', ids),
        supabaseCL.from('despacho_transportistas').select('*, tipo').in('despacho_id', ids),
        supabaseCL.from('liquidacion_despacho').select('despacho_id, total_pagar, aprobada').in('despacho_id', ids),
        supabaseCL.from('tarifas_cliente_aguaje').select('*').eq('aguaje_id', aguajeId),
        supabaseCL.from('despacho_transportistas').select('*, gabarras(nombre, entidad)').eq('tipo', 'maritimo').in('despacho_id', ids),
      ])
      setDashGuias(guias || [])
      setDashDTs(dts || [])
      setDashLiqs(liqs || [])
      setDashTarifas(tars || [])
      setDashGabarras(gabs || [])
    }
    setLoadingDash(false)
  }

  async function cargarNotificaciones(aguajeId) {
    const { data: despachos } = await supabaseCL
      .from('despachos').select('id, clientes(nombre), fecha').eq('aguaje_id', aguajeId)
    if (!despachos?.length) { setNotificaciones([]); return }
    const { data: liqs } = await supabaseCL
      .from('liquidacion_despacho')
      .select('id, despacho_id, total_pagar, aprobada, transportistas(chofer_nombre, placa)')
      .in('despacho_id', despachos.map(d => d.id)).eq('aprobada', false)
    if (!liqs?.length) { setNotificaciones([]); return }
    const notifs = liqs.map(l => {
      const despacho = despachos.find(d => d.id === l.despacho_id)
      return { liq_id: l.id, despacho_id: l.despacho_id, transportista: `${l.transportistas?.chofer_nombre} — ${l.transportistas?.placa}`, cliente: despacho?.clientes?.nombre, fecha: despacho?.fecha, total_pagar: l.total_pagar }
    })
    setNotificaciones(notifs)
  }

  async function aprobarLiquidacion(liqId) {
    await supabaseCL.from('liquidacion_despacho').update({ aprobada: true, aprobada_por: perfil?.id, aprobada_at: new Date().toISOString() }).eq('id', liqId)
    const notif = notificaciones.find(n => n.liq_id === liqId)
    if (notif?.despacho_id) {
      const { data: pendientes } = await supabaseCL.from('liquidacion_despacho').select('id').eq('despacho_id', notif.despacho_id).eq('aprobada', false)
      if (!pendientes?.length) await supabaseCL.from('despachos').update({ estado: 'finalizado' }).eq('id', notif.despacho_id)
    }
    await cargarNotificaciones(aguajeActivo.id)
    await cargarDatos()
  }

  async function cargarTarifas(aguajeId) {
    const { data } = await supabaseCL.from('tarifas_cliente_aguaje').select('*, clientes(nombre)').eq('aguaje_id', aguajeId).order('created_at')
    setTarifas(data || [])
  }

  async function guardarTarifa(tarifa) {
    if (tarifa.id) {
      await supabaseCL.from('tarifas_cliente_aguaje').update({ tarifa_terrestre_usd_lb: parseFloat(tarifaValues.terrestre), tarifa_maritima_usd_lb: parseFloat(tarifaValues.maritima) || 0 }).eq('id', tarifa.id)
    } else {
      await supabaseCL.from('tarifas_cliente_aguaje').insert({ aguaje_id: aguajeActivo.id, cliente_id: tarifaValues.cliente_id, tarifa_terrestre_usd_lb: parseFloat(tarifaValues.terrestre), tarifa_maritima_usd_lb: parseFloat(tarifaValues.maritima) || 0 })
    }
    setEditandoTarifa(null)
    cargarTarifas(aguajeActivo.id)
  }

  async function toggleReponeMeta(clienteId, valorActual) {
    await supabaseCL.from('clientes').update({ repone_meta_sal: !valorActual }).eq('id', clienteId)
    const { data: cl } = await supabaseCL.from('clientes').select('id, nombre, repone_meta_sal').eq('activo', true).order('nombre')
    setClientes(cl || [])
  }

  async function guardarPrecios() {
    setSavingPrecios(true)
    for (const [concepto, valor] of Object.entries(preciosEdit)) {
      await supabaseCL.from('precios_materiales')
        .update({ precio_unitario: parseFloat(valor), updated_at: new Date().toISOString() })
        .eq('concepto', concepto)
    }
    const { data: prec } = await supabaseCL.from('precios_materiales').select('*').eq('activo', true).order('concepto')
    setPrecios(prec || [])
    setEditandoPrecios(false)
    setPreciosEdit({})
    setSavingPrecios(false)
  }

  // ─── COMPUTAR LIQUIDACION ────────────────────────────────────────────────────
  function computarLiquidacion(clienteId) {
    const cliente = clientes.find(c => c.id === clienteId)
    const tarifa = dashTarifas.find(t => t.cliente_id === clienteId)
    const tarifa_t = tarifa?.tarifa_terrestre_usd_lb || 0
    const tarifa_m = tarifa?.tarifa_maritima_usd_lb || 0
    const desps = dashDespachos.filter(d => d.cliente_id === clienteId).sort((a, b) => a.fecha.localeCompare(b.fecha))
    const filas = desps.map(d => {
      const guiasD = dashGuias.filter(g => g.despacho_id === d.id)
      const dtsD = dashDTs.filter(dt => dt.despacho_id === d.id)
      const lbs_recib = guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
      const lbs_prog = d.lbs_programadas || 0
      const meta = dtsD.reduce((s, dt) => s + (dt.meta_entregado || 0), 0)
      const sal = dtsD.reduce((s, dt) => s + (dt.sal_entregada || 0), 0)
      const total_t = lbs_recib * tarifa_t
      const total_m = lbs_recib * tarifa_m
      const guiasPorDT = {}
      guiasD.forEach(g => {
        const dtId = g.despacho_transportista_id
        if (!guiasPorDT[dtId]) guiasPorDT[dtId] = []
        guiasPorDT[dtId].push(g.id)
      })
      const guias = guiasD.map(g => {
        const dtId = g.despacho_transportista_id
        const esPrimera = guiasPorDT[dtId]?.[0] === g.id
        const metaDT = g.despacho_transportistas?.meta_entregado || 0
        const salDT = g.despacho_transportistas?.sal_entregada || 0
        return {
          numero_guia: g.numero_guia,
          placa: g.despacho_transportistas?.transportistas?.placa || '',
          finca: g.fincas?.nombre || '',
          piscina: g.piscinas?.numero || '',
          lbs_prog: g.lbs_programadas || 0,
          lbs_recib: g.lbs_recibidas || 0,
          dif: (g.lbs_recibidas || 0) - (g.lbs_programadas || 0),
          meta: esPrimera ? metaDT : 0,
          sal: esPrimera ? salDT : 0,
          total: (g.lbs_recibidas || 0) * tarifa_t,
        }
      })
      return { fecha: d.fecha, lbs_prog, lbs_recib, dif: lbs_recib - lbs_prog, meta, sal, tarifa_t, total_t, tarifa_m, total_m, guias }
    })
    const totales = {
      lbs_prog: filas.reduce((s, f) => s + f.lbs_prog, 0),
      lbs_recib: filas.reduce((s, f) => s + f.lbs_recib, 0),
      dif: filas.reduce((s, f) => s + f.dif, 0),
      meta: filas.reduce((s, f) => s + f.meta, 0),
      sal: filas.reduce((s, f) => s + f.sal, 0),
      total_t: filas.reduce((s, f) => s + f.total_t, 0),
      total_m: filas.reduce((s, f) => s + f.total_m, 0),
    }
    return { cliente, tarifa_t, tarifa_m, filas, totales, repone_meta_sal: cliente?.repone_meta_sal || false }
  }

  // ─── COMPUTAR DETALLE DE COSTOS ──────────────────────────────────────────────
  function computarDetalleCostos(clienteId) {
    const cliente = clientes.find(c => c.id === clienteId)
    const tarifa = dashTarifas.find(t => t.cliente_id === clienteId)
    const tarifa_t = tarifa?.tarifa_terrestre_usd_lb || 0
    const tarifa_m = tarifa?.tarifa_maritima_usd_lb || 0
  
    const desps = dashDespachos.filter(d => d.cliente_id === clienteId)
    const despIds = desps.map(d => d.id)
  
    // Lbs programadas totales
    const lbs_programadas = desps.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
  
    // DTs terrestres reales
    const dts = dashDTs.filter(dt =>
      despIds.includes(dt.despacho_id) &&
      (dt.tipo === 'terrestre' || dt.tipo === 'logistica_propia_chofer')
    )
  
    // Guías del cliente con fecha del despacho
    const guiasCliente = dashGuias.filter(g => despIds.includes(g.despacho_id))
    const lbs_recibidas = guiasCliente.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
    const bins_total = dts.reduce((s, dt) => s + (dt.bins_total || 0), 0)
  
    // Cantidades reales de materiales
    const cant = {
      sacos_hielo:     dts.reduce((s, dt) => s + (dt.sacos_hielo || 0), 0),
      bins:            bins_total,
      kavetas_caladas: dts.reduce((s, dt) => s + (dt.kavetas_caladas || 0), 0),
      kavetas_conicas: dts.reduce((s, dt) => s + (dt.kavetas_conicas || 0), 0),
      sellos_cable:    dts.reduce((s, dt) => s + (dt.sellos_cable || 0), 0),
      sellos_plastico: dts.reduce((s, dt) => s + (dt.sellos_plastico || 0), 0),
      sellos_botella:  dts.reduce((s, dt) => s + (dt.sello_botella || 0), 0),
      fajas:           dts.reduce((s, dt) => s + (dt.fajas || 0), 0),
      metabisulfito: dts.reduce((s, dt) => s + Math.max(0, (dt.meta_entregado || 0) - (dt.meta_devuelto || 0)), 0),
    }
  
    // Precios unitarios como objeto
    const preciosMap = Object.fromEntries(precios.map(p => [p.concepto, parseFloat(p.precio_unitario) || 0]))
    const pctAdmin = preciosMap.gastos_admin / 100
  
    // Costos materiales
    const costos = {
      sacos_hielo:     cant.sacos_hielo     * preciosMap.sacos_hielo,
      bins:            cant.bins            * preciosMap.bins,
      bodega_bins:     cant.bins            * preciosMap.bodega_bins,
      kavetas_caladas: cant.kavetas_caladas * preciosMap.kavetas_caladas,
      kavetas_conicas: cant.kavetas_conicas * preciosMap.kavetas_conicas,
      sellos_cable:    cant.sellos_cable    * preciosMap.sellos_cable,
      sellos_plastico: cant.sellos_plastico * preciosMap.sellos_plastico,
      sellos_botella:  cant.sellos_botella  * preciosMap.sellos_botella,
      fajas:           cant.fajas           * preciosMap.fajas,
      metabisulfito:   cant.metabisulfito   * preciosMap.metabisulfito,
    }
    const sellos_total = costos.sellos_cable + costos.sellos_plastico + costos.sellos_botella + costos.fajas
    const cant_sellos = cant.sellos_cable + cant.sellos_plastico + cant.sellos_botella + cant.fajas
    const total_materiales = Object.values(costos).reduce((s, v) => s + v, 0)
  
    // Liquidaciones por guía agrupadas
    const liqsCliente = dashLiqs.filter(l => despIds.includes(l.despacho_id))
    const total_transporte = liqsCliente.reduce((s, l) => s + (l.total_pagar || 0), 0)
  
    // Guías de transporte con fecha del despacho para la tabla
    const guiasTransporte = dashGuias
      .filter(g => despIds.includes(g.despacho_id))
      .map(g => {
        const desp = desps.find(d => d.id === g.despacho_id)
        // La liquidación va por transportista, no por guía — agrupamos por despacho
        return { numero_guia: g.numero_guia, fecha: desp?.fecha || '', bins: g.bins || 0, total_pagar: 0 }
      })
  
    // Agregar total_pagar de liquidaciones por despacho a las guías
    // Distribuir proporcional a bins si hay múltiples guías por despacho
    const guiasConTotal = (() => {
      const result = []
      desps.forEach(d => {
        const guiasDesp = dashGuias.filter(g => g.despacho_id === d.id)
        const liqDesp = dashLiqs.filter(l => l.despacho_id === d.id)
        const totalLiqDesp = liqDesp.reduce((s, l) => s + (l.total_pagar || 0), 0)
        const totalBinsDesp = guiasDesp.reduce((s, g) => s + (g.bins || 0), 0)
        guiasDesp.forEach(g => {
          const proporcion = totalBinsDesp > 0 ? (g.bins || 0) / totalBinsDesp : 1 / (guiasDesp.length || 1)
          result.push({
            numero_guia: g.numero_guia,
            fecha: d.fecha,
            bins: g.bins || 0,
            total_pagar: totalLiqDesp * proporcion,
          })
        })
      })
      return result.sort((a, b) => a.fecha.localeCompare(b.fecha))
    })()
  
    const ingreso_bruto = lbs_recibidas * tarifa_t
    const gastos_admin = ingreso_bruto * pctAdmin
    const utilidad_operativa = ingreso_bruto - total_materiales - total_transporte
    const utilidad = utilidad_operativa - gastos_admin
  
    // Detalle a facturar
    const detalle = [
      { concepto: 'UTILIDAD LOGÍSTICA', cantidad: utilidad, pct_cm: 50, monto_cm: utilidad * 0.5, pct_av: 50, monto_av: utilidad * 0.5, nota: 'TRANSPORTE' },
      { concepto: 'VENTA DE HIELO', cantidad: cant.sacos_hielo, pct_cm: 100, monto_cm: costos.sacos_hielo, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'ALQUILER DE BINS', cantidad: cant.bins, pct_cm: 100, monto_cm: costos.bins, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'SERVICIO DE BODEGA BINS', cantidad: cant.bins, pct_cm: 100, monto_cm: costos.bodega_bins, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'ALQUILER DE KAVETAS CALADAS', cantidad: cant.kavetas_caladas, pct_cm: 100, monto_cm: costos.kavetas_caladas, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'ALQUILER DE KAVETAS CÓNICAS', cantidad: cant.kavetas_conicas, pct_cm: 100, monto_cm: costos.kavetas_conicas, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'SELLOS DE SEGURIDAD', cantidad: cant_sellos, pct_cm: 100, monto_cm: sellos_total, pct_av: 0, monto_av: 0, nota: 'TRANSPORTE' },
      { concepto: 'METABISULFITO', cantidad: cant.metabisulfito, pct_cm: 100, monto_cm: costos.metabisulfito, pct_av: 0, monto_av: 0, nota: 'INCLUYE IVA' },
      { concepto: 'SERVICIO DE TRANSPORTE', cantidad: '', pct_cm: 0, monto_cm: 0, pct_av: 100, monto_av: total_transporte, nota: 'NO INCLUYE IVA' },
    ]
    const total_cm = detalle.reduce((s, r) => s + r.monto_cm, 0)
    const total_av = detalle.reduce((s, r) => s + r.monto_av, 0)
  
    // Marítimo desglosado por finca
    const maritimoDetalle = []
    guiasCliente.forEach(g => {
      const lbs = g.lbs_recibidas || 0
      if (lbs === 0) return
      const zona = g.fincas?.zona === 'Puna' ? 'Puna' : 'Jambeli'
      const finca = g.fincas?.nombre || 'Sin finca'
      const existing = maritimoDetalle.find(x => x.zona === zona && x.finca === finca)
      if (existing) { existing.lbs += lbs; existing.total += lbs * tarifa_m }
      else maritimoDetalle.push({ zona, finca, lbs, total: lbs * tarifa_m })
    })
    maritimoDetalle.sort((a, b) => a.zona.localeCompare(b.zona) || a.finca.localeCompare(b.finca))
  
    const maritimo_cm = maritimoDetalle.filter(z => z.zona === 'Jambeli').reduce((s, z) => s + z.total, 0)
    const maritimo_pacific = maritimoDetalle.filter(z => z.zona === 'Puna').reduce((s, z) => s + z.total, 0)
  
    return {
      cliente, tarifa_t, tarifa_m,
      lbs_programadas, lbs_recibidas, bins_total,
      ingreso_bruto, total_materiales, total_transporte,
      gastos_admin, gastos_admin_pct: preciosMap.gastos_admin,
      utilidad_operativa, utilidad,
      cant, costos,
      precios: preciosMap,
      detalle, total_cm, total_av,
      guiasTransporte: guiasConTotal,
      maritimoDetalle, maritimo_cm, maritimo_pacific,
    }
  }

  // ─── IMPRIMIR DETALLE COSTOS ─────────────────────────────────────────────────
  function imprimirDetalleCostos() {
    const el = document.getElementById('doc-detalle-costos')
    if (!el) return
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(`<!DOCTYPE html>
<html><head><meta charset="utf-8">
<title>Detalle de Costos - ${dcData?.cliente?.nombre || ''}</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #111; padding: 20px 24px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 10px; }
  th { padding: 5px 7px; border: 1px solid #b0b8c4; text-align: center; font-size: 9px; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  th.navy { background: #022847 !important; color: #fff !important; }
  th.sub  { background: #e8edf2 !important; color: #111 !important; font-weight: 700; }
  td { padding: 4px 7px; border: 1px solid #dde1e6; }
  td.right { text-align: right; white-space: nowrap; }
  td.center { text-align: center; }
  td.bold { font-weight: 700; }
  tr.total-row td { background: #022847 !important; color: #fff !important; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  tr.sub-row td { background: #e8edf2 !important; font-weight: 600; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  tr.alt td { background: #f7f9fb !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .red { color: #dc2626 !important; font-weight: 700; }
  .green { color: #15803d !important; font-weight: 700; }
  .section-title { font-size: 12px; font-weight: 700; color: #022847; text-transform: uppercase; margin: 16px 0 8px; letter-spacing: 0.04em; }
  @media print { body { padding: 10px 14px; } @page { margin: 1cm; size: A4 landscape; } }
</style></head><body>
${el.innerHTML}
</body></html>`)
    w.document.close()
    w.onload = () => {
      setTimeout(() => {
        w.print()
        w.addEventListener('afterprint', () => w.close())
        setTimeout(() => { try { w.close() } catch (_) {} }, 120000)
      }, 400)
    }
  }

  // ─── DASHBOARD COMPUTATIONS ──────────────────────────────────────────────────
  const totalLbsProg = dashDespachos.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
  const totalLbsRecib = dashGuias.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
  const pctCumplimiento = totalLbsProg > 0 ? ((totalLbsRecib / totalLbsProg) * 100).toFixed(1) : 0
  const totalBins = dashGuias.reduce((s, g) => s + (g.bins || 0), 0)
  const totalLiquidacion = dashLiqs.reduce((s, l) => s + (l.total_pagar || 0), 0)
  const totalMeta = dashDTs.reduce((s, dt) => s + (dt.meta_entregado || 0), 0)
  const totalSal = dashDTs.reduce((s, dt) => s + (dt.sal_entregada || 0), 0)
  const numClientes = [...new Set(dashDespachos.map(d => d.cliente_id).filter(Boolean))].length
  const numPlanificados = dashDespachos.filter(d => d.estado === 'planificado').length
  const numDespachados = dashDespachos.filter(d => d.estado === 'despachado').length
  const numFinalizados = dashDespachos.filter(d => d.estado === 'finalizado').length

  const porCliente = dashDespachos.reduce((acc, d) => {
    if (!d.cliente_id) return acc
    if (!acc[d.cliente_id]) acc[d.cliente_id] = { id: d.cliente_id, nombre: d.clientes?.nombre, lbs_prog: 0, lbs_recib: 0, bins: 0, meta: 0, sal: 0 }
    acc[d.cliente_id].lbs_prog += d.lbs_programadas || 0
    const guiasD = dashGuias.filter(g => g.despacho_id === d.id)
    acc[d.cliente_id].lbs_recib += guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
    acc[d.cliente_id].bins += guiasD.reduce((s, g) => s + (g.bins || 0), 0)
    const dtsD = dashDTs.filter(dt => dt.despacho_id === d.id)
    acc[d.cliente_id].meta += dtsD.reduce((s, dt) => s + (dt.meta_entregado || 0), 0)
    acc[d.cliente_id].sal += dtsD.reduce((s, dt) => s + (dt.sal_entregada || 0), 0)
    return acc
  }, {})
  const topClientes = Object.values(porCliente).sort((a, b) => b.lbs_recib - a.lbs_recib)

  const porFecha = dashDespachos.reduce((acc, d) => {
    const fecha = d.fecha
    if (!acc[fecha]) acc[fecha] = { fecha, lbs_prog: 0, lbs_recib: 0, clientes: [] }
    acc[fecha].lbs_prog += d.lbs_programadas || 0
    const guiasD = dashGuias.filter(g => g.despacho_id === d.id)
    acc[fecha].lbs_recib += guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
    if (d.clientes?.nombre && !acc[fecha].clientes.includes(d.clientes.nombre)) acc[fecha].clientes.push(d.clientes.nombre)
    return acc
  }, {})
  const fechas = Object.values(porFecha).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const maxLbs = Math.max(...fechas.map(f => Math.max(f.lbs_prog, f.lbs_recib)), 1)

  const tarifaCliente = dashTarifas.find(t => t.cliente_id === clienteSeleccionado)
  const clienteData = porCliente[clienteSeleccionado]
  const despsFecha = fechaSeleccionada ? dashDespachos.filter(d => d.fecha === fechaSeleccionada) : []
  const COLORS = ['#0D6CB0', '#15803d', '#d97706', '#7c3aed', '#dc2626', '#0891b2', '#65a30d', '#ea580c']

  const fmt = n => (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const fmtN = n => (n || 0).toLocaleString()
  const fmtLbs = n => (n || 0).toLocaleString('es-EC')
  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '13px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }

  const liqData = liqViendo && liqClienteId ? computarLiquidacion(liqClienteId) : null
  const dcData = dcViendo && dcClienteId ? computarDetalleCostos(dcClienteId) : null

  // ─── IMPRIMIR LIQUIDACION ────────────────────────────────────────────────────
  function imprimirLiquidacion() {
    const el = document.getElementById('doc-liquidacion')
    if (!el) return
    const imgs = el.querySelectorAll('img')
    const conversiones = Array.from(imgs).map(img => new Promise(resolve => {
      if (!img.src || img.style.display === 'none') { resolve(); return }
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth || img.width || 1
      canvas.height = img.naturalHeight || img.height || 1
      const ctx = canvas.getContext('2d')
      try { ctx.drawImage(img, 0, 0); img.setAttribute('data-print-src', canvas.toDataURL()) } catch (_) {}
      resolve()
    }))
    Promise.all(conversiones).then(() => {
      const clone = el.cloneNode(true)
      clone.querySelectorAll('img').forEach((img, i) => {
        const src = imgs[i]?.getAttribute('data-print-src')
        if (src) img.src = src
      })
      const w = window.open('', '_blank')
      if (!w) return
      w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Liquidacion Logistica - ${liqData?.cliente?.nombre || ''}</title><style>
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #111; padding: 24px 28px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .liq-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
        .liq-header img { height: 60px; object-fit: contain; }
        .liq-title-row { display: flex; gap: 40px; margin-bottom: 16px; }
        .liq-title-row div { font-size: 13px; font-weight: 700; color: #111; text-transform: uppercase; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 10px; }
        th { padding: 5px 7px; border: 1px solid #b0b8c4; text-align: center; font-size: 9px; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        th.navy { background: #022847 !important; color: #fff !important; }
        th.azul { background: #1e4d8c !important; color: #fff !important; }
        th.celeste { background: #0891b2 !important; color: #fff !important; }
        th.blue { background: #2563eb !important; color: #fff !important; }
        th.sub { background: #e8edf2 !important; color: #111 !important; font-weight: 600; }
        td { padding: 4px 7px; border: 1px solid #dde1e6; text-align: right; white-space: nowrap; }
        td.left { text-align: left; } td.center { text-align: center; }
        tr.row-alt td { background: #f7f9fb !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        tr.row-total td { background: #e8edf2 !important; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        tr.row-sub td { background: #dbeafe !important; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .meta-table td { border: none; padding: 3px 8px 3px 0; }
        .nota { color: #dc2626 !important; font-weight: 700; font-size: 10px; margin-top: 6px; }
        .fecha-header { font-weight: 700; font-size: 12px; color: #022847; margin: 16px 0 6px; }
        .total-general { background: #022847 !important; color: #fff !important; border-radius: 8px; padding: 14px 20px; display: flex; justify-content: space-between; align-items: center; margin-top: 20px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .total-general .tg-label { font-size: 13px; font-weight: 700; color: #B5D4F4 !important; }
        .total-general .tg-group { display: flex; gap: 32px; }
        .total-general .tg-item { text-align: right; }
        .total-general .tg-item .sub { font-size: 9px; color: #B5D4F4 !important; margin-bottom: 3px; }
        .total-general .tg-item .val { font-size: 16px; font-weight: 700; color: #fff !important; }
        .total-general .tg-item .val-yellow { font-size: 18px; font-weight: 700; color: #fde047 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        @media print { body { padding: 10px 14px; } @page { margin: 1cm; size: A4 landscape; } }
      </style></head><body>${clone.innerHTML}</body></html>`)
      w.document.close()
      w.onload = () => { setTimeout(() => { w.print(); w.addEventListener('afterprint', () => w.close()); setTimeout(() => { try { w.close() } catch (_) {} }, 120000) }, 400) }
    })
  }

  // ─── RENDER ──────────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      {/* Topbar */}
      <div style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" style={{ height: '32px', width: 'auto', objectFit: 'contain', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>CostaLogistics — Jefe</div>
            <div style={{ color: '#85B7EB', fontSize: '12px' }}>{perfil?.nombre}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {aguajeActivo && (
            <span style={{ background: '#064979', color: '#B5D4F4', fontSize: '11px', padding: '4px 10px', borderRadius: '20px' }}>
              Aguaje #{aguajeActivo.numero} / {aguajeActivo.anio}
            </span>
          )}
          <div style={{ position: 'relative' }}>
            <button onClick={() => setMostrandoNotif(n => !n)}
              style={{ background: notificaciones.length > 0 ? '#dc2626' : '#064979', border: 'none', color: '#fff', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
              🔔
              {notificaciones.length > 0 && <span style={{ background: '#fff', color: '#dc2626', borderRadius: '20px', padding: '1px 6px', fontSize: '11px', fontWeight: '700' }}>{notificaciones.length}</span>}
            </button>
            {mostrandoNotif && (
              <div style={{ position: 'absolute', right: 0, top: '40px', background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', boxShadow: '0 4px 20px rgba(0,0,0,0.12)', width: '340px', zIndex: 100 }}>
                <div style={{ padding: '12px 16px', borderBottom: '0.5px solid #e5e7eb', fontWeight: '600', fontSize: '13px', color: '#111827' }}>Liquidaciones pendientes</div>
                {notificaciones.length === 0
                  ? <div style={{ padding: '20px', textAlign: 'center', color: '#6b7280', fontSize: '13px' }}>No hay liquidaciones pendientes</div>
                  : notificaciones.map((n, i) => (
                    <div key={i} style={{ padding: '12px 16px', borderBottom: '0.5px solid #f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontSize: '13px', fontWeight: '500', color: '#111827' }}>{n.transportista}</div>
                        <div style={{ fontSize: '11px', color: '#6b7280' }}>{n.cliente} · {n.fecha}</div>
                        <div style={{ fontSize: '12px', color: '#15803d', fontWeight: '500' }}>${(n.total_pagar || 0).toFixed(2)}</div>
                      </div>
                      <button onClick={() => aprobarLiquidacion(n.liq_id)}
                        style={{ background: '#15803d', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500', whiteSpace: 'nowrap' }}>
                        ✓ Aprobar
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
          <button onClick={() => window.location.href = 'https://costamarket-hub.vercel.app/hub'}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>← Hub</button>
          <button onClick={signOut}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>Salir</button>
        </div>
      </div>

      <div style={{ padding: '20px', maxWidth: '1400px', margin: '0 auto' }}>
        <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
          {[
            { id: 'despachos', label: 'Despachos' },
            { id: 'liquidacion', label: 'Liquidación por cliente' },
            { id: 'detalle_costos', label: 'Detalle de costos' },
            { id: 'tarifas', label: 'Tarifas' },
            { id: 'cata', label: 'Base de datos' },
            { id: 'dashboard', label: 'Dashboard' },
          ].map(tab => (
            <button key={tab.id} onClick={() => setVista(tab.id)}
              style={{ padding: '8px 16px', borderRadius: '8px', border: '0.5px solid #e5e7eb', fontSize: '13px', cursor: 'pointer', fontWeight: vista === tab.id ? '500' : '400', background: vista === tab.id ? '#022847' : '#fff', color: vista === tab.id ? '#fff' : '#374151' }}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── DESPACHOS ─────────────────────────────────────────────────────────── */}
        {vista === 'despachos' && aguajeActivo && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}>
              {[
                { label: 'Despachos', value: dashDespachos.length },
                { label: 'Lbs programadas', value: fmtN(totalLbsProg) },
                { label: 'Bins programados', value: fmtN(dashDespachos.reduce((s, d) => s + (d.bins_programados || 0), 0)) },
                { label: 'En muelle / pendientes', value: numPlanificados + numDespachados },
              ].map((m, i) => (
                <div key={i} style={{ background: '#fff', borderRadius: '10px', padding: '14px 16px', border: '0.5px solid #e5e7eb' }}>
                  <div style={{ fontSize: '11px', color: '#6b7280', marginBottom: '4px' }}>{m.label}</div>
                  <div style={{ fontSize: '22px', fontWeight: '600', color: '#111827' }}>{m.value}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
              <button onClick={() => navigate(`/nuevo-despacho?aguaje=${aguajeActivo.id}`)}
                style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                + Nuevo despacho
              </button>
            </div>
            <TablaDespachos aguajeId={aguajeActivo.id} />
          </>
        )}

        {/* ── LIQUIDACION POR CLIENTE ───────────────────────────────────────────── */}
        {vista === 'liquidacion' && (
          <div>
            <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '16px 20px', marginBottom: '16px', display: 'flex', alignItems: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '200px' }}>
                <label style={lbl}>Seleccionar cliente</label>
                <select style={inp} value={liqClienteId} onChange={e => { setLiqClienteId(e.target.value); setLiqViendo(false) }}>
                  <option value="">Seleccionar cliente...</option>
                  {clientes.filter(c => dashDespachos.some(d => d.cliente_id === c.id)).map(c => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </select>
              </div>
              {liqClienteId && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', background: '#f9fafb', borderRadius: '8px', border: '0.5px solid #e5e7eb' }}>
                  <input type="checkbox" id="repone"
                    checked={clientes.find(c => c.id === liqClienteId)?.repone_meta_sal || false}
                    onChange={() => toggleReponeMeta(liqClienteId, clientes.find(c => c.id === liqClienteId)?.repone_meta_sal)} />
                  <label htmlFor="repone" style={{ fontSize: '12px', color: '#374151', cursor: 'pointer' }}>Cliente repone meta y sal</label>
                </div>
              )}
              <button onClick={() => { if (liqClienteId) setLiqViendo(true) }} disabled={!liqClienteId}
                style={{ background: liqClienteId ? '#0D6CB0' : '#9ca3af', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: '8px', fontSize: '13px', cursor: liqClienteId ? 'pointer' : 'not-allowed', fontWeight: '500' }}>
                Ver liquidación
              </button>
              {liqViendo && liqData && (
                <button onClick={imprimirLiquidacion}
                  style={{ background: '#022847', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                  🖨 Imprimir PDF
                </button>
              )}
            </div>
            {liqViendo && liqData && (
              <div id="doc-liquidacion" style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '32px 36px', fontFamily: 'Arial, Helvetica, sans-serif' }}>
                <div className="liq-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px' }}>
                  <img src="/costamarketICE-logo.png" alt="CostaMarket ICE" style={{ height: '70px', objectFit: 'contain' }} onError={e => e.target.style.display = 'none'} />
                  <img src="/avaloil-logo.png" alt="Avaloil" style={{ height: '70px', objectFit: 'contain' }} onError={e => e.target.style.display = 'none'} />
                </div>
                <div className="liq-title-row" style={{ display: 'flex', gap: '40px', marginBottom: '20px' }}>
                  <div style={{ fontSize: '14px', fontWeight: '700', color: '#111', textTransform: 'uppercase' }}>Servicio de Logística</div>
                  <div style={{ fontSize: '14px', fontWeight: '700', color: '#111', textTransform: 'uppercase' }}>Aguaje # {aguajeActivo?.numero}</div>
                </div>
                <div style={{ overflowX: 'auto', marginBottom: '24px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr>
                        <th colSpan={5} className="navy" style={{ background: '#022847', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>RESUMEN</th>
                        <th colSpan={2} className="azul" style={{ background: '#1e4d8c', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>SALDOS</th>
                        <th className="blue" style={{ background: '#2563eb', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>TARIFAS</th>
                        <th className="blue" style={{ background: '#2563eb', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>LOGÍSTICA TERRESTRE</th>
                        {liqData.tarifa_m > 0 && <th colSpan={2} className="celeste" style={{ background: '#0891b2', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>TRANSPORTE MARÍTIMO</th>}
                      </tr>
                      <tr style={{ background: '#e8edf2' }}>
                        {['FECHA','CLIENTE FINAL','LBS PROG.','LBS RECIB.','DIFERENCIA','META','SAL','USD/LB','TOTAL USD',...(liqData.tarifa_m > 0 ? ['USD/LB RECIB.','TOTAL USD'] : [])].map((h, i) => (
                          <th key={i} className="sub" style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'center', fontWeight: '600', fontSize: '9px', background: '#e8edf2', color: '#111' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {liqData.filas.map((f, i) => (
                        <tr key={i} className={i % 2 !== 0 ? 'row-alt' : ''} style={{ background: i % 2 !== 0 ? '#f7f9fb' : '#fff' }}>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'center', whiteSpace: 'nowrap' }}>{f.fecha}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'center' }}>{liqData.cliente?.nombre}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtLbs(f.lbs_prog)}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtLbs(f.lbs_recib)}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right', color: f.dif < 0 ? '#dc2626' : '#15803d', fontWeight: '500' }}>{fmtLbs(f.dif)}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right', color: '#dc2626' }}>{f.meta || '—'}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right' }}>{f.sal || '—'}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {f.tarifa_t.toFixed(4)}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '600', whiteSpace: 'nowrap' }}>$ {fmt(f.total_t)}</td>
                          {liqData.tarifa_m > 0 && <>
                            <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {f.tarifa_m.toFixed(4)}</td>
                            <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '600', whiteSpace: 'nowrap' }}>$ {fmt(f.total_m)}</td>
                          </>}
                        </tr>
                      ))}
                      <tr className="row-total" style={{ background: '#e8edf2', fontWeight: '700' }}>
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc' }} /><td style={{ padding: '6px 8px', border: '1px solid #ccc' }} />
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtLbs(liqData.totales.lbs_prog)}</td>
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtLbs(liqData.totales.lbs_recib)}</td>
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', color: liqData.totales.dif < 0 ? '#dc2626' : '#15803d' }}>{fmtLbs(liqData.totales.dif)}</td>
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', color: '#dc2626' }}>{liqData.totales.meta}</td>
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right' }}>{liqData.totales.sal || '—'}</td>
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {liqData.tarifa_t.toFixed(4)}</td>
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.total_t)}</td>
                        {liqData.tarifa_m > 0 && <>
                          <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {liqData.tarifa_m.toFixed(4)}</td>
                          <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.total_m)}</td>
                        </>}
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div style={{ marginBottom: '28px', fontSize: '11px' }}>
                  <table className="meta-table" style={{ borderCollapse: 'collapse', fontSize: '11px' }}>
                    <tbody>
                      <tr>
                        <td style={{ padding: '4px 12px 4px 0', fontWeight: '700', border: 'none' }}>TOTAL METABISULFITO</td>
                        <td style={{ padding: '4px 16px', textAlign: 'right', color: '#dc2626', fontWeight: '700', border: 'none' }}>{liqData.totales.meta}</td>
                        <td style={{ padding: '4px 16px', textAlign: 'right', color: '#6b7280', border: 'none' }}>$ 0.00</td>
                        <td style={{ padding: '4px 16px', textAlign: 'right', color: '#6b7280', border: 'none' }}>$ —</td>
                      </tr>
                      <tr>
                        <td style={{ padding: '4px 12px 4px 0', fontWeight: '700', border: 'none' }}>SAL</td>
                        <td style={{ padding: '4px 16px', textAlign: 'right', color: '#dc2626', fontWeight: '700', border: 'none' }}>{liqData.totales.sal || '—'}</td>
                        <td style={{ padding: '4px 16px', textAlign: 'right', color: '#6b7280', border: 'none' }}>$ 0.00</td>
                        <td style={{ padding: '4px 16px', textAlign: 'right', color: '#6b7280', border: 'none' }}>$ —</td>
                      </tr>
                    </tbody>
                  </table>
                  {liqData.repone_meta_sal && <div className="nota" style={{ color: '#dc2626', fontWeight: '700', marginTop: '6px', fontSize: '11px' }}>NOTA: CLIENTE REPONE EL META Y LA SAL</div>}
                </div>
                <div style={{ fontSize: '14px', fontWeight: '700', color: '#111', marginBottom: '16px', textTransform: 'uppercase' }}>Servicio de Logística &nbsp;&nbsp; Aguaje # {aguajeActivo?.numero}</div>
                {liqData.filas.map((f, fi) => (
                  <div key={fi} style={{ marginBottom: '28px' }}>
                    <div className="fecha-header" style={{ fontSize: '12px', fontWeight: '700', color: '#022847', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.03em' }}>{f.fecha}</div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                      <thead>
                        <tr>
                          <th colSpan={4} className="navy" style={{ background: '#022847', color: '#fff', padding: '5px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '9px' }}>DETALLE</th>
                          <th colSpan={3} className="navy" style={{ background: '#022847', color: '#fff', padding: '5px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '9px' }}></th>
                          <th colSpan={2} className="azul" style={{ background: '#1e4d8c', color: '#fff', padding: '5px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '9px' }}>SALDOS</th>
                          <th colSpan={2} className="blue" style={{ background: '#2563eb', color: '#fff', padding: '5px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '9px' }}>TARIFAS</th>
                        </tr>
                        <tr style={{ background: '#e8edf2' }}>
                          {['No. GUÍA','PLACA','CLIENTE FINAL','ORIGEN','LBS PROG.','LBS RECIB.','DIFERENCIA','META','SAL','USD/LB','TOTAL USD'].map((h, i) => (
                            <th key={i} className="sub" style={{ padding: '5px 8px', border: '1px solid #ccc', fontSize: '9px', fontWeight: '600', textAlign: i >= 4 ? 'right' : 'center', background: '#e8edf2', color: '#111' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {f.guias.map((g, gi) => (
                          <tr key={gi} style={{ background: gi % 2 !== 0 ? '#f7f9fb' : '#fff' }}>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'center', fontWeight: '600', color: '#0369a1' }}>{g.numero_guia}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'center' }}>{g.placa}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'center' }}>{liqData.cliente?.nombre}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'left' }}>{g.finca}{g.piscina ? ` Pisc. ${g.piscina}` : ''}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtLbs(g.lbs_prog)}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtLbs(g.lbs_recib)}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', color: g.dif < 0 ? '#dc2626' : '#15803d', fontWeight: '500' }}>{fmtLbs(g.dif)}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', color: g.meta > 0 ? '#dc2626' : '#9ca3af' }}>{g.meta > 0 ? g.meta : '—'}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', color: g.sal > 0 ? '#dc2626' : '#9ca3af' }}>{g.sal > 0 ? g.sal : '—'}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {f.tarifa_t.toFixed(4)}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '600', whiteSpace: 'nowrap' }}>$ {fmt(g.total)}</td>
                          </tr>
                        ))}
                        <tr className="row-sub" style={{ background: '#dbeafe', fontWeight: '700' }}>
                          <td colSpan={4} style={{ padding: '5px 8px', border: '1px solid #ccc' }} />
                          <td style={{ padding: '5px 8px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtLbs(f.lbs_prog)}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtLbs(f.lbs_recib)}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #ccc', textAlign: 'right', color: f.dif < 0 ? '#dc2626' : '#15803d' }}>{fmtLbs(f.dif)}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #ccc', textAlign: 'right' }}>{f.meta || '—'}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #ccc', textAlign: 'right' }}>{f.sal || '—'}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {f.tarifa_t.toFixed(4)}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {fmt(f.total_t)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ))}
                <div className="total-general" style={{ background: '#022847', borderRadius: '10px', padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
                  <div className="tg-label" style={{ color: '#B5D4F4', fontSize: '13px', fontWeight: '700' }}>TOTAL {liqData.cliente?.nombre?.toUpperCase()} — AGUAJE #{aguajeActivo?.numero}</div>
                  <div className="tg-group" style={{ display: 'flex', gap: '32px' }}>
                    <div className="tg-item" style={{ textAlign: 'right' }}>
                      <div className="sub" style={{ fontSize: '9px', color: '#B5D4F4', marginBottom: '3px' }}>Lbs recibidas</div>
                      <div className="val" style={{ fontSize: '16px', fontWeight: '700', color: '#fff' }}>{fmtLbs(liqData.totales.lbs_recib)}</div>
                    </div>
                    <div className="tg-item" style={{ textAlign: 'right' }}>
                      <div className="sub" style={{ fontSize: '9px', color: '#B5D4F4', marginBottom: '3px' }}>Logística terrestre</div>
                      <div className="val" style={{ fontSize: '18px', fontWeight: '700', color: '#fff', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.total_t)}</div>
                    </div>
                    {liqData.tarifa_m > 0 && (
                      <div className="tg-item" style={{ textAlign: 'right' }}>
                        <div className="sub" style={{ fontSize: '9px', color: '#B5D4F4', marginBottom: '3px' }}>Transporte marítimo</div>
                        <div className="val" style={{ fontSize: '18px', fontWeight: '700', color: '#fff', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.total_m)}</div>
                      </div>
                    )}
                    <div className="tg-item" style={{ textAlign: 'right' }}>
                      <div className="sub" style={{ fontSize: '9px', color: '#B5D4F4', marginBottom: '3px' }}>TOTAL GENERAL</div>
                      <div className="val-yellow" style={{ fontSize: '20px', fontWeight: '700', color: '#fde047', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.total_t + liqData.totales.total_m)}</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── DETALLE DE COSTOS ─────────────────────────────────────────────────── */}
        {vista === 'detalle_costos' && (
          <div>
            {/* Selector + config precios */}
            <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '16px 20px', marginBottom: '16px', display: 'flex', alignItems: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '200px' }}>
                <label style={lbl}>Seleccionar cliente</label>
                <select style={inp} value={dcClienteId} onChange={e => { setDcClienteId(e.target.value); setDcViendo(false) }}>
                  <option value="">Seleccionar cliente...</option>
                  {clientes.filter(c => dashDespachos.some(d => d.cliente_id === c.id)).map(c => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </select>
              </div>
              <button onClick={() => { if (dcClienteId) setDcViendo(true) }} disabled={!dcClienteId}
                style={{ background: dcClienteId ? '#0D6CB0' : '#9ca3af', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: '8px', fontSize: '13px', cursor: dcClienteId ? 'pointer' : 'not-allowed', fontWeight: '500' }}>
                Ver detalle
              </button>
              {dcViendo && dcData && (
                <button onClick={imprimirDetalleCostos}
                  style={{ background: '#022847', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                  🖨 Imprimir PDF
                </button>
              )}
              <button onClick={() => { setEditandoPrecios(v => !v); setPreciosEdit(Object.fromEntries(precios.map(p => [p.concepto, p.precio_unitario]))) }}
                style={{ background: 'none', border: '1px solid #d1d5db', color: '#374151', padding: '8px 16px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
                ⚙ Precios unitarios
              </button>
            </div>
        
            {/* Panel edición de precios */}
            {editandoPrecios && (
              <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '20px', marginBottom: '16px' }}>
                <div style={{ fontSize: '13px', fontWeight: '600', color: '#022847', marginBottom: '14px' }}>Precios unitarios de materiales</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}>
                  {precios.map(p => (
                    <div key={p.concepto}>
                      <label style={lbl}>{p.label} {p.concepto === 'gastos_admin' ? '(%)' : '($/u)'}</label>
                      <input type="number" step="0.0001" style={inp}
                        value={preciosEdit[p.concepto] ?? p.precio_unitario}
                        onChange={e => setPreciosEdit(v => ({ ...v, [p.concepto]: e.target.value }))} />
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={guardarPrecios} disabled={savingPrecios}
                    style={{ background: savingPrecios ? '#93c5fd' : '#0D6CB0', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }}>
                    {savingPrecios ? 'Guardando...' : 'Guardar precios'}
                  </button>
                  <button onClick={() => setEditandoPrecios(false)}
                    style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                    Cancelar
                  </button>
                </div>
              </div>
            )}
        
            {/* Documento */}
            {dcViendo && dcData && (
              <div id="doc-detalle-costos" style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '28px 32px', fontFamily: 'Arial, Helvetica, sans-serif' }}>
        
                {/* Encabezado */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', paddingBottom: '16px', borderBottom: '2px solid #022847' }}>
                  <div>
                    <div style={{ fontSize: '11px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Servicio de Logística</div>
                    <div style={{ fontSize: '18px', fontWeight: '700', color: '#022847' }}>{dcData.cliente?.nombre}</div>
                    <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px' }}>Aguaje #{aguajeActivo?.numero}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '11px', color: '#9ca3af', marginBottom: '4px' }}>Tarifa terrestre</div>
                    <div style={{ fontSize: '15px', fontWeight: '700', color: '#022847' }}>$ {dcData.tarifa_t.toFixed(4)} / lb</div>
                    {dcData.tarifa_m > 0 && <>
                      <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '6px', marginBottom: '2px' }}>Tarifa marítima</div>
                      <div style={{ fontSize: '13px', fontWeight: '600', color: '#0891b2' }}>$ {dcData.tarifa_m.toFixed(4)} / lb</div>
                    </>}
                  </div>
                </div>
        
                {/* Cards resumen */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '24px' }}>
                  <div style={{ background: '#f0f4f8', borderRadius: '10px', padding: '14px 18px', border: '0.5px solid #e5e7eb' }}>
                    <div style={{ fontSize: '10px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>Lbs programadas</div>
                    <div style={{ fontSize: '22px', fontWeight: '700', color: '#022847' }}>{fmtLbs(dcData.lbs_programadas)}</div>
                  </div>
                  <div style={{ background: '#f0f4f8', borderRadius: '10px', padding: '14px 18px', border: '0.5px solid #e5e7eb' }}>
                    <div style={{ fontSize: '10px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>Lbs recibidas</div>
                    <div style={{ fontSize: '22px', fontWeight: '700', color: '#022847' }}>{fmtLbs(dcData.lbs_recibidas)}</div>
                    {dcData.lbs_programadas > 0 && (
                      <div style={{ fontSize: '11px', marginTop: '4px', fontWeight: '500', color: dcData.lbs_recibidas >= dcData.lbs_programadas ? '#15803d' : '#dc2626' }}>
                        {dcData.lbs_recibidas >= dcData.lbs_programadas ? '+' : ''}{fmtLbs(dcData.lbs_recibidas - dcData.lbs_programadas)} lbs diferencia
                      </div>
                    )}
                  </div>
                  <div style={{ background: '#022847', borderRadius: '10px', padding: '14px 18px' }}>
                    <div style={{ fontSize: '10px', color: '#B5D4F4', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>Ingreso bruto</div>
                    <div style={{ fontSize: '22px', fontWeight: '700', color: '#fff' }}>$ {fmt(dcData.ingreso_bruto)}</div>
                    <div style={{ fontSize: '11px', color: '#B5D4F4', marginTop: '4px' }}>
                      {fmtLbs(dcData.lbs_recibidas)} lbs × $ {dcData.tarifa_t.toFixed(4)}
                    </div>
                  </div>
                </div>
        
                {/* Tabla costos de materiales + transporte (igual al Excel parte superior) */}
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ fontSize: '12px', fontWeight: '700', color: '#022847', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' }}>Costos</div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr style={{ background: '#022847' }}>
                        <th style={{ padding: '7px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'left', fontSize: '10px', fontWeight: '700' }}>CONCEPTO</th>
                        <th style={{ padding: '7px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontSize: '10px', fontWeight: '700' }}>TARIFA $</th>
                        <th style={{ padding: '7px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontSize: '10px', fontWeight: '700' }}>CANTIDAD</th>
                        <th style={{ padding: '7px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontSize: '10px', fontWeight: '700' }}>TOTAL $</th>
                        <th style={{ padding: '7px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontSize: '10px', fontWeight: '700' }}>%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { label: 'Sacos de Hielo',                    tarifa: dcData.precios.sacos_hielo,     cant: dcData.cant.sacos_hielo,     total: dcData.costos.sacos_hielo },
                        { label: 'Alquiler Bins',                     tarifa: dcData.precios.bins,             cant: dcData.cant.bins,             total: dcData.costos.bins },
                        { label: 'Almacenaje, Lavado y despacho bins',tarifa: dcData.precios.bodega_bins,      cant: dcData.cant.bins,             total: dcData.costos.bodega_bins },
                        { label: 'Alquiler Kavetas Caladas',          tarifa: dcData.precios.kavetas_caladas,  cant: dcData.cant.kavetas_caladas,  total: dcData.costos.kavetas_caladas },
                        { label: 'Alquiler Kavetas Cónicas',          tarifa: dcData.precios.kavetas_conicas,  cant: dcData.cant.kavetas_conicas,  total: dcData.costos.kavetas_conicas },
                        { label: 'Sellos de Cable',                   tarifa: dcData.precios.sellos_cable,     cant: dcData.cant.sellos_cable,     total: dcData.costos.sellos_cable },
                        { label: 'Sellos de Plástico',                tarifa: dcData.precios.sellos_plastico,  cant: dcData.cant.sellos_plastico,  total: dcData.costos.sellos_plastico },
                        { label: 'Sellos de Botella',                 tarifa: dcData.precios.sellos_botella,   cant: dcData.cant.sellos_botella,   total: dcData.costos.sellos_botella },
                        { label: 'Sellos de Faja',                    tarifa: dcData.precios.fajas,            cant: dcData.cant.fajas,            total: dcData.costos.fajas },
                        { label: 'Metabisulfito',                     tarifa: dcData.precios.metabisulfito,    cant: dcData.cant.metabisulfito,    total: dcData.costos.metabisulfito },
                      ].map((row, i) => (
                        <tr key={i} style={{ background: i % 2 !== 0 ? '#f7f9fb' : '#fff' }}>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6' }}>{row.label}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#dc2626', fontWeight: '500' }}>$ {row.tarifa?.toFixed(2)}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>{row.cant > 0 ? fmtN(row.cant) : ''}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '500', whiteSpace: 'nowrap' }}>$ {fmt(row.total)}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#6b7280' }}>
                            {dcData.ingreso_bruto > 0 ? ((row.total / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}
                          </td>
                        </tr>
                      ))}
                      {/* Total materiales */}
                      <tr style={{ background: '#e8edf2', fontWeight: '700' }}>
                        <td colSpan={3} style={{ padding: '6px 10px', border: '1px solid #ccc', fontWeight: '700' }}>TOTAL COSTOS MATERIALES</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', fontWeight: '700', whiteSpace: 'nowrap' }}>$ {fmt(dcData.total_materiales)}</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', color: '#6b7280' }}>
                          {dcData.ingreso_bruto > 0 ? ((dcData.total_materiales / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}
                        </td>
                      </tr>
                    </tbody>
                  </table>
        
                  {/* Transporte terrestre (guías) */}
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', marginTop: '8px' }}>
                    <thead>
                      <tr style={{ background: '#1e4d8c' }}>
                        <th style={{ padding: '6px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'left', fontSize: '10px', fontWeight: '700' }}>GUÍA #</th>
                        <th style={{ padding: '6px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'center', fontSize: '10px', fontWeight: '700' }}>FECHA</th>
                        <th style={{ padding: '6px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontSize: '10px', fontWeight: '700' }}>BINS / KAVETAS</th>
                        <th style={{ padding: '6px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontSize: '10px', fontWeight: '700' }}>TRANSPORTE TERRESTRE $</th>
                        <th style={{ padding: '6px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontSize: '10px', fontWeight: '700' }}>%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dcData.guiasTransporte.map((g, i) => (
                        <tr key={i} style={{ background: i % 2 !== 0 ? '#f7f9fb' : '#fff' }}>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', fontWeight: '600', color: '#0369a1' }}>{g.numero_guia}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'center' }}>{g.fecha}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtN(g.bins)}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#dc2626', fontWeight: '500', whiteSpace: 'nowrap' }}>$ {fmt(g.total_pagar)}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#6b7280' }}>
                            {dcData.ingreso_bruto > 0 ? ((g.total_pagar / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}
                          </td>
                        </tr>
                      ))}
                      <tr style={{ background: '#e8edf2', fontWeight: '700' }}>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', fontWeight: '700' }}>TOTAL TRANSPORTE</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc' }} />
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtN(dcData.bins_total)}</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', fontWeight: '700', whiteSpace: 'nowrap' }}>$ {fmt(dcData.total_transporte)}</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', color: '#6b7280' }}>
                          {dcData.ingreso_bruto > 0 ? ((dcData.total_transporte / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}
                        </td>
                      </tr>
                      {/* Utilidad operativa */}
                      <tr style={{ background: '#f0f4f8' }}>
                        <td colSpan={3} style={{ padding: '6px 10px', border: '1px solid #ccc', fontWeight: '600' }}>UTILIDAD OPERATIVA</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', fontWeight: '700', whiteSpace: 'nowrap' }}>$ {fmt(dcData.utilidad_operativa)}</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', color: '#6b7280' }}>
                          {dcData.ingreso_bruto > 0 ? ((dcData.utilidad_operativa / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}
                        </td>
                      </tr>
                      {/* Gastos admin */}
                      <tr style={{ background: '#fff' }}>
                        <td colSpan={3} style={{ padding: '5px 10px', border: '1px solid #dde1e6', color: '#6b7280' }}>
                          Gastos Administrativos ({dcData.gastos_admin_pct}%)
                        </td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#6b7280', whiteSpace: 'nowrap' }}>$ {fmt(dcData.gastos_admin)}</td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#6b7280' }}>{dcData.gastos_admin_pct}%</td>
                      </tr>
                      {/* UTILIDAD */}
                      <tr style={{ background: '#022847' }}>
                        <td colSpan={3} style={{ padding: '8px 10px', border: '1px solid #b0b8c4', fontWeight: '700', fontSize: '13px', color: '#fff' }}>UTILIDAD</td>
                        <td style={{ padding: '8px 10px', border: '1px solid #b0b8c4', textAlign: 'right', fontWeight: '700', fontSize: '14px', color: '#fde047', whiteSpace: 'nowrap' }}>$ {fmt(dcData.utilidad)}</td>
                        <td style={{ padding: '8px 10px', border: '1px solid #b0b8c4', textAlign: 'right', fontWeight: '700', color: '#fde047' }}>
                          {dcData.ingreso_bruto > 0 ? ((dcData.utilidad / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
        
                {/* DETALLE A FACTURAR */}
                <div style={{ fontSize: '12px', fontWeight: '700', color: '#022847', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' }}>Detalle a Facturar</div>
                <div style={{ overflowX: 'auto', marginBottom: '24px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr>
                        <th style={{ background: '#022847', color: '#fff', padding: '7px 10px', border: '1px solid #b0b8c4', fontSize: '10px', fontWeight: '700', textAlign: 'left' }}>DETALLE A FACTURAR</th>
                        <th style={{ background: '#022847', color: '#fff', padding: '7px 10px', border: '1px solid #b0b8c4', fontSize: '10px', fontWeight: '700', textAlign: 'center' }}>CANTIDAD</th>
                        <th colSpan={2} style={{ background: '#0D6CB0', color: '#fff', padding: '7px 10px', border: '1px solid #b0b8c4', fontSize: '10px', fontWeight: '700', textAlign: 'center' }}>COSTAMARKET</th>
                        <th colSpan={2} style={{ background: '#064979', color: '#fff', padding: '7px 10px', border: '1px solid #b0b8c4', fontSize: '10px', fontWeight: '700', textAlign: 'center' }}>AVALOIL</th>
                        <th style={{ background: '#022847', color: '#fff', padding: '7px 10px', border: '1px solid #b0b8c4', fontSize: '10px', fontWeight: '700', textAlign: 'center' }}></th>
                      </tr>
                      <tr style={{ background: '#e8edf2' }}>
                        {['', '', '%', 'MONTO', '%', 'MONTO', 'NOTA'].map((h, i) => (
                          <th key={i} style={{ padding: '5px 10px', border: '1px solid #ccc', fontSize: '9px', fontWeight: '600', textAlign: i >= 2 ? 'center' : 'left', background: '#e8edf2', color: '#111' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {dcData.detalle.map((row, i) => (
                        <tr key={i} style={{ background: i % 2 !== 0 ? '#f7f9fb' : '#fff' }}>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', fontWeight: i === 0 ? '700' : '400' }}>{row.concepto}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'center', fontWeight: i === 0 ? '700' : '400' }}>
                            {i === 0 ? `$${fmt(row.cantidad)}` : (row.cantidad !== '' ? fmtN(row.cantidad) : '')}
                          </td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'center', color: '#dc2626', fontWeight: '600' }}>{row.pct_cm}%</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '500', whiteSpace: 'nowrap' }}>$ {fmt(row.monto_cm)}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'center', color: '#dc2626', fontWeight: '600' }}>{row.pct_av}%</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '500', whiteSpace: 'nowrap' }}>$ {fmt(row.monto_av)}</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'center', fontSize: '10px', color: '#6b7280' }}>{row.nota}</td>
                        </tr>
                      ))}
                      <tr style={{ background: '#022847' }}>
                        <td colSpan={2} style={{ padding: '7px 10px', border: '1px solid #b0b8c4', fontWeight: '700', fontSize: '12px', color: '#fff' }}>TOTAL</td>
                        <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4' }} />
                        <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4', textAlign: 'right', fontWeight: '700', fontSize: '13px', color: '#fde047', whiteSpace: 'nowrap' }}>$ {fmt(dcData.total_cm)}</td>
                        <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4' }} />
                        <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4', textAlign: 'right', fontWeight: '700', fontSize: '13px', color: '#fde047', whiteSpace: 'nowrap' }}>$ {fmt(dcData.total_av)}</td>
                        <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4' }} />
                      </tr>
                    </tbody>
                  </table>
                </div>
        
                {/* TRANSPORTE MARÍTIMO */}
                {dcData.tarifa_m > 0 && (
                  <>
                    <div style={{ fontSize: '12px', fontWeight: '700', color: '#022847', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' }}>Transporte Marítimo</div>
                    <div style={{ overflowX: 'auto', marginBottom: '24px' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                        <thead>
                          <tr style={{ background: '#0891b2' }}>
                            {['ZONA', 'FINCAS', 'LBS RECIBIDAS', 'TARIFA USD/LB', 'TOTAL', 'FACTURA'].map((h, i) => (
                              <th key={i} style={{ padding: '7px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: i >= 2 ? 'right' : 'left', fontSize: '10px', fontWeight: '700' }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {/* Jambeli */}
                          {dcData.maritimoDetalle.filter(z => z.zona === 'Jambeli').map((z, i) => (
                            <tr key={'j' + i} style={{ background: '#f0f9ff' }}>
                              {i === 0 ? (
                                <td rowSpan={dcData.maritimoDetalle.filter(x => x.zona === 'Jambeli').length}
                                  style={{ padding: '6px 10px', border: '1px solid #dde1e6', fontWeight: '700', verticalAlign: 'top' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                    <span>Jambeli</span>
                                    <span style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '10px', padding: '1px 6px', borderRadius: '20px', fontWeight: '600', display: 'inline-block', width: 'fit-content' }}>CostaMarket</span>
                                  </div>
                                </td>
                              ) : null}
                              <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', color: '#374151' }}>{z.finca}</td>
                              <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtLbs(z.lbs)}</td>
                              <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>$ {dcData.tarifa_m.toFixed(4)}</td>
                              <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '600', whiteSpace: 'nowrap' }}>$ {fmt(z.total)}</td>
                              {i === 0 ? (
                                <td rowSpan={dcData.maritimoDetalle.filter(x => x.zona === 'Jambeli').length}
                                  style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'center', verticalAlign: 'middle' }}>
                                  <span style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '11px', padding: '3px 10px', borderRadius: '20px', fontWeight: '600' }}>CostaMarket</span>
                                </td>
                              ) : null}
                            </tr>
                          ))}
                          {/* Subtotal Jambeli */}
                          {dcData.maritimoDetalle.some(z => z.zona === 'Jambeli') && (
                            <tr style={{ background: '#dbeafe', fontWeight: '700' }}>
                              <td colSpan={2} style={{ padding: '5px 10px', border: '1px solid #ccc' }}>Subtotal Jambeli</td>
                              <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtLbs(dcData.maritimoDetalle.filter(z => z.zona === 'Jambeli').reduce((s, z) => s + z.lbs, 0))}</td>
                              <td style={{ padding: '5px 10px', border: '1px solid #ccc' }} />
                              <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {fmt(dcData.maritimo_cm)}</td>
                              <td style={{ padding: '5px 10px', border: '1px solid #ccc' }} />
                            </tr>
                          )}
                          {/* Puna */}
                          {dcData.maritimoDetalle.filter(z => z.zona === 'Puna').map((z, i) => (
                            <tr key={'p' + i} style={{ background: '#f0fdf4' }}>
                              {i === 0 ? (
                                <td rowSpan={dcData.maritimoDetalle.filter(x => x.zona === 'Puna').length}
                                  style={{ padding: '6px 10px', border: '1px solid #dde1e6', fontWeight: '700', verticalAlign: 'top' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                    <span>Puna</span>
                                    <span style={{ background: '#EAF3DE', color: '#27500A', fontSize: '10px', padding: '1px 6px', borderRadius: '20px', fontWeight: '600', display: 'inline-block', width: 'fit-content' }}>Pacific</span>
                                  </div>
                                </td>
                              ) : null}
                              <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', color: '#374151' }}>{z.finca}</td>
                              <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtLbs(z.lbs)}</td>
                              <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>$ {dcData.tarifa_m.toFixed(4)}</td>
                              <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '600', whiteSpace: 'nowrap' }}>$ {fmt(z.total)}</td>
                              {i === 0 ? (
                                <td rowSpan={dcData.maritimoDetalle.filter(x => x.zona === 'Puna').length}
                                  style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'center', verticalAlign: 'middle' }}>
                                  <span style={{ background: '#EAF3DE', color: '#27500A', fontSize: '11px', padding: '3px 10px', borderRadius: '20px', fontWeight: '600' }}>Pacific</span>
                                </td>
                              ) : null}
                            </tr>
                          ))}
                          {/* Subtotal Puna */}
                          {dcData.maritimoDetalle.some(z => z.zona === 'Puna') && (
                            <tr style={{ background: '#dcfce7', fontWeight: '700' }}>
                              <td colSpan={2} style={{ padding: '5px 10px', border: '1px solid #ccc' }}>Subtotal Puna (Pacific)</td>
                              <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtLbs(dcData.maritimoDetalle.filter(z => z.zona === 'Puna').reduce((s, z) => s + z.lbs, 0))}</td>
                              <td style={{ padding: '5px 10px', border: '1px solid #ccc' }} />
                              <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {fmt(dcData.maritimo_pacific)}</td>
                              <td style={{ padding: '5px 10px', border: '1px solid #ccc' }} />
                            </tr>
                          )}
                          {/* Total marítimo */}
                          <tr style={{ background: '#022847' }}>
                            <td colSpan={2} style={{ padding: '7px 10px', border: '1px solid #b0b8c4', fontWeight: '700', color: '#fff' }}>TOTAL MARÍTIMO</td>
                            <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4', textAlign: 'right', color: '#fff', fontWeight: '600' }}>{fmtLbs(dcData.lbs_recibidas)}</td>
                            <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4' }} />
                            <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4', textAlign: 'right', fontWeight: '700', color: '#fde047', fontSize: '13px', whiteSpace: 'nowrap' }}>$ {fmt(dcData.maritimo_cm + dcData.maritimo_pacific)}</td>
                            <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4' }} />
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
        
                {/* Precios unitarios al pie */}
                <div style={{ borderTop: '0.5px solid #e5e7eb', paddingTop: '16px', marginTop: '8px' }}>
                  <div style={{ fontSize: '11px', fontWeight: '600', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' }}>Precios unitarios aplicados</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {precios.filter(p => p.concepto !== 'gastos_admin').map(p => (
                      <div key={p.concepto} style={{ background: '#f0f4f8', borderRadius: '6px', padding: '5px 10px', fontSize: '11px', border: '0.5px solid #e5e7eb' }}>
                        <span style={{ color: '#9ca3af' }}>{p.label}: </span>
                        <span style={{ fontWeight: '600', color: '#022847' }}>$ {parseFloat(p.precio_unitario).toFixed(2)}</span>
                      </div>
                    ))}
                    {precios.filter(p => p.concepto === 'gastos_admin').map(p => (
                      <div key={p.concepto} style={{ background: '#fefce8', borderRadius: '6px', padding: '5px 10px', fontSize: '11px', border: '0.5px solid #fde047' }}>
                        <span style={{ color: '#9ca3af' }}>{p.label}: </span>
                        <span style={{ fontWeight: '600', color: '#713f12' }}>{parseFloat(p.precio_unitario).toFixed(1)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
        
              </div>
            )}
          </div>
        )}

        {/* ── TARIFAS ───────────────────────────────────────────────────────────── */}
        {vista === 'tarifas' && (
          <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px', borderBottom: '0.5px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: '13px', fontWeight: '500', color: '#374151' }}>Tarifas aguaje #{aguajeActivo?.numero}</div>
              <button onClick={() => { setEditandoTarifa('nuevo'); setTarifaValues({ cliente_id: '', terrestre: '', maritima: '' }) }}
                style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>
                + Nueva tarifa
              </button>
            </div>
            {editandoTarifa === 'nuevo' && (
              <div style={{ padding: '16px', background: '#f0f9ff', borderBottom: '0.5px solid #e5e7eb' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: '12px', alignItems: 'end' }}>
                  <div><label style={lbl}>Cliente</label>
                    <select style={inp} value={tarifaValues.cliente_id} onChange={e => setTarifaValues(v => ({ ...v, cliente_id: e.target.value }))}>
                      <option value="">Seleccionar...</option>
                      {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </select>
                  </div>
                  <div><label style={lbl}>Tarifa terrestre (USD/lb)</label>
                    <input type="number" style={inp} value={tarifaValues.terrestre} onChange={e => setTarifaValues(v => ({ ...v, terrestre: e.target.value }))} placeholder="ej. 0.07" />
                  </div>
                  <div><label style={lbl}>Tarifa marítima (USD/lb)</label>
                    <input type="number" style={inp} value={tarifaValues.maritima} onChange={e => setTarifaValues(v => ({ ...v, maritima: e.target.value }))} placeholder="ej. 0.02" />
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button onClick={() => guardarTarifa({})} style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Guardar</button>
                    <button onClick={() => setEditandoTarifa(null)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '8px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>✕</button>
                  </div>
                </div>
              </div>
            )}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: '#f9fafb' }}>
                  {['Cliente', 'Tarifa terrestre', 'Tarifa marítima', 'Repone meta/sal', ''].map((h, i) => (
                    <th key={i} style={{ padding: '10px 16px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tarifas.map(t => {
                  const cl = clientes.find(c => c.id === t.cliente_id)
                  return (
                    <tr key={t.id} style={{ borderBottom: '0.5px solid #f3f4f6' }}>
                      <td style={{ padding: '10px 16px', fontWeight: '500' }}>{t.clientes?.nombre}</td>
                      {editandoTarifa === t.id ? (
                        <>
                          <td style={{ padding: '8px 16px' }}><input type="number" style={{ ...inp, width: '120px' }} value={tarifaValues.terrestre} onChange={e => setTarifaValues(v => ({ ...v, terrestre: e.target.value }))} /></td>
                          <td style={{ padding: '8px 16px' }}><input type="number" style={{ ...inp, width: '120px' }} value={tarifaValues.maritima} onChange={e => setTarifaValues(v => ({ ...v, maritima: e.target.value }))} /></td>
                          <td style={{ padding: '8px 16px' }}><input type="checkbox" checked={cl?.repone_meta_sal || false} onChange={() => toggleReponeMeta(t.cliente_id, cl?.repone_meta_sal)} /></td>
                          <td style={{ padding: '8px 16px' }}>
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button onClick={() => guardarTarifa(t)} style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>Guardar</button>
                              <button onClick={() => setEditandoTarifa(null)} style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '6px 8px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>✕</button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td style={{ padding: '10px 16px', color: '#374151' }}>${t.tarifa_terrestre_usd_lb?.toFixed(4)}/lb</td>
                          <td style={{ padding: '10px 16px', color: '#374151' }}>{t.tarifa_maritima_usd_lb > 0 ? `$${t.tarifa_maritima_usd_lb?.toFixed(4)}/lb` : '—'}</td>
                          <td style={{ padding: '10px 16px' }}>
                            {cl?.repone_meta_sal
                              ? <span style={{ background: '#EAF3DE', color: '#27500A', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>✓ Sí</span>
                              : <span style={{ color: '#9ca3af', fontSize: '11px' }}>No</span>}
                          </td>
                          <td style={{ padding: '10px 16px' }}>
                            <button onClick={() => { setEditandoTarifa(t.id); setTarifaValues({ terrestre: t.tarifa_terrestre_usd_lb, maritima: t.tarifa_maritima_usd_lb }) }}
                              style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>Editar</button>
                          </td>
                        </>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ── CATALOGOS ─────────────────────────────────────────────────────────── */}
        {vista === 'cata' && <CatalogosInline />}

        {/* ── DASHBOARD ─────────────────────────────────────────────────────────── */}
        {vista === 'dashboard' && (
          <div>
            {loadingDash ? (
              <div style={{ padding: '60px', textAlign: 'center', color: '#6b7280' }}>Cargando dashboard...</div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px', marginBottom: '20px' }}>
                  {[
                    { label: 'Lbs programadas', value: fmtN(totalLbsProg), sub: `${pctCumplimiento}% cumplimiento`, subColor: parseFloat(pctCumplimiento) >= 95 ? '#15803d' : parseFloat(pctCumplimiento) >= 85 ? '#d97706' : '#dc2626', icon: '📦' },
                    { label: 'Lbs recibidas', value: fmtN(totalLbsRecib), sub: `${fmtN(Math.abs(totalLbsProg - totalLbsRecib))} lbs diferencia`, subColor: '#6b7280', icon: '✅' },
                    { label: 'Bins transportados', value: fmtN(totalBins), sub: `${numClientes} clientes atendidos`, subColor: '#6b7280', icon: '🚛' },
                    { label: 'Total liquidacion', value: `$${fmt(totalLiquidacion)}`, sub: `${dashLiqs.length} transportistas`, subColor: '#6b7280', icon: '💰' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: '#fff', borderRadius: '14px', padding: '18px 20px', border: '0.5px solid #e5e7eb', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div style={{ fontSize: '11px', color: '#9ca3af', fontWeight: '500', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{m.label}</div>
                        <span style={{ fontSize: '18px' }}>{m.icon}</span>
                      </div>
                      <div style={{ fontSize: '26px', fontWeight: '700', color: '#111827', margin: '8px 0 4px' }}>{m.value}</div>
                      <div style={{ fontSize: '12px', color: m.subColor, fontWeight: '500' }}>{m.sub}</div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '14px', marginBottom: '20px' }}>
                  {[
                    { label: 'Planificados', value: numPlanificados, color: '#0C447C', bg: '#E6F1FB', border: '#bfdbfe' },
                    { label: 'Despachados', value: numDespachados, color: '#633806', bg: '#FAEEDA', border: '#fde68a' },
                    { label: 'Finalizados', value: numFinalizados, color: '#27500A', bg: '#EAF3DE', border: '#bbf7d0' },
                    { label: 'Total meta (kg)', value: fmtN(totalMeta), color: '#374151', bg: '#fff', border: '#e5e7eb' },
                    { label: 'Total sal (kg)', value: fmtN(totalSal), color: '#374151', bg: '#fff', border: '#e5e7eb' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '14px', padding: '14px 16px', border: `0.5px solid ${m.border}`, textAlign: 'center', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
                      <div style={{ fontSize: '11px', color: m.color, fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>{m.label}</div>
                      <div style={{ fontSize: '24px', fontWeight: '700', color: m.color }}>{m.value}</div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: '16px', marginBottom: '20px' }}>
                  <div style={{ background: '#fff', borderRadius: '14px', border: '0.5px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                    <div style={{ padding: '14px 16px', borderBottom: '0.5px solid #f3f4f6' }}>
                      <div style={{ fontSize: '13px', fontWeight: '600', color: '#111827' }}>Clientes</div>
                      <div style={{ fontSize: '11px', color: '#9ca3af' }}>Clic para ver detalle</div>
                    </div>
                    <div style={{ padding: '8px 0', maxHeight: '340px', overflowY: 'auto' }}>
                      {topClientes.map((c, i) => {
                        const pct = totalLbsRecib > 0 ? (c.lbs_recib / totalLbsRecib * 100).toFixed(1) : 0
                        const isSelected = clienteSeleccionado === c.id
                        return (
                          <div key={i} onClick={() => setClienteSeleccionado(isSelected ? null : c.id)}
                            style={{ padding: '10px 16px', cursor: 'pointer', background: isSelected ? '#f0f9ff' : 'transparent', borderLeft: `3px solid ${isSelected ? '#0D6CB0' : 'transparent'}`, transition: 'all 0.15s' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                              <span style={{ fontSize: '12px', fontWeight: '600', color: isSelected ? '#0D6CB0' : '#111827' }}>{c.nombre}</span>
                              <span style={{ fontSize: '11px', color: '#6b7280', background: '#f3f4f6', padding: '1px 6px', borderRadius: '10px' }}>{pct}%</span>
                            </div>
                            <div style={{ background: '#f3f4f6', borderRadius: '4px', height: '5px', marginBottom: '4px' }}>
                              <div style={{ background: COLORS[i % COLORS.length], height: '5px', borderRadius: '4px', width: `${pct}%` }} />
                            </div>
                            <div style={{ fontSize: '11px', color: '#9ca3af' }}>{fmtN(c.lbs_recib)} lbs · {c.bins} bins</div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                  <div style={{ background: '#fff', borderRadius: '14px', border: '0.5px solid #e5e7eb', padding: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                    <div style={{ fontSize: '13px', fontWeight: '600', color: '#111827', marginBottom: '4px' }}>Cumplimiento por cliente</div>
                    <div style={{ fontSize: '11px', color: '#9ca3af', marginBottom: '16px' }}>Lbs recibidas vs programadas</div>
                    {topClientes.map((c, i) => {
                      const pct = c.lbs_prog > 0 ? (c.lbs_recib / c.lbs_prog * 100) : 0
                      const pctBar = Math.min(pct, 110)
                      const barColor = pct >= 95 ? '#15803d' : pct >= 85 ? '#d97706' : '#dc2626'
                      const isSelected = clienteSeleccionado === c.id
                      return (
                        <div key={i} onClick={() => setClienteSeleccionado(isSelected ? null : c.id)}
                          style={{ marginBottom: '14px', cursor: 'pointer', padding: '8px 10px', borderRadius: '8px', background: isSelected ? '#f0f9ff' : 'transparent', border: `0.5px solid ${isSelected ? '#bae6fd' : 'transparent'}` }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: COLORS[i % COLORS.length] }} />
                              <span style={{ fontSize: '12px', fontWeight: '500', color: '#374151' }}>{c.nombre}</span>
                            </div>
                            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                              <span style={{ fontSize: '11px', color: '#9ca3af' }}>{fmtN(c.lbs_recib)} / {fmtN(c.lbs_prog)}</span>
                              <span style={{ fontSize: '12px', fontWeight: '700', color: barColor, minWidth: '44px', textAlign: 'right' }}>{pct.toFixed(1)}%</span>
                            </div>
                          </div>
                          <div style={{ background: '#f3f4f6', borderRadius: '6px', height: '8px' }}>
                            <div style={{ background: barColor, height: '8px', borderRadius: '6px', width: `${pctBar}%`, transition: 'width 0.4s ease' }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
                <div style={{ background: '#fff', borderRadius: '14px', border: '0.5px solid #e5e7eb', padding: '20px', marginBottom: '20px', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: '600', color: '#111827' }}>Actividad por fecha</div>
                      <div style={{ fontSize: '11px', color: '#9ca3af' }}>Clic en una barra para ver detalle del día</div>
                    </div>
                    <div style={{ display: 'flex', gap: '16px', fontSize: '11px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><div style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#0D6CB0', opacity: 0.3 }} /><span style={{ color: '#6b7280' }}>Programadas</span></div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><div style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#0D6CB0' }} /><span style={{ color: '#6b7280' }}>Recibidas</span></div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px', height: '160px', overflowX: 'auto', paddingBottom: '4px' }}>
                    {fechas.map((f, i) => {
                      const hProg = maxLbs > 0 ? (f.lbs_prog / maxLbs * 140) : 0
                      const hRecib = maxLbs > 0 ? (f.lbs_recib / maxLbs * 140) : 0
                      const isSelected = fechaSeleccionada === f.fecha
                      return (
                        <div key={i} onClick={() => setFechaSeleccionada(isSelected ? null : f.fecha)}
                          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', cursor: 'pointer', minWidth: '52px', flex: '1' }}>
                          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '3px', height: '140px' }}>
                            <div style={{ width: '18px', background: '#0D6CB0', opacity: 0.2, borderRadius: '4px 4px 0 0', height: `${hProg}px`, transition: 'height 0.3s' }} />
                            <div style={{ width: '18px', background: isSelected ? '#022847' : '#0D6CB0', borderRadius: '4px 4px 0 0', height: `${hRecib}px`, transition: 'height 0.3s', boxShadow: isSelected ? '0 0 0 2px #022847' : 'none' }} />
                          </div>
                          <div style={{ fontSize: '9px', color: isSelected ? '#022847' : '#9ca3af', fontWeight: isSelected ? '700' : '400', textAlign: 'center', whiteSpace: 'nowrap' }}>
                            {f.fecha.slice(5)}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
                {fechaSeleccionada && (
                  <div style={{ background: '#f0f9ff', borderRadius: '14px', border: '0.5px solid #bae6fd', padding: '16px', marginBottom: '20px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                      <div style={{ fontSize: '13px', fontWeight: '600', color: '#022847' }}>Despachos del {fechaSeleccionada}</div>
                      <button onClick={() => setFechaSeleccionada(null)} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: '16px' }}>✕</button>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {despsFecha.map((d, i) => {
                        const guiasD = dashGuias.filter(g => g.despacho_id === d.id)
                        const lbsRecib = guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
                        return (
                          <div key={i} style={{ background: '#fff', borderRadius: '10px', padding: '12px 14px', border: '0.5px solid #bae6fd', minWidth: '160px' }}>
                            <div style={{ fontSize: '13px', fontWeight: '600', color: '#022847' }}>{d.clientes?.nombre}</div>
                            <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>{d.fincas?.nombre}</div>
                            <div style={{ marginTop: '8px', display: 'flex', gap: '12px' }}>
                              <div><div style={{ fontSize: '10px', color: '#9ca3af' }}>Prog.</div><div style={{ fontSize: '13px', fontWeight: '500' }}>{fmtN(d.lbs_programadas)}</div></div>
                              <div><div style={{ fontSize: '10px', color: '#9ca3af' }}>Recib.</div><div style={{ fontSize: '13px', fontWeight: '500', color: lbsRecib > 0 ? '#15803d' : '#9ca3af' }}>{lbsRecib > 0 ? fmtN(lbsRecib) : '—'}</div></div>
                            </div>
                            <div style={{ marginTop: '6px' }}>
                              <span style={{ fontSize: '10px', padding: '2px 7px', borderRadius: '20px', background: d.estado === 'finalizado' ? '#EAF3DE' : d.estado === 'despachado' ? '#FAEEDA' : '#E6F1FB', color: d.estado === 'finalizado' ? '#27500A' : d.estado === 'despachado' ? '#633806' : '#0C447C' }}>
                                {d.estado}
                              </span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
                {clienteSeleccionado && clienteData && (
                  <div style={{ background: '#fff', borderRadius: '14px', border: '0.5px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                    <div style={{ padding: '16px 20px', borderBottom: '0.5px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f9fafb' }}>
                      <div>
                        <div style={{ fontSize: '15px', fontWeight: '700', color: '#022847' }}>{clienteData.nombre}</div>
                        <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '2px' }}>
                          Tarifa T: ${tarifaCliente?.tarifa_terrestre_usd_lb?.toFixed(4) || '—'}/lb · Tarifa M: ${tarifaCliente?.tarifa_maritima_usd_lb?.toFixed(4) || '—'}/lb
                        </div>
                      </div>
                      <button onClick={() => setClienteSeleccionado(null)}
                        style={{ background: 'none', border: '1px solid #e5e7eb', color: '#6b7280', padding: '6px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
                        ✕ Cerrar
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', borderBottom: '0.5px solid #f3f4f6' }}>
                      {[
                        { label: 'Lbs prog.', value: fmtN(clienteData.lbs_prog) },
                        { label: 'Lbs recib.', value: fmtN(clienteData.lbs_recib) },
                        { label: 'Diferencia', value: `${clienteData.lbs_recib - clienteData.lbs_prog >= 0 ? '+' : ''}${fmtN(clienteData.lbs_recib - clienteData.lbs_prog)}`, color: clienteData.lbs_recib >= clienteData.lbs_prog ? '#15803d' : '#dc2626' },
                        { label: 'Bins', value: fmtN(clienteData.bins) },
                        { label: 'Metabisulfito', value: `${fmtN(clienteData.meta)} kg` },
                      ].map((m, i) => (
                        <div key={i} style={{ padding: '14px 16px', borderRight: i < 4 ? '0.5px solid #f3f4f6' : 'none' }}>
                          <div style={{ fontSize: '10px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>{m.label}</div>
                          <div style={{ fontSize: '18px', fontWeight: '700', color: m.color || '#111827' }}>{m.value}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
