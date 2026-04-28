import { useState, useEffect, useRef } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useNavigate } from 'react-router-dom'

export default function Dashboard() {
  const navigate = useNavigate()
  const printRef = useRef()
  const [aguajeActivo, setAguajeActivo] = useState(null)
  const [aguajes, setAguajes] = useState([])
  const [aguajeSeleccionado, setAguajeSeleccionado] = useState(null)
  const [despachos, setDespachos] = useState([])
  const [guias, setGuias] = useState([])
  const [liquidaciones, setLiquidaciones] = useState([])
  const [tarifas, setTarifas] = useState([])
  const [fincas, setFincas] = useState([])
  const [clientes, setClientes] = useState([])
  const [clienteSeleccionado, setClienteSeleccionado] = useState(null)
  const [loading, setLoading] = useState(true)
  const [imprimiendo, setImprimiendo] = useState(false)

  useEffect(() => { cargarInicial() }, [])
  useEffect(() => { if (aguajeSeleccionado) cargarDatos(aguajeSeleccionado) }, [aguajeSeleccionado])

  async function cargarInicial() {
    const { data: ags } = await supabaseCL.from('aguajes').select('*').order('anio', { ascending: false }).order('numero', { ascending: false })
    setAguajes(ags || [])
    const activo = ags?.find(a => a.estado === 'borrador' || a.estado === 'reabierto')
    const sel = activo || ags?.[0]
    setAguajeActivo(activo)
    setAguajeSeleccionado(sel?.id)
  }

  async function cargarDatos(aguajeId) {
    setLoading(true)
    const [despData, fincasData, clientesData, tarifasData] = await Promise.all([
      supabaseCL.from('despachos').select(`*, clientes(id, nombre), fincas(id, nombre, zona), piscinas(numero)`).eq('aguaje_id', aguajeId).order('fecha'),
      supabaseCL.from('fincas').select('id, nombre, zona').eq('activa', true),
      supabaseCL.from('clientes').select('id, nombre').eq('activo', true).order('nombre'),
      supabaseCL.from('tarifas_cliente_aguaje').select('*, clientes(nombre)').eq('aguaje_id', aguajeId),
    ])
    setDespachos(despData.data || [])
    setFincas(fincasData.data || [])
    setClientes(clientesData.data || [])
    setTarifas(tarifasData.data || [])

    if (despData.data?.length) {
      const ids = despData.data.map(d => d.id)
      const { data: guiasData } = await supabaseCL.from('guias')
        .select(`*, fincas(id, nombre, zona), piscinas(numero), despacho_transportistas(transportistas(placa, chofer_nombre))`)
        .in('despacho_id', ids)
      setGuias(guiasData || [])

      const { data: liqData } = await supabaseCL.from('liquidacion_despacho')
        .select(`*, transportistas(placa, chofer_nombre)`).in('despacho_id', ids)
      setLiquidaciones(liqData || [])
    } else {
      setGuias([])
      setLiquidaciones([])
    }
    setLoading(false)
  }

  // Métricas generales
  const totalLbsProg = despachos.reduce((s, d) => s + (d.lbs_programadas || 0), 0)
  const totalLbsRecib = guias.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
  const pctCumplimiento = totalLbsProg > 0 ? ((totalLbsRecib / totalLbsProg) * 100).toFixed(1) : 0
  const totalBins = guias.reduce((s, g) => s + (g.bins || 0), 0)
  const totalLiquidacion = liquidaciones.reduce((s, l) => s + (l.total_pagar || 0), 0)
  const totalMeta = guias.reduce((s, g) => s + (g.meta_entregado || 0), 0)
  const totalSal = guias.reduce((s, g) => s + (g.sal_entregada || 0), 0)
  const numClientes = [...new Set(despachos.map(d => d.cliente_id).filter(Boolean))].length
  const numDespPlanificados = despachos.filter(d => d.estado === 'planificado').length
  const numDespachados = despachos.filter(d => d.estado === 'despachado').length
  const numFinalizados = despachos.filter(d => d.estado === 'finalizado').length

  // Por cliente
  const porCliente = despachos.reduce((acc, d) => {
    if (!d.cliente_id) return acc
    if (!acc[d.cliente_id]) acc[d.cliente_id] = { cliente: d.clientes?.nombre, lbs_prog: 0, lbs_recib: 0, bins: 0, despachos: [] }
    acc[d.cliente_id].lbs_prog += d.lbs_programadas || 0
    const guiasDespacho = guias.filter(g => g.despacho_id === d.id)
    acc[d.cliente_id].lbs_recib += guiasDespacho.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
    acc[d.cliente_id].bins += guiasDespacho.reduce((s, g) => s + (g.bins || 0), 0)
    acc[d.cliente_id].despachos.push(d)
    return acc
  }, {})
  const topClientes = Object.values(porCliente).sort((a, b) => b.lbs_recib - a.lbs_recib)

  // Vista por cliente seleccionado
  const despachosCliente = clienteSeleccionado
    ? despachos.filter(d => d.cliente_id === clienteSeleccionado)
    : []

  const tarifaCliente = tarifas.find(t => t.cliente_id === clienteSeleccionado)

  // Detalle por fecha para cliente seleccionado
  const detalleCliente = despachosCliente.map(d => {
    const guiasD = guias.filter(g => g.despacho_id === d.id)
    const lbsProg = d.lbs_programadas || 0
    const lbsRecib = guiasD.reduce((s, g) => s + (g.lbs_recibidas || 0), 0)
    const bins = guiasD.reduce((s, g) => s + (g.bins || 0), 0)
    const meta = guiasD.reduce((s, g) => s + (g.meta_entregado || 0), 0)
    const sal = guiasD.reduce((s, g) => s + (g.sal_entregada || 0), 0)
    const tarifa = tarifaCliente?.tarifa_terrestre_usd_lb || 0
    const totalTerrestre = lbsRecib * tarifa
    const tarifa_m = tarifaCliente?.tarifa_maritima_usd_lb || 0
    const totalMaritimo = lbsRecib * tarifa_m
    return { despacho: d, guias: guiasD, lbsProg, lbsRecib, bins, meta, sal, tarifa, totalTerrestre, tarifa_m, totalMaritimo }
  })

  const totalResumen = {
    lbsProg: detalleCliente.reduce((s, d) => s + d.lbsProg, 0),
    lbsRecib: detalleCliente.reduce((s, d) => s + d.lbsRecib, 0),
    bins: detalleCliente.reduce((s, d) => s + d.bins, 0),
    meta: detalleCliente.reduce((s, d) => s + d.meta, 0),
    sal: detalleCliente.reduce((s, d) => s + d.sal, 0),
    totalTerrestre: detalleCliente.reduce((s, d) => s + d.totalTerrestre, 0),
    totalMaritimo: detalleCliente.reduce((s, d) => s + d.totalMaritimo, 0),
  }

  const aguajeSel = aguajes.find(a => a.id === aguajeSeleccionado)
  const clienteSel = clientes.find(c => c.id === clienteSeleccionado)

  function imprimir() {
    setImprimiendo(true)
    setTimeout(() => {
      window.print()
      setImprimiendo(false)
    }, 300)
  }

  const fmt = n => (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const fmtN = n => (n || 0).toLocaleString()

  const thStyle = { padding: '8px 10px', textAlign: 'left', fontWeight: '600', color: '#374151', fontSize: '11px', borderBottom: '1px solid #e5e7eb', background: '#f9fafb', whiteSpace: 'nowrap' }
  const tdStyle = { padding: '7px 10px', fontSize: '12px', color: '#374151', borderBottom: '0.5px solid #f3f4f6' }
  const tdR = { ...tdStyle, textAlign: 'right' }

  return (
    <>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #print-area, #print-area * { visibility: visible; }
          #print-area { position: absolute; left: 0; top: 0; width: 100%; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div style={{ minHeight: '100vh', background: '#f5f5f5' }}>
        {/* Topbar */}
        <div className="no-print" style={{ background: '#022847', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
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

        <div className="no-print" style={{ padding: '20px', maxWidth: '1400px', margin: '0 auto' }}>
          {loading ? (
            <div style={{ padding: '60px', textAlign: 'center', color: '#6b7280' }}>Cargando datos...</div>
          ) : (
            <>
              {/* Métricas principales */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
                {[
                  { label: 'Lbs programadas', value: fmtN(totalLbsProg), sub: `${pctCumplimiento}% cumplimiento`, subColor: parseFloat(pctCumplimiento) >= 95 ? '#15803d' : parseFloat(pctCumplimiento) >= 85 ? '#d97706' : '#dc2626' },
                  { label: 'Lbs recibidas', value: fmtN(totalLbsRecib), sub: `${fmtN(totalLbsProg - totalLbsRecib)} lbs diferencia`, subColor: '#6b7280' },
                  { label: 'Bins transportados', value: fmtN(totalBins), sub: `${numClientes} clientes atendidos`, subColor: '#6b7280' },
                  { label: 'Total liquidacion', value: `$${fmt(totalLiquidacion)}`, sub: `${liquidaciones.length} transportistas`, subColor: '#6b7280' },
                ].map((m, i) => (
                  <div key={i} style={{ background: '#fff', borderRadius: '12px', padding: '16px', border: '0.5px solid #e5e7eb' }}>
                    <div style={{ fontSize: '11px', color: '#6b7280', marginBottom: '6px' }}>{m.label}</div>
                    <div style={{ fontSize: '24px', fontWeight: '600', color: '#111827', marginBottom: '4px' }}>{m.value}</div>
                    <div style={{ fontSize: '11px', color: m.subColor }}>{m.sub}</div>
                  </div>
                ))}
              </div>

              {/* Segunda fila métricas */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '12px', marginBottom: '20px' }}>
                {[
                  { label: 'Planificados', value: numDespPlanificados, color: '#0C447C', bg: '#E6F1FB' },
                  { label: 'Despachados', value: numDespachados, color: '#633806', bg: '#FAEEDA' },
                  { label: 'Finalizados', value: numFinalizados, color: '#27500A', bg: '#EAF3DE' },
                  { label: 'Total meta (kg)', value: fmtN(totalMeta), color: '#374151', bg: '#f9fafb' },
                  { label: 'Total sal (kg)', value: fmtN(totalSal), color: '#374151', bg: '#f9fafb' },
                ].map((m, i) => (
                  <div key={i} style={{ background: m.bg, borderRadius: '12px', padding: '14px 16px', border: '0.5px solid #e5e7eb', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: m.color, marginBottom: '4px', fontWeight: '500' }}>{m.label}</div>
                    <div style={{ fontSize: '22px', fontWeight: '600', color: m.color }}>{m.value}</div>
                  </div>
                ))}
              </div>

              {/* Top clientes */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '16px', marginBottom: '20px' }}>
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 16px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                    Clientes — lbs recibidas
                  </div>
                  <div style={{ padding: '8px 0' }}>
                    {topClientes.map((c, i) => {
                      const pct = totalLbsRecib > 0 ? (c.lbs_recib / totalLbsRecib * 100).toFixed(1) : 0
                      return (
                        <div key={i} onClick={() => setClienteSeleccionado(Object.keys(porCliente)[Object.values(porCliente).indexOf(c)])}
                          style={{ padding: '8px 16px', cursor: 'pointer', background: clienteSeleccionado === Object.keys(porCliente)[Object.values(porCliente).indexOf(c)] ? '#f0f9ff' : 'transparent', borderLeft: clienteSeleccionado === Object.keys(porCliente)[Object.values(porCliente).indexOf(c)] ? '3px solid #0D6CB0' : '3px solid transparent' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                            <span style={{ fontSize: '12px', fontWeight: '500', color: '#111827' }}>{c.cliente}</span>
                            <span style={{ fontSize: '12px', color: '#6b7280' }}>{pct}%</span>
                          </div>
                          <div style={{ background: '#f3f4f6', borderRadius: '4px', height: '6px' }}>
                            <div style={{ background: '#0D6CB0', height: '6px', borderRadius: '4px', width: `${pct}%` }} />
                          </div>
                          <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '3px' }}>{fmtN(c.lbs_recib)} lbs · {c.bins} bins</div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Gráfica cumplimiento por cliente */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 16px', borderBottom: '0.5px solid #e5e7eb', fontSize: '13px', fontWeight: '600', color: '#022847' }}>
                    Cumplimiento por cliente (%)
                  </div>
                  <div style={{ padding: '16px' }}>
                    {topClientes.map((c, i) => {
                      const pct = c.lbs_prog > 0 ? Math.min((c.lbs_recib / c.lbs_prog * 100), 120).toFixed(1) : 0
                      const pctReal = c.lbs_prog > 0 ? (c.lbs_recib / c.lbs_prog * 100).toFixed(1) : 0
                      const barColor = parseFloat(pctReal) >= 95 ? '#15803d' : parseFloat(pctReal) >= 85 ? '#d97706' : '#dc2626'
                      return (
                        <div key={i} style={{ marginBottom: '12px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                            <span style={{ fontSize: '12px', color: '#374151' }}>{c.cliente}</span>
                            <span style={{ fontSize: '12px', fontWeight: '500', color: barColor }}>{pctReal}%</span>
                          </div>
                          <div style={{ background: '#f3f4f6', borderRadius: '6px', height: '10px' }}>
                            <div style={{ background: barColor, height: '10px', borderRadius: '6px', width: `${pct}%`, transition: 'width 0.3s' }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Vista detalle por cliente */}
              {clienteSeleccionado && (
                <div style={{ background: '#fff', borderRadius: '12px', border: '0.5px solid #e5e7eb', overflow: 'hidden', marginBottom: '20px' }}>
                  <div style={{ padding: '14px 16px', borderBottom: '0.5px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: '600', color: '#022847' }}>{clienteSel?.nombre}</div>
                      <div style={{ fontSize: '11px', color: '#6b7280' }}>
                        Tarifa terrestre: ${tarifaCliente?.tarifa_terrestre_usd_lb?.toFixed(4) || '—'}/lb · Marítima: ${tarifaCliente?.tarifa_maritima_usd_lb?.toFixed(4) || '—'}/lb
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button onClick={imprimir}
                        style={{ background: '#022847', color: '#fff', border: 'none', padding: '7px 16px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', fontWeight: '500' }}>
                        🖨 Imprimir PDF
                      </button>
                      <button onClick={() => setClienteSeleccionado(null)}
                        style={{ background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '7px 12px', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Resumen por fecha */}
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr>
                          {['Fecha', 'Finca', 'Lbs prog.', 'Lbs recib.', 'Diferencia', 'Meta (kg)', 'Sal (kg)', 'Tarifa T.', 'Total T.', 'Tarifa M.', 'Total M.'].map((h, i) => (
                            <th key={i} style={thStyle}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {detalleCliente.map((row, i) => (
                          <tr key={i}>
                            <td style={tdStyle}>{row.despacho.fecha}</td>
                            <td style={tdStyle}>{row.despacho.fincas?.nombre}{row.despacho.piscinas?.numero ? ` P.${row.despacho.piscinas.numero}` : ''}</td>
                            <td style={tdR}>{fmtN(row.lbsProg)}</td>
                            <td style={tdR}>{fmtN(row.lbsRecib)}</td>
                            <td style={{ ...tdR, color: row.lbsRecib - row.lbsProg >= 0 ? '#15803d' : '#dc2626', fontWeight: '500' }}>
                              {row.lbsRecib - row.lbsProg >= 0 ? '+' : ''}{fmtN(row.lbsRecib - row.lbsProg)}
                            </td>
                            <td style={tdR}>{fmtN(row.meta)}</td>
                            <td style={tdR}>{fmtN(row.sal)}</td>
                            <td style={tdR}>${row.tarifa.toFixed(4)}</td>
                            <td style={{ ...tdR, fontWeight: '500' }}>${fmt(row.totalTerrestre)}</td>
                            <td style={tdR}>${row.tarifa_m.toFixed(4)}</td>
                            <td style={{ ...tdR, fontWeight: '500' }}>${fmt(row.totalMaritimo)}</td>
                          </tr>
                        ))}
                        <tr style={{ background: '#f9fafb', fontWeight: '600' }}>
                          <td style={tdStyle} colSpan={2}>TOTAL</td>
                          <td style={tdR}>{fmtN(totalResumen.lbsProg)}</td>
                          <td style={tdR}>{fmtN(totalResumen.lbsRecib)}</td>
                          <td style={{ ...tdR, color: totalResumen.lbsRecib - totalResumen.lbsProg >= 0 ? '#15803d' : '#dc2626' }}>
                            {totalResumen.lbsRecib - totalResumen.lbsProg >= 0 ? '+' : ''}{fmtN(totalResumen.lbsRecib - totalResumen.lbsProg)}
                          </td>
                          <td style={tdR}>{fmtN(totalResumen.meta)}</td>
                          <td style={tdR}>{fmtN(totalResumen.sal)}</td>
                          <td style={tdR} />
                          <td style={{ ...tdR, color: '#022847' }}>${fmt(totalResumen.totalTerrestre)}</td>
                          <td style={tdR} />
                          <td style={{ ...tdR, color: '#022847' }}>${fmt(totalResumen.totalMaritimo)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Detalle guías */}
                  <div style={{ padding: '14px 16px', borderTop: '0.5px solid #e5e7eb' }}>
                    <div style={{ fontSize: '12px', fontWeight: '600', color: '#022847', marginBottom: '12px', textTransform: 'uppercase' }}>Detalle por guía</div>
                    {detalleCliente.map((row, ri) => (
                      <div key={ri} style={{ marginBottom: '16px' }}>
                        <div style={{ fontSize: '11px', fontWeight: '600', color: '#6b7280', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          {row.despacho.fecha} — {row.despacho.fincas?.nombre}
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                          <thead>
                            <tr>
                              {['No. Guia', 'Placa', 'Origen', 'Lbs prog.', 'Lbs recib.', 'Dif.', 'Meta', 'Sal', 'Total USD'].map((h, i) => (
                                <th key={i} style={{ ...thStyle, fontSize: '10px', padding: '6px 8px' }}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {row.guias.map((g, gi) => {
                              const total = (g.lbs_recibidas || 0) * (tarifaCliente?.tarifa_terrestre_usd_lb || 0)
                              return (
                                <tr key={gi}>
                                  <td style={{ ...tdStyle, fontSize: '11px', fontWeight: '500', color: '#0369a1' }}>#{g.numero_guia}</td>
                                  <td style={{ ...tdStyle, fontSize: '11px', fontFamily: 'monospace' }}>{g.despacho_transportistas?.transportistas?.placa || '—'}</td>
                                  <td style={{ ...tdStyle, fontSize: '11px' }}>{g.fincas?.nombre}{g.piscinas?.numero ? ` P.${g.piscinas.numero}` : ''}</td>
                                  <td style={{ ...tdR, fontSize: '11px' }}>{fmtN(g.lbs_programadas)}</td>
                                  <td style={{ ...tdR, fontSize: '11px' }}>{fmtN(g.lbs_recibidas)}</td>
                                  <td style={{ ...tdR, fontSize: '11px', color: (g.lbs_recibidas || 0) - (g.lbs_programadas || 0) >= 0 ? '#15803d' : '#dc2626' }}>
                                    {(g.lbs_recibidas || 0) - (g.lbs_programadas || 0) >= 0 ? '+' : ''}{fmtN((g.lbs_recibidas || 0) - (g.lbs_programadas || 0))}
                                  </td>
                                  <td style={{ ...tdR, fontSize: '11px' }}>{g.meta_entregado || 0}</td>
                                  <td style={{ ...tdR, fontSize: '11px' }}>{g.sal_entregada || 0}</td>
                                  <td style={{ ...tdR, fontSize: '11px', fontWeight: '500' }}>${fmt(total)}</td>
                                </tr>
                              )
                            })}
                            <tr style={{ background: '#f9fafb', fontWeight: '600' }}>
                              <td style={{ ...tdStyle, fontSize: '11px' }} colSpan={3}>Subtotal {row.despacho.fecha}</td>
                              <td style={{ ...tdR, fontSize: '11px' }}>{fmtN(row.lbsProg)}</td>
                              <td style={{ ...tdR, fontSize: '11px' }}>{fmtN(row.lbsRecib)}</td>
                              <td style={{ ...tdR, fontSize: '11px', color: row.lbsRecib - row.lbsProg >= 0 ? '#15803d' : '#dc2626' }}>
                                {row.lbsRecib - row.lbsProg >= 0 ? '+' : ''}{fmtN(row.lbsRecib - row.lbsProg)}
                              </td>
                              <td style={{ ...tdR, fontSize: '11px' }}>{fmtN(row.meta)}</td>
                              <td style={{ ...tdR, fontSize: '11px' }}>{fmtN(row.sal)}</td>
                              <td style={{ ...tdR, fontSize: '11px', color: '#022847' }}>${fmt(row.totalTerrestre)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* ÁREA DE IMPRESIÓN */}
        <div id="print-area" style={{ display: 'none', padding: '20px 30px', fontFamily: 'Arial, sans-serif' }}>
          {clienteSeleccionado && (
            <>
              {/* Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', paddingBottom: '16px', borderBottom: '2px solid #022847' }}>
                <img src="/logo-costalogistics.png" alt="CostaMarket" style={{ height: '50px' }} />
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '16px', fontWeight: '700', color: '#022847' }}>SERVICIO DE LOGÍSTICA</div>
                  <div style={{ fontSize: '14px', color: '#374151' }}>AGUAJE #{aguajeSel?.numero} / {aguajeSel?.anio}</div>
                </div>
                <img src="/logo-avaloil.png" alt="Avaloil" style={{ height: '50px' }} onError={e => e.target.style.display='none'} />
              </div>

              {/* Info cliente */}
              <div style={{ marginBottom: '20px' }}>
                <div style={{ fontSize: '14px', fontWeight: '700', color: '#022847', marginBottom: '4px' }}>CLIENTE: {clienteSel?.nombre}</div>
                <div style={{ fontSize: '12px', color: '#6b7280' }}>
                  Tarifa terrestre: ${tarifaCliente?.tarifa_terrestre_usd_lb?.toFixed(4) || '—'}/lb · Tarifa marítima: ${tarifaCliente?.tarifa_maritima_usd_lb?.toFixed(4) || '—'}/lb
                </div>
              </div>

              {/* Resumen */}
              <div style={{ marginBottom: '20px' }}>
                <div style={{ fontSize: '12px', fontWeight: '700', color: '#022847', marginBottom: '8px', textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb', paddingBottom: '4px' }}>RESUMEN</div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                  <thead>
                    <tr style={{ background: '#022847', color: '#fff' }}>
                      {['Fecha', 'Finca', 'Lbs Prog.', 'Lbs Recib.', 'Diferencia', 'Meta', 'Sal', 'Tarifa T.', 'Total T.', 'Tarifa M.', 'Total M.'].map((h, i) => (
                        <th key={i} style={{ padding: '6px 8px', textAlign: i > 1 ? 'right' : 'left', fontSize: '10px' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {detalleCliente.map((row, i) => (
                      <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb' }}>
                        <td style={{ padding: '5px 8px', fontSize: '10px' }}>{row.despacho.fecha}</td>
                        <td style={{ padding: '5px 8px', fontSize: '10px' }}>{row.despacho.fincas?.nombre}{row.despacho.piscinas?.numero ? ` P.${row.despacho.piscinas.numero}` : ''}</td>
                        <td style={{ padding: '5px 8px', fontSize: '10px', textAlign: 'right' }}>{fmtN(row.lbsProg)}</td>
                        <td style={{ padding: '5px 8px', fontSize: '10px', textAlign: 'right' }}>{fmtN(row.lbsRecib)}</td>
                        <td style={{ padding: '5px 8px', fontSize: '10px', textAlign: 'right', color: row.lbsRecib - row.lbsProg >= 0 ? '#15803d' : '#dc2626' }}>{row.lbsRecib - row.lbsProg >= 0 ? '+' : ''}{fmtN(row.lbsRecib - row.lbsProg)}</td>
                        <td style={{ padding: '5px 8px', fontSize: '10px', textAlign: 'right' }}>{fmtN(row.meta)}</td>
                        <td style={{ padding: '5px 8px', fontSize: '10px', textAlign: 'right' }}>{fmtN(row.sal)}</td>
                        <td style={{ padding: '5px 8px', fontSize: '10px', textAlign: 'right' }}>${row.tarifa.toFixed(4)}</td>
                        <td style={{ padding: '5px 8px', fontSize: '10px', textAlign: 'right', fontWeight: '600' }}>${fmt(row.totalTerrestre)}</td>
                        <td style={{ padding: '5px 8px', fontSize: '10px', textAlign: 'right' }}>${row.tarifa_m.toFixed(4)}</td>
                        <td style={{ padding: '5px 8px', fontSize: '10px', textAlign: 'right', fontWeight: '600' }}>${fmt(row.totalMaritimo)}</td>
                      </tr>
                    ))}
                    <tr style={{ background: '#022847', color: '#fff', fontWeight: '700' }}>
                      <td style={{ padding: '6px 8px', fontSize: '10px' }} colSpan={2}>TOTAL</td>
                      <td style={{ padding: '6px 8px', fontSize: '10px', textAlign: 'right' }}>{fmtN(totalResumen.lbsProg)}</td>
                      <td style={{ padding: '6px 8px', fontSize: '10px', textAlign: 'right' }}>{fmtN(totalResumen.lbsRecib)}</td>
                      <td style={{ padding: '6px 8px', fontSize: '10px', textAlign: 'right' }}>{fmtN(totalResumen.lbsRecib - totalResumen.lbsProg)}</td>
                      <td style={{ padding: '6px 8px', fontSize: '10px', textAlign: 'right' }}>{fmtN(totalResumen.meta)}</td>
                      <td style={{ padding: '6px 8px', fontSize: '10px', textAlign: 'right' }}>{fmtN(totalResumen.sal)}</td>
                      <td style={{ padding: '6px 8px', fontSize: '10px', textAlign: 'right' }} />
                      <td style={{ padding: '6px 8px', fontSize: '10px', textAlign: 'right' }}>${fmt(totalResumen.totalTerrestre)}</td>
                      <td style={{ padding: '6px 8px', fontSize: '10px', textAlign: 'right' }} />
                      <td style={{ padding: '6px 8px', fontSize: '10px', textAlign: 'right' }}>${fmt(totalResumen.totalMaritimo)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Detalle por fecha */}
              {detalleCliente.map((row, ri) => (
                <div key={ri} style={{ marginBottom: '20px', pageBreakInside: 'avoid' }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: '#022847', marginBottom: '6px', textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb', paddingBottom: '4px' }}>
                    {row.despacho.fecha} — {row.despacho.fincas?.nombre}{row.despacho.piscinas?.numero ? ` P.${row.despacho.piscinas.numero}` : ''}
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px' }}>
                    <thead>
                      <tr style={{ background: '#064979', color: '#fff' }}>
                        {['No. Guia', 'Placa', 'Origen', 'Lbs Prog.', 'Lbs Recib.', 'Diferencia', 'Meta', 'Sal', 'Total USD'].map((h, i) => (
                          <th key={i} style={{ padding: '5px 6px', textAlign: i > 2 ? 'right' : 'left', fontSize: '9px' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {row.guias.map((g, gi) => {
                        const total = (g.lbs_recibidas || 0) * (tarifaCliente?.tarifa_terrestre_usd_lb || 0)
                        return (
                          <tr key={gi} style={{ background: gi % 2 === 0 ? '#fff' : '#f9fafb' }}>
                            <td style={{ padding: '4px 6px', fontWeight: '600', color: '#0369a1' }}>#{g.numero_guia}</td>
                            <td style={{ padding: '4px 6px', fontFamily: 'monospace' }}>{g.despacho_transportistas?.transportistas?.placa || '—'}</td>
                            <td style={{ padding: '4px 6px' }}>{g.fincas?.nombre}{g.piscinas?.numero ? ` P.${g.piscinas.numero}` : ''}</td>
                            <td style={{ padding: '4px 6px', textAlign: 'right' }}>{fmtN(g.lbs_programadas)}</td>
                            <td style={{ padding: '4px 6px', textAlign: 'right' }}>{fmtN(g.lbs_recibidas)}</td>
                            <td style={{ padding: '4px 6px', textAlign: 'right', color: (g.lbs_recibidas || 0) - (g.lbs_programadas || 0) >= 0 ? '#15803d' : '#dc2626' }}>
                              {(g.lbs_recibidas || 0) - (g.lbs_programadas || 0) >= 0 ? '+' : ''}{fmtN((g.lbs_recibidas || 0) - (g.lbs_programadas || 0))}
                            </td>
                            <td style={{ padding: '4px 6px', textAlign: 'right' }}>{g.meta_entregado || 0}</td>
                            <td style={{ padding: '4px 6px', textAlign: 'right' }}>{g.sal_entregada || 0}</td>
                            <td style={{ padding: '4px 6px', textAlign: 'right', fontWeight: '600' }}>${fmt(total)}</td>
                          </tr>
                        )
                      })}
                      <tr style={{ background: '#e0f2fe', fontWeight: '700' }}>
                        <td style={{ padding: '5px 6px' }} colSpan={3}>Subtotal</td>
                        <td style={{ padding: '5px 6px', textAlign: 'right' }}>{fmtN(row.lbsProg)}</td>
                        <td style={{ padding: '5px 6px', textAlign: 'right' }}>{fmtN(row.lbsRecib)}</td>
                        <td style={{ padding: '5px 6px', textAlign: 'right', color: row.lbsRecib - row.lbsProg >= 0 ? '#15803d' : '#dc2626' }}>
                          {row.lbsRecib - row.lbsProg >= 0 ? '+' : ''}{fmtN(row.lbsRecib - row.lbsProg)}
                        </td>
                        <td style={{ padding: '5px 6px', textAlign: 'right' }}>{fmtN(row.meta)}</td>
                        <td style={{ padding: '5px 6px', textAlign: 'right' }}>{fmtN(row.sal)}</td>
                        <td style={{ padding: '5px 6px', textAlign: 'right', color: '#022847' }}>${fmt(row.totalTerrestre)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ))}

              {/* Footer totales */}
              <div style={{ marginTop: '20px', borderTop: '2px solid #022847', paddingTop: '12px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                  <div style={{ background: '#f9fafb', padding: '10px 12px', borderRadius: '6px', border: '0.5px solid #e5e7eb' }}>
                    <div style={{ fontSize: '10px', color: '#6b7280', marginBottom: '2px' }}>Total lbs recibidas</div>
                    <div style={{ fontSize: '16px', fontWeight: '700', color: '#022847' }}>{fmtN(totalResumen.lbsRecib)}</div>
                  </div>
                  <div style={{ background: '#f9fafb', padding: '10px 12px', borderRadius: '6px', border: '0.5px solid #e5e7eb' }}>
                    <div style={{ fontSize: '10px', color: '#6b7280', marginBottom: '2px' }}>Total logística terrestre</div>
                    <div style={{ fontSize: '16px', fontWeight: '700', color: '#022847' }}>${fmt(totalResumen.totalTerrestre)}</div>
                  </div>
                  <div style={{ background: '#f9fafb', padding: '10px 12px', borderRadius: '6px', border: '0.5px solid #e5e7eb' }}>
                    <div style={{ fontSize: '10px', color: '#6b7280', marginBottom: '2px' }}>Total transporte marítimo</div>
                    <div style={{ fontSize: '16px', fontWeight: '700', color: '#022847' }}>${fmt(totalResumen.totalMaritimo)}</div>
                  </div>
                </div>
                <div style={{ marginTop: '12px', textAlign: 'center', fontSize: '10px', color: '#9ca3af' }}>
                  Documento generado por CostaLogistics · {new Date().toLocaleDateString('es-EC')}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
