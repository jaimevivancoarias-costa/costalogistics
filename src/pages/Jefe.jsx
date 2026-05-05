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
  const [liquidaciones, setLiquidaciones] = useState([])
  const [tarifas, setTarifas] = useState([])
  const [clientes, setClientes] = useState([])
  const [loading, setLoading] = useState(true)
  const [vista, setVista] = useState('despachos')
  const [editandoTarifa, setEditandoTarifa] = useState(null)
  const [tarifaValues, setTarifaValues] = useState({})
  const [notificaciones, setNotificaciones] = useState([])
  const [mostrandoNotif, setMostrandoNotif] = useState(false)

  // Dashboard states
  const [dashDespachos, setDashDespachos] = useState([])
  const [dashGuias, setDashGuias] = useState([])
  const [dashDTs, setDashDTs] = useState([])
  const [dashLiqs, setDashLiqs] = useState([])
  const [dashTarifas, setDashTarifas] = useState([])
  const [clienteSeleccionado, setClienteSeleccionado] = useState(null)
  const [fechaSeleccionada, setFechaSeleccionada] = useState(null)
  const [loadingDash, setLoadingDash] = useState(false)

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
        cargarLiquidaciones(aguaje.id),
        cargarTarifas(aguaje.id),
        cargarNotificaciones(aguaje.id),
        cargarDashboard(aguaje.id),
      ])
    }
    const { data: cl } = await supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre')
    setClientes(cl || [])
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
      const [{ data: guias }, { data: dts }, { data: liqs }, { data: tars }] = await Promise.all([
        supabaseCL.from('guias').select('*, fincas(id, nombre, zona), piscinas(numero)').in('despacho_id', ids),
        supabaseCL.from('despacho_transportistas').select('despacho_id, meta_entregado, sal_entregada, tipo').in('despacho_id', ids),
        supabaseCL.from('liquidacion_despacho').select('despacho_id, total_pagar, aprobada').in('despacho_id', ids),
        supabaseCL.from('tarifas_cliente_aguaje').select('*').eq('aguaje_id', aguajeId),
      ])
      setDashGuias(guias || [])
      setDashDTs(dts || [])
      setDashLiqs(liqs || [])
      setDashTarifas(tars || [])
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

  async function cargarLiquidaciones(aguajeId) {
    const { data: despachos } = await supabaseCL.from('despachos').select('*, clientes(id, nombre), gabarras(nombre)').eq('aguaje_id', aguajeId)
    const { data: tarifasData } = await supabaseCL.from('tarifas_cliente_aguaje').select('*, clientes(nombre)').eq('aguaje_id', aguajeId)
    const tarifaMap = {}
    tarifasData?.forEach(t => { tarifaMap[t.cliente_id] = t })
    const porCliente = {}
    despachos?.forEach(d => {
      const cid = d.cliente_id
      if (!cid) return
      if (!porCliente[cid]) porCliente[cid] = { cliente_id: cid, cliente: d.clientes?.nombre, despachos: [], lbs_programadas: 0, lbs_recibidas: 0 }
      porCliente[cid].despachos.push(d)
      porCliente[cid].lbs_programadas += d.lbs_programadas || 0
    })
    if (despachos?.length) {
      const { data: guias } = await supabaseCL.from('guias').select('despacho_id, lbs_recibidas, cliente_id').in('despacho_id', despachos.map(d => d.id))
      guias?.forEach(g => {
        const d = despachos.find(x => x.id === g.despacho_id)
        if (!d) return
        const cid = d.cliente_id
        if (porCliente[cid]) porCliente[cid].lbs_recibidas += g.lbs_recibidas || 0
      })
    }
    const result = Object.values(porCliente).map(c => {
      const tarifa = tarifaMap[c.cliente_id]
      const tarifa_t = tarifa?.tarifa_terrestre_usd_lb || 0
      const tarifa_m = tarifa?.tarifa_maritima_usd_lb || 0
      const ingreso_bruto = c.lbs_recibidas * tarifa_t
      const gastos_admin = ingreso_bruto * 0.01
      const lbs_maritimo_cm = c.despachos.filter(d => d.gabarras?.nombre && !d.gabarras.nombre.includes('PACIFIC')).reduce((s, d) => s + (d.lbs_recibidas || 0), 0)
      const lbs_maritimo_pac = c.despachos.filter(d => d.gabarras?.nombre?.includes('PACIFIC')).reduce((s, d) => s + (d.lbs_recibidas || 0), 0)
      const ingreso_maritimo_cm = lbs_maritimo_cm * tarifa_m
      const ingreso_maritimo_pac = lbs_maritimo_pac * tarifa_m
      const utilidad_neta = ingreso_bruto - gastos_admin
      const utilidad_cm = utilidad_neta * 0.5
      const utilidad_av = utilidad_neta * 0.5
      return { ...c, tarifa_t, tarifa_m, ingreso_bruto, gastos_admin, utilidad_neta, utilidad_cm, utilidad_av, ingreso_maritimo_cm, ingreso_maritimo_pac, total_cm: utilidad_cm + ingreso_maritimo_cm, total_av: utilidad_av, total_pac: ingreso_maritimo_pac, sin_tarifa: !tarifa }
    })
    setLiquidaciones(result)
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
    cargarLiquidaciones(aguajeActivo.id)
  }

  // ─── DASHBOARD COMPUTATIONS ───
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

  // Por cliente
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

  // Por fecha (para gráfica)
  const porFecha = dashDespachos.reduce((acc, d) => {
    const fecha = d.fecha
    if (!acc[fecha]) acc[fecha] = { fecha, lbs_prog: 0, lbs_recib: 0, clientes: [] }
    acc[fecha].lbs_prog += d.lbs_programadas || 0
    const guiasD = dashGuias.filter(g => g.despacho_id === d.id)
    acc[fecha].lbs_recib += guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
    if (d.clientes?.nombre && !acc[fecha].clientes.includes(d.clientes.nombre)) {
      acc[fecha].clientes.push(d.clientes.nombre)
    }
    return acc
  }, {})
  const fechas = Object.values(porFecha).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const maxLbs = Math.max(...fechas.map(f => Math.max(f.lbs_prog, f.lbs_recib)), 1)

  // Cliente seleccionado detalle
  const despachosCliente = clienteSeleccionado
    ? dashDespachos.filter(d => d.cliente_id === clienteSeleccionado)
    : []
  const tarifaCliente = dashTarifas.find(t => t.cliente_id === clienteSeleccionado)
  const clienteData = porCliente[clienteSeleccionado]

  // Fecha seleccionada detalle
  const despsFecha = fechaSeleccionada
    ? dashDespachos.filter(d => d.fecha === fechaSeleccionada)
    : []

  const COLORS = ['#0D6CB0', '#15803d', '#d97706', '#7c3aed', '#dc2626', '#0891b2', '#65a30d', '#ea580c']

  const fmt = n => n?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const fmtN = n => (n || 0).toLocaleString()
  const inp = { width: '100%', padding: '7px 9px', border: '1px solid #d1d5db', borderRadius: '7px', fontSize: '13px', background: '#fff', color: '#111827' }
  const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '3px', fontWeight: '500' }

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
              {notificaciones.length > 0 && (
                <span style={{ background: '#fff', color: '#dc2626', borderRadius: '20px', padding: '1px 6px', fontSize: '11px', fontWeight: '700' }}>{notificaciones.length}</span>
              )}
            </button>
            {mostrandoNotif && (
              <div style={{ position: 'absolute', right: 0, top: '40px', background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', boxShadow: '0 4px 20px rgba(0,0,0,0.12)', width: '340px', zIndex: 100 }}>
                <div style={{ padding: '12px 16px', borderBottom: '0.5px solid #e5e7eb', fontWeight: '600', fontSize: '13px', color: '#111827' }}>Liquidaciones pendientes</div>
                {notificaciones.length === 0 ? (
                  <div style={{ padding: '20px', textAlign: 'center', color: '#6b7280', fontSize: '13px' }}>No hay liquidaciones pendientes</div>
                ) : notificaciones.map((n, i) => (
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
            { id: 'tarifas', label: 'Tarifas' },
            { id: 'catalogos', label: 'Base de datos' },
            { id: 'dashboard', label: 'Dashboard' },
          ].map(tab => (
            <button key={tab.id} onClick={() => setVista(tab.id)}
              style={{ padding: '8px 16px', borderRadius: '8px', border: '0.5px solid #e5e7eb', fontSize: '13px', cursor: 'pointer', fontWeight: vista === tab.id ? '500' : '400', background: vista === tab.id ? '#022847' : '#fff', color: vista === tab.id ? '#fff' : '#374151' }}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* DESPACHOS */}
        {vista === 'despachos' && aguajeActivo && (
          <>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
              <button onClick={() => navigate(`/nuevo-despacho?aguaje=${aguajeActivo.id}`)}
                style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>
                + Nuevo despacho
              </button>
            </div>
            <TablaDespachos aguajeId={aguajeActivo.id} />
          </>
        )}

        {/* LIQUIDACION */}
        {vista === 'liquidacion' && (
          <>
            {loading ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Cargando...</div>
            ) : liquidaciones.length === 0 ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>No hay despachos en este aguaje.</div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
                  {[
                    { label: 'Ingreso bruto total', value: `$${fmt(liquidaciones.reduce((s, l) => s + l.ingreso_bruto, 0))}` },
                    { label: 'Total CostaMarket', value: `$${fmt(liquidaciones.reduce((s, l) => s + l.total_cm, 0))}` },
                    { label: 'Total Avaloil', value: `$${fmt(liquidaciones.reduce((s, l) => s + l.total_av, 0))}` },
                    { label: 'Total Pacific', value: `$${fmt(liquidaciones.reduce((s, l) => s + l.total_pac, 0))}` },
                  ].map((m, i) => (
                    <div key={i} style={{ background: '#fff', borderRadius: '10px', padding: '14px 16px', border: '0.5px solid #e5e7eb' }}>
                      <div style={{ fontSize: '11px', color: '#6b7280', marginBottom: '4px' }}>{m.label}</div>
                      <div style={{ fontSize: '20px', fontWeight: '500', color: '#111827' }}>{m.value}</div>
                    </div>
                  ))}
                </div>
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['Cliente', 'Lbs prog.', 'Lbs recib.', 'Tarifa T.', 'Ingreso bruto', 'Admin 1%', 'Utilidad neta', 'CM 50%', 'AV 50%', 'Marít. CM', 'Marít. PAC', 'Total CM', 'Total AV', 'Total PAC'].map((h, i) => (
                          <th key={i} style={{ padding: '10px 10px', textAlign: i === 0 ? 'left' : 'right', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {liquidaciones.map((l, i) => (
                        <tr key={i} style={{ borderBottom: '0.5px solid #f3f4f6' }}>
                          <td style={{ padding: '10px 10px', fontWeight: '500' }}>
                            {l.cliente}
                            {l.sin_tarifa && <span style={{ marginLeft: '6px', background: '#fef2f2', color: '#991b1b', fontSize: '10px', padding: '1px 6px', borderRadius: '10px' }}>sin tarifa</span>}
                          </td>
                          {[l.lbs_programadas.toLocaleString(), l.lbs_recibidas.toLocaleString(), `$${l.tarifa_t.toFixed(4)}`, `$${fmt(l.ingreso_bruto)}`, `$${fmt(l.gastos_admin)}`, `$${fmt(l.utilidad_neta)}`, `$${fmt(l.utilidad_cm)}`, `$${fmt(l.utilidad_av)}`, `$${fmt(l.ingreso_maritimo_cm)}`, `$${fmt(l.ingreso_maritimo_pac)}`, `$${fmt(l.total_cm)}`, `$${fmt(l.total_av)}`, `$${fmt(l.total_pac)}`].map((val, j) => (
                            <td key={j} style={{ padding: '10px 10px', textAlign: 'right', color: '#374151' }}>{val}</td>
                          ))}
                        </tr>
                      ))}
                      <tr style={{ background: '#f9fafb', fontWeight: '500' }}>
                        <td style={{ padding: '10px 10px' }}>Total</td>
                        {[liquidaciones.reduce((s, l) => s + l.lbs_programadas, 0).toLocaleString(), liquidaciones.reduce((s, l) => s + l.lbs_recibidas, 0).toLocaleString(), '', `$${fmt(liquidaciones.reduce((s, l) => s + l.ingreso_bruto, 0))}`, `$${fmt(liquidaciones.reduce((s, l) => s + l.gastos_admin, 0))}`, `$${fmt(liquidaciones.reduce((s, l) => s + l.utilidad_neta, 0))}`, `$${fmt(liquidaciones.reduce((s, l) => s + l.utilidad_cm, 0))}`, `$${fmt(liquidaciones.reduce((s, l) => s + l.utilidad_av, 0))}`, `$${fmt(liquidaciones.reduce((s, l) => s + l.ingreso_maritimo_cm, 0))}`, `$${fmt(liquidaciones.reduce((s, l) => s + l.ingreso_maritimo_pac, 0))}`, `$${fmt(liquidaciones.reduce((s, l) => s + l.total_cm, 0))}`, `$${fmt(liquidaciones.reduce((s, l) => s + l.total_av, 0))}`, `$${fmt(liquidaciones.reduce((s, l) => s + l.total_pac, 0))}`].map((val, j) => (
                          <td key={j} style={{ padding: '10px 10px', textAlign: 'right' }}>{val}</td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        {/* TARIFAS */}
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
                  {['Cliente', 'Tarifa terrestre', 'Tarifa marítima', ''].map((h, i) => (
                    <th key={i} style={{ padding: '10px 16px', textAlign: 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tarifas.map(t => (
                  <tr key={t.id} style={{ borderBottom: '0.5px solid #f3f4f6' }}>
                    <td style={{ padding: '10px 16px', fontWeight: '500' }}>{t.clientes?.nombre}</td>
                    {editandoTarifa === t.id ? (
                      <>
                        <td style={{ padding: '8px 16px' }}><input type="number" style={{ ...inp, width: '120px' }} value={tarifaValues.terrestre} onChange={e => setTarifaValues(v => ({ ...v, terrestre: e.target.value }))} /></td>
                        <td style={{ padding: '8px 16px' }}><input type="number" style={{ ...inp, width: '120px' }} value={tarifaValues.maritima} onChange={e => setTarifaValues(v => ({ ...v, maritima: e.target.value }))} /></td>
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
                          <button onClick={() => { setEditandoTarifa(t.id); setTarifaValues({ terrestre: t.tarifa_terrestre_usd_lb, maritima: t.tarifa_maritima_usd_lb }) }}
                            style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}>Editar</button>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* CATALOGOS */}
        {vista === 'catalogos' && <CatalogosInline />}

        {/* DASHBOARD */}
        {vista === 'dashboard' && (
          <div>
            {loadingDash ? (
              <div style={{ padding: '60px', textAlign: 'center', color: '#6b7280' }}>Cargando dashboard...</div>
            ) : (
              <>
                {/* Métricas principales */}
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

                {/* Segunda fila */}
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

                {/* Gráficas y clientes */}
                <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: '16px', marginBottom: '20px' }}>

                  {/* Lista clientes */}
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
                          <div key={i}
                            onClick={() => setClienteSeleccionado(isSelected ? null : c.id)}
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

                  {/* Gráfica cumplimiento */}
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
                          <div style={{ background: '#f3f4f6', borderRadius: '6px', height: '8px', position: 'relative' }}>
                            <div style={{ background: barColor, height: '8px', borderRadius: '6px', width: `${pctBar}%`, transition: 'width 0.4s ease' }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Gráfica por fecha */}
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

                {/* Panel detalle fecha */}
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
                              <div>
                                <div style={{ fontSize: '10px', color: '#9ca3af' }}>Prog.</div>
                                <div style={{ fontSize: '13px', fontWeight: '500' }}>{fmtN(d.lbs_programadas)}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: '10px', color: '#9ca3af' }}>Recib.</div>
                                <div style={{ fontSize: '13px', fontWeight: '500', color: lbsRecib > 0 ? '#15803d' : '#9ca3af' }}>{lbsRecib > 0 ? fmtN(lbsRecib) : '—'}</div>
                              </div>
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

                {/* Panel detalle cliente */}
                {clienteSeleccionado && clienteData && (
                  <div id="print-cliente" style={{ background: '#fff', borderRadius: '14px', border: '0.5px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                      {/* Header impresión - solo visible al imprimir */}
                      <div style={{ display: 'none' }} id="print-header">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', paddingBottom: '16px', borderBottom: '2px solid #022847' }}>
                          <img src="/logo-costalogistics.png" style={{ height: '45px' }} alt="CostaLogistics" />
                          <div style={{ textAlign: 'center' }}>
                            <div style={{ fontSize: '15px', fontWeight: '700', color: '#022847' }}>SERVICIO DE LOGÍSTICA</div>
                            <div style={{ fontSize: '13px', color: '#374151' }}>AGUAJE #{aguajeActivo?.numero} / {aguajeActivo?.anio}</div>
                          </div>
                          <img src="/logo-avaloil.png" style={{ height: '45px' }} alt="Avaloil" onError={e => e.target.style.display='none'} />
                        </div>
                      </div>
                      <div style={{ padding: '16px 20px', borderBottom: '0.5px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f9fafb' }}>
                      <div>
                        <div style={{ fontSize: '15px', fontWeight: '700', color: '#022847' }}>{clienteData.nombre}</div>
                        <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '2px' }}>
                          Tarifa T: ${tarifaCliente?.tarifa_terrestre_usd_lb?.toFixed(4) || '—'}/lb · Tarifa M: ${tarifaCliente?.tarifa_maritima_usd_lb?.toFixed(4) || '—'}/lb
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button onClick={() => {
                          const printContent = document.getElementById('print-cliente')
                          const w = window.open('', '_blank')
                          w.document.write(`
                            <html><head><title>Reporte ${clienteData.nombre}</title>
                            <style>
                              body { font-family: Arial, sans-serif; padding: 30px; color: #111827; }
                              table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 20px; }
                              th { background: #022847; color: #fff; padding: 6px 8px; text-align: left; font-size: 10px; }
                              th.r { text-align: right; }
                              td { padding: 5px 8px; border-bottom: 0.5px solid #e5e7eb; font-size: 11px; }
                              td.r { text-align: right; }
                              .tot { background: #022847; color: #fff; font-weight: 700; }
                              .tot td { padding: 7px 8px; }
                              .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; border-bottom: 2px solid #022847; padding-bottom: 16px; }
                              .card { background: #f9fafb; border: 0.5px solid #e5e7eb; border-radius: 8px; padding: 10px 14px; display: inline-block; margin-right: 10px; margin-bottom: 16px; }
                              .label { font-size: 9px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; }
                              .val { font-size: 16px; font-weight: 700; color: #022847; }
                              .section { font-size: 12px; font-weight: 700; color: #022847; text-transform: uppercase; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; margin: 16px 0 8px; }
                              .sub-date { font-size: 11px; font-weight: 700; color: #374151; margin: 12px 0 6px; background: #f3f4f6; padding: 5px 8px; border-radius: 4px; }
                              @media print { body { padding: 20px; } }
                            </style>
                            </head><body>${printContent.innerHTML}</body></html>
                          `)
                          w.document.close()
                          w.print()
                        }}
                          style={{ background: '#022847', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>
                          🖨 Imprimir PDF
                        </button>
                        <button onClick={() => setClienteSeleccionado(null)}
                          style={{ background: 'none', border: '1px solid #e5e7eb', color: '#6b7280', padding: '6px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
                          ✕ Cerrar
                        </button>
                      </div>
                  
                    {/* Métricas cliente */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0', borderBottom: '0.5px solid #f3f4f6' }}>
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

                    {/* Tabla despachos cliente */}
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                        <thead>
                          <tr style={{ background: '#f9fafb' }}>
                            {['Fecha', 'Finca', 'Lbs prog.', 'Lbs recib.', 'Dif.', 'Bins', 'Meta (kg)', 'Tarifa T.', 'Total T.', 'Estado'].map((h, i) => (
                              <th key={i} style={{ padding: '9px 12px', textAlign: i > 1 ? 'right' : 'left', fontWeight: '500', color: '#6b7280', fontSize: '11px', borderBottom: '0.5px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {despachosCliente.map((d, i) => {
                            const guiasD = dashGuias.filter(g => g.despacho_id === d.id)
                            const dtsD = dashDTs.filter(dt => dt.despacho_id === d.id)
                            const lbsR = guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
                            const bins = guiasD.reduce((s, g) => s + (g.bins || 0), 0)
                            const meta = dtsD.reduce((s, dt) => s + (dt.meta_entregado || 0), 0)
                            const dif = lbsR - (d.lbs_programadas || 0)
                            const totalT = lbsR * (tarifaCliente?.tarifa_terrestre_usd_lb || 0)
                            return (
                              <tr key={i} style={{ borderBottom: '0.5px solid #f3f4f6', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                                <td style={{ padding: '9px 12px', color: '#374151' }}>{d.fecha}</td>
                                <td style={{ padding: '9px 12px', color: '#374151' }}>{d.fincas?.nombre}{d.piscinas?.numero ? ` P.${d.piscinas.numero}` : ''}</td>
                                <td style={{ padding: '9px 12px', textAlign: 'right' }}>{fmtN(d.lbs_programadas)}</td>
                                <td style={{ padding: '9px 12px', textAlign: 'right', fontWeight: '500' }}>{lbsR > 0 ? fmtN(lbsR) : '—'}</td>
                                <td style={{ padding: '9px 12px', textAlign: 'right', fontWeight: '500', color: dif >= 0 ? '#15803d' : '#dc2626' }}>{lbsR > 0 ? `${dif >= 0 ? '+' : ''}${fmtN(dif)}` : '—'}</td>
                                <td style={{ padding: '9px 12px', textAlign: 'right' }}>{bins}</td>
                                <td style={{ padding: '9px 12px', textAlign: 'right' }}>{meta}</td>
                                <td style={{ padding: '9px 12px', textAlign: 'right', color: '#6b7280' }}>${tarifaCliente?.tarifa_terrestre_usd_lb?.toFixed(4) || '—'}</td>
                                <td style={{ padding: '9px 12px', textAlign: 'right', fontWeight: '600', color: '#022847' }}>{lbsR > 0 ? `$${fmt(totalT)}` : '—'}</td>
                                <td style={{ padding: '9px 12px' }}>
                                  <span style={{ fontSize: '10px', padding: '2px 7px', borderRadius: '20px', background: d.estado === 'finalizado' ? '#EAF3DE' : d.estado === 'despachado' ? '#FAEEDA' : '#E6F1FB', color: d.estado === 'finalizado' ? '#27500A' : d.estado === 'despachado' ? '#633806' : '#0C447C' }}>
                                    {d.estado}
                                  </span>
                                </td>
                              </tr>
                            )
                          })}
                          <tr style={{ background: '#022847' }}>
                            <td style={{ padding: '10px 12px', color: '#fff', fontWeight: '600' }} colSpan={2}>Total</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#B5D4F4', fontWeight: '600' }}>{fmtN(clienteData.lbs_prog)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>{fmtN(clienteData.lbs_recib)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: clienteData.lbs_recib >= clienteData.lbs_prog ? '#86efac' : '#fca5a5', fontWeight: '600' }}>
                              {clienteData.lbs_recib - clienteData.lbs_prog >= 0 ? '+' : ''}{fmtN(clienteData.lbs_recib - clienteData.lbs_prog)}
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#B5D4F4', fontWeight: '600' }}>{fmtN(clienteData.bins)}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#B5D4F4', fontWeight: '600' }}>{fmtN(clienteData.meta)}</td>
                            <td style={{ padding: '10px 12px' }} />
                            <td style={{ padding: '10px 12px', textAlign: 'right', color: '#fff', fontWeight: '700' }}>${fmt(clienteData.lbs_recib * (tarifaCliente?.tarifa_terrestre_usd_lb || 0))}</td>
                            <td style={{ padding: '10px 12px' }} />
                          </tr>
                        </tbody>
                      </table>
                    </div>
                        {/* Liquidacion del cliente */}
                          <div style={{ padding: '16px 20px', borderTop: '0.5px solid #f3f4f6' }}>
                            <div style={{ fontSize: '12px', fontWeight: '600', color: '#713f12', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>
                              Detalle de guías por fecha
                            </div>
                            {despachosCliente.map((d, ri) => {
                              const guiasD = dashGuias.filter(g => g.despacho_id === d.id)
                              const lbsRD = guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
                              const totalT = lbsRD * (tarifaCliente?.tarifa_terrestre_usd_lb || 0)
                              return (
                                <div key={ri} style={{ marginBottom: '16px' }}>
                                  <div style={{ fontSize: '11px', fontWeight: '600', color: '#374151', marginBottom: '6px', padding: '5px 8px', background: '#f3f4f6', borderRadius: '6px', display: 'flex', gap: '16px' }}>
                                    <span>{d.fecha} — {d.fincas?.nombre}{d.piscinas?.numero ? ` P.${d.piscinas.numero}` : ''}</span>
                                    <span style={{ color: '#0369a1' }}>{fmtN(lbsRD)} lbs</span>
                                    <span style={{ color: '#15803d', fontWeight: '700' }}>${fmt(totalT)}</span>
                                  </div>
                                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                                    <thead>
                                      <tr style={{ background: '#f9fafb' }}>
                                        {['No. Guia', 'Finca / Piscina', 'Lbs prog.', 'Lbs recib.', 'Dif.', 'Bins', 'Meta', 'Total USD'].map((h, i) => (
                                          <th key={i} style={{ padding: '6px 8px', textAlign: i > 1 ? 'right' : 'left', fontWeight: '500', color: '#6b7280', fontSize: '10px', borderBottom: '0.5px solid #e5e7eb' }}>{h}</th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {guiasD.map((g, gi) => {
                                        const total = (g.lbs_recibidas || 0) * (tarifaCliente?.tarifa_terrestre_usd_lb || 0)
                                        const dif = (g.lbs_recibidas || 0) - (g.lbs_programadas || 0)
                                        return (
                                          <tr key={gi} style={{ borderBottom: '0.5px solid #f9fafb', background: gi % 2 === 0 ? '#fff' : '#fafafa' }}>
                                            <td style={{ padding: '5px 8px', fontWeight: '600', color: '#0369a1' }}>#{g.numero_guia}</td>
                                            <td style={{ padding: '5px 8px' }}>{g.fincas?.nombre}{g.piscinas?.numero ? ` P.${g.piscinas.numero}` : ''}</td>
                                            <td style={{ padding: '5px 8px', textAlign: 'right' }}>{fmtN(g.lbs_programadas)}</td>
                                            <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: '500' }}>{fmtN(g.lbs_recibidas)}</td>
                                            <td style={{ padding: '5px 8px', textAlign: 'right', color: dif >= 0 ? '#15803d' : '#dc2626', fontWeight: '500' }}>{dif >= 0 ? '+' : ''}{fmtN(dif)}</td>
                                            <td style={{ padding: '5px 8px', textAlign: 'right' }}>{g.bins}</td>
                                            <td style={{ padding: '5px 8px', textAlign: 'right' }}>{g.meta_entregado || 0}</td>
                                            <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: '600', color: '#022847' }}>${fmt(total)}</td>
                                          </tr>
                                        )
                                      })}
                                      <tr style={{ background: '#064979' }}>
                                        <td colSpan={2} style={{ padding: '6px 8px', color: '#B5D4F4', fontSize: '11px', fontWeight: '600' }}>Subtotal {d.fecha}</td>
                                        <td style={{ padding: '6px 8px', textAlign: 'right', color: '#B5D4F4', fontSize: '11px' }}>{fmtN(d.lbs_programadas)}</td>
                                        <td style={{ padding: '6px 8px', textAlign: 'right', color: '#fff', fontSize: '11px', fontWeight: '700' }}>{fmtN(lbsRD)}</td>
                                        <td style={{ padding: '6px 8px', textAlign: 'right', color: lbsRD >= d.lbs_programadas ? '#86efac' : '#fca5a5', fontSize: '11px' }}>{lbsRD - d.lbs_programadas >= 0 ? '+' : ''}{fmtN(lbsRD - d.lbs_programadas)}</td>
                                        <td colSpan={2} style={{ padding: '6px 8px' }} />
                                        <td style={{ padding: '6px 8px', textAlign: 'right', color: '#fff', fontSize: '11px', fontWeight: '700' }}>${fmt(totalT)}</td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </div>
                              )
                            })}
          
                            {/* Total general */}
                            <div style={{ background: '#022847', borderRadius: '10px', padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px' }}>
                              <div style={{ color: '#B5D4F4', fontSize: '13px' }}>Total {clienteData.nombre} — Aguaje #{aguajeActivo?.numero}</div>
                              <div style={{ display: 'flex', gap: '24px' }}>
                                <div style={{ textAlign: 'right' }}>
                                  <div style={{ fontSize: '10px', color: '#B5D4F4' }}>Lbs recibidas</div>
                                  <div style={{ fontSize: '16px', fontWeight: '700', color: '#fff' }}>{fmtN(clienteData.lbs_recib)}</div>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                  <div style={{ fontSize: '10px', color: '#B5D4F4' }}>Total logística</div>
                                  <div style={{ fontSize: '20px', fontWeight: '700', color: '#fff' }}>${fmt(clienteData.lbs_recib * (tarifaCliente?.tarifa_terrestre_usd_lb || 0))}</div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
                     
