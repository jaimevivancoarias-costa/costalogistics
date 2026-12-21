import { useState, useEffect, Fragment } from 'react'
import { supabase, supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import Materiales from './Materiales'
import { useNavigate } from 'react-router-dom'
import TablaDespachos from '../components/TablaDespachos'
import CatalogosInline from '../components/CatalogosInline'
import { placaDe } from '../lib/placa'
import { usePescaAcceso } from '../lib/pesca'

export default function Jefe({ soloLectura = false, soloReportes = false, modoMateriales = false }) {
  const { perfil, signOut } = useAuth()
  const accesoPesca = usePescaAcceso(perfil?.id)
  const navigate = useNavigate()
  const [aguajeActivo, setAguajeActivo] = useState(null)
  const [tarifas, setTarifas] = useState([])
  const [clientes, setClientes] = useState([])
  const [loading, setLoading] = useState(true)
  const [vista, setVista] = useState(() => {
    if (!soloReportes) return 'despachos'
    const v = new URLSearchParams(window.location.search).get('v')
    return ['liquidacion', 'detalle_costos', 'materiales'].includes(v) ? v : 'liquidacion'
  })
  const [editandoTarifa, setEditandoTarifa] = useState(null)
  const [tarifaValues, setTarifaValues] = useState({})
  const [notificaciones, setNotificaciones] = useState([])
  const [mostrandoNotif, setMostrandoNotif] = useState(false)
  const [dashDespachos, setDashDespachos] = useState([])
  const [dashGuias, setDashGuias] = useState([])
  const [dashDTs, setDashDTs] = useState([])
  const [dashLiqs, setDashLiqs] = useState([])
  const [dashTarifas, setDashTarifas] = useState([])
  const [liqClienteId, setLiqClienteId] = useState('')
  const [aguajeSeleccionado, setAguajeSeleccionado] = useState(null)
  const [todosAguajesAnio, setTodosAguajesAnio] = useState([])
  const [liqViendo, setLiqViendo] = useState(false)
  const [liqFechasSel, setLiqFechasSel] = useState(null) // null = todas las fechas (general)
  const [liqDesde, setLiqDesde] = useState('')
  const [liqHasta, setLiqHasta] = useState('')
  const [dcClienteId, setDcClienteId] = useState('')
  const [dcViendo, setDcViendo] = useState(false)
  const [dcFechasSel, setDcFechasSel] = useState(null) // null = todas
  const [dcDesde, setDcDesde] = useState('')
  const [dcHasta, setDcHasta] = useState('')
  const [precios, setPrecios] = useState([])
  const [editandoPrecios, setEditandoPrecios] = useState(false)
  const [preciosEdit, setPreciosEdit] = useState({})
  const [savingPrecios, setSavingPrecios] = useState(false)
  const [mostrandoGestor, setMostrandoGestor] = useState(false)
  const [todosAguajes, setTodosAguajes] = useState([])
  const [pasoGestor, setPasoGestor] = useState('lista')
  const [validaciones, setValidaciones] = useState(null)
  const [resumenCierre, setResumenCierre] = useState(null)
  const [nuevoNumero, setNuevoNumero] = useState('')
  const [cargandoCierre, setCargandoCierre] = useState(false)
  const [notasCierre, setNotasCierre] = useState('')
  const [aguajeViendo, setAguajeViendo] = useState(null) // null = usa el activo
  const [izajeCantidad, setIzajeCantidad] = useState({})  // { clienteId: cantidad }
  const [reversoIzaje, setReversoIzaje] = useState({})     // { clienteId: monto }
  const [metaCantidad, setMetaCantidad] = useState({})     // { clienteId: cantidad override metabisulfito }
  const [transExp, setTransExp] = useState({})             // { clienteId: true si se ve el detalle guía por guía }
  const [editandoIzaje, setEditandoIzaje] = useState(null)
  const [notifDespachoId, setNotifDespachoId] = useState(null)
  const [notifLiqDespachoId, setNotifLiqDespachoId] = useState(null)
  const [mostrandoHistorial, setMostrandoHistorial] = useState(false)
  const [historial, setHistorial] = useState([])
  const [historialUsuarios, setHistorialUsuarios] = useState({})
  const [historialAguajeId, setHistorialAguajeId] = useState(null)
  const [historialDias, setHistorialDias] = useState(null)

  useEffect(() => {
    cargarDatos()
    const interval = setInterval(() => { cargarNotificaciones() }, 30000)
    return () => clearInterval(interval)
  }, [])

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
        cargarNotificaciones(),
        cargarDashboard(aguaje.id),
      ])
    }
    const [{ data: cl }, { data: prec }] = await Promise.all([
      supabaseCL.from('clientes').select('id, nombre, repone_meta_sal').eq('activo', true).order('nombre'),
      supabaseCL.from('precios_materiales').select('*').eq('activo', true).order('concepto'),
    ])
    setClientes(cl || [])
    setPrecios(prec || [])
    const { data: ags } = await supabaseCL
      .from('aguajes').select('*')
      .eq('anio', new Date().getFullYear())
      .order('numero', { ascending: false })
    setTodosAguajesAnio(ags || [])
    setLoading(false)
  }

  async function cargarDashboard(aguajeId) {
    const { data: desps } = await supabaseCL
      .from('despachos')
      .select(`*, clientes(id, nombre), fincas(id, nombre, zona), piscinas(numero)`)
      .eq('aguaje_id', aguajeId).order('fecha')
    setDashDespachos(desps || [])
    if (desps?.length) {
      const ids = desps.map(d => d.id)
      const [{ data: guias }, { data: dts }, { data: liqs }, { data: tars }] = await Promise.all([
        supabaseCL.from('guias').select('*, fincas(id, nombre, zona), piscinas(numero), despacho_transportista_id, despacho_transportistas(placa_despacho, transportistas(placa, chofer_nombre), meta_entregado, sal_entregada, meta_devuelto, sal_devuelta, externo, tarifa_externa, es_logistica_cliente)').in('despacho_id', ids),
        supabaseCL.from('despacho_transportistas').select('*, tipo').in('despacho_id', ids),
        supabaseCL.from('liquidacion_despacho').select('id, despacho_id, transportista_id, total_pagar, standby, bins_transportados, bins_adicionales, tarifa_bin, aprobada, transportistas(placa, chofer_nombre)').in('despacho_id', ids),
        supabaseCL.from('tarifas_cliente_aguaje').select('*').eq('aguaje_id', aguajeId),
      ])
      setDashGuias(guias || [])
      setDashDTs(dts || [])
      setDashLiqs(liqs || [])
      setDashTarifas(tars || [])
      const izajeCants = {}
      const reversos = {}
      const metaCants = {}
      ;(tars || []).forEach(t => {
        if (t.izaje_cantidad) izajeCants[t.cliente_id] = String(t.izaje_cantidad)
        if (t.reverso_izaje) reversos[t.cliente_id] = String(t.reverso_izaje)
        if (t.meta_cantidad !== null && t.meta_cantidad !== undefined) metaCants[t.cliente_id] = String(t.meta_cantidad)
      })
      setIzajeCantidad(izajeCants)
      setReversoIzaje(reversos)
      setMetaCantidad(metaCants)
    }
  }

  async function cargarNotificaciones() {
    // Cargar de TODOS los aguajes del año en curso
    const { data: aguajesAnio } = await supabaseCL
      .from('aguajes').select('id, numero').eq('anio', new Date().getFullYear())
    if (!aguajesAnio?.length) { setNotificaciones([]); return }
  
    // Solo las pendientes, filtradas por los aguajes del año con el join a despachos.
    // (Antes se mandaban en la URL los ids de todos los despachos del año y,
    // con cientos de despachos, el servidor respondía 400 por URL demasiado larga.)
    const { data: liqsRaw } = await supabaseCL
      .from('liquidacion_despacho')
      .select('id, despacho_id, transportista_id, total_pagar, aprobada, transportistas(chofer_nombre, placa), despachos!inner(aguaje_id, fecha, clientes(nombre))')
      .in('despachos.aguaje_id', aguajesAnio.map(a => a.id))
      .eq('aprobada', false)
      .limit(100000)
    const liqs = liqsRaw || []
    if (!liqs.length) { setNotificaciones([]); return }

    // Placa del viaje (si la corrigieron en el despacho)
    const idsPend = [...new Set(liqs.map(l => l.despacho_id))]
    const placaViaje = {}
    for (let i = 0; i < idsPend.length; i += 50) {
      const { data: dtsP } = await supabaseCL.from('despacho_transportistas')
        .select('despacho_id, transportista_id, placa_despacho')
        .in('despacho_id', idsPend.slice(i, i + 50)).not('placa_despacho', 'is', null)
      ;(dtsP || []).forEach(dt => { placaViaje[`${dt.despacho_id}|${dt.transportista_id}`] ??= dt.placa_despacho })
    }
  
    const notifs = liqs.map(l => {
      const despacho = l.despachos
      const aguaje = aguajesAnio.find(a => a.id === despacho?.aguaje_id)
      return {
        liq_id: l.id, despacho_id: l.despacho_id,
        transportista: `${l.transportistas?.chofer_nombre} — ${placaViaje[`${l.despacho_id}|${l.transportista_id}`] || l.transportistas?.placa}`,
        cliente: despacho?.clientes?.nombre,
        fecha: despacho?.fecha,
        total_pagar: l.total_pagar,
        aguaje_numero: aguaje?.numero,
      }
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
    await cargarNotificaciones()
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

  // Tarifa editable de meta / sal por liquidación (cliente + aguaje). Total = cantidad × tarifa.
  async function actualizarTarifaMetaSal(clienteId, campo, valor) {
    const valorNum = valor === '' ? 0 : (parseFloat(valor) || 0)
    const aguajeId = aguajeSeleccionado?.id || aguajeActivo?.id
    const existente = dashTarifas.find(t => t.cliente_id === clienteId)
    if (existente?.id) {
      await supabaseCL.from('tarifas_cliente_aguaje').update({ [campo]: valorNum }).eq('id', existente.id)
      setDashTarifas(prev => prev.map(t => t.id === existente.id ? { ...t, [campo]: valorNum } : t))
    } else {
      const { data } = await supabaseCL.from('tarifas_cliente_aguaje')
        .insert({ aguaje_id: aguajeId, cliente_id: clienteId, tarifa_terrestre_usd_lb: 0, tarifa_maritima_usd_lb: 0, [campo]: valorNum })
        .select().single()
      if (data) setDashTarifas(prev => [...prev, data])
    }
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
  async function abrirGestor() {
    const { data } = await supabaseCL.from('aguajes').select('*').order('anio', { ascending: false }).order('numero', { ascending: false })
    setTodosAguajes(data || [])
    setPasoGestor('lista'); setValidaciones(null); setResumenCierre(null); setNotasCierre('')
    setMostrandoGestor(true)
  }
  
  async function validarCierre(aguajeId) {
    setPasoGestor('validando')
    const errores = [], advertencias = []
    const { data: despsP } = await supabaseCL.from('despachos').select('id, fecha, clientes(nombre), estado').eq('aguaje_id', aguajeId).neq('estado', 'finalizado')
    if (despsP?.length) errores.push({ tipo: 'despachos', mensaje: `${despsP.length} despacho${despsP.length !== 1 ? 's' : ''} sin finalizar`, detalle: despsP })
    const preciosCero = precios.filter(p => parseFloat(p.precio_unitario) === 0 && p.concepto !== 'metabisulfito')
    if (preciosCero.length) advertencias.push({ tipo: 'precios', mensaje: `${preciosCero.length} precio${preciosCero.length !== 1 ? 's' : ''} en $0` })
    const { data: despsAll } = await supabaseCL.from('despachos').select('cliente_id, clientes(nombre)').eq('aguaje_id', aguajeId)
    const { data: tarifasAg } = await supabaseCL.from('tarifas_cliente_aguaje').select('cliente_id').eq('aguaje_id', aguajeId)
    const sinTarifa = [...new Set((despsAll || []).map(d => d.cliente_id))].filter(id => !(tarifasAg || []).map(t => t.cliente_id).includes(id))
    if (sinTarifa.length) errores.push({ tipo: 'tarifas', mensaje: `${sinTarifa.length} cliente${sinTarifa.length !== 1 ? 's' : ''} sin tarifa`, detalle: sinTarifa.map(id => despsAll?.find(d => d.cliente_id === id)?.clientes?.nombre || id) })
    setValidaciones({ errores, advertencias })
    if (errores.length === 0) await generarResumenCierre(aguajeId)
    else setPasoGestor('preview')
  }
  
  async function generarResumenCierre(aguajeId) {
    const { data: desps } = await supabaseCL.from('despachos').select('*, clientes(id, nombre), fincas(id, nombre, zona)').eq('aguaje_id', aguajeId)
    if (!desps?.length) { setPasoGestor('preview'); return }
    const ids = desps.map(d => d.id)
    const [{ data: g }, { data: dt }, { data: liq }, { data: tar }, { data: agData }] = await Promise.all([
      supabaseCL.from('guias').select('*, fincas(zona), despacho_id').in('despacho_id', ids),
      supabaseCL.from('despacho_transportistas').select('*, tipo').in('despacho_id', ids),
      supabaseCL.from('liquidacion_despacho').select('*').in('despacho_id', ids),
      supabaseCL.from('tarifas_cliente_aguaje').select('*').eq('aguaje_id', aguajeId),
      supabaseCL.from('aguajes').select('*').eq('id', aguajeId),
    ])
    const preciosMap = Object.fromEntries(precios.map(p => [p.concepto, parseFloat(p.precio_unitario) || 0]))
    const pctAdmin = preciosMap.gastos_admin / 100
    const porCliente = [...new Set(desps.map(d => d.cliente_id).filter(Boolean))].map(clienteId => {
      const clienteObj = desps.find(d => d.cliente_id === clienteId)?.clientes
      const despsC = desps.filter(d => d.cliente_id === clienteId)
      const despIdsC = despsC.map(d => d.id)
      const tarifa = (tar || []).find(t => t.cliente_id === clienteId)
      const tarifa_t = tarifa?.tarifa_terrestre_usd_lb || 0
      const tarifa_m = tarifa?.tarifa_maritima_usd_lb || 0
      const guiasC = (g || []).filter(x => despIdsC.includes(x.despacho_id))
      const dtsC = (dt || []).filter(x => despIdsC.includes(x.despacho_id) && (x.tipo === 'terrestre' || x.tipo === 'logistica_propia_chofer'))
      const liqC = (liq || []).filter(x => despIdsC.includes(x.despacho_id))
      const lbs_prog = despsC.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
      const lbs_recib = guiasC.reduce((s, x) => s + (x.lbs_recibidas || 0), 0)
      const bins = dtsC.reduce((s, x) => s + (x.bins_total || 0), 0)
      const materiales = dtsC.reduce((s, x) => s + (x.sacos_hielo||0)*preciosMap.sacos_hielo + (x.bins_total||0)*(preciosMap.bins+preciosMap.bodega_bins) + (x.kavetas_caladas||0)*preciosMap.kavetas_caladas + (x.kavetas_conicas||0)*preciosMap.kavetas_conicas + (x.sellos_cable||0)*preciosMap.sellos_cable + (x.sellos_plastico||0)*preciosMap.sellos_plastico + (x.sello_botella||0)*preciosMap.sellos_botella + (x.fajas||0)*preciosMap.fajas, 0)
      const transporte = liqC.reduce((s, x) => s + (x.total_pagar || 0), 0)
      const ingreso_bruto = lbs_recib * tarifa_t
      const utilidad = ingreso_bruto - materiales - transporte - ingreso_bruto * pctAdmin
      const maritimo_cm = guiasC.filter(x => x.fincas?.zona !== 'Puna').reduce((s, x) => s + (x.lbs_recibidas || 0), 0) * tarifa_m
      const maritimo_pacific = guiasC.filter(x => x.fincas?.zona === 'Puna').reduce((s, x) => s + (x.lbs_recibidas || 0), 0) * tarifa_m
      return { nombre: clienteObj?.nombre || '—', lbs_prog, lbs_recib, bins, ingreso_bruto, materiales, transporte, utilidad, maritimo_cm, maritimo_pacific, total_cm: utilidad*0.5+materiales+maritimo_cm, total_av: utilidad*0.5+transporte, total_pacific: maritimo_pacific, total_general: ingreso_bruto+maritimo_cm+maritimo_pacific }
    })
    setResumenCierre({
      aguaje: (agData||[])[0], fecha_cierre: new Date().toISOString(),
      total_despachos: desps.length,
      total_lbs_prog: desps.reduce((s,d)=>s+(d.lbs_programadas||0),0),
      total_lbs_recib: (g||[]).reduce((s,x)=>s+(x.lbs_recibidas||0),0),
      total_bins: (g||[]).reduce((s,x)=>s+(x.bins||0),0),
      total_liquidaciones: (liq||[]).reduce((s,x)=>s+(x.total_pagar||0),0),
      total_cm: porCliente.reduce((s,c)=>s+c.total_cm,0),
      total_av: porCliente.reduce((s,c)=>s+c.total_av,0),
      total_pacific: porCliente.reduce((s,c)=>s+c.total_pacific,0),
      total_general: porCliente.reduce((s,c)=>s+c.total_general,0),
      total_utilidad: porCliente.reduce((s,c)=>s+c.utilidad,0),
      por_cliente: porCliente,
    })
    setPasoGestor('preview')
  }
  
  async function confirmarCierre() {
    if (!aguajeActivo || !resumenCierre) return
    setCargandoCierre(true)
    await supabaseCL.from('cierres_aguaje').insert({ aguaje_id: aguajeActivo.id, cerrado_por: perfil?.id, resumen_json: { ...resumenCierre, notas: notasCierre }, notas: notasCierre })
    await supabaseCL.from('aguajes').update({ estado: 'cerrado' }).eq('id', aguajeActivo.id)
    imprimirResumenCierre()
    setNuevoNumero(String((resumenCierre.aguaje?.numero || 0) + 1))
    setPasoGestor('nuevo')
    setCargandoCierre(false)
  }
  
  async function crearNuevoAguaje() {
    setCargandoCierre(true)
    const { data: nuevoAg } = await supabaseCL.from('aguajes').insert({ numero: parseInt(nuevoNumero), anio: new Date().getFullYear(), estado: 'borrador' }).select().single()
    if (aguajeActivo && nuevoAg) {
      const { data: tarifasAnt } = await supabaseCL.from('tarifas_cliente_aguaje').select('*').eq('aguaje_id', aguajeActivo.id)
      if (tarifasAnt?.length) await supabaseCL.from('tarifas_cliente_aguaje').insert(tarifasAnt.map(t => ({ aguaje_id: nuevoAg.id, cliente_id: t.cliente_id, tarifa_terrestre_usd_lb: t.tarifa_terrestre_usd_lb, tarifa_maritima_usd_lb: t.tarifa_maritima_usd_lb })))
    }
    setMostrandoGestor(false); setPasoGestor('lista'); setResumenCierre(null); setValidaciones(null); setNotasCierre('')
    await cargarDatos()
    setCargandoCierre(false)
  }
  
  function imprimirResumenCierre() {
    if (!resumenCierre) return
    const fP = n => (n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
    const fL = n => (n||0).toLocaleString('es-EC')
    const fN = n => (n||0).toLocaleString()
    const ag = resumenCierre.aguaje
    const w = window.open('','_blank')
    if (!w) return
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cierre Aguaje #${ag?.numero}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;font-size:11px;color:#111;padding:24px;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1{font-size:16px;font-weight:700;color:#022847;margin-bottom:4px}.sub{font-size:11px;color:#6b7280;margin-bottom:16px}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}.card{background:#f0f4f8;border-radius:8px;padding:10px 12px}.card.nv{background:#022847!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.cl{font-size:9px;color:#9ca3af;text-transform:uppercase;margin-bottom:4px}.card.nv .cl{color:#B5D4F4}.cv{font-size:15px;font-weight:700;color:#022847}.card.nv .cv{color:#fff}.ents{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px}.ent{border-radius:8px;padding:10px 12px}.cm{background:#022847!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.av{background:#064979!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pac{background:#EAF3DE!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.el{font-size:9px;font-weight:700;text-transform:uppercase;margin-bottom:3px}.cm .el,.av .el{color:#B5D4F4}.pac .el{color:#27500A}.ev{font-size:14px;font-weight:700}.cm .ev,.av .ev{color:#fff}.pac .ev{color:#15803d}.st{font-size:11px;font-weight:700;color:#022847;text-transform:uppercase;margin:14px 0 8px;border-bottom:1px solid #e5e7eb;padding-bottom:4px}table{width:100%;border-collapse:collapse;font-size:10px}th{padding:5px 7px;background:#022847!important;color:#fff!important;font-weight:700;font-size:9px;-webkit-print-color-adjust:exact;print-color-adjust:exact}th.l{text-align:left}th.r{text-align:right}td{padding:4px 7px;border-bottom:.5px solid #f3f4f6}td.r{text-align:right}tr.alt td{background:#f9fafb!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}tr.tot td{background:#022847!important;color:#fff!important;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}tr.tot td.y{color:#fde047!important}.ftr{margin-top:16px;padding-top:8px;border-top:1px solid #e5e7eb;display:flex;justify-content:space-between;font-size:10px;color:#9ca3af}@media print{@page{margin:1cm;size:A4}}</style></head><body>
  <h1>RESUMEN DE CIERRE — AGUAJE #${ag?.numero} / ${ag?.anio}</h1>
  <div class="sub">Fecha: ${new Date().toLocaleDateString('es-EC',{day:'2-digit',month:'long',year:'numeric'})}${resumenCierre.notas?` · Notas: ${resumenCierre.notas}`:''} · Total general: <strong>$ ${fP(resumenCierre.total_general)}</strong></div>
  <div class="cards"><div class="card nv"><div class="cl">Lbs recibidas</div><div class="cv">${fL(resumenCierre.total_lbs_recib)}</div></div><div class="card"><div class="cl">Lbs programadas</div><div class="cv">${fL(resumenCierre.total_lbs_prog)}</div></div><div class="card"><div class="cl">Bins · ${resumenCierre.total_despachos} despachos</div><div class="cv">${fN(resumenCierre.total_bins)}</div></div><div class="card"><div class="cl">Clientes</div><div class="cv">${resumenCierre.por_cliente.length}</div></div></div>
  <div class="ents"><div class="ent cm"><div class="el">CostaMarket</div><div class="ev">$ ${fP(resumenCierre.total_cm)}</div></div><div class="ent av"><div class="el">Avaloil</div><div class="ev">$ ${fP(resumenCierre.total_av)}</div></div><div class="ent pac"><div class="el">Pacific</div><div class="ev">$ ${fP(resumenCierre.total_pacific)}</div></div></div>
  <div class="st">Detalle por cliente</div>
  <table><thead><tr><th class="l">Cliente</th><th class="r">Lbs prog.</th><th class="r">Lbs recib.</th><th class="r">%</th><th class="r">Bins</th><th class="r">Ingreso T.</th><th class="r">Utilidad</th><th class="r">CostaMarket</th><th class="r">Avaloil</th><th class="r">Pacific</th><th class="r">Total</th></tr></thead><tbody>
  ${resumenCierre.por_cliente.sort((a,b)=>b.lbs_recib-a.lbs_recib).map((c,i)=>{const p=c.lbs_prog>0?((c.lbs_recib/c.lbs_prog)*100).toFixed(1):0;const pc=parseFloat(p)>=95?'#15803d':parseFloat(p)>=85?'#d97706':'#dc2626';return`<tr class="${i%2?'alt':''}""><td style="font-weight:600">${c.nombre}</td><td class="r">${fL(c.lbs_prog)}</td><td class="r">${fL(c.lbs_recib)}</td><td class="r" style="color:${pc};font-weight:600">${p}%</td><td class="r">${fN(c.bins)}</td><td class="r">$${fP(c.ingreso_bruto)}</td><td class="r">$${fP(c.utilidad)}</td><td class="r">$${fP(c.total_cm)}</td><td class="r">$${fP(c.total_av)}</td><td class="r">$${fP(c.total_pacific)}</td><td class="r" style="font-weight:700">$${fP(c.total_general)}</td></tr>`}).join('')}
  <tr class="tot"><td class="l">TOTAL</td><td class="r">${fL(resumenCierre.total_lbs_prog)}</td><td class="r">${fL(resumenCierre.total_lbs_recib)}</td><td class="r y">${resumenCierre.total_lbs_prog>0?((resumenCierre.total_lbs_recib/resumenCierre.total_lbs_prog)*100).toFixed(1):0}%</td><td class="r">${fN(resumenCierre.total_bins)}</td><td class="r">$${fP(resumenCierre.por_cliente.reduce((s,c)=>s+c.ingreso_bruto,0))}</td><td class="r y">$${fP(resumenCierre.total_utilidad)}</td><td class="r y">$${fP(resumenCierre.total_cm)}</td><td class="r y">$${fP(resumenCierre.total_av)}</td><td class="r y">$${fP(resumenCierre.total_pacific)}</td><td class="r y">$${fP(resumenCierre.total_general)}</td></tr>
  </tbody></table>
  <div class="ftr"><div>CostaLogistics · Cierre automático</div><div>${new Date().toLocaleString('es-EC')}</div></div></body></html>`)
    w.document.close()
    setTimeout(() => { w.print(); w.addEventListener('afterprint', () => w.close()) }, 800)
  }

  // ─── COMPUTAR LIQUIDACION ────────────────────────────────────────────────────
  function computarLiquidacion(clienteId) {
    const cliente = clientes.find(c => c.id === clienteId)
    const tarifa = dashTarifas.find(t => t.cliente_id === clienteId)
    const tarifa_t = tarifa?.tarifa_terrestre_usd_lb || 0
    const tarifa_m = tarifa?.tarifa_maritima_usd_lb || 0
    const tarifa_meta = tarifa?.tarifa_meta || 0
    const tarifa_sal = tarifa?.tarifa_sal || 0
    const aguajeId = aguajeSeleccionado?.id || aguajeActivo?.id
    const desps = dashDespachos.filter(d => d.cliente_id === clienteId && d.aguaje_id === aguajeId).sort((a, b) => a.fecha.localeCompare(b.fecha))
    const filas = desps.map(d => {
      const guiasD = dashGuias.filter(g => g.despacho_id === d.id)
      const dtsD = dashDTs.filter(dt => dt.despacho_id === d.id)
      // Solo lo DESPACHADO (terrestre) — no el planificado de los carros marítimos ni la logística cliente.
      const dtsTerr = dtsD.filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente)
      const lbs_recib = guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
      const lbs_prog = d.lbs_programadas || 0
      const meta = dtsTerr.reduce((s, dt) => s + (dt.meta_entregado || 0), 0)
      const sal = dtsTerr.reduce((s, dt) => s + (dt.sal_entregada || 0), 0)
      const tieneOverrideT = d.tarifa_terrestre_override !== null && d.tarifa_terrestre_override !== undefined
      const tieneOverrideM = d.tarifa_maritima_override !== null && d.tarifa_maritima_override !== undefined
      const tarifa_t_fila = tieneOverrideT ? parseFloat(d.tarifa_terrestre_override) : tarifa_t
      const tarifa_m_fila = tieneOverrideM ? parseFloat(d.tarifa_maritima_override) : tarifa_m
      const total_t = lbs_recib * tarifa_t_fila
      const total_m = lbs_recib * tarifa_m_fila
      const guiasPorDT = {}
      guiasD.forEach(g => {
        const dtId = g.despacho_transportista_id
        if (!guiasPorDT[dtId]) guiasPorDT[dtId] = []
        guiasPorDT[dtId].push(g.id)
      })
      // Stand by por placa: override (standby_cliente) o, por defecto, el de la liquidación del transportista
      const liqsDesp = dashLiqs.filter(l => l.despacho_id === d.id)
      const standByPorDt = {}   // dtId -> monto efectivo
      const standByRawDt = {}   // dtId -> valor para el input (override si existe, si no el de la liquidación)
      dashDTs.filter(dt => dt.despacho_id === d.id && dt.tipo === 'terrestre' && !dt.es_logistica_cliente).forEach(dt => {
        const liqStandby = liqsDesp.find(l => l.transportista_id === dt.transportista_id)?.standby || 0
        const tieneOverride = dt.standby_cliente !== null && dt.standby_cliente !== undefined
        standByPorDt[dt.id] = tieneOverride ? parseFloat(dt.standby_cliente) : liqStandby
        standByRawDt[dt.id] = tieneOverride ? dt.standby_cliente : liqStandby
      })
      const stand_by_total = Object.values(standByPorDt).reduce((s, v) => s + (v || 0), 0)
      const guias = guiasD.map(g => {
        const dtId = g.despacho_transportista_id
        const esPrimera = guiasPorDT[dtId]?.[0] === g.id
        const esLogCliente = !!g.despacho_transportistas?.es_logistica_cliente
        const metaDT = (g.despacho_transportistas?.meta_entregado || 0)
        const salDT = (g.despacho_transportistas?.sal_entregada || 0)
        const esExterno = !!g.despacho_transportistas?.externo
        // Logística cliente: solo control, no se cobra (tarifa 0, sin stand by, sin meta/sal).
        const tarifaLinea = esLogCliente ? 0 : (esExterno
          ? (g.despacho_transportistas?.tarifa_externa != null ? parseFloat(g.despacho_transportistas.tarifa_externa) : 0)
          : tarifa_t_fila)
        const sbPlaca = esLogCliente ? 0 : (esPrimera ? (standByPorDt[dtId] || 0) : 0)
        return {
          numero_guia: g.numero_guia,
          placa: placaDe(g.despacho_transportistas),
          dtId,
          externo: esExterno,
          logCliente: esLogCliente,
          tarifa_linea: tarifaLinea,
          tarifaExternaRaw: g.despacho_transportistas?.tarifa_externa ?? '',
          finca: g.fincas?.nombre || '',
          piscina: g.piscinas?.numero || '',
          lbs_prog: g.lbs_programadas || 0,
          lbs_recib: g.lbs_recibidas || 0,
          dif: (g.lbs_recibidas || 0) - (g.lbs_programadas || 0),
          meta: (esPrimera && !esLogCliente) ? metaDT : 0,
          sal: (esPrimera && !esLogCliente) ? salDT : 0,
          total: (g.lbs_recibidas || 0) * tarifaLinea,
          esPrimeraPlaca: esPrimera,
          standByPlaca: sbPlaca,
          standByRaw: standByRawDt[dtId] ?? '',
          totalConStandBy: (g.lbs_recibidas || 0) * tarifaLinea + sbPlaca,
        }
      })
      const metaEnGuias = guias.reduce((s, g) => s + (g.meta || 0), 0)
      const salEnGuias = guias.reduce((s, g) => s + (g.sal || 0), 0)
      return { despachoId: d.id, fecha: d.fecha, lbs_prog, lbs_recib, dif: lbs_recib - lbs_prog, meta, sal, metaSinGuia: meta - metaEnGuias, salSinGuia: sal - salEnGuias, stand_by: stand_by_total, tarifa_t: tarifa_t_fila, total_t: guias.reduce((s, g) => s + g.total, 0), tarifa_m: tarifa_m_fila, total_m, tarifaOverride: tieneOverrideT, tarifaMOverride: tieneOverrideM, guias }
    })
      const totales = {
      lbs_prog: filas.reduce((s, f) => s + f.lbs_prog, 0),
      lbs_recib: filas.reduce((s, f) => s + f.lbs_recib, 0),
      dif: filas.reduce((s, f) => s + f.dif, 0),
      meta: filas.reduce((s, f) => s + f.meta, 0),
      sal: filas.reduce((s, f) => s + f.sal, 0),
      total_t: filas.reduce((s, f) => s + f.total_t, 0),
      total_m: filas.reduce((s, f) => s + f.total_m, 0),
      stand_by: filas.reduce((s, f) => s + (f.stand_by || 0), 0),
      izaje: 0,
      reverso_izaje: 0,
    }
    // Cobro de meta / sal: cantidad × tarifa. Solo suma al total si el cliente NO repone el físico.
    const _reponeMS = cliente?.repone_meta_sal || false
    totales.meta_total = totales.meta * tarifa_meta
    totales.sal_total = totales.sal * tarifa_sal
    totales.meta_sal_cobro = _reponeMS ? 0 : (totales.meta_total + totales.sal_total)
    const maritimoDetalle = []
    const todasGuiasLiq = filas.flatMap(f => f.guias_raw || [])
    dashGuias.filter(g => desps.map(d => d.id).includes(g.despacho_id)).forEach(g => {
      const lbs = g.lbs_recibidas || 0
      if (!lbs || tarifa_m === 0) return
      const zona = g.fincas?.zona === 'Puna' ? 'Puna' : 'Jambeli'
      const finca = g.fincas?.nombre || 'Sin finca'
      const ex = maritimoDetalle.find(x => x.zona === zona && x.finca === finca)
      if (ex) { ex.lbs += lbs; ex.total += lbs * tarifa_m }
      else maritimoDetalle.push({ zona, finca, lbs, total: lbs * tarifa_m })
    })
    maritimoDetalle.sort((a, b) => a.zona.localeCompare(b.zona) || a.finca.localeCompare(b.finca))
    return { cliente, tarifa_t, tarifa_m, tarifa_meta, tarifa_sal, tarifaRowId: tarifa?.id || null, filas, totales, repone_meta_sal: cliente?.repone_meta_sal || false, maritimoDetalle }
  }
  
  async function actualizarTarifaOverride(despachoId, campo, valor) {
    const valorNum = valor === '' ? null : parseFloat(valor)
    await supabaseCL.from('despachos').update({ [campo]: valorNum }).eq('id', despachoId)
    setDashDespachos(prev => prev.map(d => d.id === despachoId ? { ...d, [campo]: valorNum } : d))
  }

  async function actualizarStandByCliente(dtId, valor) {
    const valorNum = valor === '' ? null : parseFloat(valor)
    await supabaseCL.from('despacho_transportistas').update({ standby_cliente: valorNum }).eq('id', dtId)
    setDashDTs(prev => prev.map(dt => dt.id === dtId ? { ...dt, standby_cliente: valorNum } : dt))
  }

  async function toggleExterno(dtId, valor) {
    await supabaseCL.from('despacho_transportistas').update({ externo: valor }).eq('id', dtId)
    setDashGuias(prev => prev.map(g => g.despacho_transportista_id === dtId
      ? { ...g, despacho_transportistas: { ...g.despacho_transportistas, externo: valor } }
      : g))
  }

  async function actualizarTarifaExterna(dtId, valor) {
    const valorNum = valor === '' ? null : parseFloat(valor)
    await supabaseCL.from('despacho_transportistas').update({ tarifa_externa: valorNum }).eq('id', dtId)
    setDashGuias(prev => prev.map(g => g.despacho_transportista_id === dtId
      ? { ...g, despacho_transportistas: { ...g.despacho_transportistas, tarifa_externa: valorNum } }
      : g))
  }

  async function cargarHistorial(aguajeId, dias = historialDias) {
    setHistorialAguajeId(aguajeId || null)
    setHistorialDias(dias || null)
    let q = supabaseCL.from('historial_cambios').select('*').order('modificado_at', { ascending: false }).limit(1000)
    if (aguajeId) q = q.eq('aguaje_id', aguajeId)
    if (dias) q = q.gte('modificado_at', new Date(Date.now() - dias * 86400000).toISOString())
    const { data: h } = await q
    setHistorial(h || [])
    const ids = [...new Set((h || []).map(x => x.modificado_por).filter(Boolean))]
    if (ids.length) {
      const { data: us } = await supabase.from('usuarios').select('id, nombre').in('id', ids)
      const map = {}
      ;(us || []).forEach(u => { map[u.id] = u.nombre })
      setHistorialUsuarios(map)
    } else {
      setHistorialUsuarios({})
    }
  }

  // ─── COMPUTAR DETALLE DE COSTOS ──────────────────────────────────────────────
  function computarDetalleCostos(clienteId, fechasSet = null) {
    const cliente = clientes.find(c => c.id === clienteId)
    const tarifa = dashTarifas.find(t => t.cliente_id === clienteId)
    const tarifa_t = tarifa?.tarifa_terrestre_usd_lb || 0
    const tarifa_m = tarifa?.tarifa_maritima_usd_lb || 0
    const aguajeId = aguajeSeleccionado?.id || aguajeActivo?.id
    const desps = dashDespachos.filter(d => d.cliente_id === clienteId && d.aguaje_id === aguajeId && (!fechasSet || fechasSet.has(d.fecha))).sort((a, b) => a.fecha.localeCompare(b.fecha))
    const despIds = desps.map(d => d.id)
    const lbs_programadas = desps.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
    const dts = dashDTs.filter(dt => despIds.includes(dt.despacho_id) && dt.tipo === 'terrestre' && !dt.es_logistica_cliente)
    const dtsTodosTipos = dashDTs.filter(dt => despIds.includes(dt.despacho_id))
    const guiasCliente = dashGuias.filter(g => despIds.includes(g.despacho_id))
    const lbs_recibidas = guiasCliente.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
    const bins_total = dts.reduce((s, dt) => s + (dt.bins_total || 0), 0)
    // Metabisulfito: cantidad automática (despachado), pero editable/override por cliente.
    const metaAuto = dts.reduce((s, dt) => s + (dt.meta_entregado || 0), 0)
    const metaOv = metaCantidad[clienteId]
    const metaFinal = (metaOv !== undefined && metaOv !== '') ? (parseFloat(metaOv) || 0) : metaAuto
    // Detalle de Costos: se muestra el DESPACHADO bruto (lo que salió), sin restar
    // devoluciones — consistente con bins y con la columna "Despachado" de la conciliación.
    const cant = {
      sacos_hielo:     dts.reduce((s, dt) => s + (dt.sacos_hielo || 0), 0),
      bins:            bins_total,
      kavetas_caladas: dts.reduce((s, dt) => s + (dt.kavetas_caladas || 0), 0),
      kavetas_conicas: dts.reduce((s, dt) => s + (dt.kavetas_conicas || 0), 0),
      sellos_cable:    dts.reduce((s, dt) => s + (dt.sellos_cable || 0), 0),
      sellos_plastico: dts.reduce((s, dt) => s + (dt.sellos_plastico || 0), 0),
      sellos_botella:  dts.reduce((s, dt) => s + (dt.sello_botella || 0), 0),
      fajas:           dts.reduce((s, dt) => s + (dt.fajas || 0), 0),
      metabisulfito:   metaFinal,
      metabisulfito_auto: metaAuto,
    }
    const preciosMap = Object.fromEntries(precios.map(p => [p.concepto, parseFloat(p.precio_unitario) || 0]))
    const pctAdmin = preciosMap.gastos_admin / 100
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
      metabisulfito:   cant.metabisulfito    * preciosMap.metabisulfito,
    }
    const sellos_total = costos.sellos_cable + costos.sellos_plastico + costos.sellos_botella + costos.fajas
    const cant_sellos = cant.sellos_cable + cant.sellos_plastico + cant.sellos_botella + cant.fajas
    const total_materiales = Object.values(costos).reduce((s, v) => s + v, 0)
    const izaje_tarifa = 6.00
    const izaje_cant = parseFloat(izajeCantidad[clienteId] || 0)
    const izaje_total = izaje_tarifa * izaje_cant
    const reverso_izaje_val = parseFloat(reversoIzaje[clienteId] || 0)
    const total_materiales_con_izaje = total_materiales + izaje_total
    const liqsCliente = dashLiqs.filter(l => despIds.includes(l.despacho_id))
    // En el Detalle de costos el transporte = solo bins × tarifa + stand by
    // (sin trasbordos, viáticos ni descuento por bins devueltos).
    const valorTransporte = l => ((parseFloat(l.bins_transportados) || 0) + (parseFloat(l.bins_adicionales) || 0)) * (l.tarifa_bin != null ? parseFloat(l.tarifa_bin) : 28.84) + (parseFloat(l.standby) || 0)
    const total_transporte = liqsCliente.reduce((s, l) => s + valorTransporte(l), 0)
    const guiasConTotal = (() => {
      const result = []
      desps.forEach(d => {
        const guiasDesp = dashGuias.filter(g => g.despacho_id === d.id)
        const liqDesp = dashLiqs.filter(l => l.despacho_id === d.id)
        const totalLiqDesp = liqDesp.reduce((s, l) => s + valorTransporte(l), 0)
        const totalBinsDesp = guiasDesp.reduce((s, g) => s + (g.bins || 0), 0)
        guiasDesp.forEach(g => {
          const proporcion = totalBinsDesp > 0 ? (g.bins || 0) / totalBinsDesp : 1 / (guiasDesp.length || 1)
          result.push({ numero_guia: g.numero_guia, fecha: d.fecha, bins: g.bins || 0, total_pagar: totalLiqDesp * proporcion })
        })
      })
      return result.sort((a, b) => a.fecha.localeCompare(b.fecha))
    })()
    // Transporte por día → chofer → guías (total del chofer = bins × tarifa + stand by, sin trasbordo/viático/bins devueltos)
    const dtToTransp = {}
    dashDTs.forEach(dt => { dtToTransp[dt.id] = dt.transportista_id })
    const transportePorDia = desps.map(d => {
      const liqsD = dashLiqs.filter(l => l.despacho_id === d.id)
      // Un transportista puede tener varias filas de liquidación en el mismo
      // despacho (p.ej. dos conceptos / dos pagos). Las guías se emparejan por
      // transportista_id, así que se asignan a TODAS sus filas y los bins se
      // contarían doble. Atribuimos las guías/bins solo a la primera fila de
      // cada transportista; las siguientes mantienen su $ pero bins = 0.
      const transpVisto = new Set()
      const chofers = liqsD.map(l => {
        const yaVisto = transpVisto.has(l.transportista_id)
        transpVisto.add(l.transportista_id)
        const guiasCh = yaVisto ? [] : dashGuias.filter(g => g.despacho_id === d.id && dtToTransp[g.despacho_transportista_id] === l.transportista_id)
        const binsCh = yaVisto ? 0 : (guiasCh.reduce((s, g) => s + (g.bins || 0), 0) || (l.bins_transportados || 0))
        return {
          nombre: l.transportistas?.chofer_nombre || '—',
          placa: dashDTs.find(dt => dt.despacho_id === d.id && dt.transportista_id === l.transportista_id && dt.placa_despacho)?.placa_despacho || l.transportistas?.placa || '',
          standby: parseFloat(l.standby) || 0,
          total: valorTransporte(l),
          bins: binsCh,
          guias: guiasCh.map(g => ({ numero: g.numero_guia, bins: g.bins || 0 })),
        }
      }).sort((a, b) => a.nombre.localeCompare(b.nombre))
      return {
        fecha: d.fecha, chofers,
        binsDia: chofers.reduce((s, c) => s + c.bins, 0),
        standByDia: chofers.reduce((s, c) => s + c.standby, 0),
        totalDia: chofers.reduce((s, c) => s + c.total, 0),
      }
    }).filter(dia => dia.chofers.length > 0).sort((a, b) => a.fecha.localeCompare(b.fecha))
    const totalStandByTransp = transportePorDia.reduce((s, d) => s + d.standByDia, 0)
    const totalBinsTransp = transportePorDia.reduce((s, d) => s + d.binsDia, 0)
    // Ingreso bruto = mismo valor de "Logística terrestre" de la liquidación por cliente
    // (guía por guía, respetando tarifas externas + stand by cobrado al cliente), para que cuadren exactos.
    const _liqCalc = computarLiquidacion(clienteId)
    const _liqCut = fechasSet ? filtrarLiqPorFechas(_liqCalc, fechasSet) : _liqCalc
    const ingreso_bruto = _liqCut.totales.total_t + _liqCut.totales.stand_by
    const gastos_admin = ingreso_bruto * pctAdmin
    const utilidad_operativa = ingreso_bruto - total_materiales_con_izaje - total_transporte
    // El 1% de gastos administrativos se resta ANTES de repartir 50/50
    const utilidad = utilidad_operativa - gastos_admin + reverso_izaje_val
    const detalle = [
      { concepto: 'UTILIDAD LOGÍSTICA', cantidad: utilidad, pct_cm: 50, monto_cm: utilidad * 0.5, pct_av: 50, monto_av: utilidad * 0.5, nota: 'TRANSPORTE' },
      { concepto: 'VENTA DE HIELO', cantidad: cant.sacos_hielo, pct_cm: 100, monto_cm: costos.sacos_hielo, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'ALQUILER DE BINS', cantidad: cant.bins, pct_cm: 100, monto_cm: costos.bins, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'SERVICIO DE BODEGA BINS', cantidad: cant.bins, pct_cm: 100, monto_cm: costos.bodega_bins, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'ALQUILER DE KAVETAS CALADAS', cantidad: cant.kavetas_caladas, pct_cm: 100, monto_cm: costos.kavetas_caladas, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'ALQUILER DE KAVETAS CÓNICAS', cantidad: cant.kavetas_conicas, pct_cm: 100, monto_cm: costos.kavetas_conicas, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'SELLOS DE SEGURIDAD', cantidad: cant_sellos, pct_cm: 100, monto_cm: sellos_total, pct_av: 0, monto_av: 0, nota: 'TRANSPORTE' },
      { concepto: 'IZAJE BINS', cantidad: izaje_cant, pct_cm: 100, monto_cm: izaje_total, pct_av: 0, monto_av: 0, nota: 'NO INCLUYE IVA' },
      { concepto: 'METABISULFITO', cantidad: cant.metabisulfito, pct_cm: 100, monto_cm: costos.metabisulfito, pct_av: 0, monto_av: 0, nota: 'INCLUYE IVA' },
      { concepto: 'SERVICIO DE TRANSPORTE', cantidad: '', pct_cm: 0, monto_cm: 0, pct_av: 100, monto_av: total_transporte, nota: 'NO INCLUYE IVA' },
    ]
    const total_cm = detalle.reduce((s, r) => s + r.monto_cm, 0)
    const total_av = detalle.reduce((s, r) => s + r.monto_av, 0)
    const maritimoDetalle = []
    guiasCliente.forEach(g => {
      const lbs = g.lbs_recibidas || 0
      if (!lbs) return
      const zona = g.fincas?.zona === 'Puna' ? 'Puna' : 'Jambeli'
      const finca = g.fincas?.nombre || 'Sin finca'
      const ex = maritimoDetalle.find(x => x.zona === zona && x.finca === finca)
      if (ex) { ex.lbs += lbs; ex.total += lbs * tarifa_m }
      else maritimoDetalle.push({ zona, finca, lbs, total: lbs * tarifa_m })
    })
    maritimoDetalle.sort((a, b) => a.zona.localeCompare(b.zona) || a.finca.localeCompare(b.finca))
    const maritimo_cm = maritimoDetalle.filter(z => z.zona === 'Jambeli').reduce((s, z) => s + z.total, 0)
    const maritimo_pacific = maritimoDetalle.filter(z => z.zona === 'Puna').reduce((s, z) => s + z.total, 0)
    return {
      cliente, tarifa_t, tarifa_m,
      lbs_programadas, lbs_recibidas, bins_total,
      ingreso_bruto, total_materiales, total_materiales_con_izaje, total_transporte,
      gastos_admin, gastos_admin_pct: preciosMap.gastos_admin,
      utilidad_operativa, utilidad,
      cant, costos, precios: preciosMap,
      detalle, total_cm, total_av,
      guiasTransporte: guiasConTotal,
      transportePorDia, totalStandByTransp, totalBinsTransp,
      total_transporte_liquidado: liqsCliente.reduce((s, l) => s + (parseFloat(l.total_pagar) || 0), 0),
      maritimoDetalle, maritimo_cm, maritimo_pacific,
    }
  }

  // ─── IMPRIMIR DETALLE COSTOS ─────────────────────────────────────────────────
  function imprimirDetalleCostos() {
    if (!dcData) return
    const fP = n => (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    const fL = n => (n || 0).toLocaleString('es-EC')
    const fN = n => (n || 0).toLocaleString()
    const _ddmm = f => { const p = f.split('T')[0].split('-'); return `${p[2]}/${p[1]}` }
    const rangoTxt = dcFechasActivas.length ? (dcFechasActivas[0] === dcFechasActivas[dcFechasActivas.length - 1] ? `Fecha: ${_ddmm(dcFechasActivas[0])}` : `Del ${_ddmm(dcFechasActivas[0])} al ${_ddmm(dcFechasActivas[dcFechasActivas.length - 1])}`) : ''
    const corteTxt = dcHayCorte ? dcFechasActivas.map(_ddmm).join(', ') : ''
  
    const filasM = [
      { label: 'Sacos de Hielo', tarifa: dcData.precios.sacos_hielo, cant: dcData.cant.sacos_hielo, total: dcData.costos.sacos_hielo },
      { label: 'Alquiler Bins', tarifa: dcData.precios.bins, cant: dcData.cant.bins, total: dcData.costos.bins },
      { label: 'Almacenaje, Lavado y despacho bins', tarifa: dcData.precios.bodega_bins, cant: dcData.cant.bins, total: dcData.costos.bodega_bins },
      { label: 'Alquiler Kavetas Caladas', tarifa: dcData.precios.kavetas_caladas, cant: dcData.cant.kavetas_caladas, total: dcData.costos.kavetas_caladas },
      { label: 'Alquiler Kavetas Cónicas', tarifa: dcData.precios.kavetas_conicas, cant: dcData.cant.kavetas_conicas, total: dcData.costos.kavetas_conicas },
      { label: 'Sellos de Cable', tarifa: dcData.precios.sellos_cable, cant: dcData.cant.sellos_cable, total: dcData.costos.sellos_cable },
      { label: 'Sellos de Plástico', tarifa: dcData.precios.sellos_plastico, cant: dcData.cant.sellos_plastico, total: dcData.costos.sellos_plastico },
      { label: 'Sellos de Botella', tarifa: dcData.precios.sellos_botella, cant: dcData.cant.sellos_botella, total: dcData.costos.sellos_botella },
      { label: 'Sellos de Faja', tarifa: dcData.precios.fajas, cant: dcData.cant.fajas, total: dcData.costos.fajas },
      { label: 'Izaje Bins', tarifa: 6.00, cant: parseFloat(izajeCantidad[dcClienteId] || 0), total: 6.00 * parseFloat(izajeCantidad[dcClienteId] || 0) },
      { label: 'Metabisulfito', tarifa: dcData.precios.metabisulfito, cant: dcData.cant.metabisulfito, total: dcData.costos.metabisulfito },
    ]
  
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
  <title>Detalle de Costos — ${dcData.cliente?.nombre}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #111; padding: 18px 20px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 12px; page-break-inside: avoid; }
    th { padding: 5px 8px; border: 1px solid #b0b8c4; font-size: 9px; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    td { padding: 4px 8px; border: 1px solid #dde1e6; }
    tr.alt td { background: #f7f9fb !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    tr.sub td { background: #e8edf2 !important; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    tr.navy td { background: #022847 !important; color: #fff !important; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    tr.navy td.y { color: #fde047 !important; }
    .sec { font-size: 10px; font-weight: 700; color: #022847; text-transform: uppercase; letter-spacing: 0.04em; margin: 14px 0 6px; }
    .r { text-align: right; white-space: nowrap; }
    .c { text-align: center; }
    .l { text-align: left; }
    @media print { body { padding: 10px 12px; } @page { margin: 1cm; size: A4 portrait; } }
  </style></head><body>
  
  <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px;padding-bottom:12px;border-bottom:2px solid #022847">
    <div>
      <div style="font-size:10px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:3px">Detalle de Costos — Servicio de Logística</div>
      <div style="font-size:17px;font-weight:700;color:#022847">${dcData.cliente?.nombre}</div>
      <div style="font-size:11px;color:#6b7280;margin-top:2px">Aguaje #${aguajeParaReportes?.numero} / ${aguajeParaReportes?.anio || new Date().getFullYear()}</div>
      ${rangoTxt ? `<div style="font-size:11px;color:#0C447C;margin-top:3px;font-weight:700">${rangoTxt}</div>` : ''}
      ${corteTxt ? `<div style="font-size:10px;color:#b45309;margin-top:2px">Corte: ${corteTxt}</div>` : ''}
    </div>
    <div style="text-align:right">
      <div style="font-size:10px;color:#9ca3af;margin-bottom:2px">Tarifa terrestre</div>
      <div style="font-size:14px;font-weight:700;color:#022847">$ ${dcData.tarifa_t.toFixed(4)} / lb</div>
      ${dcData.tarifa_m > 0 ? `<div style="font-size:10px;color:#9ca3af;margin-top:4px;margin-bottom:2px">Tarifa marítima</div><div style="font-size:12px;font-weight:600;color:#0891b2">$ ${dcData.tarifa_m.toFixed(4)} / lb</div>` : ''}
    </div>
  </div>
  
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:14px">
    <div style="background:#f0f4f8;border-radius:8px;padding:10px 14px">
      <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;margin-bottom:4px">Lbs programadas</div>
      <div style="font-size:18px;font-weight:700;color:#022847">${fL(dcData.lbs_programadas)}</div>
    </div>
    <div style="background:#f0f4f8;border-radius:8px;padding:10px 14px">
      <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;margin-bottom:4px">Lbs recibidas</div>
      <div style="font-size:18px;font-weight:700;color:#022847">${fL(dcData.lbs_recibidas)}</div>
      ${dcData.lbs_programadas > 0 ? `<div style="font-size:10px;margin-top:3px;font-weight:500;color:${dcData.lbs_recibidas >= dcData.lbs_programadas ? '#15803d' : '#dc2626'}">${dcData.lbs_recibidas >= dcData.lbs_programadas ? '+' : ''}${fL(dcData.lbs_recibidas - dcData.lbs_programadas)} lbs dif.</div>` : ''}
    </div>
    <div style="background:#022847;border-radius:8px;padding:10px 14px">
      <div style="font-size:9px;color:#B5D4F4;text-transform:uppercase;margin-bottom:4px">Ingreso bruto</div>
      <div style="font-size:18px;font-weight:700;color:#fff">$ ${fP(dcData.ingreso_bruto)}</div>
      <div style="font-size:10px;color:#B5D4F4;margin-top:3px">= Logística terrestre de la liquidación</div>
    </div>
  </div>
  
  <div class="sec">Costos de materiales</div>
  <table>
    <thead>
      <tr style="background:#022847">
        <th class="l" style="color:#fff">CONCEPTO</th>
        <th class="r" style="color:#fff">TARIFA $</th>
        <th class="r" style="color:#fff">CANTIDAD</th>
        <th class="r" style="color:#fff">TOTAL $</th>
        <th class="r" style="color:#fff">%</th>
      </tr>
    </thead>
    <tbody>
      ${filasM.map((row, i) => `
      <tr class="${i % 2 !== 0 ? 'alt' : ''}">
        <td>${row.label}</td>
        <td class="r" style="color:#dc2626;font-weight:500">$ ${row.tarifa?.toFixed(2)}</td>
        <td class="r">${row.cant > 0 ? fN(row.cant) : ''}</td>
        <td class="r" style="font-weight:500">$ ${fP(row.total)}</td>
        <td class="r" style="color:#6b7280">${dcData.ingreso_bruto > 0 ? ((row.total / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}</td>
      </tr>`).join('')}
      <tr class="sub">
        <td colspan="3">TOTAL COSTOS MATERIALES</td>
        <td class="r">$ ${fP(dcData.total_materiales_con_izaje)}</td>
        <td class="r" style="color:#6b7280">${dcData.ingreso_bruto > 0 ? ((dcData.total_materiales_con_izaje / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}</td>
      </tr>
    </tbody>
  </table>
  
  <div class="sec">Transporte terrestre${transExp[dcClienteId] ? ' por chofer' : ''}</div>
  <table>
    ${transExp[dcClienteId] ? `<thead>
      <tr style="background:#1e4d8c">
        <th class="l" style="color:#fff">CHOFER · GUÍAS</th>
        <th class="r" style="color:#fff">BINS</th>
        <th class="r" style="color:#fff;background:#0e7490">STAND BY</th>
        <th class="r" style="color:#fff">TOTAL</th>
      </tr>
    </thead>` : ''}
    <tbody>
      ${transExp[dcClienteId] ? dcData.transportePorDia.map(dia => `
        <tr style="background:#dfeaf5"><td colspan="4" style="font-weight:600;color:#022847;font-size:9px">${dia.fecha}</td></tr>
        ${dia.chofers.map(ch => `
          <tr>
            <td style="font-weight:600;color:#022847">${ch.nombre}${ch.placa ? ' · ' + ch.placa : ''}</td>
            <td class="r">${fN(ch.bins)}</td>
            <td class="r" style="color:#0e7490">${ch.standby ? '$ ' + fP(ch.standby) : '—'}</td>
            <td class="r" style="color:#dc2626;font-weight:600">$ ${fP(ch.total)}</td>
          </tr>
          ${ch.guias.map(g => `<tr class="alt"><td style="padding-left:20px;color:#0369a1;font-size:9px">Guía ${g.numero}</td><td class="r" style="font-size:9px;color:#6b7280">${fN(g.bins)}</td><td></td><td></td></tr>`).join('')}
        `).join('')}
        <tr style="background:#eef4fa;font-weight:700">
          <td class="r">Total del día</td>
          <td class="r">${fN(dia.binsDia)}</td>
          <td class="r" style="color:#0e7490">${dia.standByDia ? '$ ' + fP(dia.standByDia) : '—'}</td>
          <td class="r">$ ${fP(dia.totalDia)}</td>
        </tr>
      `).join('') : ''}
      <tr class="sub">
        <td>TOTAL TRANSPORTE</td>
        <td class="r">${fN(dcData.totalBinsTransp)}</td>
        <td class="r" style="color:#0e7490">${dcData.totalStandByTransp ? '$ ' + fP(dcData.totalStandByTransp) : '—'}</td>
        <td class="r">$ ${fP(dcData.total_transporte)}</td>
      </tr>
      ${Math.abs(dcData.total_transporte_liquidado - dcData.total_transporte) > 0.005 ? `<tr>
        <td colspan="3" style="color:#6b7280;font-style:italic;font-size:9px">Referencia — Pagado al transportista (liquidación completa, incl. viáticos/trasbordos/bins devueltos)</td>
        <td class="r" style="color:#6b7280;font-size:10px">$ ${fP(dcData.total_transporte_liquidado)}</td>
      </tr>` : ''}
      <tr style="background:#f0f4f8">
        <td colspan="3" style="font-weight:600">UTILIDAD OPERATIVA</td>
        <td class="r" style="font-weight:700">$ ${fP(dcData.utilidad_operativa)}</td>
      </tr>
      <tr>
        <td colspan="3" style="color:#6b7280">Reverso gasto de Izaje</td>
        <td class="r">$ ${fP(parseFloat(reversoIzaje[dcClienteId] || 0))}</td>
      </tr>
      <tr>
        <td colspan="3" style="color:#6b7280">Gastos Administrativos (${dcData.gastos_admin_pct}%)</td>
        <td class="r" style="color:#6b7280">$ ${fP(dcData.gastos_admin)}</td>
      </tr>
      <tr class="navy">
        <td colspan="3">UTILIDAD</td>
        <td class="r y">$ ${fP(dcData.utilidad)}</td>
      </tr>
    </tbody>
  </table>

  <div class="sec">Detalle a facturar</div>
  <table>
    <thead>
      <tr>
        <th class="l" style="background:#022847;color:#fff" colspan="2">CONCEPTO</th>
        <th class="c" style="background:#0D6CB0;color:#fff">CM %</th>
        <th class="r" style="background:#0D6CB0;color:#fff">CM MONTO</th>
        <th class="c" style="background:#064979;color:#fff">AV %</th>
        <th class="r" style="background:#064979;color:#fff">AV MONTO</th>
        <th class="c" style="background:#022847;color:#fff">NOTA</th>
      </tr>
    </thead>
    <tbody>
      ${dcData.detalle.map((row, i) => `
      <tr class="${i % 2 !== 0 ? 'alt' : ''}">
        <td style="font-weight:${i === 0 ? '700' : '400'}">${row.concepto}</td>
        <td class="c" style="font-weight:${i === 0 ? '700' : '400'}">${i === 0 ? `$${fP(row.cantidad)}` : (row.cantidad !== '' ? fN(row.cantidad) : '')}</td>
        <td class="c" style="color:#dc2626;font-weight:600">${row.pct_cm}%</td>
        <td class="r" style="font-weight:500">$ ${fP(row.monto_cm)}</td>
        <td class="c" style="color:#dc2626;font-weight:600">${row.pct_av}%</td>
        <td class="r" style="font-weight:500">$ ${fP(row.monto_av)}</td>
        <td class="c" style="font-size:9px;color:#6b7280">${row.nota}</td>
      </tr>`).join('')}
      <tr class="navy">
        <td colspan="2">TOTAL</td>
        <td></td>
        <td class="r y">$ ${fP(dcData.total_cm)}</td>
        <td></td>
        <td class="r y">$ ${fP(dcData.total_av)}</td>
        <td></td>
      </tr>
    </tbody>
  </table>

  <div style="margin-top:14px;font-size:9px;color:#9ca3af;text-align:center">
    CostaLogistics · Generado el ${new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' })}
  </div>
  <script>window.onload = () => { window.print(); }<\/script>
  </body></html>`
  
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(html)
    w.document.close()
  }

  // ─── COMPUTATIONS ────────────────────────────────────────────────────────────
  const totalLbsProg = dashDespachos.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
  const numPlanificados = dashDespachos.filter(d => d.estado === 'planificado').length
  const numDespachados = dashDespachos.filter(d => d.estado === 'despachado').length

  // Aguaje que se está mostrando en pantalla (puede ser histórico)
  const aguajeMostrado = aguajeViendo || aguajeActivo
  const aguajeParaReportes = aguajeSeleccionado || aguajeMostrado
  const esSoloLectura = aguajeViendo && aguajeViendo.estado === 'cerrado'

  const fmt = n => (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const fmtN = n => (n || 0).toLocaleString()
  const fmtLbs = n => (n || 0).toLocaleString('es-EC')
  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '13px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }

  // Corte por fechas: filtra las filas del cliente y recalcula totales y marítimo, sin tocar lo guardado.
  function filtrarLiqPorFechas(full, fechasSet) {
    const filas = full.filas.filter(f => fechasSet.has(f.fecha))
    const totales = {
      lbs_prog: filas.reduce((s, f) => s + f.lbs_prog, 0),
      lbs_recib: filas.reduce((s, f) => s + f.lbs_recib, 0),
      dif: filas.reduce((s, f) => s + f.dif, 0),
      meta: filas.reduce((s, f) => s + f.meta, 0),
      sal: filas.reduce((s, f) => s + f.sal, 0),
      total_t: filas.reduce((s, f) => s + f.total_t, 0),
      total_m: filas.reduce((s, f) => s + f.total_m, 0),
      stand_by: filas.reduce((s, f) => s + (f.stand_by || 0), 0),
      izaje: 0, reverso_izaje: 0,
    }
    totales.meta_total = totales.meta * (full.tarifa_meta || 0)
    totales.sal_total = totales.sal * (full.tarifa_sal || 0)
    totales.meta_sal_cobro = full.repone_meta_sal ? 0 : (totales.meta_total + totales.sal_total)
    const despIds = new Set(filas.map(f => f.despachoId))
    const maritimoDetalle = []
    if (full.tarifa_m > 0) {
      dashGuias.filter(g => despIds.has(g.despacho_id)).forEach(g => {
        const lbs = g.lbs_recibidas || 0
        if (!lbs) return
        const zona = g.fincas?.zona === 'Puna' ? 'Puna' : 'Jambeli'
        const finca = g.fincas?.nombre || 'Sin finca'
        const ex = maritimoDetalle.find(x => x.zona === zona && x.finca === finca)
        if (ex) { ex.lbs += lbs; ex.total += lbs * full.tarifa_m }
        else maritimoDetalle.push({ zona, finca, lbs, total: lbs * full.tarifa_m })
      })
      maritimoDetalle.sort((a, b) => a.zona.localeCompare(b.zona) || a.finca.localeCompare(b.finca))
    }
    return { ...full, filas, totales, maritimoDetalle }
  }

  const liqDataFull = liqViendo && liqClienteId ? computarLiquidacion(liqClienteId) : null
  const liqFechasDisp = liqDataFull ? [...new Set(liqDataFull.filas.map(f => f.fecha))].sort() : []
  const liqFechasActivas = liqDataFull ? ((liqFechasSel && liqFechasSel.size) ? liqFechasDisp.filter(f => liqFechasSel.has(f)) : liqFechasDisp) : []
  const liqHayCorte = !!liqDataFull && liqFechasActivas.length > 0 && liqFechasActivas.length < liqFechasDisp.length
  const liqData = liqDataFull ? (liqHayCorte ? filtrarLiqPorFechas(liqDataFull, new Set(liqFechasActivas)) : liqDataFull) : null
  const dcAguajeId = aguajeSeleccionado?.id || aguajeActivo?.id
  const dcFechasDisp = dcViendo && dcClienteId ? [...new Set(dashDespachos.filter(d => d.cliente_id === dcClienteId && d.aguaje_id === dcAguajeId).map(d => d.fecha))].sort() : []
  const dcFechasActivas = dcFechasDisp.length ? ((dcFechasSel && dcFechasSel.size) ? dcFechasDisp.filter(f => dcFechasSel.has(f)) : dcFechasDisp) : []
  const dcHayCorte = dcFechasDisp.length > 0 && dcFechasActivas.length > 0 && dcFechasActivas.length < dcFechasDisp.length
  const dcData = dcViendo && dcClienteId ? computarDetalleCostos(dcClienteId, dcHayCorte ? new Set(dcFechasActivas) : null) : null
  const liqJambeliRows = liqData?.maritimoDetalle?.filter(z => z.zona === 'Jambeli') || []
  const liqPunaRows = liqData?.maritimoDetalle?.filter(z => z.zona === 'Puna') || []
  const liqTotalCM = liqJambeliRows.reduce((s, z) => s + z.total, 0)
  const liqTotalPacific = liqPunaRows.reduce((s, z) => s + z.total, 0)

  // ─── IMPRIMIR LIQUIDACION ────────────────────────────────────────────────────
  function imprimirLiquidacion() {
    if (!liqData) return
    const fL = n => (n || 0).toLocaleString('es-EC')
    const fP = n => (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    const corteTxt = liqHayCorte ? liqFechasActivas.map(f => { const p = f.split('T')[0].split('-'); return `${p[2]}/${p[1]}` }).join(', ') : ''

    // HOJA 1 — RESUMEN
    const hoja1 = `
      <div style=\"page-break-after:always\">
        <div style=\"display:flex;justify-content:space-between;align-items:center;margin-bottom:20px\">
          <img src=\"https://costalogistics.vercel.app/costamarketICE-logo.png\" alt=\"CostaMarket ICE\" style=\"height:60px;object-fit:contain\" />
          <img src=\"https://costalogistics.vercel.app/avaloil-logo.png\" alt=\"Avaloil\" style=\"height:60px;object-fit:contain\" />
        </div>
        <div style=\"display:flex;justify-content:space-between;align-items:center;margin-bottom:24px;padding-bottom:16px;border-bottom:2px solid #022847\">
          <div>
            <div style="font-size:10px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:4px">Liquidación Logística</div>
            <div style="font-size:20px;font-weight:700;color:#022847">${liqData.cliente?.nombre}</div>
            <div style="font-size:12px;color:#6b7280;margin-top:2px">Aguaje #${aguajeParaReportes?.numero} / ${aguajeParaReportes?.anio || new Date().getFullYear()}</div>
            ${corteTxt ? `<div style="font-size:12px;color:#b45309;margin-top:3px;font-weight:700">Corte de fechas: ${corteTxt}</div>` : ''}
          </div>
          <div style="text-align:right">
            <div style="font-size:11px;color:#9ca3af;margin-bottom:4px">Tarifa terrestre</div>
            <div style="font-size:16px;font-weight:700;color:#022847">$ ${liqData.tarifa_t.toFixed(4)} / lb</div>
            ${liqData.tarifa_m > 0 ? `<div style="font-size:11px;color:#9ca3af;margin-top:6px;margin-bottom:2px">Tarifa marítima</div><div style="font-size:14px;font-weight:600;color:#0891b2">$ ${liqData.tarifa_m.toFixed(4)} / lb</div>` : ''}
          </div>
        </div>
  
        <table style="width:100%;border-collapse:collapse;font-size:10px;margin-bottom:16px">
          <thead>
            <tr>
              <th colspan="5" style="background:#022847;color:#fff;padding:6px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">RESUMEN</th>
              <th colspan="2" style="background:#1e4d8c;color:#fff;padding:6px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">SALDOS</th>
              <th style="background:#0e7490;color:#fff;padding:6px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">STAND BY</th>
              <th style="background:#2563eb;color:#fff;padding:6px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">USD/LB</th>
              <th style="background:#2563eb;color:#fff;padding:6px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">TOTAL USD</th>
              ${liqData.tarifa_m > 0 ? '<th colspan="2" style="background:#0891b2;color:#fff;padding:6px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">TRANSPORTE MARÍTIMO</th>' : ''}
            </tr>
            <tr style="background:#e8edf2">
              ${['FECHA','CLIENTE','LBS PROG.','LBS RECIB.','DIFERENCIA','META','SAL','STAND BY $','USD/LB','TOTAL USD',...(liqData.tarifa_m > 0 ? ['USD/LB','TOTAL USD'] : [])].map(h => `<th style="padding:5px 8px;border:1px solid #ccc;text-align:center;font-weight:600;font-size:9px;background:#e8edf2;color:#111">${h}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${liqData.filas.map((f, i) => `
              <tr style="background:${i % 2 !== 0 ? '#f7f9fb' : '#fff'}">
                <td style="padding:5px 8px;border:1px solid #dde1e6;text-align:center;white-space:nowrap">${f.fecha}</td>
                <td style="padding:5px 8px;border:1px solid #dde1e6;text-align:center">${liqData.cliente?.nombre}</td>
                <td style="padding:5px 8px;border:1px solid #dde1e6;text-align:right">${fL(f.lbs_prog)}</td>
                <td style="padding:5px 8px;border:1px solid #dde1e6;text-align:right">${fL(f.lbs_recib)}</td>
                <td style="padding:5px 8px;border:1px solid #dde1e6;text-align:right;color:${f.dif < 0 ? '#dc2626' : '#15803d'};font-weight:500">${fL(f.dif)}</td>
                <td style="padding:5px 8px;border:1px solid #dde1e6;text-align:right;color:#dc2626">${f.meta || '—'}</td>
                <td style="padding:5px 8px;border:1px solid #dde1e6;text-align:right">${f.sal || '—'}</td>
                <td style="padding:5px 8px;border:1px solid #dde1e6;text-align:right;white-space:nowrap;color:#0e7490">${f.stand_by ? '$ ' + fP(f.stand_by) : '—'}</td>
                <td style="padding:5px 8px;border:1px solid #dde1e6;text-align:right;white-space:nowrap">$ ${f.tarifa_t.toFixed(4)}</td>
                <td style="padding:5px 8px;border:1px solid #dde1e6;text-align:right;font-weight:600;white-space:nowrap">$ ${fP(f.total_t + (f.stand_by || 0))}</td>
                ${liqData.tarifa_m > 0 ? `<td style="padding:5px 8px;border:1px solid #dde1e6;text-align:right;white-space:nowrap">$ ${f.tarifa_m.toFixed(4)}</td><td style="padding:5px 8px;border:1px solid #dde1e6;text-align:right;font-weight:600;white-space:nowrap">$ ${fP(f.total_m)}</td>` : ''}
              </tr>
            `).join('')}
            <tr style="background:#e8edf2;font-weight:700">
              <td style="padding:6px 8px;border:1px solid #ccc"/><td style="padding:6px 8px;border:1px solid #ccc"/>
              <td style="padding:6px 8px;border:1px solid #ccc;text-align:right">${fL(liqData.totales.lbs_prog)}</td>
              <td style="padding:6px 8px;border:1px solid #ccc;text-align:right">${fL(liqData.totales.lbs_recib)}</td>
              <td style="padding:6px 8px;border:1px solid #ccc;text-align:right;color:${liqData.totales.dif < 0 ? '#dc2626' : '#15803d'}">${fL(liqData.totales.dif)}</td>
              <td style="padding:6px 8px;border:1px solid #ccc;text-align:right;color:#dc2626">${liqData.totales.meta}</td>
              <td style="padding:6px 8px;border:1px solid #ccc;text-align:right">${liqData.totales.sal || '—'}</td>
              <td style="padding:6px 8px;border:1px solid #ccc;text-align:right;white-space:nowrap;color:#0e7490">$ ${fP(liqData.totales.stand_by)}</td>
              <td style="padding:6px 8px;border:1px solid #ccc;text-align:right;white-space:nowrap">$ ${liqData.tarifa_t.toFixed(4)}</td>
              <td style="padding:6px 8px;border:1px solid #ccc;text-align:right;white-space:nowrap">$ ${fP(liqData.totales.total_t + liqData.totales.stand_by)}</td>
              ${liqData.tarifa_m > 0 ? `<td style="padding:6px 8px;border:1px solid #ccc;text-align:right;white-space:nowrap">$ ${liqData.tarifa_m.toFixed(4)}</td><td style="padding:6px 8px;border:1px solid #ccc;text-align:right;white-space:nowrap">$ ${fP(liqData.totales.total_m)}</td>` : ''}
            </tr>
          </tbody>
        </table>
  
        <div style="margin-bottom:16px;font-size:11px">
          <div style="font-size:12px;font-weight:700;color:#022847;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:10px">Facturación meta / sal</div>
          <table style="border-collapse:collapse;font-size:11px;width:100%;max-width:560px">
            <thead>
              <tr style="background:#022847">
                <th style="padding:7px 12px;border:1px solid #b0b8c4;color:#fff;text-align:left;font-weight:700">Concepto</th>
                <th style="padding:7px 12px;border:1px solid #b0b8c4;color:#fff;text-align:right;font-weight:700">Cantidad</th>
                <th style="padding:7px 12px;border:1px solid #b0b8c4;color:#fff;text-align:right;font-weight:700">Tarifa USD</th>
                <th style="padding:7px 12px;border:1px solid #b0b8c4;color:#fff;text-align:right;font-weight:700">Total a cobrar</th>
              </tr>
            </thead>
            <tbody>
              <tr><td style="padding:7px 12px;border:1px solid #dde1e6;font-weight:700">Metabisulfito</td><td style="padding:7px 12px;border:1px solid #dde1e6;text-align:right;color:#dc2626;font-weight:700">${liqData.totales.meta}</td><td style="padding:7px 12px;border:1px solid #dde1e6;text-align:right">$ ${(liqData.tarifa_meta || 0).toFixed(4)}</td><td style="padding:7px 12px;border:1px solid #dde1e6;text-align:right;font-weight:700">$ ${fP(liqData.totales.meta * (liqData.tarifa_meta || 0))}</td></tr>
              <tr><td style="padding:7px 12px;border:1px solid #dde1e6;font-weight:700">Sal</td><td style="padding:7px 12px;border:1px solid #dde1e6;text-align:right;color:${liqData.totales.sal ? '#dc2626' : '#9ca3af'};font-weight:700">${liqData.totales.sal || '—'}</td><td style="padding:7px 12px;border:1px solid #dde1e6;text-align:right">$ ${(liqData.tarifa_sal || 0).toFixed(4)}</td><td style="padding:7px 12px;border:1px solid #dde1e6;text-align:right;font-weight:700">$ ${fP(liqData.totales.sal * (liqData.tarifa_sal || 0))}</td></tr>
              <tr style="background:#e8edf2;font-weight:700"><td colspan="3" style="padding:7px 12px;border:1px solid #ccc;text-align:right">Total meta + sal a facturar</td><td style="padding:7px 12px;border:1px solid #ccc;text-align:right">$ ${fP((liqData.totales.meta * (liqData.tarifa_meta || 0)) + (liqData.totales.sal * (liqData.tarifa_sal || 0)))}</td></tr>
            </tbody>
          </table>
          ${liqData.repone_meta_sal ? '<div style="color:#dc2626;font-weight:700;margin-top:6px;font-size:11px">NOTA: CLIENTE REPONE EL META Y LA SAL — no suma al total.</div>' : ''}
        </div>
      </div>
    `

    // CUADRO TOTAL GENERAL — va al FINAL del PDF (igual que en pantalla)
    const totalCard = `
      <div style="background:#022847;border-radius:10px;padding:14px 20px;display:flex;justify-content:space-between;align-items:center;margin-top:16px;page-break-inside:avoid">
          <div style="color:#B5D4F4;font-size:13px;font-weight:700">TOTAL ${liqData.cliente?.nombre?.toUpperCase()} — AGUAJE #${aguajeParaReportes?.numero}</div>
          <div style="display:flex;gap:32px">
            <div style="text-align:right"><div style="font-size:9px;color:#B5D4F4;margin-bottom:3px">Lbs recibidas</div><div style="font-size:16px;font-weight:700;color:#fff">${fL(liqData.totales.lbs_recib)}</div></div>
            <div style="text-align:right"><div style="font-size:9px;color:#B5D4F4;margin-bottom:3px">Logística terrestre${liqData.totales.stand_by > 0 ? ' (incl. stand by)' : ''}</div><div style="font-size:18px;font-weight:700;color:#fff;white-space:nowrap">$ ${fP(liqData.totales.total_t + liqData.totales.stand_by)}</div></div>
            ${liqData.tarifa_m > 0 ? `<div style="text-align:right"><div style="font-size:9px;color:#B5D4F4;margin-bottom:3px">Transporte marítimo</div><div style="font-size:18px;font-weight:700;color:#fff;white-space:nowrap">$ ${fP(liqData.totales.total_m)}</div></div>` : ''}
            ${liqData.totales.meta_sal_cobro > 0 ? `<div style="text-align:right"><div style="font-size:9px;color:#B5D4F4;margin-bottom:3px">Meta / Sal</div><div style="font-size:18px;font-weight:700;color:#fff;white-space:nowrap">$ ${fP(liqData.totales.meta_sal_cobro)}</div></div>` : ''}
            <div style="text-align:right"><div style="font-size:9px;color:#B5D4F4;margin-bottom:3px">TOTAL GENERAL</div><div style="font-size:20px;font-weight:700;color:#fde047;white-space:nowrap">$ ${fP(liqData.totales.total_t + liqData.totales.total_m + liqData.totales.stand_by + liqData.totales.meta_sal_cobro)}</div></div>
          </div>
        </div>
    `

    // HOJA 1B — TRANSPORTE MARÍTIMO (pagina propia)
    const hoja1b = liqData.tarifa_m > 0 ? `
      <div style=\"page-break-after:always\">
        <div style=\"font-size:16px;font-weight:700;color:#022847;margin-bottom:4px\">TRANSPORTE MARÍTIMO</div>
        <div style=\"font-size:12px;color:#6b7280;margin-bottom:20px\">${liqData.cliente?.nombre} · Aguaje #${aguajeParaReportes?.numero}</div>
        <table style=\"width:100%;border-collapse:collapse;font-size:10px\">
          <thead>
            <tr style=\"background:#0891b2\">
              <th style=\"padding:6px 10px;border:1px solid #b0b8c4;color:#fff;text-align:left;font-size:9px;font-weight:700\">FACTURA</th>
              <th style=\"padding:6px 10px;border:1px solid #b0b8c4;color:#fff;text-align:left;font-size:9px;font-weight:700\">FINCAS</th>
              <th style=\"padding:6px 10px;border:1px solid #b0b8c4;color:#fff;text-align:right;font-size:9px;font-weight:700\">LBS RECIBIDAS</th>
              <th style=\"padding:6px 10px;border:1px solid #b0b8c4;color:#fff;text-align:right;font-size:9px;font-weight:700\">TARIFA USD/LB</th>
              <th style=\"padding:6px 10px;border:1px solid #b0b8c4;color:#fff;text-align:right;font-size:9px;font-weight:700\">TOTAL</th>
            </tr>
          </thead>
          <tbody>
            ${(() => {
              const jambeliRows = liqData.maritimoDetalle?.filter(z => z.zona === 'Jambeli') || []
              const punaRows = liqData.maritimoDetalle?.filter(z => z.zona === 'Puna') || []
              const totalCM = jambeliRows.reduce((s, z) => s + z.total, 0)
              const totalPacific = punaRows.reduce((s, z) => s + z.total, 0)
              let rows = ''
              jambeliRows.forEach((z, i) => {
                rows += `<tr style=\"background:#f0f9ff\">
                  ${i === 0 ? `<td rowspan=\"${jambeliRows.length}\" style=\"padding:6px 10px;border:1px solid #dde1e6;font-weight:700;vertical-align:top\"><span style=\"background:#E6F1FB;color:#0C447C;font-size:10px;padding:2px 8px;border-radius:20px;font-weight:600\">CostaMarket</span></td>` : ''}
                  <td style=\"padding:6px 10px;border:1px solid #dde1e6\">${z.finca}</td>
                  <td style=\"padding:6px 10px;border:1px solid #dde1e6;text-align:right\">${fL(z.lbs)}</td>
                  <td style=\"padding:6px 10px;border:1px solid #dde1e6;text-align:right\">$ ${liqData.tarifa_m.toFixed(4)}</td>
                  <td style=\"padding:6px 10px;border:1px solid #dde1e6;text-align:right;font-weight:600;white-space:nowrap\">$ ${fP(z.total)}</td>
                </tr>`
              })
              if (jambeliRows.length > 0) {
                rows += `<tr style=\"background:#dbeafe;font-weight:700\">
                  <td colspan=\"2\" style=\"padding:5px 10px;border:1px solid #ccc\">Subtotal CostaMarket</td>
                  <td style=\"padding:5px 10px;border:1px solid #ccc;text-align:right\">${fL(jambeliRows.reduce((s,z)=>s+z.lbs,0))}</td>
                  <td style=\"padding:5px 10px;border:1px solid #ccc\"/>
                  <td style=\"padding:5px 10px;border:1px solid #ccc;text-align:right;white-space:nowrap\">$ ${fP(totalCM)}</td>
                </tr>`
              }
              punaRows.forEach((z, i) => {
                rows += `<tr style=\"background:#f0fdf4\">
                  ${i === 0 ? `<td rowspan=\"${punaRows.length}\" style=\"padding:6px 10px;border:1px solid #dde1e6;font-weight:700;vertical-align:top\"><span style=\"background:#EAF3DE;color:#27500A;font-size:10px;padding:2px 8px;border-radius:20px;font-weight:600\">Pacific</span></td>` : ''}
                  <td style=\"padding:6px 10px;border:1px solid #dde1e6\">${z.finca}</td>
                  <td style=\"padding:6px 10px;border:1px solid #dde1e6;text-align:right\">${fL(z.lbs)}</td>
                  <td style=\"padding:6px 10px;border:1px solid #dde1e6;text-align:right\">$ ${liqData.tarifa_m.toFixed(4)}</td>
                  <td style=\"padding:6px 10px;border:1px solid #dde1e6;text-align:right;font-weight:600;white-space:nowrap\">$ ${fP(z.total)}</td>
                </tr>`
              })
              if (punaRows.length > 0) {
                rows += `<tr style=\"background:#dcfce7;font-weight:700\">
                  <td colspan=\"2\" style=\"padding:5px 10px;border:1px solid #ccc\">Subtotal Pacific</td>
                  <td style=\"padding:5px 10px;border:1px solid #ccc;text-align:right\">${fL(punaRows.reduce((s,z)=>s+z.lbs,0))}</td>
                  <td style=\"padding:5px 10px;border:1px solid #ccc\"/>
                  <td style=\"padding:5px 10px;border:1px solid #ccc;text-align:right;white-space:nowrap\">$ ${fP(totalPacific)}</td>
                </tr>`
              }
              rows += `<tr style=\"background:#022847\">
                <td colspan=\"2\" style=\"padding:7px 10px;border:1px solid #b0b8c4;font-weight:700;color:#fff\">TOTAL MARÍTIMO</td>
                <td style=\"padding:7px 10px;border:1px solid #b0b8c4;text-align:right;color:#fff;font-weight:600\">${fL((liqData.maritimoDetalle||[]).reduce((s,z)=>s+z.lbs,0))}</td>
                <td style=\"padding:7px 10px;border:1px solid #b0b8c4\"/>
                <td style=\"padding:7px 10px;border:1px solid #b0b8c4;text-align:right;font-weight:700;color:#fde047;font-size:12px;white-space:nowrap\">$ ${fP(totalCM + totalPacific)}</td>
              </tr>`
              return rows
            })()}
          </tbody>
        </table>
      </div>
    ` : ''
    // HOJA 2 — DESGLOSE POR FECHA
    const hoja2 = `
      <div>
        <div style="font-size:16px;font-weight:700;color:#022847;margin-bottom:4px">DESGLOSE POR DESPACHO</div>
        <div style="font-size:12px;color:#6b7280;margin-bottom:20px">${liqData.cliente?.nombre} · Aguaje #${aguajeParaReportes?.numero}</div>
        ${liqData.filas.map((f, fi) => `
          <div style="margin-bottom:24px;page-break-inside:avoid">
            <div style="font-size:12px;font-weight:700;color:#022847;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.03em;padding:6px 10px;background:#f0f4f8;border-radius:6px">${f.fecha}</div>
            <table style="width:100%;border-collapse:collapse;font-size:10px">
              <thead>
                <tr>
                  <th colspan="4" style="background:#022847;color:#fff;padding:5px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">DETALLE</th>
                  <th colspan="3" style="background:#022847;color:#fff;padding:5px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px"></th>
                  <th colspan="2" style="background:#1e4d8c;color:#fff;padding:5px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">SALDOS</th>
                  <th colspan="2" style="background:#2563eb;color:#fff;padding:5px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">TARIFAS</th>
                  <th style="background:#0e7490;color:#fff;padding:5px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">STAND BY</th>
                  <th style="background:#064979;color:#fff;padding:5px 8px;text-align:center;border:1px solid #b0b8c4;font-size:9px">TOTAL</th>
                </tr>
                <tr style="background:#e8edf2">
                  ${['No. GUÍA','PLACA','CLIENTE','ORIGEN','LBS PROG.','LBS RECIB.','DIFERENCIA','META','SAL','USD/LB','TOTAL USD','STAND BY $','TOTAL'].map(h => `<th style="padding:5px 8px;border:1px solid #ccc;font-size:9px;font-weight:600;text-align:center;background:#e8edf2;color:#111">${h}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${f.guias.map((g, gi) => `
                  <tr style="background:${gi % 2 !== 0 ? '#f7f9fb' : '#fff'}">
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:center;font-weight:600;color:#0369a1">${g.numero_guia}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:center">${g.placa}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:center">${liqData.cliente?.nombre}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:left">${g.finca}${g.piscina ? ` Pisc. ${g.piscina}` : ''}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:right">${fL(g.lbs_prog)}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:right">${fL(g.lbs_recib)}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:right;color:${g.dif < 0 ? '#dc2626' : '#15803d'};font-weight:500">${fL(g.dif)}</td>
                    <td style=\"padding:4px 8px;border:1px solid #dde1e6;text-align:right\">${g.meta > 0 ? `<span style=\"background:#fef2f2;color:#991b1b;font-weight:700;padding:2px 8px;border-radius:20px;font-size:9px\">${g.meta}</span>` : '<span style=\"color:#9ca3af\">—</span>'}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:right;color:${g.sal > 0 ? '#dc2626' : '#9ca3af'}">${g.sal > 0 ? g.sal : '—'}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:right;white-space:nowrap;color:${g.externo ? '#b45309' : 'inherit'}">$ ${(g.tarifa_linea ?? f.tarifa_t).toFixed(4)}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:right;font-weight:600;white-space:nowrap">$ ${fP(g.total)}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:right;white-space:nowrap;color:#0e7490">${g.esPrimeraPlaca ? (g.standByPlaca ? '$ ' + fP(g.standByPlaca) : '—') : ''}</td>
                    <td style="padding:4px 8px;border:1px solid #dde1e6;text-align:right;font-weight:700;white-space:nowrap">$ ${fP(g.totalConStandBy)}</td>
                  </tr>
                `).join('')}
                <tr style="background:#dbeafe;font-weight:700">
                  <td colspan="4" style="padding:5px 8px;border:1px solid #ccc"/>
                  <td style="padding:5px 8px;border:1px solid #ccc;text-align:right">${fL(f.lbs_prog)}</td>
                  <td style="padding:5px 8px;border:1px solid #ccc;text-align:right">${fL(f.lbs_recib)}</td>
                  <td style="padding:5px 8px;border:1px solid #ccc;text-align:right;color:${f.dif < 0 ? '#dc2626' : '#15803d'}">${fL(f.dif)}</td>
                  <td style="padding:5px 8px;border:1px solid #ccc;text-align:right">${f.meta || '—'}</td>
                  <td style="padding:5px 8px;border:1px solid #ccc;text-align:right">${f.sal || '—'}</td>
                  <td style="padding:5px 8px;border:1px solid #ccc;text-align:right;white-space:nowrap">$ ${f.tarifa_t.toFixed(4)}</td>
                  <td style="padding:5px 8px;border:1px solid #ccc;text-align:right;white-space:nowrap">$ ${fP(f.total_t)}</td>
                  <td style="padding:5px 8px;border:1px solid #ccc;text-align:right;white-space:nowrap;color:#0e7490">$ ${fP(f.stand_by)}</td>
                  <td style="padding:5px 8px;border:1px solid #ccc;text-align:right;white-space:nowrap">$ ${fP(f.total_t + f.stand_by)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        `).join('')}
      </div>
    `
  
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8">
  <title>Liquidación — ${liqData.cliente?.nombre}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #111; padding: 20px 24px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @media print { body { padding: 10px 14px; } @page { margin: 1cm; size: A4 portrait; } }
  </style>
  </head><body>${hoja1}${hoja1b}${hoja2}${totalCard}</body></html>`)
    w.document.close()
    setTimeout(() => { w.print(); w.addEventListener('afterprint', () => w.close()) }, 800)
  }

  // ─── RENDER ──────────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
      {/* Topbar */}
      <div className="topbar" style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo-costalogistics.png" alt="CostaLogistics" className="topbar-logo" style={{ height: '32px', width: 'auto', objectFit: 'contain', background: '#fff', borderRadius: '6px', padding: '3px 8px' }} />
          <div>
            <div style={{ color: '#fff', fontSize: '14px', fontWeight: '500' }}>CostaLogistics — {soloLectura ? 'Visualización' : 'Jefe'}</div>
            <div style={{ color: '#85B7EB', fontSize: '12px' }}>{perfil?.nombre}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {aguajeActivo ? (
            <button onClick={abrirGestor}
              style={{ background: '#064979', color: '#B5D4F4', fontSize: '11px', padding: '4px 12px', borderRadius: '20px', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
              Aguaje #{aguajeMostrado?.numero} / {aguajeMostrado?.anio}
              {aguajeMostrado?.fecha_inicio && (
                <span style={{ fontSize: '10px', color: '#85B7EB', marginLeft: '6px' }}>
                  {aguajeMostrado.fecha_inicio} - {aguajeMostrado.fecha_fin || 'hoy'}
                </span>
              )}
              {esSoloLectura && <span style={{ fontSize: '9px', background: '#EAF3DE', color: '#27500A', padding: '1px 6px', borderRadius: '10px', marginLeft: '6px' }}>Solo lectura</span>}
            </button>
          ) : (
                <button onClick={abrirGestor}
                  style={{ background: '#dc2626', color: '#fff', fontSize: '11px', padding: '4px 12px', borderRadius: '20px', border: 'none', cursor: 'pointer' }}>
                  + Nuevo aguaje
                </button> 
          )}
          {perfil?.super_admin && (
            <button onClick={() => { setMostrandoHistorial(true); cargarHistorial(aguajeMostrado?.id) }} title="Historial de cambios"
              style={{ background: '#064979', border: 'none', color: '#fff', padding: '5px 10px', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' }}>
              🕐
            </button>
          )}
          <div style={{ position: 'relative' }}>
            {perfil?.super_admin && (
              <button onClick={() => setMostrandoNotif(n => !n)}
                style={{ background: notificaciones.length > 0 ? '#dc2626' : '#064979', border: 'none', color: '#fff', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
                🔔
                {notificaciones.length > 0 && <span style={{ background: '#fff', color: '#dc2626', borderRadius: '20px', padding: '1px 6px', fontSize: '11px', fontWeight: '700' }}>{notificaciones.length}</span>}
              </button>
            )}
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
                      <button onClick={() => {
                        setMostrandoNotif(false)
                        setVista('despachos')
                        setNotifDespachoId(n.despacho_id)
                        setNotifLiqDespachoId(n.despacho_id)
                        setTimeout(() => { setNotifDespachoId(null); setNotifLiqDespachoId(null) }, 3000)
                      }}
                        style={{ background: '#0369a1', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500', whiteSpace: 'nowrap' }}>
                        Ver detalle
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
          {soloReportes && (
            <button onClick={() => navigate('/')}
              style={{ background: '#064979', border: 'none', color: '#fff', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>← Volver a despachos</button>
          )}
          <button onClick={() => window.location.href = 'https://costamarket-hub.vercel.app/hub'}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>← Hub</button>
          <button onClick={signOut}
            style={{ background: 'none', border: '1px solid #374151', color: '#9CA3AF', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>Salir</button>
        </div>
      </div>

      <div className="main-content" style={{ padding: '20px', maxWidth: '1400px', margin: '0 auto' }}>
        <div className="tabs-row" style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
          {[
            { id: 'despachos', label: 'Despachos' },
            { id: 'materiales', label: 'Materiales' },
            { id: 'liquidacion', label: 'Liquidación por cliente' },
            { id: 'detalle_costos', label: 'Detalle de costos' },
            { id: 'tarifas', label: 'Tarifas' },
            { id: 'cata', label: 'Base de datos' },
            { id: 'dashboard', label: 'Dashboard', esLink: true, to: '/dashboard' },
            ...(accesoPesca ? [{ id: 'programa_pesca', label: 'Programa de pesca', esLink: true, to: '/programa-pesca' }] : []),
          ].filter(tab => {
            if (modoMateriales) return ['despachos', 'materiales', 'liquidacion', 'detalle_costos'].includes(tab.id)
            return !soloReportes || tab.id === 'liquidacion' || tab.id === 'detalle_costos' || tab.id === 'materiales'
          }).map(tab => (
            <button key={tab.id}
              onClick={() => {
                if (tab.esLink) { navigate(`${tab.to}?aguaje=${aguajeMostrado?.id}`); return }
                setVista(tab.id)
                if ((tab.id === 'liquidacion' || tab.id === 'detalle_costos') && aguajeMostrado?.id) {
                  cargarDashboard(aguajeMostrado.id)
                }
              }}
              style={{ padding: '8px 16px', borderRadius: '8px', border: '0.5px solid #e5e7eb', fontSize: '13px', cursor: 'pointer', fontWeight: vista === tab.id ? '500' : '400', background: tab.esLink ? '#fff' : vista === tab.id ? '#022847' : '#fff', color: tab.esLink ? '#374151' : vista === tab.id ? '#fff' : '#374151' }}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── DESPACHOS ─────────────────────────────────────────────────────────── */}
        {vista === 'despachos' && aguajeActivo && (
          <>
            <div className="kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}>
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
            {!esSoloLectura && !soloLectura && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
                <button onClick={() => navigate(`/nuevo-despacho?aguaje=${aguajeMostrado?.id}`)}
                  style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                  + Nuevo despacho
                </button>
              </div>
            )}
            <TablaDespachos aguajeId={aguajeMostrado?.id} aguaje={aguajeMostrado} expandirDespachoId={notifDespachoId} abrirLiquidacionId={notifLiqDespachoId} onLiquidacionGuardada={() => cargarNotificaciones()} soloLectura={soloLectura || esSoloLectura} modoMateriales={modoMateriales && !esSoloLectura} />
          </>
        )}

        {/* ── LIQUIDACION POR CLIENTE ───────────────────────────────────────────── */}
        {vista === 'liquidacion' && (
          <div>
            <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '16px 20px', marginBottom: '16px', display: 'flex', alignItems: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ minWidth: '160px' }}>
                <label style={lbl}>Aguaje</label>
                <select style={inp} value={aguajeSeleccionado?.id || ''}
                  onChange={e => {
                    const ag = todosAguajesAnio.find(a => a.id === e.target.value)
                    setAguajeSeleccionado(ag || null)
                    setLiqClienteId('')
                    setLiqViendo(false)
                    if (ag) cargarDashboard(ag.id)
                  }}>
                  {todosAguajesAnio.map(a => (
                    <option key={a.id} value={a.id}>
                      Aguaje #{a.numero} {a.estado === 'cerrado' ? '✓' : '●'}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 1, minWidth: '200px' }}>
                <label style={lbl}>Seleccionar cliente</label>
                <select style={inp} value={liqClienteId} onChange={e => { setLiqClienteId(e.target.value); setLiqViendo(false); setLiqFechasSel(null); setLiqDesde(''); setLiqHasta('') }}>
                  <option value="">Seleccionar cliente...</option>
                  {clientes.filter(c => dashDespachos.some(d => d.cliente_id === c.id && d.aguaje_id === (aguajeSeleccionado?.id || aguajeActivo?.id))).map(c => (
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
            {liqViendo && liqDataFull && liqFechasDisp.length > 1 && (() => {
              const ddmm = f => { const p = f.split('T')[0].split('-'); return `${p[2]}/${p[1]}` }
              const setRango = (desde, hasta) => {
                setLiqDesde(desde); setLiqHasta(hasta)
                if (desde && hasta) {
                  const lo = desde <= hasta ? desde : hasta, hi = desde <= hasta ? hasta : desde
                  setLiqFechasSel(new Set(liqFechasDisp.filter(f => f >= lo && f <= hi)))
                }
              }
              const toggleFecha = fe => {
                const base = new Set(liqFechasActivas)
                if (base.has(fe)) base.delete(fe); else base.add(fe)
                setLiqFechasSel(base)
              }
              return (
                <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '12px 16px', marginBottom: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#022847' }}>Corte por fechas</span>
                    <span style={{ fontSize: '11px', color: '#6b7280' }}>Desde</span>
                    <select value={liqDesde} onChange={e => setRango(e.target.value, liqHasta)} style={{ padding: '6px 10px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px' }}>
                      <option value="">—</option>
                      {liqFechasDisp.map(f => <option key={f} value={f}>{ddmm(f)}</option>)}
                    </select>
                    <span style={{ fontSize: '11px', color: '#6b7280' }}>Hasta</span>
                    <select value={liqHasta} onChange={e => setRango(liqDesde, e.target.value)} style={{ padding: '6px 10px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px' }}>
                      <option value="">—</option>
                      {liqFechasDisp.map(f => <option key={f} value={f}>{ddmm(f)}</option>)}
                    </select>
                    <button onClick={() => { setLiqFechasSel(null); setLiqDesde(''); setLiqHasta('') }}
                      style={{ padding: '6px 12px', border: '1px solid #0D6CB0', background: liqHayCorte ? '#fff' : '#0D6CB0', color: liqHayCorte ? '#0D6CB0' : '#fff', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: 500 }}>
                      Todos
                    </button>
                    {liqHayCorte && <span style={{ fontSize: '11px', color: '#0D6CB0', fontWeight: 600 }}>Mostrando {liqFechasActivas.length} de {liqFechasDisp.length} días</span>}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px' }}>
                    {liqFechasDisp.map(f => {
                      const on = liqFechasActivas.includes(f)
                      return (
                        <button key={f} onClick={() => toggleFecha(f)}
                          style={{ padding: '4px 12px', borderRadius: '20px', border: `1px solid ${on ? '#022847' : '#d1d5db'}`, background: on ? '#022847' : '#fff', color: on ? '#fff' : '#6b7280', fontSize: '12px', cursor: 'pointer', fontWeight: 500 }}>
                          {ddmm(f)}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })()}
            {liqViendo && liqData && liqData.tarifa_t === 0 && (
              <div style={{ background: '#fef2f2', border: '0.5px solid #fca5a5', borderRadius: '10px', padding: '14px 18px', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '18px' }}>⚠️</span>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: '600', color: '#991b1b' }}>Tarifa no cargada</div>
                    <div style={{ fontSize: '12px', color: '#7f1d1d' }}>{liqData.cliente?.nombre} tiene tarifa terrestre en $0.00 — el total de esta liquidación no será correcto.</div>
                  </div>
                </div>
                <button onClick={() => setVista('tarifas')}
                  style={{ background: '#dc2626', color: '#fff', border: 'none', padding: '7px 16px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500', whiteSpace: 'nowrap' }}>
                  Ir a Tarifas
                </button>
              </div>
            )}
            {liqViendo && liqData && (
              <div id="doc-liquidacion" style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '32px 36px', fontFamily: 'Arial, Helvetica, sans-serif' }}>
                <div className="liq-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px' }}>
                  <img src="/costamarketICE-logo.png" alt="CostaMarket ICE" style={{ height: '70px', objectFit: 'contain' }} onError={e => e.target.style.display = 'none'} />
                  <img src="/avaloil-logo.png" alt="Avaloil" style={{ height: '70px', objectFit: 'contain' }} onError={e => e.target.style.display = 'none'} />
                </div>
                <div className="liq-title-row" style={{ display: 'flex', gap: '40px', marginBottom: '20px' }}>
                  <div style={{ fontSize: '14px', fontWeight: '700', color: '#111', textTransform: 'uppercase' }}>Servicio de Logística</div>
                  <div style={{ fontSize: '14px', fontWeight: '700', color: '#111', textTransform: 'uppercase' }}>Aguaje # {aguajeParaReportes?.numero}</div>
                </div>
                <div style={{ overflowX: 'auto', marginBottom: '24px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr>
                        <th colSpan={5} className="navy" style={{ background: '#022847', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>RESUMEN</th>
                        <th colSpan={2} className="azul" style={{ background: '#1e4d8c', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>SALDOS</th>
                        <th className="azul" style={{ background: '#0e7490', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>STAND BY</th>
                        <th className="blue" style={{ background: '#2563eb', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>TARIFAS</th>
                        <th className="blue" style={{ background: '#2563eb', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>LOGÍSTICA TERRESTRE</th>
                        {liqData.tarifa_m > 0 && <th colSpan={2} className="celeste" style={{ background: '#0891b2', color: '#fff', padding: '6px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '10px' }}>TRANSPORTE MARÍTIMO</th>}
                      </tr>
                      <tr style={{ background: '#e8edf2' }}>
                        {['FECHA','CLIENTE FINAL','LBS PROG.','LBS RECIB.','DIFERENCIA','META','SAL','STAND BY $','USD/LB','TOTAL USD',...(liqData.tarifa_m > 0 ? ['USD/LB RECIB.','TOTAL USD'] : [])].map((h, i) => (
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
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap', color: '#0e7490', fontWeight: f.stand_by ? '600' : '400', background: f.stand_by ? '#ecfeff' : 'transparent' }}>{f.stand_by ? `$ ${fmt(f.stand_by)}` : '—'}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap', background: f.tarifaOverride ? '#fef9c3' : 'transparent' }}>
                            {!soloLectura ? (
                              <input type="number" step="0.0001" defaultValue={f.tarifa_t} placeholder={liqData.tarifa_t.toFixed(4)}
                                onBlur={e => actualizarTarifaOverride(f.despachoId, 'tarifa_terrestre_override', e.target.value)}
                                style={{ width: '70px', textAlign: 'right', border: f.tarifaOverride ? '1px solid #ca8a04' : '1px solid #d1d5db', borderRadius: '4px', padding: '2px 4px', fontSize: '11px' }} />
                            ) : `$ ${f.tarifa_t.toFixed(4)}`}
                          </td>
                          <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '600', whiteSpace: 'nowrap' }}>$ {fmt(f.total_t + (f.stand_by || 0))}</td>
                          {liqData.tarifa_m > 0 && <>
                            <td style={{ padding: '5px 8px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap', background: f.tarifaMOverride ? '#fef9c3' : 'transparent' }}>
                              {!soloLectura ? (
                                <input type="number" step="0.0001" defaultValue={f.tarifa_m} placeholder={liqData.tarifa_m.toFixed(4)}
                                  onBlur={e => actualizarTarifaOverride(f.despachoId, 'tarifa_maritima_override', e.target.value)}
                                  style={{ width: '70px', textAlign: 'right', border: f.tarifaMOverride ? '1px solid #ca8a04' : '1px solid #d1d5db', borderRadius: '4px', padding: '2px 4px', fontSize: '11px' }} />
                              ) : `$ ${f.tarifa_m.toFixed(4)}`}
                            </td>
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
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap', color: '#0e7490' }}>$ {fmt(liqData.totales.stand_by)}</td>
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {liqData.tarifa_t.toFixed(4)}</td>
                        <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.total_t + liqData.totales.stand_by)}</td>
                        {liqData.tarifa_m > 0 && <>
                          <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {liqData.tarifa_m.toFixed(4)}</td>
                          <td style={{ padding: '6px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.total_m)}</td>
                        </>}
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div style={{ marginBottom: '28px', fontSize: '11px' }}>
                  <div style={{ fontSize: '12px', fontWeight: '700', color: '#022847', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' }}>Facturación meta / sal</div>
                  <table className="meta-table" style={{ borderCollapse: 'collapse', fontSize: '11px', width: '100%', maxWidth: '560px' }}>
                    <thead>
                      <tr style={{ background: '#022847' }}>
                        <th style={{ padding: '7px 12px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'left', fontWeight: '700' }}>Concepto</th>
                        <th style={{ padding: '7px 12px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontWeight: '700' }}>Cantidad</th>
                        <th style={{ padding: '7px 12px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontWeight: '700' }}>Tarifa USD</th>
                        <th style={{ padding: '7px 12px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontWeight: '700' }}>Total a cobrar</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td style={{ padding: '7px 12px', border: '1px solid #dde1e6', fontWeight: '700' }}>Metabisulfito</td>
                        <td style={{ padding: '7px 12px', border: '1px solid #dde1e6', textAlign: 'right', color: '#dc2626', fontWeight: '700' }}>{liqData.totales.meta}</td>
                        <td style={{ padding: '7px 12px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          $ <input key={`meta-${liqClienteId}`} type="number" step="0.0001" defaultValue={liqData.tarifa_meta || ''} placeholder="0.0000"
                            onBlur={e => actualizarTarifaMetaSal(liqClienteId, 'tarifa_meta', e.target.value)}
                            style={{ width: '74px', textAlign: 'right', border: '1px solid #d1d5db', borderRadius: '4px', padding: '2px 4px', fontSize: '11px' }} />
                        </td>
                        <td style={{ padding: '7px 12px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '700', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.meta * (liqData.tarifa_meta || 0))}</td>
                      </tr>
                      <tr>
                        <td style={{ padding: '7px 12px', border: '1px solid #dde1e6', fontWeight: '700' }}>Sal</td>
                        <td style={{ padding: '7px 12px', border: '1px solid #dde1e6', textAlign: 'right', color: liqData.totales.sal ? '#dc2626' : '#9ca3af', fontWeight: '700' }}>{liqData.totales.sal || '—'}</td>
                        <td style={{ padding: '7px 12px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          $ <input key={`sal-${liqClienteId}`} type="number" step="0.0001" defaultValue={liqData.tarifa_sal || ''} placeholder="0.0000"
                            onBlur={e => actualizarTarifaMetaSal(liqClienteId, 'tarifa_sal', e.target.value)}
                            style={{ width: '74px', textAlign: 'right', border: '1px solid #d1d5db', borderRadius: '4px', padding: '2px 4px', fontSize: '11px' }} />
                        </td>
                        <td style={{ padding: '7px 12px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '700', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.sal * (liqData.tarifa_sal || 0))}</td>
                      </tr>
                      <tr style={{ background: '#e8edf2', fontWeight: '700' }}>
                        <td colSpan={3} style={{ padding: '7px 12px', border: '1px solid #ccc', textAlign: 'right' }}>Total meta + sal a facturar</td>
                        <td style={{ padding: '7px 12px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {fmt((liqData.totales.meta * (liqData.tarifa_meta || 0)) + (liqData.totales.sal * (liqData.tarifa_sal || 0)))}</td>
                      </tr>
                    </tbody>
                  </table>
                  {liqData.repone_meta_sal && <div className="nota" style={{ color: '#dc2626', fontWeight: '700', marginTop: '6px', fontSize: '11px' }}>NOTA: CLIENTE REPONE EL META Y LA SAL — no suma al total.</div>}
                </div>

                {liqData.tarifa_m > 0 && liqData.maritimoDetalle?.length > 0 && (
                  <div style={{ marginBottom: '28px' }}>
                    <div style={{ fontSize: '12px', fontWeight: '700', color: '#022847', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' }}>Transporte Marítimo</div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                      <thead>
                        <tr style={{ background: '#0891b2' }}>
                          {['FACTURA', 'FINCAS', 'LBS RECIBIDAS', 'TARIFA USD/LB', 'TOTAL'].map((h, i) => (
                            <th key={i} style={{ padding: '6px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: i >= 2 ? 'right' : 'left', fontSize: '10px', fontWeight: '700' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {liqJambeliRows.map((z, i) => (
                          <tr key={'j' + i} style={{ background: '#f0f9ff' }}>
                            {i === 0 && <td rowSpan={liqJambeliRows.length} style={{ padding: '6px 10px', border: '1px solid #dde1e6', fontWeight: '700', verticalAlign: 'top' }}><span style={{ background: '#E6F1FB', color: '#0C447C', fontSize: '10px', padding: '2px 8px', borderRadius: '20px', fontWeight: '600' }}>CostaMarket</span></td>}
                            <td style={{ padding: '6px 10px', border: '1px solid #dde1e6' }}>{z.finca}</td>
                            <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtLbs(z.lbs)}</td>
                            <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>$ {liqData.tarifa_m.toFixed(4)}</td>
                            <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '600', whiteSpace: 'nowrap' }}>$ {fmt(z.total)}</td>
                          </tr>
                        ))}
                        {liqJambeliRows.length > 0 && (
                          <tr style={{ background: '#dbeafe', fontWeight: '700' }}>
                            <td colSpan={2} style={{ padding: '5px 10px', border: '1px solid #ccc' }}>Subtotal CostaMarket</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtLbs(liqJambeliRows.reduce((s, z) => s + z.lbs, 0))}</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #ccc' }} />
                            <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {fmt(liqTotalCM)}</td>
                          </tr>
                        )}
                        {liqPunaRows.map((z, i) => (
                          <tr key={'p' + i} style={{ background: '#f0fdf4' }}>
                            {i === 0 && <td rowSpan={liqPunaRows.length} style={{ padding: '6px 10px', border: '1px solid #dde1e6', fontWeight: '700', verticalAlign: 'top' }}><span style={{ background: '#EAF3DE', color: '#27500A', fontSize: '10px', padding: '2px 8px', borderRadius: '20px', fontWeight: '600' }}>Pacific</span></td>}
                            <td style={{ padding: '6px 10px', border: '1px solid #dde1e6' }}>{z.finca}</td>
                            <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtLbs(z.lbs)}</td>
                            <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>$ {liqData.tarifa_m.toFixed(4)}</td>
                            <td style={{ padding: '6px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '600', whiteSpace: 'nowrap' }}>$ {fmt(z.total)}</td>
                          </tr>
                        ))}
                        {liqPunaRows.length > 0 && (
                          <tr style={{ background: '#dcfce7', fontWeight: '700' }}>
                            <td colSpan={2} style={{ padding: '5px 10px', border: '1px solid #ccc' }}>Subtotal Pacific</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtLbs(liqPunaRows.reduce((s, z) => s + z.lbs, 0))}</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #ccc' }} />
                            <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap' }}>$ {fmt(liqTotalPacific)}</td>
                          </tr>
                        )}
                        <tr style={{ background: '#022847' }}>
                          <td colSpan={2} style={{ padding: '7px 10px', border: '1px solid #b0b8c4', fontWeight: '700', color: '#fff' }}>TOTAL MARÍTIMO</td>
                          <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4', textAlign: 'right', color: '#fff', fontWeight: '600' }}>{fmtLbs(liqData.maritimoDetalle.reduce((s, z) => s + z.lbs, 0))}</td>
                          <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4' }} />
                          <td style={{ padding: '7px 10px', border: '1px solid #b0b8c4', textAlign: 'right', fontWeight: '700', color: '#fde047', fontSize: '13px', whiteSpace: 'nowrap' }}>$ {fmt(liqTotalCM + liqTotalPacific)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
                <div style={{ fontSize: '14px', fontWeight: '700', color: '#111', marginBottom: '16px', textTransform: 'uppercase' }}>Servicio de Logística &nbsp;&nbsp; Aguaje # {aguajeParaReportes?.numero}</div>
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
                          <th className="celeste" style={{ background: '#0e7490', color: '#fff', padding: '5px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '9px' }}>STAND BY</th>
                          <th className="navy" style={{ background: '#064979', color: '#fff', padding: '5px 8px', textAlign: 'center', border: '1px solid #b0b8c4', fontSize: '9px' }}>TOTAL</th>
                        </tr>
                        <tr style={{ background: '#e8edf2' }}>
                          {['No. GUÍA','PLACA','CLIENTE FINAL','ORIGEN','LBS PROG.','LBS RECIB.','DIFERENCIA','META','SAL','USD/LB','TOTAL USD','STAND BY $','TOTAL'].map((h, i) => (
                            <th key={i} className="sub" style={{ padding: '5px 8px', border: '1px solid #ccc', fontSize: '9px', fontWeight: '600', textAlign: i >= 4 ? 'right' : 'center', background: '#e8edf2', color: '#111' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {f.guias.map((g, gi) => (
                          <tr key={gi} style={{ background: gi % 2 !== 0 ? '#f7f9fb' : '#fff' }}>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'center', fontWeight: '600', color: '#0369a1' }}>{g.numero_guia}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'center' }}>
                              <div>{g.placa}</div>
                              {g.logCliente
                                ? <div style={{ fontSize: '8px', color: '#0e7490', fontWeight: '700', marginTop: '2px', letterSpacing: '0.03em' }}>LOG. CLIENTE · $0</div>
                                : <label style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '9px', color: g.externo ? '#b45309' : '#9ca3af', cursor: 'pointer', marginTop: '2px' }}>
                                    <input type="checkbox" checked={!!g.externo} onChange={e => toggleExterno(g.dtId, e.target.checked)} style={{ margin: 0 }} />
                                    Externo
                                  </label>}
                            </td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'center' }}>{liqData.cliente?.nombre}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'left' }}>{g.finca}{g.piscina ? ` Pisc. ${g.piscina}` : ''}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtLbs(g.lbs_prog)}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtLbs(g.lbs_recib)}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', color: g.dif < 0 ? '#dc2626' : '#15803d', fontWeight: '500' }}>{fmtLbs(g.dif)}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right' }}>
                              {g.meta > 0
                                ? <span style={{ background: '#fef2f2', color: '#991b1b', fontWeight: '700', padding: '2px 8px', borderRadius: '20px', fontSize: '10px' }}>{g.meta}</span>
                                : <span style={{ color: '#9ca3af' }}>—</span>
                              }
                            </td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', color: g.sal > 0 ? '#dc2626' : '#9ca3af' }}>{g.sal > 0 ? g.sal : '—'}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap', background: g.externo ? '#fff7ed' : 'transparent' }}>
                              {g.externo && !soloLectura
                                ? <input type="number" step="0.0001" defaultValue={g.tarifaExternaRaw} placeholder="0.0000"
                                    onBlur={e => actualizarTarifaExterna(g.dtId, e.target.value)}
                                    style={{ width: '64px', textAlign: 'right', border: '1px solid #fdba74', borderRadius: '4px', padding: '2px 4px', fontSize: '11px', color: '#b45309' }} />
                                : <span style={{ color: g.externo ? '#b45309' : 'inherit' }}>$ {(g.tarifa_linea ?? f.tarifa_t).toFixed(4)}</span>}
                            </td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '600', whiteSpace: 'nowrap' }}>$ {fmt(g.total)}</td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap', background: g.esPrimeraPlaca ? '#ecfeff' : 'transparent' }}>
                              {g.esPrimeraPlaca
                                ? (!soloLectura
                                    ? <input type="number" step="0.01" defaultValue={g.standByRaw} placeholder="0.00"
                                        onBlur={e => actualizarStandByCliente(g.dtId, e.target.value)}
                                        style={{ width: '64px', textAlign: 'right', border: '1px solid #67e8f9', borderRadius: '4px', padding: '2px 4px', fontSize: '11px', color: '#0e7490' }} />
                                    : (g.standByPlaca ? `$ ${fmt(g.standByPlaca)}` : '—'))
                                : ''}
                            </td>
                            <td style={{ padding: '4px 8px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '700', whiteSpace: 'nowrap', background: '#eff6ff' }}>$ {fmt(g.totalConStandBy)}</td>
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
                          <td style={{ padding: '5px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap', color: '#0e7490' }}>$ {fmt(f.stand_by)}</td>
                          <td style={{ padding: '5px 8px', border: '1px solid #ccc', textAlign: 'right', whiteSpace: 'nowrap', color: '#022847' }}>$ {fmt(f.total_t + f.stand_by)}</td>
                        </tr>
                        {(f.metaSinGuia > 0 || f.salSinGuia > 0) && (
                          <tr>
                            <td colSpan={13} style={{ padding: '5px 8px', border: '1px solid #dde1e6', fontSize: '11px', color: '#991b1b', fontStyle: 'italic' }}>
                              ⚠ Metabisulfito/sal adicional sin guía asociada (cargado en transporte marítimo como planificación, pero no como despacho): {f.metaSinGuia > 0 ? `Metabisulfito ${f.metaSinGuia}` : ''}{f.metaSinGuia > 0 && f.salSinGuia > 0 ? ' · ' : ''}{f.salSinGuia > 0 ? `Sal ${f.salSinGuia}` : ''}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                ))}
                <div className="total-general" style={{ background: '#022847', borderRadius: '10px', padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
                  <div className="tg-label" style={{ color: '#B5D4F4', fontSize: '13px', fontWeight: '700' }}>TOTAL {liqData.cliente?.nombre?.toUpperCase()} — AGUAJE #{aguajeMostrado?.numero}</div>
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
                    {liqData.totales.stand_by > 0 && (
                      <div className="tg-item" style={{ textAlign: 'right' }}>
                        <div className="sub" style={{ fontSize: '9px', color: '#B5D4F4', marginBottom: '3px' }}>Stand by</div>
                        <div className="val" style={{ fontSize: '18px', fontWeight: '700', color: '#fff', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.stand_by)}</div>
                      </div>
                    )}
                    {liqData.totales.meta_sal_cobro > 0 && (
                      <div className="tg-item" style={{ textAlign: 'right' }}>
                        <div className="sub" style={{ fontSize: '9px', color: '#B5D4F4', marginBottom: '3px' }}>Meta / Sal</div>
                        <div className="val" style={{ fontSize: '18px', fontWeight: '700', color: '#fff', whiteSpace: 'nowrap' }}>$ {fmt(liqData.totales.meta_sal_cobro)}</div>
                      </div>
                    )}
                    <div className="tg-item" style={{ textAlign: 'right' }}>
                      <div className="sub" style={{ fontSize: '9px', color: '#B5D4F4', marginBottom: '3px' }}>TOTAL GENERAL</div>
                      <div className="val-yellow" style={{ fontSize: '20px', fontWeight: '700', color: '#fde047', whiteSpace: 'nowrap' }}>
                        $ {fmt(liqData.totales.total_t + liqData.totales.total_m + liqData.totales.stand_by + liqData.totales.meta_sal_cobro + liqData.totales.izaje - liqData.totales.reverso_izaje)}
                      </div>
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
          <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '16px 20px', marginBottom: '16px', display: 'flex', alignItems: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ minWidth: '160px' }}>
              <label style={lbl}>Aguaje</label>
              <select style={inp} value={aguajeSeleccionado?.id || ''}
                onChange={e => {
                  const ag = todosAguajesAnio.find(a => a.id === e.target.value)
                  setAguajeSeleccionado(ag || null)
                  setDcClienteId('')
                  setDcViendo(false)
                  if (ag) cargarDashboard(ag.id)
                }}>
                {todosAguajesAnio.map(a => (
                  <option key={a.id} value={a.id}>
                    Aguaje #{a.numero} {a.estado === 'cerrado' ? '✓' : '●'}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ flex: 1, minWidth: '200px' }}>
              <label style={lbl}>Seleccionar cliente</label>
                <select style={inp} value={dcClienteId} onChange={e => { setDcClienteId(e.target.value); setDcViendo(false); setDcFechasSel(null); setDcDesde(''); setDcHasta('') }}>
                  <option value="">Seleccionar cliente...</option>
                  {clientes.filter(c => dashDespachos.some(d => d.cliente_id === c.id && d.aguaje_id === (aguajeSeleccionado?.id || aguajeActivo?.id))).map(c => (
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
              {!soloLectura && <button onClick={() => { setEditandoPrecios(v => !v); setPreciosEdit(Object.fromEntries(precios.map(p => [p.concepto, p.precio_unitario]))) }}
                style={{ background: 'none', border: '1px solid #d1d5db', color: '#374151', padding: '8px 16px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
                ⚙ Precios unitarios
              </button>}
            </div>
            {dcViendo && dcFechasDisp.length > 1 && (() => {
              const ddmm = f => { const p = f.split('T')[0].split('-'); return `${p[2]}/${p[1]}` }
              const setRango = (desde, hasta) => {
                setDcDesde(desde); setDcHasta(hasta)
                if (desde && hasta) {
                  const lo = desde <= hasta ? desde : hasta, hi = desde <= hasta ? hasta : desde
                  setDcFechasSel(new Set(dcFechasDisp.filter(f => f >= lo && f <= hi)))
                }
              }
              const toggleFecha = fe => {
                const base = new Set(dcFechasActivas)
                if (base.has(fe)) base.delete(fe); else base.add(fe)
                setDcFechasSel(base)
              }
              return (
                <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', padding: '12px 16px', marginBottom: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: '#022847' }}>Corte por fechas</span>
                    <span style={{ fontSize: '11px', color: '#6b7280' }}>Desde</span>
                    <select value={dcDesde} onChange={e => setRango(e.target.value, dcHasta)} style={{ padding: '6px 10px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px' }}>
                      <option value="">—</option>
                      {dcFechasDisp.map(f => <option key={f} value={f}>{ddmm(f)}</option>)}
                    </select>
                    <span style={{ fontSize: '11px', color: '#6b7280' }}>Hasta</span>
                    <select value={dcHasta} onChange={e => setRango(dcDesde, e.target.value)} style={{ padding: '6px 10px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '12px' }}>
                      <option value="">—</option>
                      {dcFechasDisp.map(f => <option key={f} value={f}>{ddmm(f)}</option>)}
                    </select>
                    <button onClick={() => { setDcFechasSel(null); setDcDesde(''); setDcHasta('') }}
                      style={{ padding: '6px 12px', border: '1px solid #0D6CB0', background: dcHayCorte ? '#fff' : '#0D6CB0', color: dcHayCorte ? '#0D6CB0' : '#fff', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: 500 }}>
                      Todos
                    </button>
                    {dcHayCorte && <span style={{ fontSize: '11px', color: '#0D6CB0', fontWeight: 600 }}>Mostrando {dcFechasActivas.length} de {dcFechasDisp.length} días</span>}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px' }}>
                    {dcFechasDisp.map(f => {
                      const on = dcFechasActivas.includes(f)
                      return (
                        <button key={f} onClick={() => toggleFecha(f)}
                          style={{ padding: '4px 12px', borderRadius: '20px', border: `1px solid ${on ? '#022847' : '#d1d5db'}`, background: on ? '#022847' : '#fff', color: on ? '#fff' : '#6b7280', fontSize: '12px', cursor: 'pointer', fontWeight: 500 }}>
                          {ddmm(f)}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })()}
            {dcViendo && dcData && dcData.tarifa_t === 0 && (
              <div style={{ background: '#fef2f2', border: '0.5px solid #fca5a5', borderRadius: '10px', padding: '14px 18px', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '18px' }}>⚠️</span>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: '600', color: '#991b1b' }}>Tarifa no cargada</div>
                    <div style={{ fontSize: '12px', color: '#7f1d1d' }}>{dcData.cliente?.nombre} tiene tarifa terrestre en $0.00 — el ingreso bruto y la utilidad no serán correctos.</div>
                  </div>
                </div>
                <button onClick={() => setVista('tarifas')}
                  style={{ background: '#dc2626', color: '#fff', border: 'none', padding: '7px 16px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500', whiteSpace: 'nowrap' }}>
                  Ir a Tarifas
                </button>
              </div>
            )}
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
            {dcViendo && dcData && (
              <div id="doc-detalle-costos" style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '28px 32px', fontFamily: 'Arial, Helvetica, sans-serif' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', paddingBottom: '16px', borderBottom: '2px solid #022847' }}>
                  <div>
                    <div style={{ fontSize: '11px', color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Servicio de Logística</div>
                    <div style={{ fontSize: '18px', fontWeight: '700', color: '#022847' }}>{dcData.cliente?.nombre}</div>
                    <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px' }}>Aguaje #{aguajeMostrado?.numero}</div>
                    {dcFechasActivas.length > 0 && (() => {
                      const ddmm = f => { const p = f.split('T')[0].split('-'); return `${p[2]}/${p[1]}` }
                      const a = dcFechasActivas[0], b = dcFechasActivas[dcFechasActivas.length - 1]
                      return <div style={{ fontSize: '12px', color: '#0C447C', marginTop: '3px', fontWeight: 600 }}>{a === b ? `Fecha: ${ddmm(a)}` : `Del ${ddmm(a)} al ${ddmm(b)}`}</div>
                    })()}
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
                    <div style={{ fontSize: '11px', color: '#B5D4F4', marginTop: '4px' }}>= Logística terrestre de la liquidación</div>
                  </div>
                </div>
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
                        { label: 'Sacos de Hielo', tarifa: dcData.precios.sacos_hielo, cant: dcData.cant.sacos_hielo, total: dcData.costos.sacos_hielo },
                        { label: 'Alquiler Bins', tarifa: dcData.precios.bins, cant: dcData.cant.bins, total: dcData.costos.bins },
                        { label: 'Almacenaje, Lavado y despacho bins', tarifa: dcData.precios.bodega_bins, cant: dcData.cant.bins, total: dcData.costos.bodega_bins },
                        { label: 'Alquiler Kavetas Caladas', tarifa: dcData.precios.kavetas_caladas, cant: dcData.cant.kavetas_caladas, total: dcData.costos.kavetas_caladas },
                        { label: 'Alquiler Kavetas Cónicas', tarifa: dcData.precios.kavetas_conicas, cant: dcData.cant.kavetas_conicas, total: dcData.costos.kavetas_conicas },
                        { label: 'Sellos de Cable', tarifa: dcData.precios.sellos_cable, cant: dcData.cant.sellos_cable, total: dcData.costos.sellos_cable },
                        { label: 'Sellos de Plástico', tarifa: dcData.precios.sellos_plastico, cant: dcData.cant.sellos_plastico, total: dcData.costos.sellos_plastico },
                        { label: 'Sellos de Botella', tarifa: dcData.precios.sellos_botella, cant: dcData.cant.sellos_botella, total: dcData.costos.sellos_botella },
                        { label: 'Sellos de Faja', tarifa: dcData.precios.fajas, cant: dcData.cant.fajas, total: dcData.costos.fajas },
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
                      {/* Fila editable Izaje Bins */}
                      <tr style={{ background: '#f0f9ff' }}>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', fontWeight: '500' }}>Izaje Bins</td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#dc2626', fontWeight: '500' }}>$ 6.00</td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>
                          <input type="number" min="0"
                            style={{ width: '70px', padding: '2px 4px', border: '1px solid #bae6fd', borderRadius: '4px', fontSize: '12px', textAlign: 'right' }}
                            value={izajeCantidad[dcClienteId] || ''}
                            onChange={async e => {
                              const val = e.target.value
                              setIzajeCantidad(v => ({ ...v, [dcClienteId]: val }))
                              await supabaseCL.from('tarifas_cliente_aguaje')
                                .update({ izaje_cantidad: parseInt(val) || 0 })
                                .eq('aguaje_id', aguajeSeleccionado?.id || aguajeActivo?.id)
                                .eq('cliente_id', dcClienteId)
                            }}
                            placeholder="0" />
                        </td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '500', whiteSpace: 'nowrap' }}>
                          $ {fmt(6.00 * parseFloat(izajeCantidad[dcClienteId] || 0))}
                        </td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#6b7280' }}>
                          {dcData.ingreso_bruto > 0 ? ((6.00 * parseFloat(izajeCantidad[dcClienteId] || 0) / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}
                        </td>
                      </tr>
                      {/* Metabisulfito */}
                      <tr style={{ background: '#fff' }}>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6' }}>Metabisulfito</td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#dc2626', fontWeight: '500' }}>$ {dcData.precios.metabisulfito?.toFixed(2)}</td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>
                          <input type="number" min="0"
                            style={{ width: '70px', padding: '2px 4px', border: '1px solid #bae6fd', borderRadius: '4px', fontSize: '12px', textAlign: 'right' }}
                            value={metaCantidad[dcClienteId] !== undefined ? metaCantidad[dcClienteId] : (dcData.cant.metabisulfito_auto || '')}
                            onChange={async e => {
                              const val = e.target.value
                              setMetaCantidad(v => ({ ...v, [dcClienteId]: val }))
                              await supabaseCL.from('tarifas_cliente_aguaje')
                                .update({ meta_cantidad: val === '' ? null : (parseFloat(val) || 0) })
                                .eq('aguaje_id', aguajeSeleccionado?.id || aguajeActivo?.id)
                                .eq('cliente_id', dcClienteId)
                            }} />
                        </td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '500', whiteSpace: 'nowrap' }}>$ {fmt(dcData.costos.metabisulfito)}</td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#6b7280' }}>{dcData.ingreso_bruto > 0 ? ((dcData.costos.metabisulfito / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}</td>
                      </tr>
                      <tr style={{ background: '#e8edf2', fontWeight: '700' }}>
                        <td colSpan={3} style={{ padding: '6px 10px', border: '1px solid #ccc', fontWeight: '700' }}>TOTAL COSTOS MATERIALES</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', fontWeight: '700', whiteSpace: 'nowrap' }}>$ {fmt(dcData.total_materiales_con_izaje)}</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', color: '#6b7280' }}>
                          {dcData.ingreso_bruto > 0 ? ((dcData.total_materiales_con_izaje / dcData.ingreso_bruto) * 100).toFixed(2) + '%' : ''}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                </div>
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', marginBottom: '6px' }}>
                    <div style={{ fontSize: '12px', fontWeight: '700', color: '#022847', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Transporte terrestre</div>
                    <button onClick={() => setTransExp(v => ({ ...v, [dcClienteId]: !v[dcClienteId] }))}
                      style={{ background: '#fff', border: '1px solid #cbd5e1', color: '#0369a1', fontSize: '11px', fontWeight: '600', padding: '4px 10px', borderRadius: '6px', cursor: 'pointer' }}>
                      {transExp[dcClienteId] ? '▾ Ocultar detalle' : '▸ Ver detalle por chofer y guías'}
                    </button>
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    {transExp[dcClienteId] && (
                    <thead>
                      <tr style={{ background: '#1e4d8c' }}>
                        <th style={{ padding: '6px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'left', fontSize: '10px', fontWeight: '700' }}>CHOFER · GUÍAS</th>
                        <th style={{ padding: '6px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontSize: '10px', fontWeight: '700' }}>BINS</th>
                        <th style={{ padding: '6px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontSize: '10px', fontWeight: '700', background: '#0e7490' }}>STAND BY</th>
                        <th style={{ padding: '6px 10px', border: '1px solid #b0b8c4', color: '#fff', textAlign: 'right', fontSize: '10px', fontWeight: '700' }}>TOTAL</th>
                      </tr>
                    </thead>
                    )}
                    <tbody>
                      {transExp[dcClienteId] && dcData.transportePorDia.map((dia, di) => (
                        <Fragment key={di}>
                          <tr style={{ background: '#dfeaf5' }}><td colSpan={4} style={{ padding: '5px 10px', border: '1px solid #ccc', fontWeight: '600', color: '#022847', fontSize: '10px' }}>{dia.fecha}</td></tr>
                          {dia.chofers.map((ch, ci) => (
                            <Fragment key={ci}>
                              <tr style={{ background: '#fff' }}>
                                <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', fontWeight: '600', color: '#022847' }}>{ch.nombre}{ch.placa ? ` · ${ch.placa}` : ''}</td>
                                <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right' }}>{fmtN(ch.bins)}</td>
                                <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#0e7490', background: '#ecfeff', whiteSpace: 'nowrap' }}>{ch.standby ? `$ ${fmt(ch.standby)}` : '—'}</td>
                                <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontWeight: '600', color: '#dc2626', whiteSpace: 'nowrap' }}>$ {fmt(ch.total)}</td>
                              </tr>
                              {ch.guias.map((g, gi) => (
                                <tr key={gi} style={{ background: '#f7f9fb' }}>
                                  <td style={{ padding: '3px 10px 3px 26px', border: '1px solid #dde1e6', color: '#0369a1', fontSize: '10px' }}>Guía {g.numero}</td>
                                  <td style={{ padding: '3px 10px', border: '1px solid #dde1e6', textAlign: 'right', fontSize: '10px', color: '#6b7280' }}>{fmtN(g.bins)}</td>
                                  <td style={{ padding: '3px 10px', border: '1px solid #dde1e6' }} />
                                  <td style={{ padding: '3px 10px', border: '1px solid #dde1e6' }} />
                                </tr>
                              ))}
                            </Fragment>
                          ))}
                          <tr style={{ background: '#eef4fa', fontWeight: '700' }}>
                            <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right', color: '#022847' }}>Total del día</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtN(dia.binsDia)}</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right', color: '#0e7490' }}>{dia.standByDia ? `$ ${fmt(dia.standByDia)}` : '—'}</td>
                            <td style={{ padding: '5px 10px', border: '1px solid #ccc', textAlign: 'right' }}>$ {fmt(dia.totalDia)}</td>
                          </tr>
                        </Fragment>
                      ))}
                      <tr style={{ background: '#e8edf2', fontWeight: '700' }}>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', fontWeight: '700' }}>TOTAL TRANSPORTE</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right' }}>{fmtN(dcData.totalBinsTransp)}</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', color: '#0e7490' }}>{dcData.totalStandByTransp ? `$ ${fmt(dcData.totalStandByTransp)}` : '—'}</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', fontWeight: '700', whiteSpace: 'nowrap' }}>$ {fmt(dcData.total_transporte)}</td>
                      </tr>
                      {Math.abs(dcData.total_transporte_liquidado - dcData.total_transporte) > 0.005 && (
                        <tr style={{ background: '#fff' }}>
                          <td colSpan={3} style={{ padding: '5px 10px', border: '1px solid #dde1e6', color: '#6b7280', fontStyle: 'italic', fontSize: '10px' }}>Referencia — Pagado al transportista (liquidación completa, incl. viáticos/trasbordos/bins devueltos)</td>
                          <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#6b7280', whiteSpace: 'nowrap', fontSize: '11px' }}>$ {fmt(dcData.total_transporte_liquidado)}</td>
                        </tr>
                      )}
                      <tr style={{ background: '#f0f4f8' }}>
                        <td colSpan={3} style={{ padding: '6px 10px', border: '1px solid #ccc', fontWeight: '600' }}>UTILIDAD OPERATIVA</td>
                        <td style={{ padding: '6px 10px', border: '1px solid #ccc', textAlign: 'right', fontWeight: '700', whiteSpace: 'nowrap' }}>$ {fmt(dcData.utilidad_operativa)}</td>
                      </tr>
                      <tr style={{ background: '#fff' }}>
                        <td colSpan={3} style={{ padding: '5px 10px', border: '1px solid #dde1e6', color: '#6b7280' }}>
                          Reverso gasto de Izaje
                        </td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <input type="number" min="0"
                            style={{ width: '90px', padding: '2px 4px', border: '1px solid #fca5a5', borderRadius: '4px', fontSize: '12px', textAlign: 'right' }}
                            value={reversoIzaje[dcClienteId] || ''}
                            onChange={async e => {
                              const val = e.target.value
                              setReversoIzaje(v => ({ ...v, [dcClienteId]: val }))
                              await supabaseCL.from('tarifas_cliente_aguaje')
                                .update({ reverso_izaje: parseFloat(val) || 0 })
                                .eq('aguaje_id', aguajeSeleccionado?.id || aguajeActivo?.id)
                                .eq('cliente_id', dcClienteId)
                            }}
                            placeholder="0.00" />
                        </td>
                      </tr>
                      <tr style={{ background: '#fff' }}>
                        <td colSpan={3} style={{ padding: '5px 10px', border: '1px solid #dde1e6', color: '#6b7280' }}>
                          Gastos Administrativos ({dcData.gastos_admin_pct}%)
                        </td>
                        <td style={{ padding: '5px 10px', border: '1px solid #dde1e6', textAlign: 'right', color: '#6b7280', whiteSpace: 'nowrap' }}>$ {fmt(dcData.gastos_admin)}</td>
                      </tr>
                      <tr style={{ background: '#022847' }}>
                        <td colSpan={3} style={{ padding: '8px 10px', border: '1px solid #b0b8c4', fontWeight: '700', fontSize: '13px', color: '#fff' }}>UTILIDAD</td>
                        <td style={{ padding: '8px 10px', border: '1px solid #b0b8c4', textAlign: 'right', fontWeight: '700', fontSize: '14px', color: '#fde047', whiteSpace: 'nowrap' }}>
                          $ {fmt(dcData.utilidad)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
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
              </div>
            )}
          </div>
        )}

        {/* ── TARIFAS ───────────────────────────────────────────────────────────── */}
        {vista === 'tarifas' && (
          <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px', borderBottom: '0.5px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: '13px', fontWeight: '500', color: '#374151' }}>Tarifas aguaje #{aguajeMostrado?.numero}</div>
              {!esSoloLectura && !soloLectura && (
                <button onClick={() => { setEditandoTarifa('nuevo'); setTarifaValues({ cliente_id: '', terrestre: '', maritima: '' }) }}
                  style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '7px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>
                  + Nueva tarifa
                </button>
              )}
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
                            {!esSoloLectura && !soloLectura && (
                              <button onClick={() => { setEditandoTarifa(t.id); setTarifaValues({ terrestre: t.tarifa_terrestre_usd_lb, maritima: t.tarifa_maritima_usd_lb }) }}
                                style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>Editar</button>
                            )}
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
        {vista === 'cata' && <CatalogosInline soloLectura={soloLectura} />}

        {vista === 'materiales' && <Materiales embed />}

        {mostrandoHistorial && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', justifyContent: 'flex-end' }}
            onClick={e => { if (e.target === e.currentTarget) setMostrandoHistorial(false) }}>
            <div style={{ background: '#fff', width: '520px', maxWidth: '92vw', height: '100vh', overflowY: 'auto', boxShadow: '-4px 0 24px rgba(0,0,0,0.15)' }}>
              <div style={{ background: '#022847', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0 }}>
                <div style={{ color: '#fff', fontSize: '14px', fontWeight: '600' }}>🕐 Historial de cambios</div>
                <button onClick={() => setMostrandoHistorial(false)} style={{ background: 'none', border: 'none', color: '#B5D4F4', fontSize: '20px', cursor: 'pointer' }}>✕</button>
              </div>
              <div style={{ padding: '16px 20px' }}>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <div style={{ flex: 1 }}>
                    <label style={lbl}>Aguaje</label>
                    <select style={inp} value={historialAguajeId || ''} onChange={e => cargarHistorial(e.target.value || null, historialDias)}>
                      <option value="">Todos los aguajes</option>
                      {todosAguajesAnio.map(a => <option key={a.id} value={a.id}>Aguaje #{a.numero}</option>)}
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={lbl}>Período</label>
                    <select style={inp} value={historialDias || ''} onChange={e => cargarHistorial(historialAguajeId, e.target.value ? parseInt(e.target.value) : null)}>
                      <option value="">Todo</option>
                      <option value="7">Últimos 7 días</option>
                      <option value="15">Últimas 2 semanas</option>
                      <option value="30">Últimos 30 días</option>
                    </select>
                  </div>
                </div>
                <div style={{ marginTop: '16px' }}>
                  {historial.length === 0
                    ? <div style={{ color: '#9ca3af', fontSize: '13px', textAlign: 'center', padding: '30px' }}>Sin cambios registrados</div>
                    : Object.entries(historial.reduce((acc, h) => { const k = h.modificado_por || 'sistema'; (acc[k] = acc[k] || []).push(h); return acc }, {})).map(([uid, items]) => (
                      <div key={uid} style={{ marginBottom: '18px' }}>
                        <div style={{ fontSize: '13px', fontWeight: '700', color: '#022847', marginBottom: '6px', borderBottom: '1px solid #e5e7eb', paddingBottom: '4px' }}>
                          {historialUsuarios[uid] || 'Sistema'} <span style={{ color: '#9ca3af', fontWeight: '400' }}>· {items.length} cambio{items.length !== 1 ? 's' : ''}</span>
                        </div>
                        {items.map((h, i) => {
                          const corta = v => v === null || v === undefined ? '—' : (String(v).length > 26 ? String(v).slice(0, 26) + '…' : String(v))
                          return (
                            <div key={i} style={{ fontSize: '11px', color: '#374151', padding: '5px 0', borderBottom: '0.5px solid #f3f4f6' }}>
                              <span style={{ fontWeight: '600', color: '#0369a1' }}>{h.tabla}</span> <span style={{ color: '#6b7280' }}>{h.campo}</span>
                              {(h.valor_anterior !== null || h.valor_nuevo !== null) && (
                                <span style={{ color: '#6b7280' }}>: {corta(h.valor_anterior)} → <span style={{ color: '#15803d', fontWeight: '500' }}>{corta(h.valor_nuevo)}</span></span>
                              )}
                              <div style={{ fontSize: '10px', color: '#9ca3af', marginTop: '1px' }}>{new Date(h.modificado_at).toLocaleString('es-EC')}</div>
                            </div>
                          )
                        })}
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}
        {mostrandoGestor && (
  <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end' }}
    onClick={e => { if (e.target === e.currentTarget) { setMostrandoGestor(false); setPasoGestor('lista') } }}>
    <div style={{ background: '#fff', width: '480px', height: '100vh', overflowY: 'auto', boxShadow: '-4px 0 24px rgba(0,0,0,0.15)' }}>
      <div style={{ background: '#022847', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ color: '#fff', fontSize: '14px', fontWeight: '600' }}>
          {pasoGestor === 'lista' && '📋 Gestión de aguajes'}
          {pasoGestor === 'validando' && '⏳ Validando...'}
          {pasoGestor === 'preview' && '📄 Resumen de cierre'}
          {pasoGestor === 'nuevo' && '🚀 Nuevo aguaje'}
        </div>
        <button onClick={() => { setMostrandoGestor(false); setPasoGestor('lista') }}
          style={{ background: 'none', border: 'none', color: '#B5D4F4', fontSize: '20px', cursor: 'pointer' }}>✕</button>
      </div>
      <div style={{ padding: '20px' }}>

        {pasoGestor === 'lista' && (
          <div>
            {aguajeActivo && (
              <div style={{ background: '#022847', borderRadius: '12px', padding: '16px', marginBottom: '16px' }}>
                <div style={{ fontSize: '11px', color: '#B5D4F4', marginBottom: '4px' }}>Aguaje activo</div>
                <div style={{ fontSize: '20px', fontWeight: '700', color: '#fff', marginBottom: '12px' }}>#{aguajeActivo.numero} / {aguajeActivo.anio}</div>
                {!soloLectura && <button onClick={() => validarCierre(aguajeActivo.id)}
                  style={{ width: '100%', background: '#dc2626', color: '#fff', border: 'none', padding: '10px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '600' }}>
                  🔒 Cerrar aguaje #{aguajeActivo.numero}
                </button>}
                <div style={{ fontSize: '11px', color: '#B5D4F4', marginTop: '6px', textAlign: 'center' }}>Se validan despachos, tarifas y precios antes de cerrar</div>
              </div>
            )}
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>Historial</div>
            {todosAguajes.map((ag, i) => {
              const isActivo = ag.estado === 'borrador' || ag.estado === 'reabierto'
              const isCerrado = ag.estado === 'cerrado'
              const isViendo = aguajeViendo?.id === ag.id || (isActivo && !aguajeViendo)
              return (
                <div key={i} style={{ borderRadius: '10px', marginBottom: '6px', border: `0.5px solid ${isViendo ? '#bae6fd' : '#e5e7eb'}`, overflow: 'hidden' }}>
                  <div onClick={() => {
                      cargarDashboard(ag.id)
                      cargarTarifas(ag.id)
                      setAguajeViendo(isActivo ? null : ag)
                      if (isActivo) setAguajeActivo(ag)
                      setMostrandoGestor(false)
                    }}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', cursor: 'pointer', background: isViendo ? '#f0f9ff' : '#f9fafb' }}>
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                        Aguaje #{ag.numero} / {ag.anio}
                        {isViendo && <span style={{ marginLeft: '8px', fontSize: '10px', color: '#0D6CB0' }}>● viendo</span>}
                      </div>
                      <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '2px' }}>
                      {ag.fecha_inicio ? `${ag.fecha_inicio} - ${ag.fecha_fin || 'hoy'}` : 'Clic para ver datos'}
                    </div>
                    </div>
                    <span style={{ fontSize: '11px', padding: '3px 10px', borderRadius: '20px', fontWeight: '600',
                      background: isActivo ? '#E6F1FB' : isCerrado ? '#EAF3DE' : '#f3f4f6',
                      color: isActivo ? '#0C447C' : isCerrado ? '#27500A' : '#6b7280' }}>
                      {isActivo ? '● Activo' : isCerrado ? '✓ Cerrado' : ag.estado}
                    </span>
                  </div>
                  {isCerrado && (
                    <div style={{ padding: '8px 14px', background: '#fefce8', borderTop: '0.5px solid #fde047', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <button onClick={async e => {
                        e.stopPropagation()
                        const { data: cierre } = await supabaseCL.from('cierres_aguaje').select('resumen_json').eq('aguaje_id', ag.id).single()
                        if (!cierre?.resumen_json) { alert('No hay resumen guardado para este aguaje'); return }
                        const rc = cierre.resumen_json
                        const fP = n => (n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
                        const fL = n => (n||0).toLocaleString('es-EC')
                        const fN = n => (n||0).toLocaleString()
                        const w = window.open('','_blank')
                        if (!w) return
                        w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Resumen Aguaje #${rc.aguaje?.numero}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;font-size:11px;color:#111;padding:24px;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1{font-size:16px;font-weight:700;color:#022847;margin-bottom:4px}.sub{font-size:11px;color:#6b7280;margin-bottom:16px}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}.card{background:#f0f4f8;border-radius:8px;padding:10px 12px}.card.nv{background:#022847!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.cl{font-size:9px;color:#9ca3af;text-transform:uppercase;margin-bottom:4px}.card.nv .cl{color:#B5D4F4}.cv{font-size:15px;font-weight:700;color:#022847}.card.nv .cv{color:#fff}.ents{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px}.ent{border-radius:8px;padding:10px 12px}.cm{background:#022847!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.av{background:#064979!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pac{background:#EAF3DE!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.el{font-size:9px;font-weight:700;text-transform:uppercase;margin-bottom:3px}.cm .el,.av .el{color:#B5D4F4}.pac .el{color:#27500A}.ev{font-size:14px;font-weight:700}.cm .ev,.av .ev{color:#fff}.pac .ev{color:#15803d}.st{font-size:11px;font-weight:700;color:#022847;text-transform:uppercase;margin:14px 0 8px;border-bottom:1px solid #e5e7eb;padding-bottom:4px}table{width:100%;border-collapse:collapse;font-size:10px}th{padding:5px 7px;background:#022847!important;color:#fff!important;font-weight:700;font-size:9px;-webkit-print-color-adjust:exact;print-color-adjust:exact}th.l{text-align:left}th.r{text-align:right}td{padding:4px 7px;border-bottom:.5px solid #f3f4f6}td.r{text-align:right}tr.alt td{background:#f9fafb!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}tr.tot td{background:#022847!important;color:#fff!important;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}tr.tot td.y{color:#fde047!important}.ftr{margin-top:16px;padding-top:8px;border-top:1px solid #e5e7eb;display:flex;justify-content:space-between;font-size:10px;color:#9ca3af}@media print{@page{margin:1cm;size:A4}}</style></head><body>
<h1>RESUMEN DE CIERRE — AGUAJE #${rc.aguaje?.numero} / ${rc.aguaje?.anio}</h1>
<div class="sub">Fecha de cierre: ${rc.fecha_cierre ? new Date(rc.fecha_cierre).toLocaleDateString('es-EC',{day:'2-digit',month:'long',year:'numeric'}) : '—'}${rc.notas?` · Notas: ${rc.notas}`:''} · Total general: <strong>$ ${fP(rc.total_general)}</strong></div>
<div class="cards"><div class="card nv"><div class="cl">Lbs recibidas</div><div class="cv">${fL(rc.total_lbs_recib)}</div></div><div class="card"><div class="cl">Lbs programadas</div><div class="cv">${fL(rc.total_lbs_prog)}</div></div><div class="card"><div class="cl">Despachos</div><div class="cv">${rc.total_despachos}</div></div><div class="card"><div class="cl">Clientes</div><div class="cv">${rc.por_cliente?.length || 0}</div></div></div>
<div class="ents"><div class="ent cm"><div class="el">CostaMarket</div><div class="ev">$ ${fP(rc.total_cm)}</div></div><div class="ent av"><div class="el">Avaloil</div><div class="ev">$ ${fP(rc.total_av)}</div></div><div class="ent pac"><div class="el">Pacific</div><div class="ev">$ ${fP(rc.total_pacific)}</div></div></div>
<div class="st">Detalle por cliente</div>
<table><thead><tr><th class="l">Cliente</th><th class="r">Lbs prog.</th><th class="r">Lbs recib.</th><th class="r">%</th><th class="r">Ingreso T.</th><th class="r">Utilidad</th><th class="r">CostaMarket</th><th class="r">Avaloil</th><th class="r">Pacific</th><th class="r">Total</th></tr></thead><tbody>
${(rc.por_cliente||[]).sort((a,b)=>b.lbs_recib-a.lbs_recib).map((c,i)=>{const p=c.lbs_prog>0?((c.lbs_recib/c.lbs_prog)*100).toFixed(1):0;const pc=parseFloat(p)>=95?'#15803d':parseFloat(p)>=85?'#d97706':'#dc2626';return`<tr class="${i%2?'alt':''}""><td style="font-weight:600">${c.nombre}</td><td class="r">${fL(c.lbs_prog)}</td><td class="r">${fL(c.lbs_recib)}</td><td class="r" style="color:${pc};font-weight:600">${p}%</td><td class="r">$${fP(c.ingreso_bruto)}</td><td class="r">$${fP(c.utilidad)}</td><td class="r">$${fP(c.total_cm)}</td><td class="r">$${fP(c.total_av)}</td><td class="r">$${fP(c.total_pacific)}</td><td class="r" style="font-weight:700">$${fP(c.total_general)}</td></tr>`}).join('')}
<tr class="tot"><td class="l">TOTAL</td><td class="r">${fL(rc.total_lbs_prog)}</td><td class="r">${fL(rc.total_lbs_recib)}</td><td class="r y">${rc.total_lbs_prog>0?((rc.total_lbs_recib/rc.total_lbs_prog)*100).toFixed(1):0}%</td><td class="r y">$${fP((rc.por_cliente||[]).reduce((s,c)=>s+c.ingreso_bruto,0))}</td><td class="r y">$${fP(rc.total_utilidad)}</td><td class="r y">$${fP(rc.total_cm)}</td><td class="r y">$${fP(rc.total_av)}</td><td class="r y">$${fP(rc.total_pacific)}</td><td class="r y">$${fP(rc.total_general)}</td></tr>
</tbody></table>
<div class="ftr"><div>CostaLogistics · Resumen de cierre</div><div>${new Date().toLocaleString('es-EC')}</div></div></body></html>`)
                        w.document.close()
                        setTimeout(() => { w.print(); w.addEventListener('afterprint', () => w.close()) }, 800)
                      }}
                        style={{ background: '#022847', color: '#fff', border: 'none', padding: '5px 14px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', fontWeight: '600' }}>
                        📄 Ver resumen
                      </button>
                      {!soloLectura && <button onClick={async e => {
                          e.stopPropagation()
                          await supabaseCL.from('aguajes').update({ estado: 'reabierto' }).eq('id', ag.id)
                          const { data } = await supabaseCL.from('aguajes').select('*').order('anio', { ascending: false }).order('numero', { ascending: false })
                          setTodosAguajes(data || [])
                          await cargarDatos()
                        }}
                        style={{ background: '#d97706', color: '#fff', border: 'none', padding: '5px 14px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', fontWeight: '600' }}>
                        🔓 Reabrir
                      </button>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {pasoGestor === 'validando' && (
          <div style={{ padding: '60px', textAlign: 'center', color: '#6b7280' }}>
            <div style={{ fontSize: '40px', marginBottom: '16px' }}>⏳</div>
            <div style={{ fontSize: '14px', color: '#022847' }}>Verificando condiciones de cierre...</div>
          </div>
        )}

        {pasoGestor === 'preview' && validaciones && (
          <div>
            {validaciones.errores.length > 0 && (
              <div style={{ background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '10px', padding: '16px', marginBottom: '16px' }}>
                <div style={{ fontSize: '14px', fontWeight: '700', color: '#dc2626', marginBottom: '10px' }}>❌ No se puede cerrar</div>
                {validaciones.errores.map((e, i) => (
                  <div key={i} style={{ marginBottom: '10px' }}>
                    <div style={{ fontSize: '12px', fontWeight: '600', color: '#dc2626', marginBottom: '4px' }}>{e.mensaje}</div>
                    {e.detalle?.map((d, di) => (
                      <div key={di} style={{ fontSize: '11px', padding: '3px 8px', background: '#fee2e2', borderRadius: '6px', marginBottom: '2px', display: 'flex', justifyContent: 'space-between' }}>
                        <span>{typeof d === 'string' ? d : `${d.fecha} · ${d.clientes?.nombre}`}</span>
                        {d.estado && <span style={{ color: '#dc2626' }}>{d.estado}</span>}
                      </div>
                    ))}
                  </div>
                ))}
                <button onClick={() => { setMostrandoGestor(false); setPasoGestor('lista') }}
                  style={{ width: '100%', background: '#fff', border: '1px solid #d1d5db', color: '#374151', padding: '9px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', marginTop: '8px' }}>
                  ← Volver y corregir
                </button>
              </div>
            )}
            {validaciones.advertencias.length > 0 && (
              <div style={{ background: '#fefce8', border: '1px solid #fde047', borderRadius: '10px', padding: '14px', marginBottom: '16px' }}>
                <div style={{ fontSize: '13px', fontWeight: '700', color: '#713f12', marginBottom: '6px' }}>⚠️ Advertencias</div>
                {validaciones.advertencias.map((a, i) => <div key={i} style={{ fontSize: '12px', color: '#713f12' }}>{a.mensaje}</div>)}
              </div>
            )}
            {validaciones.errores.length === 0 && resumenCierre && (
              <div>
                <div style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '10px', padding: '14px', marginBottom: '16px' }}>
                  <div style={{ fontSize: '13px', fontWeight: '700', color: '#15803d', marginBottom: '4px' }}>✅ Todo listo para cerrar</div>
                  <div style={{ fontSize: '12px', color: '#6b7280' }}>Revisá el resumen. Una vez cerrado no se puede editar.</div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
                  {[
                    { label: 'Lbs recibidas', value: fmtLbs(resumenCierre.total_lbs_recib), navy: true },
                    { label: `${resumenCierre.total_despachos} despachos · ${resumenCierre.por_cliente.length} clientes`, value: fmtN(resumenCierre.total_bins) + ' bins' },
                    { label: 'Utilidad neta', value: `$ ${fmt(resumenCierre.total_utilidad)}` },
                    { label: 'Total general', value: `$ ${fmt(resumenCierre.total_general)}`, yellow: true },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.navy ? '#022847' : m.yellow ? '#022847' : '#f9fafb', borderRadius: '10px', padding: '12px 14px' }}>
                      <div style={{ fontSize: '10px', color: m.navy || m.yellow ? '#B5D4F4' : '#9ca3af', marginBottom: '4px' }}>{m.label}</div>
                      <div style={{ fontSize: '15px', fontWeight: '700', color: m.yellow ? '#fde047' : m.navy ? '#fff' : '#022847' }}>{m.value}</div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px', marginBottom: '14px' }}>
                  {[
                    { label: 'CostaMarket', value: `$ ${fmt(resumenCierre.total_cm)}`, bg: '#022847', tc: '#fff', sc: '#B5D4F4' },
                    { label: 'Avaloil', value: `$ ${fmt(resumenCierre.total_av)}`, bg: '#064979', tc: '#fff', sc: '#B5D4F4' },
                    { label: 'Pacific', value: `$ ${fmt(resumenCierre.total_pacific)}`, bg: '#EAF3DE', tc: '#15803d', sc: '#6b7280' },
                  ].map((m, i) => (
                    <div key={i} style={{ background: m.bg, borderRadius: '8px', padding: '10px 12px' }}>
                      <div style={{ fontSize: '9px', color: m.sc, textTransform: 'uppercase', marginBottom: '3px' }}>{m.label}</div>
                      <div style={{ fontSize: '13px', fontWeight: '700', color: m.tc }}>{m.value}</div>
                    </div>
                  ))}
                </div>
                <div style={{ background: '#fff', borderRadius: '10px', border: '0.5px solid #e5e7eb', overflow: 'hidden', marginBottom: '14px' }}>
                  <div style={{ padding: '10px 14px', borderBottom: '0.5px solid #e5e7eb', fontSize: '11px', fontWeight: '600', color: '#022847' }}>Por cliente</div>
                  {resumenCierre.por_cliente.sort((a, b) => b.lbs_recib - a.lbs_recib).map((c, i) => {
                    const pct = c.lbs_prog > 0 ? ((c.lbs_recib / c.lbs_prog) * 100).toFixed(1) : 0
                    const pctColor = parseFloat(pct) >= 95 ? '#15803d' : parseFloat(pct) >= 85 ? '#d97706' : '#dc2626'
                    return (
                      <div key={i} style={{ padding: '10px 14px', borderBottom: '0.5px solid #f3f4f6', background: i % 2 === 0 ? '#fff' : '#f9fafb' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                          <span style={{ fontSize: '12px', fontWeight: '600', color: '#022847' }}>{c.nombre}</span>
                          <span style={{ fontSize: '12px', fontWeight: '700', color: '#022847' }}>$ {fmt(c.total_general)}</span>
                        </div>
                        <div style={{ display: 'flex', gap: '10px', fontSize: '10px', color: '#6b7280' }}>
                          <span>{fmtLbs(c.lbs_recib)} lbs</span>
                          <span style={{ color: pctColor, fontWeight: '600' }}>{pct}%</span>
                          <span>CM $ {fmt(c.total_cm)}</span>
                          <span>AV $ {fmt(c.total_av)}</span>
                          {c.total_pacific > 0 && <span>PAC $ {fmt(c.total_pacific)}</span>}
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }}>Notas de cierre (opcional)</label>
                  <textarea value={notasCierre} onChange={e => setNotasCierre(e.target.value)} rows={3}
                    placeholder="Observaciones del aguaje..."
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '12px', resize: 'vertical', fontFamily: 'inherit' }} />
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={() => { setPasoGestor('lista'); setResumenCierre(null); setValidaciones(null) }}
                    style={{ flex: 1, background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '10px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>Cancelar</button>
                  <button onClick={confirmarCierre} disabled={cargandoCierre}
                    style={{ flex: 2, background: cargandoCierre ? '#9ca3af' : '#dc2626', color: '#fff', border: 'none', padding: '10px', borderRadius: '8px', fontSize: '13px', cursor: cargandoCierre ? 'not-allowed' : 'pointer', fontWeight: '600' }}>
                    {cargandoCierre ? 'Cerrando...' : '🔒 Confirmar cierre'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {pasoGestor === 'nuevo' && (
          <div>
            {resumenCierre && (
              <div style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '10px', padding: '14px', marginBottom: '20px' }}>
                <div style={{ fontSize: '13px', fontWeight: '700', color: '#15803d' }}>✅ Aguaje #{resumenCierre.aguaje?.numero} cerrado</div>
                <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '4px' }}>El PDF se abrió para imprimir.</div>
              </div>
            )}
            <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', padding: '20px' }}>
              <div style={{ fontSize: '14px', fontWeight: '600', color: '#022847', marginBottom: '16px' }}>Crear nuevo aguaje</div>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }}>Número de aguaje</label>
                <input type="number" value={nuevoNumero} onChange={e => setNuevoNumero(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '18px', fontWeight: '700', color: '#022847' }} />
              </div>
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }}>Año</label>
                <div style={{ padding: '10px 12px', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: '8px', fontSize: '16px', fontWeight: '600', color: '#374151' }}>{new Date().getFullYear()}</div>
              </div>
              {resumenCierre && (
                <div style={{ background: '#f0f9ff', borderRadius: '8px', padding: '10px 12px', marginBottom: '16px', fontSize: '11px', color: '#0C447C' }}>
                  💡 Las tarifas del aguaje #{resumenCierre.aguaje?.numero} se copiarán automáticamente.
                </div>
              )}
              <button onClick={crearNuevoAguaje} disabled={cargandoCierre || !nuevoNumero}
                style={{ width: '100%', background: cargandoCierre || !nuevoNumero ? '#9ca3af' : '#0D6CB0', color: '#fff', border: 'none', padding: '12px', borderRadius: '8px', fontSize: '14px', cursor: 'pointer', fontWeight: '600' }}>
                {cargandoCierre ? 'Creando...' : `🚀 Crear aguaje #${nuevoNumero}`}
              </button>
            </div>
            {!resumenCierre && (
              <button onClick={() => setPasoGestor('lista')} style={{ width: '100%', background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '9px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', marginTop: '12px' }}>← Volver</button>
            )}
          </div>
        )}

      </div>
    </div>
  </div>
)}

      </div>
    </div>
  )
}
