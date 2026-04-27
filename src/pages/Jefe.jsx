import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useNavigate } from 'react-router-dom'
import TablaDespachos from '../components/TablaDespachos'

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
      ])
    }
    const { data: cl } = await supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre')
    setClientes(cl || [])
    setLoading(false)
  }

  async function cargarNotificaciones(aguajeId) {
    const { data: despachos } = await supabaseCL
      .from('despachos')
      .select('id, clientes(nombre), fecha')
      .eq('aguaje_id', aguajeId)

    if (!despachos?.length) { setNotificaciones([]); return }

    const { data: guias } = await supabaseCL
      .from('guias')
      .select('id, numero_guia, despacho_id')
      .in('despacho_id', despachos.map(d => d.id))

    if (!guias?.length) { setNotificaciones([]); return }

    const { data: liqs } = await supabaseCL
      .from('liquidacion_guias')
      .select('id, guia_id, total_pagar, aprobada')
      .in('guia_id', guias.map(g => g.id))
      .eq('aprobada', false)

    if (!liqs?.length) { setNotificaciones([]); return }

    const notifs = liqs.map(l => {
      const guia = guias.find(g => g.id === l.guia_id)
      const despacho = despachos.find(d => d.id === guia?.despacho_id)
      return {
        liq_id: l.id,
        despacho_id: guia?.despacho_id,
        guia_numero: guia?.numero_guia,
        cliente: despacho?.clientes?.nombre,
        fecha: despacho?.fecha,
        total_pagar: l.total_pagar,
      }
    })
    setNotificaciones(notifs)
  }

  async function aprobarLiquidacion(liqId) {
    // Aprobar la liquidacion
    await supabaseCL.from('liquidacion_guias').update({
      aprobada: true,
      aprobada_por: perfil?.id,
      aprobada_at: new Date().toISOString(),
    }).eq('id', liqId)
  
    // Buscar el despacho_id desde notificaciones
    const notif = notificaciones.find(n => n.liq_id === liqId)
    if (notif?.despacho_id) {
      // Buscar todas las guias del despacho
      const { data: guiasDespacho } = await supabaseCL
        .from('guias')
        .select('id')
        .eq('despacho_id', notif.despacho_id)
  
      if (guiasDespacho?.length) {
        // Verificar si quedan liquidaciones sin aprobar
        const { data: pendientes } = await supabaseCL
          .from('liquidacion_guias')
          .select('id')
          .in('guia_id', guiasDespacho.map(g => g.id))
          .eq('aprobada', false)
  
        if (!pendientes?.length) {
          await supabaseCL.from('despachos')
            .update({ estado: 'finalizado' })
            .eq('id', notif.despacho_id)
        }
      }
    }
  
    await cargarNotificaciones(aguajeActivo.id)
    await cargarDatos()
  }

  async function cargarLiquidaciones(aguajeId) {
    const { data: despachos } = await supabaseCL
      .from('despachos')
      .select('*, clientes(id, nombre), gabarras(nombre)')
      .eq('aguaje_id', aguajeId)

    const { data: tarifasData } = await supabaseCL
      .from('tarifas_cliente_aguaje')
      .select('*, clientes(nombre)')
      .eq('aguaje_id', aguajeId)

    const tarifaMap = {}
    tarifasData?.forEach(t => { tarifaMap[t.cliente_id] = t })

    const porCliente = {}
    despachos?.forEach(d => {
      const cid = d.cliente_id
      if (!cid) return
      if (!porCliente[cid]) porCliente[cid] = {
        cliente_id: cid,
        cliente: d.clientes?.nombre,
        despachos: [],
        lbs_programadas: 0,
        lbs_recibidas: 0,
      }
      porCliente[cid].despachos.push(d)
      porCliente[cid].lbs_programadas += d.lbs_programadas || 0
    })

    if (despachos?.length) {
      const { data: guias } = await supabaseCL
        .from('guias')
        .select('despacho_id, lbs_recibidas, cliente_id')
        .in('despacho_id', despachos.map(d => d.id))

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

      const lbs_maritimo_cm = c.despachos
        .filter(d => d.gabarras?.nombre && !d.gabarras.nombre.includes('PACIFIC'))
        .reduce((s, d) => s + (d.lbs_recibidas || 0), 0)
      const lbs_maritimo_pac = c.despachos
        .filter(d => d.gabarras?.nombre?.includes('PACIFIC'))
        .reduce((s, d) => s + (d.lbs_recibidas || 0), 0)

      const ingreso_maritimo_cm = lbs_maritimo_cm * tarifa_m
      const ingreso_maritimo_pac = lbs_maritimo_pac * tarifa_m
      const utilidad_neta = ingreso_bruto - gastos_admin
      const utilidad_cm = utilidad_neta * 0.5
      const utilidad_av = utilidad_neta * 0.5

      return {
        ...c, tarifa_t, tarifa_m,
        ingreso_bruto, gastos_admin,
        utilidad_neta, utilidad_cm, utilidad_av,
        ingreso_maritimo_cm, ingreso_maritimo_pac,
        total_cm: utilidad_cm + ingreso_maritimo_cm,
        total_av: utilidad_av,
        total_pac: ingreso_maritimo_pac,
        sin_tarifa: !tarifa,
      }
    })

    setLiquidaciones(result)
  }

  async function cargarTarifas(aguajeId) {
    const { data } = await supabaseCL
      .from('tarifas_cliente_aguaje')
      .select('*, clientes(nombre)')
      .eq('aguaje_id', aguajeId)
      .order('created_at')
    setTarifas(data || [])
  }

  async function guardarTarifa(tarifa) {
    if (tarifa.id) {
      await supabaseCL.from('tarifas_cliente_aguaje').update({
        tarifa_terrestre_usd_lb: parseFloat(tarifaValues.terrestre),
        tarifa_maritima_usd_lb: parseFloat(tarifaValues.maritima) || 0,
      }).eq('id', tarifa.id)
    } else {
      await supabaseCL.from('tarifas_cliente_aguaje').insert({
        aguaje_id: aguajeActivo.id,
        cliente_id: tarifaValues.cliente_id,
        tarifa_terrestre_usd_lb: parseFloat(tarifaValues.terrestre),
        tarifa_maritima_usd_lb: parseFloat(tarifaValues.maritima) || 0,
      })
    }
    setEditandoTarifa(null)
    cargarTarifas(aguajeActivo.id)
    cargarLiquidaciones(aguajeActivo.id)
  }

  const fmt = n => n?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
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

          {/* Notificaciones */}
          <div style={{ position: 'relative' }}>
            <button onClick={() => setMostrandoNotif(n => !n)}
              style={{ background: notificaciones.length > 0 ? '#dc2626' : '#064979', border: 'none', color: '#fff', padding: '5px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
              🔔
              {notificaciones.length > 0 && (
                <span style={{ background: '#fff', color: '#dc2626', borderRadius: '20px', padding: '1px 6px', fontSize: '11px', fontWeight: '700' }}>
                  {notificaciones.length}
                </span>
              )}
            </button>

            {mostrandoNotif && (
              <div style={{ position: 'absolute', right: 0, top: '40px', background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', boxShadow: '0 4px 20px rgba(0,0,0,0.12)', width: '340px', zIndex: 100 }}>
                <div style={{ padding: '12px 16px', borderBottom: '0.5px solid #e5e7eb', fontWeight: '600', fontSize: '13px', color: '#111827' }}>
                  Liquidaciones pendientes de aprobación
                </div>
                {notificaciones.length === 0 ? (
                  <div style={{ padding: '20px', textAlign: 'center', color: '#6b7280', fontSize: '13px' }}>
                    No hay liquidaciones pendientes
                  </div>
                ) : (
                  notificaciones.map((n, i) => (
                    <div key={i} style={{ padding: '12px 16px', borderBottom: '0.5px solid #f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontSize: '13px', fontWeight: '500', color: '#111827' }}>Guía #{n.guia_numero}</div>
                        <div style={{ fontSize: '11px', color: '#6b7280' }}>{n.cliente} · {n.fecha}</div>
                        <div style={{ fontSize: '12px', color: '#15803d', fontWeight: '500' }}>${(n.total_pagar || 0).toFixed(2)}</div>
                      </div>
                      <button onClick={() => aprobarLiquidacion(n.liq_id)}
                        style={{ background: '#15803d', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer', fontWeight: '500', whiteSpace: 'nowrap' }}>
                        ✓ Aprobar
                      </button>
                    </div>
                  ))
                )}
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
          ].map(tab => (
            <button key={tab.id} onClick={() => setVista(tab.id)}
              style={{ padding: '8px 16px', borderRadius: '8px', border: '0.5px solid #e5e7eb', fontSize: '13px', cursor: 'pointer', fontWeight: vista === tab.id ? '500' : '400', background: vista === tab.id ? '#022847' : '#fff', color: vista === tab.id ? '#fff' : '#374151' }}>
              {tab.label}
            </button>
          ))}
        </div>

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
                          {[
                            l.lbs_programadas.toLocaleString(),
                            l.lbs_recibidas.toLocaleString(),
                            `$${l.tarifa_t.toFixed(4)}`,
                            `$${fmt(l.ingreso_bruto)}`,
                            `$${fmt(l.gastos_admin)}`,
                            `$${fmt(l.utilidad_neta)}`,
                            `$${fmt(l.utilidad_cm)}`,
                            `$${fmt(l.utilidad_av)}`,
                            `$${fmt(l.ingreso_maritimo_cm)}`,
                            `$${fmt(l.ingreso_maritimo_pac)}`,
                            `$${fmt(l.total_cm)}`,
                            `$${fmt(l.total_av)}`,
                            `$${fmt(l.total_pac)}`,
                          ].map((val, j) => (
                            <td key={j} style={{ padding: '10px 10px', textAlign: 'right', color: '#374151' }}>{val}</td>
                          ))}
                        </tr>
                      ))}
                      <tr style={{ background: '#f9fafb', fontWeight: '500' }}>
                        <td style={{ padding: '10px 10px' }}>Total</td>
                        {[
                          liquidaciones.reduce((s, l) => s + l.lbs_programadas, 0).toLocaleString(),
                          liquidaciones.reduce((s, l) => s + l.lbs_recibidas, 0).toLocaleString(),
                          '',
                          `$${fmt(liquidaciones.reduce((s, l) => s + l.ingreso_bruto, 0))}`,
                          `$${fmt(liquidaciones.reduce((s, l) => s + l.gastos_admin, 0))}`,
                          `$${fmt(liquidaciones.reduce((s, l) => s + l.utilidad_neta, 0))}`,
                          `$${fmt(liquidaciones.reduce((s, l) => s + l.utilidad_cm, 0))}`,
                          `$${fmt(liquidaciones.reduce((s, l) => s + l.utilidad_av, 0))}`,
                          `$${fmt(liquidaciones.reduce((s, l) => s + l.ingreso_maritimo_cm, 0))}`,
                          `$${fmt(liquidaciones.reduce((s, l) => s + l.ingreso_maritimo_pac, 0))}`,
                          `$${fmt(liquidaciones.reduce((s, l) => s + l.total_cm, 0))}`,
                          `$${fmt(liquidaciones.reduce((s, l) => s + l.total_av, 0))}`,
                          `$${fmt(liquidaciones.reduce((s, l) => s + l.total_pac, 0))}`,
                        ].map((val, j) => (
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
                  <div>
                    <label style={lbl}>Cliente</label>
                    <select style={inp} value={tarifaValues.cliente_id} onChange={e => setTarifaValues(v => ({ ...v, cliente_id: e.target.value }))}>
                      <option value="">Seleccionar...</option>
                      {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={lbl}>Tarifa terrestre (USD/lb)</label>
                    <input type="number" style={inp} value={tarifaValues.terrestre} onChange={e => setTarifaValues(v => ({ ...v, terrestre: e.target.value }))} placeholder="ej. 0.07" />
                  </div>
                  <div>
                    <label style={lbl}>Tarifa marítima (USD/lb)</label>
                    <input type="number" style={inp} value={tarifaValues.maritima} onChange={e => setTarifaValues(v => ({ ...v, maritima: e.target.value }))} placeholder="ej. 0.02" />
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button onClick={() => guardarTarifa({})}
                      style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>Guardar</button>
                    <button onClick={() => setEditandoTarifa(null)}
                      style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '8px 10px', borderRadius: '7px', fontSize: '12px', cursor: 'pointer' }}>✕</button>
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
                        <td style={{ padding: '8px 16px' }}>
                          <input type="number" style={{ ...inp, width: '120px' }} value={tarifaValues.terrestre} onChange={e => setTarifaValues(v => ({ ...v, terrestre: e.target.value }))} />
                        </td>
                        <td style={{ padding: '8px 16px' }}>
                          <input type="number" style={{ ...inp, width: '120px' }} value={tarifaValues.maritima} onChange={e => setTarifaValues(v => ({ ...v, maritima: e.target.value }))} />
                        </td>
                        <td style={{ padding: '8px 16px' }}>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button onClick={() => guardarTarifa(t)}
                              style={{ background: '#0D6CB0', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>Guardar</button>
                            <button onClick={() => setEditandoTarifa(null)}
                              style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '6px 8px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>✕</button>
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
      </div>
    </div>
  )
}
