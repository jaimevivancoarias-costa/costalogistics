import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useNavigate } from 'react-router-dom'

export default function Dashboard() {
  const navigate = useNavigate()
  const [panel, setPanel] = useState('ytd')
  const [aguajes, setAguajes] = useState([])
  const [aguajeSeleccionado, setAguajeSeleccionado] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingYTD, setLoadingYTD] = useState(true)

  // Datos del aguaje seleccionado
  const [despachos, setDespachos] = useState([])
  const [guias, setGuias] = useState([])
  const [dts, setDts] = useState([])
  const [liqs, setLiqs] = useState([])
  const [tarifas, setTarifas] = useState([])
  const [clientes, setClientes] = useState([])
  const [precios, setPrecios] = useState([])
  const [gabarras, setGabarras] = useState([])

  // Datos YTD (todos los aguajes del año)
  const [ytdData, setYtdData] = useState([])

  useEffect(() => { cargarInicial() }, [])
  useEffect(() => { if (aguajeSeleccionado) cargarAguaje(aguajeSeleccionado) }, [aguajeSeleccionado])

  async function cargarInicial() {
    const [{ data: ags }, { data: prec }, { data: cl }] = await Promise.all([
      supabaseCL.from('aguajes').select('*').order('anio', { ascending: false }).order('numero', { ascending: false }),
      supabaseCL.from('precios_materiales').select('*').eq('activo', true),
      supabaseCL.from('clientes').select('id, nombre, repone_meta_sal').eq('activo', true).order('nombre'),
    ])
    setAguajes(ags || [])
    setPrecios(prec || [])
    setClientes(cl || [])
    const activo = ags?.find(a => a.estado === 'borrador' || a.estado === 'reabierto')
    const sel = activo || ags?.[0]
    if (sel) setAguajeSeleccionado(sel.id)
    // Cargar YTD
    await cargarYTD(ags || [], prec || [])
  }

  async function cargarAguaje(aguajeId) {
    setLoading(true)
    const { data: desps } = await supabaseCL
      .from('despachos')
      .select('*, clientes(id, nombre), fincas(id, nombre, zona), piscinas(numero)')
      .eq('aguaje_id', aguajeId).order('fecha')
    setDespachos(desps || [])

    if (desps?.length) {
      const ids = desps.map(d => d.id)
      const [{ data: g }, { data: dt }, { data: liq }, { data: tar }, { data: gab }] = await Promise.all([
        supabaseCL.from('guias').select('*, fincas(id, nombre, zona), piscinas(numero), despacho_transportista_id, despacho_transportistas(transportistas(placa, chofer_nombre), meta_entregado, sal_entregada)').in('despacho_id', ids),
        supabaseCL.from('despacho_transportistas').select('*, tipo').in('despacho_id', ids),
        supabaseCL.from('liquidacion_despacho').select('*, transportistas(chofer_nombre, placa)').in('despacho_id', ids),
        supabaseCL.from('tarifas_cliente_aguaje').select('*').eq('aguaje_id', aguajeId),
        supabaseCL.from('despacho_transportistas').select('*, gabarras(nombre, entidad)').eq('tipo', 'maritimo').in('despacho_id', ids),
      ])
      setGuias(g || [])
      setDts(dt || [])
      setLiqs(liq || [])
      setTarifas(tar || [])
      setGabarras(gab || [])
    } else {
      setGuias([]); setDts([]); setLiqs([]); setTarifas([]); setGabarras([])
    }
    setLoading(false)
  }

  async function cargarYTD(ags, prec) {
    setLoadingYTD(true)
    const anioActual = new Date().getFullYear()
    const aguajesAnio = ags.filter(a => a.anio === anioActual || a.anio === String(anioActual))
    if (!aguajesAnio.length) { setYtdData([]); setLoadingYTD(false); return }

    const resultados = []
    for (const ag of aguajesAnio) {
      const { data: desps } = await supabaseCL
        .from('despachos').select('*, clientes(id, nombre), fincas(id, nombre, zona)')
        .eq('aguaje_id', ag.id)
      if (!desps?.length) { resultados.push({ aguaje: ag, lbs_prog: 0, lbs_recib: 0, bins: 0, total_liq: 0, ingreso_bruto: 0, utilidad: 0, total_cm: 0, total_av: 0, total_pacific: 0 }); continue }

      const ids = desps.map(d => d.id)
      const [{ data: g }, { data: dt }, { data: liq }, { data: tar }] = await Promise.all([
        supabaseCL.from('guias').select('lbs_recibidas, bins, fincas(zona), despacho_id').in('despacho_id', ids),
        supabaseCL.from('despacho_transportistas').select('despacho_id, tipo, bins_total, sacos_hielo, kavetas_caladas, kavetas_conicas, sellos_cable, sellos_plastico, sello_botella, fajas, meta_entregado, meta_devuelto').in('despacho_id', ids),
        supabaseCL.from('liquidacion_despacho').select('despacho_id, total_pagar').in('despacho_id', ids),
        supabaseCL.from('tarifas_cliente_aguaje').select('*').eq('aguaje_id', ag.id),
      ])

      const lbs_prog = desps.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
      const lbs_recib = (g || []).reduce((s, x) => s + (x.lbs_recibidas || 0), 0)
      const bins = (g || []).reduce((s, x) => s + (x.bins || 0), 0)
      const total_liq = (liq || []).reduce((s, x) => s + (x.total_pagar || 0), 0)

      // Ingreso bruto por cliente
      const preciosMap = Object.fromEntries((prec || []).map(p => [p.concepto, parseFloat(p.precio_unitario) || 0]))
      const pctAdmin = preciosMap.gastos_admin / 100
      let ingreso_bruto = 0, total_materiales = 0, total_transporte = 0, utilidad = 0
      let total_cm = 0, total_av = 0, total_pacific = 0

      const clienteIds = [...new Set(desps.map(d => d.cliente_id).filter(Boolean))]
      clienteIds.forEach(clienteId => {
        const despsC = desps.filter(d => d.cliente_id === clienteId)
        const despIdsC = despsC.map(d => d.id)
        const tarifa = (tar || []).find(t => t.cliente_id === clienteId)
        const tarifa_t = tarifa?.tarifa_terrestre_usd_lb || 0
        const tarifa_m = tarifa?.tarifa_maritima_usd_lb || 0
        const guiasC = (g || []).filter(x => despIdsC.includes(x.despacho_id))
        const lbsC = guiasC.reduce((s, x) => s + (x.lbs_recibidas || 0), 0)
        const dtsC = (dt || []).filter(x => despIdsC.includes(x.despacho_id) && (x.tipo === 'terrestre' || x.tipo === 'logistica_propia_chofer'))
        const liqC = (liq || []).filter(x => despIdsC.includes(x.despacho_id))

        const ib = lbsC * tarifa_t
        const mat = dtsC.reduce((s, x) => s + (x.sacos_hielo || 0) * preciosMap.sacos_hielo + (x.bins_total || 0) * (preciosMap.bins + preciosMap.bodega_bins) + (x.kavetas_caladas || 0) * preciosMap.kavetas_caladas + (x.kavetas_conicas || 0) * preciosMap.kavetas_conicas + (x.sellos_cable || 0) * preciosMap.sellos_cable + (x.sellos_plastico || 0) * preciosMap.sellos_plastico + (x.sello_botella || 0) * preciosMap.sellos_botella + (x.fajas || 0) * preciosMap.fajas, 0)
        const transp = liqC.reduce((s, x) => s + (x.total_pagar || 0), 0)
        const admin = ib * pctAdmin
        const util = ib - mat - transp - admin

        const sellos_total = dtsC.reduce((s, x) => s + (x.sellos_cable || 0) * preciosMap.sellos_cable + (x.sellos_plastico || 0) * preciosMap.sellos_plastico + (x.sello_botella || 0) * preciosMap.sellos_botella + (x.fajas || 0) * preciosMap.fajas, 0)
        const cm = util * 0.5 + mat + sellos_total
        const av = util * 0.5 + transp
        const lbs_jambeli = guiasC.filter(x => x.fincas?.zona !== 'Puna').reduce((s, x) => s + (x.lbs_recibidas || 0), 0)
        const lbs_puna = guiasC.filter(x => x.fincas?.zona === 'Puna').reduce((s, x) => s + (x.lbs_recibidas || 0), 0)
        const mar_cm = lbs_jambeli * tarifa_m
        const mar_pac = lbs_puna * tarifa_m

        ingreso_bruto += ib
        total_materiales += mat
        total_transporte += transp
        utilidad += util
        total_cm += cm + mar_cm
        total_av += av
        total_pacific += mar_pac
      })

      resultados.push({ aguaje: ag, lbs_prog, lbs_recib, bins, total_liq, ingreso_bruto, total_materiales, total_transporte, utilidad, total_cm, total_av, total_pacific })
    }
    setYtdData(resultados)
    setLoadingYTD(false)
  }

  // ── Computar resumen del aguaje seleccionado ──────────────────────────────
  function computarResumen() {
    const preciosMap = Object.fromEntries(precios.map(p => [p.concepto, parseFloat(p.precio_unitario) || 0]))
    const pctAdmin = preciosMap.gastos_admin / 100
    const clienteIds = [...new Set(despachos.map(d => d.cliente_id).filter(Boolean))]
    const despPendientes = despachos.filter(d => d.estado !== 'finalizado')

    const porCliente = clienteIds.map(clienteId => {
      const cliente = clientes.find(c => c.id === clienteId)
      const despsC = despachos.filter(d => d.cliente_id === clienteId)
      const despIdsC = despsC.map(d => d.id)
      const tarifa = tarifas.find(t => t.cliente_id === clienteId)
      const tarifa_t = tarifa?.tarifa_terrestre_usd_lb || 0
      const tarifa_m = tarifa?.tarifa_maritima_usd_lb || 0
      const guiasC = guias.filter(g => despIdsC.includes(g.despacho_id))
      const dtsC = dts.filter(dt => despIdsC.includes(dt.despacho_id) && (dt.tipo === 'terrestre' || dt.tipo === 'logistica_propia_chofer'))
      const liqsC = liqs.filter(l => despIdsC.includes(l.despacho_id))

      const lbs_programadas = despsC.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
      const lbs_recibidas = guiasC.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
      const bins_total = dtsC.reduce((s, dt) => s + (dt.bins_total || 0), 0)

      const cant = {
        sacos_hielo:     dtsC.reduce((s, dt) => s + (dt.sacos_hielo || 0), 0),
        bins:            bins_total,
        kavetas_caladas: dtsC.reduce((s, dt) => s + (dt.kavetas_caladas || 0), 0),
        kavetas_conicas: dtsC.reduce((s, dt) => s + (dt.kavetas_conicas || 0), 0),
        sellos_cable:    dtsC.reduce((s, dt) => s + (dt.sellos_cable || 0), 0),
        sellos_plastico: dtsC.reduce((s, dt) => s + (dt.sellos_plastico || 0), 0),
        sellos_botella:  dtsC.reduce((s, dt) => s + (dt.sello_botella || 0), 0),
        fajas:           dtsC.reduce((s, dt) => s + (dt.fajas || 0), 0),
      }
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
      }
      const sellos_total = costos.sellos_cable + costos.sellos_plastico + costos.sellos_botella + costos.fajas
      const cant_sellos = cant.sellos_cable + cant.sellos_plastico + cant.sellos_botella + cant.fajas
      const total_materiales = Object.values(costos).reduce((s, v) => s + v, 0)
      const total_transporte = liqsC.reduce((s, l) => s + (l.total_pagar || 0), 0)
      const ingreso_bruto = lbs_recibidas * tarifa_t
      const gastos_admin = ingreso_bruto * pctAdmin
      const utilidad_operativa = ingreso_bruto - total_materiales - total_transporte
      const utilidad = utilidad_operativa - gastos_admin

      const detalle = [
        { concepto: 'UTILIDAD LOGÍSTICA', cantidad: utilidad, pct_cm: 50, monto_cm: utilidad * 0.5, pct_av: 50, monto_av: utilidad * 0.5, nota: 'TRANSPORTE' },
        { concepto: 'VENTA DE HIELO', cantidad: cant.sacos_hielo, pct_cm: 100, monto_cm: costos.sacos_hielo, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
        { concepto: 'ALQUILER DE BINS', cantidad: cant.bins, pct_cm: 100, monto_cm: costos.bins, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
        { concepto: 'SERVICIO DE BODEGA BINS', cantidad: cant.bins, pct_cm: 100, monto_cm: costos.bodega_bins, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
        { concepto: 'ALQUILER DE KAVETAS CALADAS', cantidad: cant.kavetas_caladas, pct_cm: 100, monto_cm: costos.kavetas_caladas, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
        { concepto: 'ALQUILER DE KAVETAS CÓNICAS', cantidad: cant.kavetas_conicas, pct_cm: 100, monto_cm: costos.kavetas_conicas, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
        { concepto: 'SELLOS DE SEGURIDAD', cantidad: cant_sellos, pct_cm: 100, monto_cm: sellos_total, pct_av: 0, monto_av: 0, nota: 'TRANSPORTE' },
        { concepto: 'METABISULFITO', cantidad: 0, pct_cm: 100, monto_cm: 0, pct_av: 0, monto_av: 0, nota: 'INCLUYE IVA' },
        { concepto: 'SERVICIO DE TRANSPORTE', cantidad: '', pct_cm: 0, monto_cm: 0, pct_av: 100, monto_av: total_transporte, nota: 'NO INCLUYE IVA' },
      ]
      const total_cm_base = detalle.reduce((s, r) => s + r.monto_cm, 0)
      const total_av_base = detalle.reduce((s, r) => s + r.monto_av, 0)

      // Marítimo por finca
      const maritimoDetalle = []
      guiasC.forEach(g => {
        const lbs = g.lbs_recibidas || 0
        if (!lbs) return
        const zona = g.fincas?.zona === 'Puna' ? 'Puna' : 'Jambeli'
        const finca = g.fincas?.nombre || 'Sin finca'
        const ex = maritimoDetalle.find(x => x.zona === zona && x.finca === finca)
        if (ex) { ex.lbs += lbs; ex.total += lbs * tarifa_m }
        else maritimoDetalle.push({ zona, finca, lbs, total: lbs * tarifa_m })
      })
      const maritimo_cm = maritimoDetalle.filter(z => z.zona === 'Jambeli').reduce((s, z) => s + z.total, 0)
      const maritimo_pacific = maritimoDetalle.filter(z => z.zona === 'Puna').reduce((s, z) => s + z.total, 0)
      const total_cm = total_cm_base + maritimo_cm
      const total_av = total_av_base
      const total_pacific = maritimo_pacific

      // Liquidaciones agrupadas por fecha+cliente
      const liqPorFecha = {}
      despsC.forEach(d => {
        const liqsD = liqs.filter(l => l.despacho_id === d.id)
        if (!liqsD.length) return
        const key = `${d.fecha}`
        if (!liqPorFecha[key]) liqPorFecha[key] = { fecha: d.fecha, guias: 0, bins: 0, lbs_recib: 0, transportistas: [], total: 0 }
        const guiasD = guias.filter(g => g.despacho_id === d.id)
        liqPorFecha[key].guias += guiasD.length
        liqPorFecha[key].bins += guiasD.reduce((s, g) => s + (g.bins || 0), 0)
        liqPorFecha[key].lbs_recib += guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
        liqPorFecha[key].total += liqsD.reduce((s, l) => s + (l.total_pagar || 0), 0)
        liqsD.forEach(l => {
          const ex = liqPorFecha[key].transportistas.find(t => t.nombre === l.transportistas?.chofer_nombre)
          if (ex) { ex.bins += l.bins_transportados || 0; ex.total += l.total_pagar || 0 }
          else liqPorFecha[key].transportistas.push({ nombre: l.transportistas?.chofer_nombre || '—', placa: l.transportistas?.placa || '—', bins: l.bins_transportados || 0, total: l.total_pagar || 0 })
        })
      })

      return {
        cliente, tarifa_t, tarifa_m,
        lbs_programadas, lbs_recibidas, bins_total,
        ingreso_bruto, total_materiales, total_transporte,
        gastos_admin, gastos_admin_pct: preciosMap.gastos_admin,
        utilidad_operativa, utilidad,
        detalle, total_cm, total_av, total_pacific,
        maritimoDetalle, maritimo_cm, maritimo_pacific,
        liqPorFecha: Object.values(liqPorFecha).sort((a, b) => a.fecha.localeCompare(b.fecha)),
      }
    })

    const total_lbs_prog = despachos.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
    const total_lbs_recib = guias.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
    const total_bins = guias.reduce((s, g) => s + (g.bins || 0), 0)
    const total_guias = guias.length
    const total_despachos = despachos.length

    // Liquidaciones globales por fecha+cliente
    const liqGlobal = {}
    despachos.forEach(d => {
      const liqsD = liqs.filter(l => l.despacho_id === d.id)
      if (!liqsD.length) return
      const key = `${d.fecha}__${d.cliente_id}`
      if (!liqGlobal[key]) liqGlobal[key] = { fecha: d.fecha, cliente: d.clientes?.nombre, guias: 0, bins: 0, lbs_recib: 0, transportistas: [], total: 0 }
      const guiasD = guias.filter(g => g.despacho_id === d.id)
      liqGlobal[key].guias += guiasD.length
      liqGlobal[key].bins += guiasD.reduce((s, g) => s + (g.bins || 0), 0)
      liqGlobal[key].lbs_recib += guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
      liqGlobal[key].total += liqsD.reduce((s, l) => s + (l.total_pagar || 0), 0)
      liqsD.forEach(l => {
        const ex = liqGlobal[key].transportistas.find(t => t.nombre === l.transportistas?.chofer_nombre)
        if (ex) { ex.bins += l.bins_transportados || 0; ex.total += l.total_pagar || 0 }
        else liqGlobal[key].transportistas.push({ nombre: l.transportistas?.chofer_nombre || '—', placa: l.transportistas?.placa || '—', bins: l.bins_transportados || 0, total: l.total_pagar || 0 })
      })
    })
    const liqAgrupadas = Object.values(liqGlobal).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.cliente?.localeCompare(b.cliente))
    const total_liquidaciones = liqAgrupadas.reduce((s, l) => s + l.total, 0)

    const total_ingreso_bruto = porCliente.reduce((s, dc) => s + dc.ingreso_bruto, 0)
    const total_materiales = porCliente.reduce((s, dc) => s + dc.total_materiales, 0)
    const total_transporte = porCliente.reduce((s, dc) => s + dc.total_transporte, 0)
    const total_gastos_admin = porCliente.reduce((s, dc) => s + dc.gastos_admin, 0)
    const total_utilidad = porCliente.reduce((s, dc) => s + dc.utilidad, 0)
    const total_cm = porCliente.reduce((s, dc) => s + dc.total_cm, 0)
    const total_av = porCliente.reduce((s, dc) => s + dc.total_av, 0)
    const total_pacific = porCliente.reduce((s, dc) => s + dc.total_pacific, 0)

    return {
      despPendientes, porCliente,
      total_lbs_prog, total_lbs_recib, total_bins, total_guias, total_despachos,
      liqAgrupadas, total_liquidaciones,
      total_ingreso_bruto, total_materiales, total_transporte, total_gastos_admin, total_utilidad,
      total_cm, total_av, total_pacific,
    }
  }

  const fmt = n => (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const fmtN = n => (n || 0).toLocaleString()
  const fmtLbs = n => (n || 0).toLocaleString('es-EC')
  const aguajeSel = aguajes.find(a => a.id === aguajeSeleccionado)
  const rd = (!loading && despachos.length >= 0) ? computarResumen() : null

  // YTD acumulados
  const ytdLbsProg = ytdData.reduce((s, x) => s + x.lbs_prog, 0)
  const ytdLbsRecib = ytdData.reduce((s, x) => s + x.lbs_recib, 0)
  const ytdBins = ytdData.reduce((s, x) => s + x.bins, 0)
  const ytdLiq = ytdData.reduce((s, x) => s + x.total_liq, 0)
  const ytdIngreso = ytdData.reduce((s, x) => s + x.ingreso_bruto, 0)
  const ytdUtilidad = ytdData.reduce((s, x) => s + x.utilidad, 0)
  const ytdCM = ytdData.reduce((s, x) => s + x.total_cm, 0)
  const ytdAV = ytdData.reduce((s, x) => s + x.total_av, 0)
  const ytdPacific = ytdData.reduce((s, x) => s + x.total_pacific, 0)
  const maxYtdLbs = Math.max(...ytdData.map(x => x.lbs_recib), 1)
  const maxYtdUtilidad = Math.max(...ytdData.map(x => Math.abs(x.utilidad)), 1)

  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      {/* Topbar */}
      <div style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" style={{ height: '32px', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>Dashboard</div>
            <div style={{ color: '#85B7EB', fontSize: '11px' }}>Resumen operacional</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <select value={aguajeSeleccionado || ''} onChange={e => setAguajeSeleccionado(e.target.value)}
            style={{ background: '#064979', color: '#fff', border: '1px solid #374151', padding: '5px 10px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
            {aguajes.map(a => <option key={a.id} value={a.id}>Aguaje #{a.numero} / {a.anio}</option>)}
          </select>
          <button onClick={() => navigate('/')}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>← Volver</button>
        </div>
      </div>

      <div style={{ padding: '20px', maxWidth: '1400px', margin: '0 auto' }}>
        {/* Sub-paneles */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
          {[
            { id: 'ytd', label: '📈 YTD' },
            { id: 'operacional', label: '📊 Operacional' },
            { id: 'liquidaciones', label: '🚛 Liquidaciones Transportista' },
            { id: 'costos', label: '💰 Costos' },
            { id: 'facturacion', label: '📄 Facturación' },
          ].map(p => (
            <button key={p.id} onClick={() => setPanel(p.id)}
              style={{ padding: '8px 16px', borderRadius: '8px', border: '0.5px solid #e5e7eb', fontSize: '13px', cursor: 'pointer', fontWeight: panel === p.id ? '600' : '400', background: panel === p.id ? '#022847' : '#fff', color: panel === p.id ? '#fff' : '#374151' }}>
              {p.label}
            </button>
          ))}
        </div>

        {/* ── YTD ───────────────────────────────────────────────────────────── */}
        {panel === 'ytd' && (
          <div>
            {loadingYTD ? (
              <div style={{ padding: '60px', textAlign: 'center', color: '#6b7280' }}>Cargando datos del año...</div>
            ) : (
              <>
                {/* Cards acumulado año */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
                  {[
                    { label: 'Lbs recibidas YTD', value: fmtLbs(ytdLbsRecib), sub: `de ${fmtLbs(ytdLbsProg)} programadas`, subColor: '#6b7280', bg: '#022847', textColor: '#fff', subC: '#B5D4F4' },
                    { label: 'Bins transportados YTD', value: fmtN(ytdBins), sub: `${ytdData.length} aguajes`, subColor: '#6b7280', bg: '#f0f4f8', textColor: '#022847', subC: '#6b7280' },
                    { label: 'Total liquidado YTD', value: `$ ${fmt(ytdLiq)}`, sub: 'Transportistas', bg: '#f0f4f8', textColor: '#022847', subC: '#6b7280' },
                    { label: 'Utilidad neta YTD', value: `$ ${fmt(ytdUtilidad)}`, sub: `$ ${fmt(ytdUtilidad / 2)} c/u CM · AV`, bg: ytdUtilidad >= 0 ? '#f0fdf4' : '#fef2f2', textColor: ytdUtilidad >= 0 ? '#15803d' : '#dc2626', subC: '#6b7280' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: m.subC, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{m.label}</div>
                      <div style={{ fontSize: '22px', fontWeight: '700', color: m.textColor }}>{m.value}</div>
                      <div style={{ fontSize: '11px', color: m.subC, marginTop: '4px' }}>{m.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Cards por entidad */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '24px' }}>
                  {[
                    { label: 'CostaMarket YTD', value: `$ ${fmt(ytdCM)}`, bg: '#022847', textColor: '#fff', subC: '#B5D4F4', sub: 'Terrestre + marítimo Jambeli' },
                    { label: 'Avaloil YTD', value: `$ ${fmt(ytdAV)}`, bg: '#064979', textColor: '#fff', subC: '#B5D4F4', sub: 'Servicio de transporte' },
                    { label: 'Pacific YTD', value: `$ ${fmt(ytdPacific)}`, bg: '#EAF3DE', textColor: '#15803d', subC: '#6b7280', sub: 'Marítimo Puna' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: m.subC, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{m.label}</div>
                      <div style={{ fontSize: '22px', fontWeight: '700', color: m.textColor }}>{m.value}</div>
                      <div style={{ fontSize: '11px', color: m.subC, marginTop: '4px' }}>{m.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Gráfica lbs por aguaje */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '20px', marginBottom: '16px' }}>
                  <div style={{ fontSize: '13px', fontWeight: '600', color: '#022847', marginBottom: '4px' }}>Lbs recibidas por aguaje</div>
                  <div style={{ fontSize: '11px', color: '#9ca3af', marginBottom: '20px' }}>Programadas vs recibidas</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '12px', height: '180px', overflowX: 'auto', paddingBottom: '8px' }}>
                    {ytdData.map((x, i) => {
                      const hProg = maxYtdLbs > 0 ? (x.lbs_prog / maxYtdLbs * 160) : 0
                      const hRecib = maxYtdLbs > 0 ? (x.lbs_recib / maxYtdLbs * 160) : 0
                      const pct = x.lbs_prog > 0 ? ((x.lbs_recib / x.lbs_prog) * 100).toFixed(0) : 0
                      const barColor = parseFloat(pct) >= 95 ? '#15803d' : parseFloat(pct) >= 85 ? '#d97706' : '#dc2626'
                      const isSelected = x.aguaje.id === aguajeSeleccionado
                      return (
                        <div key={i} onClick={() => { setAguajeSeleccionado(x.aguaje.id); setPanel('operacional') }}
                          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', cursor: 'pointer', minWidth: '70px', flex: '1' }}>
                          <div style={{ fontSize: '10px', fontWeight: '600', color: barColor }}>{pct}%</div>
                          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '3px', height: '160px' }}>
                            <div style={{ width: '20px', background: '#0D6CB0', opacity: 0.2, borderRadius: '4px 4px 0 0', height: `${hProg}px` }} title={`Prog: ${fmtLbs(x.lbs_prog)}`} />
                            <div style={{ width: '20px', background: isSelected ? '#022847' : barColor, borderRadius: '4px 4px 0 0', height: `${hRecib}px`, boxShadow: isSelected ? '0 0 0 2px #022847' : 'none' }} title={`Recib: ${fmtLbs(x.lbs_recib)}`} />
                          </div>
                          <div style={{ fontSize: '10px', color: isSelected ? '#022847' : '#6b7280', fontWeight: isSelected ? '700' : '400', textAlign: 'center' }}>
                            #{x.aguaje.numero}
                          </div>
                          <div style={{ fontSize: '9px', color: '#9ca3af', textAlign: 'center' }}>{fmtLbs(x.lbs_recib)}</div>
                        </div>
                      )
                    })}
                  </div>
                  <div style={{ display: 'flex', gap: '16px', fontSize: '11px', justifyContent: 'flex-end', marginTop: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><div style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#0D6CB0', opacity: 0.2 }} /><span style={{ color: '#6b7280' }}>Programadas</span></div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><div style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#0D6CB0' }} /><span style={{ color: '#6b7280' }}>Recibidas</span></div>
                  </div>
                </div>

                {/* Gráfica utilidad por aguaje */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '20px', marginBottom: '16px' }}>
                  <div style={{ fontSize: '13px', fontWeight: '600', color: '#022847', marginBottom: '4px' }}>Utilidad neta por aguaje</div>
                  <div style={{ fontSize: '11px', color: '#9ca3af', marginBottom: '20px' }}>Utilidad total antes de dividir 50/50</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '12px', height: '140px', overflowX: 'auto', paddingBottom: '8px' }}>
                    {ytdData.map((x, i) => {
                      const h = maxYtdUtilidad > 0 ? (Math.abs(x.utilidad) / maxYtdUtilidad * 120) : 0
                      const isSelected = x.aguaje.id === aguajeSeleccionado
                      const color = x.utilidad >= 0 ? '#15803d' : '#dc2626'
                      return (
                        <div key={i} onClick={() => { setAguajeSeleccionado(x.aguaje.id); setPanel('costos') }}
                          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', cursor: 'pointer', minWidth: '70px', flex: '1' }}>
                          <div style={{ fontSize: '9px', fontWeight: '600', color, textAlign: 'center' }}>$ {fmt(x.utilidad)}</div>
                          <div style={{ display: 'flex', alignItems: 'flex-end', height: '120px' }}>
                            <div style={{ width: '36px', background: isSelected ? '#022847' : color, borderRadius: '4px 4px 0 0', height: `${h}px`, opacity: isSelected ? 1 : 0.75 }} />
                          </div>
                          <div style={{ fontSize: '10px', color: isSelected ? '#022847' : '#6b7280', fontWeight: isSelected ? '700' : '400' }}>#{x.aguaje.numero}</div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Tabla resumen YTD por aguaje */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 18px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                    Resumen por aguaje — {new Date().getFullYear()}
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['Aguaje', 'Lbs prog.', 'Lbs recib.', '% Cumpl.', 'Bins', 'Liquidado', 'Ingreso bruto', 'Utilidad', 'CostaMarket', 'Avaloil', 'Pacific'].map((h, i) => (
                          <th key={i} style={{ padding: '10px 12px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ytdData.map((x, i) => {
                        const pct = x.lbs_prog > 0 ? ((x.lbs_recib / x.lbs_prog) * 100).toFixed(1) : 0
                        const pctColor = parseFloat(pct) >= 95 ? '#15803d' : parseFloat(pct) >= 85 ? '#d97706' : '#dc2626'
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
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>{fmtLbs(x.lbs_prog)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>{fmtLbs(x.lbs_recib)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '600', color: pctColor }}>{pct}%</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>{fmtN(x.bins)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>$ {fmt(x.total_liq)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>$ {fmt(x.ingreso_bruto)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '600', color: x.utilidad >= 0 ? '#15803d' : '#dc2626' }}>$ {fmt(x.utilidad)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>$ {fmt(x.total_cm)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>$ {fmt(x.total_av)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#374151' }}>$ {fmt(x.total_pacific)}</td>
                          </tr>
                        )
                      })}
                      <tr style={{ background: '#022847' }}>
                        <td style={{ padding: '10px 12px', color: '#fff', fontWeight: '700' }}>TOTAL {new Date().getFullYear()}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtLbs(ytdLbsProg)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtLbs(ytdLbsRecib)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>
                          {ytdLbsProg > 0 ? ((ytdLbsRecib / ytdLbsProg) * 100).toFixed(1) : 0}%
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtN(ytdBins)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>$ {fmt(ytdLiq)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>$ {fmt(ytdIngreso)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>$ {fmt(ytdUtilidad)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>$ {fmt(ytdCM)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>$ {fmt(ytdAV)}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>$ {fmt(ytdPacific)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* Alerta pendientes (paneles 2-5) */}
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
            {/* ── OPERACIONAL ─────────────────────────────────────────────── */}
            {panel === 'operacional' && (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
                  {[
                    { label: 'Total despachos', value: rd.total_despachos, sub: `${rd.porCliente.length} clientes`, icon: '📦' },
                    { label: 'Lbs programadas', value: fmtLbs(rd.total_lbs_prog), sub: '', icon: '📋' },
                    { label: 'Lbs recibidas', value: fmtLbs(rd.total_lbs_recib), sub: `${rd.total_lbs_prog > 0 ? ((rd.total_lbs_recib / rd.total_lbs_prog) * 100).toFixed(1) : 0}% cumplimiento`, icon: '✅' },
                    { label: 'Bins transportados', value: fmtN(rd.total_bins), sub: `${rd.total_guias} guías generadas`, icon: '🚛' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: '#fff', borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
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
                  <div style={{ padding: '14px 18px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                    Resumen por cliente — Aguaje #{aguajeSel?.numero}
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['Cliente', 'Despachos', 'Guías', 'Lbs prog.', 'Lbs recib.', '% Cumpl.', 'Bins', 'Diferencia'].map((h, i) => (
                          <th key={i} style={{ padding: '10px 14px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rd.porCliente.sort((a, b) => b.lbs_recibidas - a.lbs_recibidas).map((dc, i) => {
                        const despsC = despachos.filter(d => d.cliente_id === dc.cliente?.id)
                        const guiasC = guias.filter(g => despsC.some(d => d.id === g.despacho_id))
                        const pct = dc.lbs_programadas > 0 ? ((dc.lbs_recibidas / dc.lbs_programadas) * 100).toFixed(1) : 0
                        const pctColor = parseFloat(pct) >= 95 ? '#15803d' : parseFloat(pct) >= 85 ? '#d97706' : '#dc2626'
                        const dif = dc.lbs_recibidas - dc.lbs_programadas
                        return (
                          <tr key={i} style={{ borderBottom: '0.5px solid #f3f4f6', background: i % 2 === 0 ? '#fff' : '#f9fafb' }}>
                            <td style={{ padding: '10px 14px', fontWeight: '600', color: '#022847' }}>{dc.cliente?.nombre}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{despsC.length}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{guiasC.length}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmtLbs(dc.lbs_programadas)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmtLbs(dc.lbs_recibidas)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: '600', color: pctColor }}>{pct}%</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmtN(dc.bins_total)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: '500', color: dif >= 0 ? '#15803d' : '#dc2626' }}>
                              {dif >= 0 ? '+' : ''}{fmtLbs(dif)}
                            </td>
                          </tr>
                        )
                      })}
                      <tr style={{ background: '#022847' }}>
                        <td style={{ padding: '10px 14px', color: '#fff', fontWeight: '700' }}>TOTAL</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{rd.total_despachos}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{rd.total_guias}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtLbs(rd.total_lbs_prog)}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtLbs(rd.total_lbs_recib)}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fde047', fontWeight: '700' }}>
                          {rd.total_lbs_prog > 0 ? ((rd.total_lbs_recib / rd.total_lbs_prog) * 100).toFixed(1) : 0}%
                        </td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtN(rd.total_bins)}</td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', color: rd.total_lbs_recib >= rd.total_lbs_prog ? '#86efac' : '#fca5a5', fontWeight: '700' }}>
                          {rd.total_lbs_recib - rd.total_lbs_prog >= 0 ? '+' : ''}{fmtLbs(rd.total_lbs_recib - rd.total_lbs_prog)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ── LIQUIDACIONES ─────────────────────────────────────────────── */}
            {panel === 'liquidaciones' && (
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
                {rd.liqAgrupadas.map((grupo, gi) => (
                  <div key={gi} style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', marginBottom: '10px', overflow: 'hidden' }}>
                    <div style={{ padding: '11px 16px', background: '#064979', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                        <span style={{ color: '#fff', fontWeight: '700', fontSize: '13px' }}>{grupo.fecha}</span>
                        <span style={{ color: '#B5D4F4', fontWeight: '600', fontSize: '13px' }}>{grupo.cliente}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                        <span style={{ color: '#B5D4F4', fontSize: '11px' }}>{grupo.guias} guías · {fmtN(grupo.bins)} bins · {fmtLbs(grupo.lbs_recib)} lbs</span>
                        <span style={{ color: '#fde047', fontWeight: '700', fontSize: '14px' }}>$ {fmt(grupo.total)}</span>
                      </div>
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ background: '#f9fafb' }}>
                          {['Transportista', 'Placa', 'Bins', 'Total a pagar'].map((h, i) => (
                            <th key={i} style={{ padding: '8px 14px', textAlign: i >= 2 ? 'right' : 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {grupo.transportistas.map((t, ti) => (
                          <tr key={ti} style={{ borderBottom: '0.5px solid #f3f4f6' }}>
                            <td style={{ padding: '9px 14px', fontWeight: '500' }}>{t.nombre}</td>
                            <td style={{ padding: '9px 14px', fontFamily: 'monospace', color: '#6b7280' }}>{t.placa}</td>
                            <td style={{ padding: '9px 14px', textAlign: 'right' }}>{fmtN(t.bins)}</td>
                            <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: '600', color: '#022847' }}>$ {fmt(t.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
                <div style={{ background: '#022847', borderRadius: '12px', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
                  <div style={{ color: '#B5D4F4', fontSize: '13px', fontWeight: '600' }}>TOTAL GENERAL — AGUAJE #{aguajeSel?.numero}</div>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#fde047' }}>$ {fmt(rd.total_liquidaciones)}</div>
                </div>
              </div>
            )}

            {/* ── COSTOS ────────────────────────────────────────────────────── */}
            {panel === 'costos' && (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '16px' }}>
                  {[
                    { label: 'Ingreso bruto total', value: `$ ${fmt(rd.total_ingreso_bruto)}`, sub: `${fmtLbs(rd.total_lbs_recib)} lbs recibidas`, bg: '#022847', textColor: '#fff', subC: '#B5D4F4' },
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
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '20px' }}>
                  {[
                    { label: 'Gastos administrativos', value: `$ ${fmt(rd.total_gastos_admin)}`, sub: `${precios.find(p => p.concepto === 'gastos_admin')?.precio_unitario || 1}% del ingreso bruto`, bg: '#fefce8', textColor: '#713f12', subC: '#a16207' },
                    { label: 'Utilidad neta total', value: `$ ${fmt(rd.total_utilidad)}`, sub: `${rd.total_ingreso_bruto > 0 ? ((rd.total_utilidad / rd.total_ingreso_bruto) * 100).toFixed(1) : 0}% del ingreso`, bg: rd.total_utilidad >= 0 ? '#f0fdf4' : '#fef2f2', textColor: rd.total_utilidad >= 0 ? '#15803d' : '#dc2626', subC: '#6b7280' },
                    { label: 'Utilidad por entidad (50/50)', value: `$ ${fmt(rd.total_utilidad / 2)} c/u`, sub: 'CostaMarket · Avaloil', bg: '#f0f9ff', textColor: '#0D6CB0', subC: '#6b7280' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: m.subC, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{m.label}</div>
                      <div style={{ fontSize: '22px', fontWeight: '700', color: m.textColor }}>{m.value}</div>
                      <div style={{ fontSize: '11px', color: m.subC, marginTop: '4px' }}>{m.sub}</div>
                    </div>
                  ))}
                </div>
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 18px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                    Desglose de costos por cliente
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['Cliente', 'Ingreso bruto', 'Materiales', 'Transporte', 'Gastos admin', 'Utilidad', '%'].map((h, i) => (
                          <th key={i} style={{ padding: '10px 14px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rd.porCliente.sort((a, b) => b.ingreso_bruto - a.ingreso_bruto).map((dc, i) => {
                        const pct = dc.ingreso_bruto > 0 ? ((dc.utilidad / dc.ingreso_bruto) * 100).toFixed(1) : 0
                        return (
                          <tr key={i} style={{ borderBottom: '0.5px solid #f3f4f6', background: i % 2 === 0 ? '#fff' : '#f9fafb' }}>
                            <td style={{ padding: '10px 14px', fontWeight: '600', color: '#022847' }}>{dc.cliente?.nombre}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right' }}>$ {fmt(dc.ingreso_bruto)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#dc2626' }}>$ {fmt(dc.total_materiales)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#dc2626' }}>$ {fmt(dc.total_transporte)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#6b7280' }}>$ {fmt(dc.gastos_admin)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: '600', color: dc.utilidad >= 0 ? '#15803d' : '#dc2626' }}>$ {fmt(dc.utilidad)}</td>
                            <td style={{ padding: '10px 14px', textAlign: 'right', color: '#6b7280' }}>{pct}%</td>
                          </tr>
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
              </div>
            )}

            {/* ── FACTURACIÓN ───────────────────────────────────────────────── */}
            {panel === 'facturacion' && (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
                  {[
                    { label: 'Total CostaMarket', value: `$ ${fmt(rd.total_cm)}`, sub: 'Terrestre + marítimo Jambeli', bg: '#022847', textColor: '#fff', subC: '#B5D4F4' },
                    { label: 'Total Avaloil', value: `$ ${fmt(rd.total_av)}`, sub: 'Servicio de transporte', bg: '#064979', textColor: '#fff', subC: '#B5D4F4' },
                    { label: 'Total Pacific', value: `$ ${fmt(rd.total_pacific)}`, sub: 'Marítimo Puna', bg: '#EAF3DE', textColor: '#15803d', subC: '#6b7280' },
                    { label: 'TOTAL GENERAL', value: `$ ${fmt(rd.total_cm + rd.total_av + rd.total_pacific)}`, sub: `Aguaje #${aguajeSel?.numero}`, bg: '#fefce8', textColor: '#713f12', subC: '#a16207' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '16px 18px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: m.subC, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{m.label}</div>
                      <div style={{ fontSize: '20px', fontWeight: '700', color: m.textColor }}>{m.value}</div>
                      <div style={{ fontSize: '11px', color: m.subC, marginTop: '4px' }}>{m.sub}</div>
                    </div>
                  ))}
                </div>
                {rd.porCliente.sort((a, b) => (b.total_cm + b.total_av + b.total_pacific) - (a.total_cm + a.total_av + a.total_pacific)).map((dc, i) => {
                  const totalCliente = dc.total_cm + dc.total_av + dc.total_pacific
                  return (
                    <div key={i} style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', marginBottom: '12px', overflow: 'hidden' }}>
                      <div style={{ padding: '14px 18px', background: '#f0f4f8', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '0.5px solid #e5e7eb' }}>
                        <div>
                          <div style={{ fontSize: '15px', fontWeight: '700', color: '#022847' }}>{dc.cliente?.nombre}</div>
                          <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>
                            {fmtLbs(dc.lbs_recibidas)} lbs · Tarifa $ {dc.tarifa_t.toFixed(4)}/lb
                            {dc.tarifa_m > 0 && ` · Marítima $ ${dc.tarifa_m.toFixed(4)}/lb`}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '11px', color: '#9ca3af', marginBottom: '2px' }}>Total cliente</div>
                          <div style={{ fontSize: '20px', fontWeight: '700', color: '#022847' }}>$ {fmt(totalCliente)}</div>
                        </div>
                      </div>
                      <div style={{ padding: '16px 18px' }}>
                        <div style={{ display: 'flex', gap: '20px', marginBottom: '14px', fontSize: '12px', flexWrap: 'wrap' }}>
                          <div><span style={{ color: '#9ca3af' }}>Lbs recibidas: </span><span style={{ fontWeight: '600' }}>{fmtLbs(dc.lbs_recibidas)}</span></div>
                          <div><span style={{ color: '#9ca3af' }}>Logística terrestre: </span><span style={{ fontWeight: '600' }}>$ {fmt(dc.ingreso_bruto)}</span></div>
                          {dc.tarifa_m > 0 && <div><span style={{ color: '#9ca3af' }}>Transporte marítimo: </span><span style={{ fontWeight: '600' }}>$ {fmt(dc.maritimo_cm + dc.maritimo_pacific)}</span></div>}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: dc.total_pacific > 0 ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)', gap: '10px' }}>
                          <div style={{ background: '#E6F1FB', borderRadius: '10px', padding: '12px 14px' }}>
                            <div style={{ fontSize: '10px', color: '#0C447C', fontWeight: '700', textTransform: 'uppercase', marginBottom: '6px' }}>CostaMarket</div>
                            <div style={{ fontSize: '18px', fontWeight: '700', color: '#022847' }}>$ {fmt(dc.total_cm)}</div>
                            <div style={{ fontSize: '10px', color: '#6b7280', marginTop: '4px' }}>
                              Utilidad $ {fmt(dc.utilidad * 0.5)} + materiales $ {fmt(dc.total_materiales)} + marítimo Jambeli $ {fmt(dc.maritimo_cm)}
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
                  )
                })}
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
                      <div style={{ fontSize: '10px', color: '#B5D4F4', marginBottom: '2px' }}>TOTAL</div>
                      <div style={{ fontSize: '22px', fontWeight: '700', color: '#fde047' }}>$ {fmt(rd.total_cm + rd.total_av + rd.total_pacific)}</div>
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
