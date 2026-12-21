import { useState, useEffect, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabaseCL } from '../lib/supabase'
import {
  NAVY, AZUL, CIELO, TINTA, GRIS, LINEA, FINCAS_PROPIAS, TALLAS, hoyISO, sumar, diasDe, num, miles, usd, dSem, dNum, dMes, cap, fCorta,
  nombreBonito, colorEmp, colorPct, estimar, rangoGramos, useMovil, usePescaAcceso, todo,
} from '../lib/pesca'
import ResumenPesca from '../components/pesca/ResumenPesca'

const HOY = hoyISO()
const totLineas = ls => (ls || []).reduce((s, l) => s + num(l.lbs), 0)
const PRES = { entero: 'Entero', cola: 'Cola' }
const aLinea = r => ({ id: r.id, p: r.piscina_texto || '', lbs: r.lbs, gr: r.gramos_texto || (r.gramos != null ? String(Number(r.gramos)) : ''), emp: r.empacadora || '', pres: PRES[r.presentacion] || 'Entero' })
const Chip = ({ emp }) => { const [bg, fg] = colorEmp(emp); return <span style={{ background: bg, color: fg, fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 99, whiteSpace: 'nowrap' }}>{emp ? nombreBonito(emp) : 'Sin empacadora'}</span> }

export default function ProgramaPesca() {
  const { perfil, loading } = useAuth()
  const acceso = usePescaAcceso(perfil?.id)
  const navigate = useNavigate()
  if (loading || acceso === null) return <div style={{ padding: 40, color: GRIS }}>Cargando…</div>
  if (!acceso) return (
    <div style={{ padding: 40, maxWidth: 480, margin: '0 auto', textAlign: 'center', color: TINTA }}>
      <div style={{ fontSize: 18, marginBottom: 8 }}>Programa de pesca</div>
      <div style={{ color: GRIS, fontSize: 14, marginBottom: 18 }}>Esta sección está en prueba y todavía no está abierta para tu usuario.</div>
      <button onClick={() => navigate('/')} style={{ border: 0, background: NAVY, color: '#fff', borderRadius: 8, padding: '9px 16px', cursor: 'pointer' }}>Volver</button>
    </div>
  )
  return <Programa />
}

function Programa() {
  const movil = useMovil()
  const navigate = useNavigate()
  const [sub, setSub] = useState('programa')
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [aguajesDB, setAguajesDB] = useState([])   // pesca_aguaje: aguajes del programa (se pueden planificar a futuro)
  const [reales, setReales] = useState([])          // aguajes de Logística, para cruzar con las guías
  const [formAg, setFormAg] = useState(null)
  const [fincas, setFincas] = useState([])            // [{ id, nombre, piscinas: [{id, numero}] }]
  const [todas, setTodas] = useState([])              // filas de pesca_programa de todos los aguajes
  const [preciosDB, setPreciosDB] = useState([])      // filas de pesca_precio
  const [enviado, setEnviado] = useState([])          // guías del aguaje abierto
  const [resumen, setResumen] = useState(null)
  const [agId, setAgId] = useState(null)
  const [dia, setDia] = useState(HOY)
  const [menuAg, setMenuAg] = useState(false)
  const [fDesde, setFDesde] = useState('')
  const [fHasta, setFHasta] = useState('')
  const [fFincas, setFFincas] = useState([])
  const [fEmps, setFEmps] = useState([])
  const [menuFincas, setMenuFincas] = useState(false)
  const [arrastre, setArrastre] = useState(null)
  const [sobre, setSobre] = useState(null)
  const [aviso, setAviso] = useState(null)
  const [editP, setEditP] = useState(null)            // copia de precios mientras se editan
  const [nuevaEmp, setNuevaEmp] = useState(null)
  const [empsExtra, setEmpsExtra] = useState([])
  const [hoja, setHoja] = useState(null)
  const [hojaR, setHojaR] = useState(null)
  const [guardando, setGuardando] = useState(false)

  // ---------- Carga ----------
  const cargar = useCallback(async () => {
    const [ag, fi, pr, pp, re] = await Promise.all([
      supabaseCL.from('pesca_aguaje').select('*').order('anio').order('numero'),
      supabaseCL.from('fincas').select('id, nombre, piscinas(id, numero, activa)'),
      todo(() => supabaseCL.from('pesca_programa').select('*').order('fecha').order('id')),
      todo(() => supabaseCL.from('pesca_precio').select('*').order('id')),
      supabaseCL.from('aguajes').select('id, numero, anio'),
    ])
    const err = ag.error || fi.error || pr.error || pp.error || re.error
    if (err) { setError('No se pudo cargar el programa: ' + err.message); setCargando(false); return }
    setAguajesDB(ag.data)
    setReales(re.data)
    setFincas(FINCAS_PROPIAS.map(n => fi.data.find(f => f.nombre.trim().toUpperCase() === n)).filter(Boolean)
      .map(f => ({ id: f.id, nombre: nombreBonito(f.nombre), piscinas: (f.piscinas || []).filter(p => p.activa !== false).sort((a, b) => Number(a.numero) - Number(b.numero) || String(a.numero).localeCompare(String(b.numero))) })))
    setTodas(pr.data)
    setPreciosDB(pp.data)
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])

  // Fechas de cada aguaje: las guardadas; si hay pescas fuera de ese rango, el rango se estira para mostrarlas
  const aguajes = useMemo(() => aguajesDB.map(a => {
    const ls = todas.filter(l => l.pesca_aguaje_id === a.id), fs = ls.map(l => l.fecha).sort()
    let ini = a.fecha_inicio, fin = a.fecha_fin
    if (fs[0] && fs[0] < ini) ini = fs[0]
    if (fs.length && fs[fs.length - 1] > fin) fin = fs[fs.length - 1]
    const real = reales.find(r => r.anio === a.anio && Number(r.numero) === a.numero)
    return { id: a.id, n: a.numero, anio: a.anio, ini, fin, iniDB: a.fecha_inicio, finDB: a.fecha_fin, lbs: ls.reduce((x, l) => x + num(l.lbs), 0), pescas: ls.length, realId: real?.id || null }
  }), [aguajesDB, todas, reales])

  // Al entrar: el aguaje de hoy (o el último con programa)
  useEffect(() => {
    if (agId || !aguajes.length) return
    const a = aguajes.find(x => HOY >= x.ini && HOY <= x.fin) || [...aguajes].reverse().find(x => x.lbs) || aguajes[aguajes.length - 1]
    setAgId(a.id); setDia(HOY >= a.ini && HOY <= a.fin ? HOY : a.ini)
  }, [aguajes, agId])

  const ag = aguajes.find(a => a.id === agId)
  const idx = aguajes.findIndex(a => a.id === agId)

  // Guías del aguaje abierto
  useEffect(() => {
    const realId = aguajes.find(a => a.id === agId)?.realId
    if (!realId) { setEnviado([]); return }
    todo(() => supabaseCL.rpc('pesca_enviado', { p_aguaje: realId })).then(({ data }) => setEnviado(data || []))
  }, [agId, aguajes.find(a => a.id === agId)?.realId])

  // Resumen del año (se carga al abrir la pestaña)
  useEffect(() => {
    if (sub !== 'resumen' || !ag || (resumen && resumen.anio === ag.anio)) return
    Promise.all([
      Promise.all(aguajes.filter(a => a.anio === ag.anio && a.realId).map(a => todo(() => supabaseCL.rpc('pesca_enviado', { p_aguaje: a.realId }))))
        .then(rs => ({ data: rs.flatMap(r => r.data || []) })),
      supabaseCL.from('pesca_historico').select('*'),
      todo(() => supabaseCL.from('pesca_precio_anual').select('*').order('id')),
    ]).then(([e, h, a]) => setResumen({ anio: ag.anio, env: e.data || [], hist: h.data || [], anual: a.data || [] }))
  }, [sub, resumen, ag, aguajes])

  // ---------- Programa del aguaje: { 'fecha|fincaId': [lineas] } ----------
  const prog = useMemo(() => {
    const r = {}
    todas.filter(l => l.pesca_aguaje_id === agId).forEach(l => { const k = `${l.fecha}|${l.finca_id}`; (r[k] = r[k] || []).push(aLinea(l)) })
    return r
  }, [todas, agId])

  // Precios del aguaje: { 'Entero|30/40': { EXPOTUNA: 3.5 } }
  const preciosDe = useCallback(id => {
    const r = {}
    preciosDB.filter(p => p.pesca_aguaje_id === id && p.precio != null).forEach(p => { const k = `${PRES[p.tipo]}|${p.talla}`; (r[k] = r[k] || {})[p.empacadora] = Number(p.precio) })
    return r
  }, [preciosDB])
  const pre = useMemo(() => preciosDe(agId), [preciosDe, agId])
  const agAnt = idx > 0 ? aguajes[idx - 1] : null
  const preAnt = useMemo(() => agAnt ? preciosDe(agAnt.id) : {}, [preciosDe, agAnt])

  const EMPS = useMemo(() => {
    const s = new Set(empsExtra)
    preciosDB.filter(p => p.pesca_aguaje_id === agId).forEach(p => s.add(p.empacadora))
    Object.values(prog).flat().forEach(l => l.emp && s.add(l.emp))
    return [...s].sort()
  }, [preciosDB, prog, agId, empsExtra])

  if (cargando) return <div style={{ padding: 40, color: GRIS }}>Cargando programa de pesca…</div>
  if (error) return <div style={{ padding: 40, color: '#b91c1c' }}>{error}</div>
  if (!ag) return <div style={{ padding: 40, color: GRIS }}>Todavía no hay aguajes.</div>

  const DIAS = diasDe(ag.ini, ag.fin)
  const estado = a => a.fin < HOY ? ['Cerrado', '#94a3b8'] : a.ini > HOY ? ['Próximo', '#eab308'] : ['En curso', '#22c55e']
  const irAguaje = a => { setAgId(a.id); setFDesde(''); setFHasta(''); setDia(HOY >= a.ini && HOY <= a.fin ? HOY : a.ini); setMenuAg(false); setEditP(null) }
  const totDia = d => fincas.reduce((s, f) => s + totLineas(prog[`${d}|${f.id}`]), 0)
  const totProg = DIAS.reduce((s, d) => s + totDia(d), 0)
  const valorDe = ls => (ls || []).reduce((s, l) => s + (estimar(l, pre)?.valor || 0), 0)
  const perdidaDe = ls => (ls || []).reduce((s, l) => s + (estimar(l, pre)?.perdida || 0), 0)
  const valorTotal = DIAS.reduce((s, d) => s + fincas.reduce((x, f) => x + valorDe(prog[`${d}|${f.id}`]), 0), 0)

  // ---------- Filtros ----------
  const diasV = DIAS.filter(d => (!fDesde || d >= fDesde) && (!fHasta || d <= fHasta))
  const fincasSel = fFincas.length ? fincas.filter(f => fFincas.includes(f.id)) : fincas
  const lin = (d, fId) => { const ls = prog[`${d}|${fId}`]; if (!ls) return null; const r = fEmps.length ? ls.filter(l => fEmps.includes(l.emp)) : ls; return r.length ? r : null }
  const fincasV = fEmps.length ? fincasSel.filter(f => diasV.some(d => lin(d, f.id))) : fincasSel
  const hayFiltro = fDesde || fHasta || fFincas.length || fEmps.length
  const tDiaF = d => fincasV.reduce((s, f) => s + totLineas(lin(d, f.id)), 0)
  const tFincaF = fId => diasV.reduce((s, d) => s + totLineas(lin(d, fId)), 0)
  const totF = diasV.reduce((s, d) => s + tDiaF(d), 0)
  const valF = diasV.reduce((s, d) => s + fincasV.reduce((x, f) => x + valorDe(lin(d, f.id)), 0), 0)
  const alternar = (arr, set, v) => set(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v])

  // ---------- Real: guías de CostaLogistics ----------
  const guias = {}
  enviado.forEach(g => { if (!fincas.some(f => f.id === g.finca_id)) return; const k = `${g.fecha}|${g.finca_id}`; (guias[k] = guias[k] || []).push({ n: g.numero_guia || '—', p: g.piscina || '', emp: g.empacadora || '', env: num(g.lbs) }) })
  const realHasta = DIAS.filter(d => d <= HOY)
  let cPg = 0, cEnv = 0
  realHasta.forEach(d => fincas.forEach(f => { const k = `${d}|${f.id}`; cPg += totLineas(prog[k]); cEnv += (guias[k] || []).reduce((a, x) => a + x.env, 0) }))
  const cumpl = cPg ? cEnv / cPg : 0

  // ---------- Guardar en la base ----------
  const avisar = (texto, deshacer) => { const id = Date.now(); setAviso({ id, texto, deshacer }); setTimeout(() => setAviso(a => a && a.id === id ? null : a), 7000) }
  const fila = (l, d, fId) => {
    const f = fincas.find(x => x.id === fId), p = String(l.p || '').trim(), pis = f?.piscinas.find(x => String(x.numero) === p)
    const g = String(l.gr || '').trim(), gNum = /^\d+([.,]\d+)?$/.test(g) ? Number(g.replace(',', '.')) : null
    return { pesca_aguaje_id: agId, aguaje_id: ag.realId, fecha: d, finca_id: fId, piscina_id: pis?.id || null, piscina_texto: p || null, lbs: num(l.lbs), gramos: gNum, gramos_texto: gNum == null && g ? g : null, empacadora: l.emp || null, presentacion: l.pres === 'Cola' ? 'cola' : 'entero' }
  }
  const moverPesca = async (desde, hasta, fId) => {
    if (desde === hasta) return
    const ids = (prog[`${desde}|${fId}`] || []).map(l => l.id)
    const { error: e } = await supabaseCL.from('pesca_programa').update({ fecha: hasta, updated_at: new Date().toISOString() }).in('id', ids)
    if (e) { avisar('No se pudo mover: ' + e.message); return }
    setTodas(t => t.map(l => ids.includes(l.id) ? { ...l, fecha: hasta } : l))
    const f = fincas.find(x => x.id === fId)
    avisar(`${f.nombre}: se movió del ${fCorta(desde)} al ${fCorta(hasta)}`, async () => {
      await supabaseCL.from('pesca_programa').update({ fecha: desde }).in('id', ids)
      setTodas(t => t.map(l => ids.includes(l.id) ? { ...l, fecha: desde } : l))
    })
  }
  const abrir = (d, fId, nueva = false) => {
    const ls = prog[`${d}|${fId}`]
    const ultima = Object.values(prog).flat().find(l => l.emp)
    setHoja({ dia: d, diaOrig: d, finca: fId, nueva, lineas: ls && !nueva ? ls.map(l => ({ ...l })) : [{ p: '', lbs: '', gr: '', emp: ultima?.emp || EMPS[0] || '', pres: 'Entero' }] })
  }
  const guardarHoja = async () => {
    const h = hoja, nuevas = h.lineas.filter(l => num(l.lbs) > 0)
    const orig = h.nueva ? [] : (prog[`${h.diaOrig}|${h.finca}`] || [])
    const borrar = orig.filter(o => !nuevas.some(n => n.id === o.id)).map(o => o.id)
    setGuardando(true)
    const errores = []
    if (borrar.length) { const { error: e } = await supabaseCL.from('pesca_programa').delete().in('id', borrar); if (e) errores.push(e.message) }
    const cambiadas = [], insertadas = []
    for (const l of nuevas) {
      const datos = fila(l, h.dia, h.finca)
      if (l.id) { const { data, error: e } = await supabaseCL.from('pesca_programa').update({ ...datos, updated_at: new Date().toISOString() }).eq('id', l.id).select().single(); if (e) errores.push(e.message); else cambiadas.push(data) }
      else { const { data, error: e } = await supabaseCL.from('pesca_programa').insert({ ...datos, origen: 'app' }).select().single(); if (e) errores.push(e.message); else insertadas.push(data) }
    }
    setTodas(t => [...t.filter(l => !borrar.includes(l.id)).map(l => cambiadas.find(c => c.id === l.id) || l), ...insertadas])
    setGuardando(false)
    if (errores.length) { avisar('No se guardó todo: ' + errores[0]); return }
    setHoja(null)
  }

  const borrarPesca = async () => {
    const ids = (prog[`${hoja.diaOrig}|${hoja.finca}`] || []).map(l => l.id)
    setGuardando(true)
    const { error: e } = await supabaseCL.from('pesca_programa').delete().in('id', ids)
    setGuardando(false)
    if (e) { avisar('No se pudo borrar: ' + e.message); return }
    setTodas(t => t.filter(l => !ids.includes(l.id)))
    setHoja(null)
    avisar('Pesca borrada')
  }

  // ---------- Imprimir / WhatsApp ----------
  const textoWhatsApp = () => {
    const ls = [`*Programa de pesca · Aguaje ${ag.n}*`]
    diasV.forEach(d => {
      const fs = fincasV.filter(f => lin(d, f.id)); if (!fs.length) return
      ls.push('', `*${cap(dSem(d))} ${dNum(d)} ${dMes(d)}* · ${miles(tDiaF(d))} lbs`)
      fs.forEach(f => lin(d, f.id).forEach(l => ls.push(`${f.nombre} P${l.p} · ${miles(num(l.lbs))} lbs · ${l.gr} g${l.pres === 'Cola' ? ' cola' : ''}${l.emp ? ' · ' + nombreBonito(l.emp) : ''}`)))
    })
    ls.push('', `Total: ${miles(totF)} lbs`)
    return ls.join('\n')
  }
  const compartir = () => window.open('https://wa.me/?text=' + encodeURIComponent(textoWhatsApp()), '_blank')

  // ---------- Aguajes del programa: nuevo, editar, borrar ----------
  function nuevoAguaje() {
    const ult = aguajes[aguajes.length - 1]
    const ini = ult ? sumar(ult.finDB, 1) : HOY
    // Si el anterior termina a fin de año, el nuevo ya es el 1 del año siguiente
    const anio = ult ? (ini.slice(5) >= '12-20' ? ult.anio + 1 : Math.max(ult.anio, Number(ini.slice(0, 4)))) : Number(ini.slice(0, 4))
    const n = ult && ult.anio === anio ? ult.n + 1 : 1
    setFormAg({ modo: 'nuevo', anio, numero: String(n), ini, fin: sumar(ini, 14) })
  }
  function editarAguaje() { setFormAg({ modo: 'editar', id: ag.id, anio: ag.anio, numero: String(ag.n), ini: ag.iniDB, fin: ag.finDB, borrar: false }) }
  async function guardarAguaje() {
    const f = formAg, datos = { anio: Number(f.anio), numero: Number(f.numero), fecha_inicio: f.ini, fecha_fin: f.fin, updated_at: new Date().toISOString() }
    setGuardando(true)
    const q = f.modo === 'nuevo' ? supabaseCL.from('pesca_aguaje').insert(datos) : supabaseCL.from('pesca_aguaje').update(datos).eq('id', f.id)
    const { data, error: e } = await q.select().single()
    setGuardando(false)
    if (e) { avisar(e.code === '23505' ? `Ya existe el aguaje ${f.numero} del ${f.anio}` : 'No se pudo guardar: ' + e.message); return }
    setAguajesDB(l => [...l.filter(x => x.id !== data.id), data].sort((a, b) => a.anio - b.anio || a.numero - b.numero))
    setFormAg(null)
    irAguaje({ id: data.id, ini: data.fecha_inicio, fin: data.fecha_fin })
    avisar(f.modo === 'nuevo' ? `Aguaje ${data.numero} del ${data.anio} creado` : `Aguaje ${data.numero} actualizado`)
  }
  async function borrarAguaje() {
    setGuardando(true)
    const { error: e } = await supabaseCL.from('pesca_aguaje').delete().eq('id', formAg.id)
    setGuardando(false)
    if (e) { avisar('No se pudo borrar: ' + e.message); return }
    const id = formAg.id, i = aguajes.findIndex(a => a.id === id), otro = aguajes[i - 1] || aguajes[i + 1]
    setAguajesDB(l => l.filter(x => x.id !== id))
    setTodas(t => t.filter(l => l.pesca_aguaje_id !== id))
    setPreciosDB(p => p.filter(x => x.pesca_aguaje_id !== id))
    setFormAg(null)
    if (otro) irAguaje(otro); else setAgId(null)
    avisar(`Aguaje ${ag.n} del ${ag.anio} borrado`)
  }
  function formAguaje() {
    if (!formAg) return null
    const f = formAg, set = (k, v) => setFormAg(x => ({ ...x, [k]: v }))
    const nOk = Number(f.numero) > 0 && Number(f.anio) > 2000, fOk = f.ini && f.fin && f.fin >= f.ini
    const repetido = aguajes.some(a => a.id !== f.id && a.anio === Number(f.anio) && a.n === Number(f.numero))
    const cruza = aguajes.filter(a => a.id !== f.id && f.ini && f.fin && a.iniDB <= f.fin && a.finDB >= f.ini)
    const este = f.id ? aguajes.find(a => a.id === f.id) : null
    const fuera = este ? todas.filter(l => l.pesca_aguaje_id === f.id && (l.fecha < f.ini || l.fecha > f.fin)).length : 0
    const nPrecios = este ? preciosDB.filter(p => p.pesca_aguaje_id === f.id).length : 0
    const ok = nOk && fOk && !repetido
    const inp = { width: '100%', boxSizing: 'border-box', border: `1.5px solid ${LINEA}`, borderRadius: 10, padding: '10px', fontSize: 15, color: TINTA, fontFamily: 'inherit', background: '#fff' }
    const lbl = t => <div style={{ fontSize: 11, color: GRIS, fontWeight: 600, marginBottom: 4 }}>{t}</div>
    return (
      <div onClick={() => !guardando && setFormAg(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(2,40,71,.35)', zIndex: 25, display: 'flex', alignItems: movil ? 'flex-end' : 'center', justifyContent: 'center' }}>
        <div onClick={e => e.stopPropagation()} style={{ background: '#fff', width: movil ? '100%' : 440, maxHeight: '92vh', overflowY: 'auto', borderRadius: movil ? '22px 22px 0 0' : 20, padding: movil ? 18 : 24, boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <div style={{ fontSize: 18, fontWeight: 500, color: TINTA }}>{f.modo === 'nuevo' ? 'Nuevo aguaje' : `Aguaje ${este?.n} · ${este?.anio}`}</div>
            <button onClick={() => setFormAg(null)} aria-label="Cerrar" style={{ border: 0, background: '#f1f5f9', width: 32, height: 32, borderRadius: 99, fontSize: 16, cursor: 'pointer', color: GRIS }}>✕</button>
          </div>
          <div style={{ fontSize: 12, color: GRIS, marginBottom: 14 }}>Es solo para planificar la pesca. No cambia nada en Logística: cuando ellos creen este aguaje en Jefe, la pestaña Real se conecta sola por año y número.</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
            <div>{lbl('Número')}<input inputMode="numeric" value={f.numero} onChange={e => set('numero', e.target.value.replace(/\D/g, ''))} style={inp} /></div>
            <div>{lbl('Año')}<input inputMode="numeric" value={f.anio} onChange={e => set('anio', e.target.value.replace(/\D/g, ''))} style={inp} /></div>
            <div>{lbl('Desde')}<input type="date" value={f.ini} onChange={e => set('ini', e.target.value)} style={inp} /></div>
            <div>{lbl('Hasta')}<input type="date" value={f.fin} min={f.ini} onChange={e => set('fin', e.target.value)} style={inp} /></div>
          </div>
          {repetido && <div style={{ color: '#b91c1c', fontSize: 12, marginBottom: 8 }}>Ya existe el aguaje {f.numero} del {f.anio}.</div>}
          {!fOk && <div style={{ color: '#b91c1c', fontSize: 12, marginBottom: 8 }}>La fecha «hasta» tiene que ser igual o después de «desde».</div>}
          {cruza.length > 0 && <div style={{ color: '#a16207', fontSize: 12, marginBottom: 8 }}>Ojo: estas fechas se cruzan con el aguaje {cruza.map(a => `${a.n}/${a.anio}`).join(', ')}.</div>}
          {fuera > 0 && <div style={{ color: '#a16207', fontSize: 12, marginBottom: 8 }}>{fuera} pescas de este aguaje quedan fuera de estas fechas. No se borran: se siguen mostrando.</div>}
          <button disabled={!ok || guardando} onClick={guardarAguaje} style={{ width: '100%', border: 0, background: ok && !guardando ? AZUL : '#cbd5e1', color: '#fff', borderRadius: 12, padding: 13, fontSize: 15, cursor: ok ? 'pointer' : 'default', marginTop: 6 }}>{guardando ? 'Guardando…' : f.modo === 'nuevo' ? 'Crear aguaje' : 'Guardar cambios'}</button>
          {f.modo === 'editar' && (
            <div style={{ borderTop: `1px solid ${LINEA}`, marginTop: 18, paddingTop: 14 }}>
              {!f.borrar
                ? <button onClick={() => set('borrar', true)} style={{ border: 0, background: 'none', color: '#b91c1c', fontSize: 13, cursor: 'pointer', padding: 0 }}>Borrar este aguaje…</button>
                : <div style={{ background: '#FDECEC', borderRadius: 12, padding: 12 }}>
                    <div style={{ fontSize: 13, color: '#8A1F1F', marginBottom: 10 }}>Se borra el aguaje {este?.n} del {este?.anio} con sus {este?.pescas} pescas ({miles(este?.lbs)} lbs) y {nPrecios} precios. No se puede deshacer. Las guías de Logística no se tocan.</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={() => set('borrar', false)} style={{ flex: 1, border: `1px solid ${LINEA}`, background: '#fff', color: TINTA, borderRadius: 10, padding: 10, fontSize: 13, cursor: 'pointer' }}>Cancelar</button>
                      <button disabled={guardando} onClick={borrarAguaje} style={{ flex: 1, border: 0, background: '#b91c1c', color: '#fff', borderRadius: 10, padding: 10, fontSize: 13, cursor: 'pointer' }}>{guardando ? 'Borrando…' : 'Sí, borrar todo'}</button>
                    </div>
                  </div>}
            </div>
          )}
        </div>
      </div>
    )
  }

  // ---------- Cabecera ----------
  const [estTxt, estColor] = estado(ag)
  const menuAguajes = menuAg && <>
    <div onClick={() => setMenuAg(false)} style={{ position: 'fixed', inset: 0, zIndex: 9 }} />
    <div style={{ position: 'absolute', top: 36, left: 0, zIndex: 10, background: '#fff', color: TINTA, borderRadius: 12, boxShadow: '0 14px 40px rgba(2,40,71,.18)', border: `1px solid ${LINEA}`, padding: 6, width: 280, maxHeight: 420, overflowY: 'auto' }}>
      {[...aguajes].reverse().map(a => { const [t] = estado(a); return (
        <button key={a.id} onClick={() => irAguaje(a)} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: 0, background: a.id === agId ? '#f4f7fb' : 'transparent', borderRadius: 8, padding: '8px 10px', cursor: 'pointer', textAlign: 'left' }}>
          <span><span style={{ fontSize: 14, color: TINTA, fontWeight: 500 }}>Aguaje {a.n}</span><div style={{ fontSize: 11, color: GRIS }}>{fCorta(a.ini)} – {fCorta(a.fin)} · {a.lbs ? miles(a.lbs) + ' lbs' : 'sin programa'}</div></span>
          <span style={{ fontSize: 11, color: t === 'En curso' ? '#15803d' : t === 'Próximo' ? '#a16207' : GRIS }}>{t}</span>
        </button>
      ) })}
      <button onClick={() => { setMenuAg(false); nuevoAguaje() }} style={{ width: '100%', borderTop: `1px solid ${LINEA}`, border: 0, background: 'transparent', color: AZUL, fontSize: 13, fontWeight: 600, padding: '10px', marginTop: 4, cursor: 'pointer', textAlign: 'left' }}>+ Nuevo aguaje</button>
    </div>
  </>
  const flecha = dir => { const dis = dir < 0 ? idx <= 0 : idx >= aguajes.length - 1; return <button aria-label={dir < 0 ? 'Aguaje anterior' : 'Aguaje siguiente'} disabled={dis} onClick={() => irAguaje(aguajes[idx + dir])} style={{ border: 0, background: 'transparent', color: dis ? '#cbd5e1' : GRIS, fontSize: 18, cursor: dis ? 'default' : 'pointer', padding: '0 6px' }}>{dir < 0 ? '‹' : '›'}</button> }
  const nuevaPesca = () => abrir(DIAS.includes(dia) ? dia : ag.ini, fincas[0].id, true)
  const cabecera = (
    <div style={{ display: 'flex', alignItems: 'center', gap: movil ? 12 : 28, flexWrap: 'wrap', padding: movil ? '4px 2px 14px' : '6px 4px 16px', borderBottom: `1px solid ${LINEA}`, marginBottom: 14 }}>
      <div style={{ flex: '1 1 240px', minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', position: 'relative', marginLeft: -6 }}>
          {flecha(-1)}
          <button onClick={() => setMenuAg(m => !m)} style={{ border: 0, background: 'transparent', fontSize: movil ? 20 : 22, fontWeight: 500, color: TINTA, cursor: 'pointer', padding: 0 }}>Aguaje {ag.n} <span style={{ color: GRIS, fontWeight: 400 }}>· {ag.anio}</span> <span style={{ fontSize: 14, color: GRIS }}>⌄</span></button>
          {flecha(1)}
          {menuAguajes}
        </div>
        <div style={{ fontSize: 12, color: GRIS, marginTop: 2 }}>{fCorta(ag.ini)} – {fCorta(ag.fin)} · <button onClick={editarAguaje} style={{ border: 0, background: 'none', color: AZUL, fontSize: 12, padding: 0, cursor: 'pointer' }}>Editar</button> · <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 7, height: 7, borderRadius: 99, background: estColor }} />{estTxt}</span></div>
      </div>
      <div style={{ display: 'flex', gap: movil ? 18 : 32, flex: movil ? '1 1 100%' : '0 0 auto' }}>
        {[['Programado', miles(totProg) + ' lbs'], ['Valor estimado', usd(valorTotal)], ['Cumplimiento', cPg ? Math.round(cumpl * 100) + '%' : '—']].map(([l, v]) => (
          <div key={l}><div style={{ fontSize: 11, color: GRIS }}>{l}</div><div style={{ fontSize: movil ? 16 : 18, color: TINTA }}>{v}</div></div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flex: movil ? '1 1 100%' : '0 0 auto' }}>
        <button onClick={nuevoAguaje} style={{ flex: 1, border: `1px solid ${LINEA}`, background: '#fff', color: TINTA, borderRadius: 8, padding: '8px 14px', fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>Nuevo aguaje</button>
        <button onClick={nuevaPesca} style={{ flex: 1, border: 0, background: NAVY, color: '#fff', borderRadius: 8, padding: '8px 14px', fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>+ Nueva pesca</button>
      </div>
    </div>
  )

  const nav = (
    <div className="no-print" style={{ position: 'sticky', top: 0, zIndex: 6, background: '#f4f7fb', padding: '4px 0 12px' }}>
      <div style={{ display: 'flex', background: '#fff', border: `1px solid ${LINEA}`, borderRadius: 14, padding: 4, gap: 2 }}>
        {[['programa', 'Programa'], ['precios', 'Precios'], ['real', 'Real'], ['resumen', 'Resumen']].map(([id, l]) => (
          <button key={id} onClick={() => setSub(id)} style={{ flex: 1, border: 0, borderRadius: 10, padding: movil ? '9px 4px' : '9px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer', background: sub === id ? NAVY : 'transparent', color: sub === id ? '#fff' : GRIS }}>{l}</button>
        ))}
      </div>
    </div>
  )

  const diaLbl = (d, hoy) => <><span style={{ fontSize: 11, color: hoy ? AZUL : GRIS, width: 30, display: 'inline-block' }}>{hoy ? 'Hoy' : cap(dSem(d))}</span><span style={{ fontSize: 13, fontWeight: hoy ? 600 : 400, color: hoy ? AZUL : TINTA }}>{dNum(d)} {dMes(d)}</span></>

  const barraFiltros = (
    <div className="no-print" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, border: `1px solid ${fDesde || fHasta ? AZUL : LINEA}`, background: fDesde || fHasta ? CIELO : '#fff', borderRadius: 99, padding: '3px 6px 3px 12px' }}>
        <span style={{ fontSize: 12, fontWeight: 500, color: fDesde || fHasta ? AZUL : GRIS }}>Fechas</span>
        <input type="date" aria-label="Desde" value={fDesde || ag.ini} min={ag.ini} max={fHasta || ag.fin} onChange={e => { const v = e.target.value === ag.ini ? '' : e.target.value; setFDesde(v); if (v && dia < v) setDia(v) }} style={{ border: 0, background: 'transparent', fontSize: 12, color: TINTA, fontFamily: 'inherit' }} />
        <span style={{ color: GRIS, fontSize: 12 }}>a</span>
        <input type="date" aria-label="Hasta" value={fHasta || ag.fin} min={fDesde || ag.ini} max={ag.fin} onChange={e => { const v = e.target.value === ag.fin ? '' : e.target.value; setFHasta(v); if (v && dia > v) setDia(v) }} style={{ border: 0, background: 'transparent', fontSize: 12, color: TINTA, fontFamily: 'inherit' }} />
      </div>
      <div style={{ position: 'relative' }}>
        <button onClick={() => setMenuFincas(m => !m)} style={{ border: `1px solid ${fFincas.length ? AZUL : LINEA}`, background: fFincas.length ? CIELO : '#fff', color: fFincas.length ? AZUL : TINTA, borderRadius: 99, padding: '7px 12px', fontSize: 12, fontWeight: 500, cursor: 'pointer' }}>
          {fFincas.length ? `Fincas: ${fFincas.length}` : 'Todas las fincas'} ▾
        </button>
        {menuFincas && <>
          <div onClick={() => setMenuFincas(false)} style={{ position: 'fixed', inset: 0, zIndex: 9 }} />
          <div style={{ position: 'absolute', top: 38, left: 0, zIndex: 10, background: '#fff', border: `1px solid ${LINEA}`, borderRadius: 12, boxShadow: '0 10px 30px rgba(2,40,71,.12)', padding: 8, width: 210 }}>
            {fincas.map(f => (
              <label key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 8, fontSize: 13, color: TINTA, cursor: 'pointer' }}>
                <input type="checkbox" checked={fFincas.includes(f.id)} onChange={() => alternar(fFincas, setFFincas, f.id)} />{f.nombre}
              </label>
            ))}
            {fFincas.length > 0 && <button onClick={() => setFFincas([])} style={{ border: 0, background: 'none', color: AZUL, fontSize: 12, fontWeight: 500, padding: '6px 8px', cursor: 'pointer' }}>Ver todas</button>}
          </div>
        </>}
      </div>
      <span style={{ width: 1, height: 22, background: LINEA, margin: '0 4px' }} />
      {[...EMPS, ...(Object.values(prog).flat().some(l => !l.emp) ? [''] : [])].map(e => {
        const [bg, fg] = colorEmp(e), on = fEmps.includes(e), apagada = fEmps.length && !on
        return <button key={e || 'sin'} onClick={() => alternar(fEmps, setFEmps, e)} style={{ border: `1.5px solid ${on ? fg : 'transparent'}`, background: bg, color: fg, opacity: apagada ? .45 : 1, borderRadius: 99, padding: '6px 12px', fontSize: 12, fontWeight: 500, cursor: 'pointer' }}>{e ? nombreBonito(e) : 'Sin empacadora'}</button>
      })}
      <button onClick={() => setNuevaEmp({ nombre: '' })} style={{ border: '1px dashed #cbd5e1', background: 'transparent', color: GRIS, borderRadius: 99, padding: '6px 12px', fontSize: 12, cursor: 'pointer' }}>+ Empacadora</button>
      {hayFiltro ? <button onClick={() => { setFDesde(''); setFHasta(''); setFFincas([]); setFEmps([]) }} style={{ border: 0, background: 'none', color: GRIS, fontSize: 12, cursor: 'pointer', textDecoration: 'underline' }}>Quitar filtros</button> : null}
    </div>
  )

  const pieF = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderTop: `1px solid ${LINEA}`, flexWrap: 'wrap', gap: 10 }}>
      <div style={{ fontSize: 13, color: GRIS }}>{hayFiltro ? 'Con filtros' : 'Total aguaje'}: <b style={{ color: TINTA }}>{miles(totF)} lbs</b> · <b style={{ color: '#15803d' }}>{usd(valF)}</b>{hayFiltro ? <span> de {miles(totProg)} lbs</span> : ''}</div>
      <div className="no-print" style={{ display: 'flex', gap: 8 }}>
        <button onClick={() => window.print()} style={{ border: `1px solid ${LINEA}`, background: '#fff', color: TINTA, borderRadius: 10, padding: '7px 12px', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}>Imprimir</button>
        <button onClick={compartir} style={{ border: `1px solid ${LINEA}`, background: '#fff', color: TINTA, borderRadius: 10, padding: '7px 12px', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}>Compartir por WhatsApp</button>
      </div>
    </div>
  )

  // ---------- PROGRAMA computadora: días en filas, fincas en columnas ----------
  function tabla() {
    const th = { padding: '8px 10px', fontSize: 11, fontWeight: 700, color: TINTA, borderBottom: `1px solid ${LINEA}`, background: '#fafbfd', position: 'sticky', top: 0, zIndex: 2, whiteSpace: 'nowrap', textAlign: 'left' }
    return (
      <div style={{ background: '#fff', border: `1px solid ${LINEA}`, borderRadius: 16, overflow: 'hidden' }}>
        <div className="tabla-pesca" style={{ overflow: 'auto', maxHeight: '74vh' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed', minWidth: 100 + fincasV.length * 140 + 96 }}>
            <colgroup><col style={{ width: 100 }} />{fincasV.map(f => <col key={f.id} />)}<col style={{ width: 96 }} /></colgroup>
            <thead><tr>
              <th style={{ ...th, left: 0, zIndex: 3, paddingLeft: 12 }}>Día</th>
              {fincasV.map(f => <th key={f.id} style={th}>{f.nombre}<div style={{ fontSize: 10, color: GRIS, fontWeight: 500 }}>{miles(tFincaF(f.id))}</div></th>)}
              <th style={{ ...th, textAlign: 'right', paddingRight: 12 }}>Total</th>
            </tr></thead>
            <tbody>
              {diasV.map(d => {
                const hoy = d === HOY, t = tDiaF(d)
                return (
                  <tr key={d} style={{ background: hoy ? '#f3f8fe' : '#fff' }}>
                    <td style={{ position: 'sticky', left: 0, zIndex: 1, background: hoy ? CIELO : '#fff', padding: '0 12px', borderBottom: `1px solid ${LINEA}`, whiteSpace: 'nowrap', boxShadow: hoy ? `inset 3px 0 0 ${AZUL}` : 'none' }}>{diaLbl(d, hoy)}</td>
                    {fincasV.map(f => {
                      const ls = lin(d, f.id), k = `${d}|${f.id}`
                      const grupos = ls ? [...new Set(ls.map(l => l.emp))].map(e => ({ e, ls: ls.filter(l => l.emp === e) })) : []
                      return (
                        <td key={f.id}
                          onDragOver={e => { if (arrastre && arrastre.fId === f.id && arrastre.d !== d) { e.preventDefault(); setSobre(k) } }}
                          onDragLeave={() => setSobre(s => s === k ? null : s)}
                          onDrop={e => { e.preventDefault(); if (arrastre && arrastre.fId === f.id) moverPesca(arrastre.d, d, f.id); setArrastre(null); setSobre(null) }}
                          style={{ padding: '4px 5px', borderBottom: `1px solid ${LINEA}`, borderLeft: `1px solid ${LINEA}`, verticalAlign: 'top', background: sobre === k ? CIELO : arrastre && arrastre.fId === f.id && arrastre.d !== d ? '#f8fbfe' : undefined, outline: sobre === k ? `2px dashed ${AZUL}` : 'none', outlineOffset: -3 }}>
                          <button onClick={() => abrir(d, f.id)} className={ls ? 'celda' : 'vacia'} title={ls ? 'Arrastra para moverla a otra fecha' : ''}
                            draggable={!!ls && !fEmps.length} onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; setArrastre({ d, fId: f.id }) }} onDragEnd={() => { setArrastre(null); setSobre(null) }}
                            style={{ opacity: arrastre && arrastre.d === d && arrastre.fId === f.id ? .4 : 1, cursor: ls ? 'grab' : 'pointer', width: '100%', minHeight: 40, border: '1px solid transparent', borderRadius: 8, background: 'transparent', padding: 0, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 2, overflow: 'hidden' }}>
                            {grupos.map(({ e, ls: g }) => { const [bg, fg] = colorEmp(e); return (
                              <div key={e || 'sin'} style={{ background: bg, color: fg, borderRadius: 7, padding: '4px 8px', width: '100%', boxSizing: 'border-box' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'baseline' }}>
                                  <b style={{ fontSize: 13 }}>{miles(totLineas(g))}</b>
                                  <span style={{ fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}>{[...new Set(g.map(l => l.gr).filter(Boolean))].join(' - ')}{g.some(l => l.gr) ? ' g' : ''}</span>
                                </div>
                                <div style={{ fontSize: 10, opacity: .8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.map(l => 'P' + l.p).join(', ')} · {e ? nombreBonito(e) : 'sin empacadora'}</div>
                              </div>
                            ) })}
                          </button>
                        </td>
                      )
                    })}
                    <td style={{ padding: '0 12px', borderBottom: `1px solid ${LINEA}`, textAlign: 'right', fontWeight: 700, fontSize: 13, color: t ? TINTA : '#cbd5e1' }}>{t ? miles(t) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {pieF}
      </div>
    )
  }

  // ---------- PROGRAMA celular ----------
  function programaMovil() {
    const del = fincasV.filter(f => lin(dia, f.id))
    return (
      <div>
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', margin: '0 -16px 12px', padding: '0 16px 6px' }}>
          {diasV.map(d => {
            const s = d === dia, t = tDiaF(d)
            return (
              <button key={d} onClick={() => setDia(d)} style={{ flex: '0 0 60px', border: s ? 0 : `1px solid ${LINEA}`, background: s ? NAVY : '#fff', color: s ? '#fff' : TINTA, borderRadius: 14, padding: '9px 0 8px', cursor: 'pointer' }}>
                <div style={{ fontSize: 11, color: s ? '#9EC5EA' : GRIS, fontWeight: 600 }}>{d === HOY ? 'Hoy' : cap(dSem(d))}</div>
                <div style={{ fontSize: 18, fontWeight: 500 }}>{dNum(d)}</div>
                <div style={{ fontSize: 10, color: s ? '#5EE0B0' : GRIS, fontWeight: 700 }}>{t ? Math.round(t / 1000) + ' mil' : '—'}</div>
              </button>
            )
          })}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '2px 2px 10px' }}>
          <div style={{ fontSize: 15, fontWeight: 500, color: TINTA }}>{cap(dSem(dia))} {dNum(dia)} de {dMes(dia)}</div>
          <div style={{ fontSize: 13, color: GRIS }}><b style={{ color: TINTA }}>{miles(tDiaF(dia))}</b> lbs</div>
        </div>
        {del.map(f => {
          const ls = lin(dia, f.id), perdida = perdidaDe(ls)
          return (
            <button key={f.id} onClick={() => abrir(dia, f.id)} style={{ width: '100%', textAlign: 'left', background: '#fff', border: `1px solid ${LINEA}`, borderRadius: 16, padding: 14, marginBottom: 10, cursor: 'pointer', display: 'block' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontWeight: 700, fontSize: 16, color: TINTA }}>{f.nombre}</span>
                <span style={{ fontWeight: 800, fontSize: 16, color: NAVY }}>{miles(totLineas(ls))} <span style={{ fontSize: 11, color: GRIS, fontWeight: 500 }}>lbs</span></span>
              </div>
              {ls.map((l, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#475569', marginTop: 7, gap: 6 }}>
                  <span>P{l.p} · {miles(num(l.lbs))} · <b style={{ color: TINTA, fontWeight: 500 }}>{l.gr} g {l.pres === 'Cola' ? 'cola' : 'entero'}</b></span>
                  <Chip emp={l.emp} />
                </div>
              ))}
              <div style={{ textAlign: 'right', fontSize: 13, fontWeight: 700, color: perdida ? '#b45309' : '#15803d', marginTop: 8 }}>{usd(valorDe(ls))}</div>
            </button>
          )
        })}
        {del.length === 0 && <div style={{ textAlign: 'center', color: GRIS, fontSize: 14, padding: '26px 0' }}>Este día todavía no tiene pescas.</div>}
        <button onClick={() => abrir(dia, fincas.find(f => !prog[`${dia}|${f.id}`])?.id || fincas[0].id, true)}
          style={{ width: '100%', border: `1.5px dashed #c7d3e0`, background: 'transparent', color: AZUL, borderRadius: 16, padding: 14, fontWeight: 700, fontSize: 14, cursor: 'pointer', marginBottom: 12 }}>+ Agregar finca a este día</button>
        {pieF}
      </div>
    )
  }

  // ---------- Editor de una casilla: una fila por piscina ----------
  function editor() {
    if (!hoja) return null
    const f = fincas.find(x => x.id === hoja.finca)
    const setL = (i, c, val) => setHoja(h => ({ ...h, lineas: h.lineas.map((l, j) => j === i ? { ...l, [c]: val } : l) }))
    const quitarL = i => setHoja(h => ({ ...h, lineas: h.lineas.filter((_, j) => j !== i) }))
    const usadas = hoja.lineas.map(l => l.p)
    const total = totLineas(hoja.lineas), valor = valorDe(hoja.lineas)
    const yaHay = prog[`${hoja.dia}|${hoja.finca}`]
    const sel = { width: '100%', boxSizing: 'border-box', border: `1.5px solid ${LINEA}`, borderRadius: 10, padding: '10px 8px', fontSize: 15, fontWeight: 600, color: TINTA, background: '#fff' }
    const lbl = t => <div style={{ fontSize: 11, color: GRIS, fontWeight: 600, marginBottom: 4 }}>{t}</div>
    return (
      <div onClick={() => !guardando && setHoja(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(2,40,71,.35)', zIndex: 20, display: 'flex', alignItems: movil ? 'flex-end' : 'center', justifyContent: 'center' }}>
        <div onClick={e => e.stopPropagation()} style={{ background: '#fff', width: movil ? '100%' : 660, maxHeight: '92vh', overflowY: 'auto', borderRadius: movil ? '22px 22px 0 0' : 20, padding: movil ? 18 : 24, boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              {hoja.nueva
                ? <select value={hoja.finca} onChange={e => setHoja(h => ({ ...h, finca: e.target.value, lineas: h.lineas.map(l => ({ ...l, p: '' })) }))} style={{ ...sel, width: 'auto', fontSize: 17, fontWeight: 700 }}>{fincas.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
                : <div style={{ fontSize: 19, fontWeight: 700, color: TINTA }}>{f.nombre}</div>}
              <select value={hoja.dia} aria-label="Fecha de la pesca" onChange={e => setHoja(h => ({ ...h, dia: e.target.value }))} style={{ ...sel, width: 'auto', fontSize: 13, padding: '6px 8px', marginTop: 6 }}>
                {DIAS.map(d => <option key={d} value={d}>{cap(dSem(d))} {dNum(d)} {dMes(d)}</option>)}
              </select>
              {hoja.dia !== hoja.diaOrig && !hoja.nueva && <div style={{ fontSize: 12, color: AZUL, marginTop: 6 }}>Se moverá del {fCorta(hoja.diaOrig)} al {fCorta(hoja.dia)}{yaHay ? ` y quedará junto a las ${miles(totLineas(yaHay))} lbs que ya hay` : ''}.</div>}
              {hoja.nueva && yaHay && <div style={{ fontSize: 12, color: '#a16207', marginTop: 6 }}>Esta finca ya tiene {miles(totLineas(yaHay))} lbs ese día; estas piscinas se suman.</div>}
            </div>
            <button onClick={() => setHoja(null)} aria-label="Cerrar" style={{ border: 0, background: '#f1f5f9', width: 32, height: 32, borderRadius: 99, fontSize: 16, cursor: 'pointer', color: GRIS }}>✕</button>
          </div>

          {hoja.lineas.map((l, i) => {
            const e = estimar(l, pre)
            const opciones = [...f.piscinas.map(p => String(p.numero)), ...(l.p && !f.piscinas.some(p => String(p.numero) === l.p) ? [l.p] : [])]
            return (
              <div key={i} style={{ border: `1px solid ${LINEA}`, borderRadius: 14, padding: 12, marginBottom: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: movil ? '1fr 1.4fr 1fr' : '0.9fr 1.2fr 0.9fr 1.5fr 1.1fr auto', gap: 8, alignItems: 'end' }}>
                  <div>{lbl('Piscina')}
                    <select value={l.p} onChange={ev => setL(i, 'p', ev.target.value)} style={sel}>
                      <option value="">—</option>
                      {opciones.map(n => <option key={n} value={n} disabled={n !== l.p && usadas.includes(n)}>P{n}</option>)}
                    </select>
                  </div>
                  <div>{lbl('Libras')}<input inputMode="numeric" value={l.lbs} placeholder="15000" onChange={ev => setL(i, 'lbs', ev.target.value.replace(/[^\d.]/g, ''))} style={sel} /></div>
                  <div>{lbl('Gramaje')}<input value={l.gr} placeholder="30" onChange={ev => setL(i, 'gr', ev.target.value)} style={sel} /></div>
                  <div style={{ gridColumn: movil ? '1 / 3' : 'auto' }}>{lbl('Empacadora')}
                    <select value={l.emp} onChange={ev => { if (ev.target.value === '__nueva') setNuevaEmp({ nombre: '', linea: i }); else setL(i, 'emp', ev.target.value) }} style={sel}>
                      <option value="">Sin asignar</option>
                      {EMPS.map(x => <option key={x} value={x}>{nombreBonito(x)}</option>)}
                      <option value="__nueva">+ Agregar empacadora…</option>
                    </select>
                  </div>
                  <div>{lbl('Tipo')}
                    <select value={l.pres} onChange={ev => setL(i, 'pres', ev.target.value)} style={sel}><option>Entero</option><option>Cola</option></select>
                  </div>
                  {!movil && <button onClick={() => quitarL(i)} aria-label="Quitar piscina" style={{ border: 0, background: 'none', color: '#94a3b8', fontSize: 18, cursor: 'pointer', paddingBottom: 10 }}>✕</button>}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 9, fontSize: 12, color: GRIS, gap: 8, flexWrap: 'wrap' }}>
                  <span>{e ? <>Talla <b style={{ color: TINTA }}>{e.talla}</b> {e.pres.toLowerCase()} · {e.precio ? <b style={{ color: TINTA }}>${e.precio.toFixed(2)}</b> : <span style={{ color: '#b45309' }}>sin precio</span>}{e.mezcla ? <span style={{ color: '#b45309' }}> · ⚠ mezcla {e.mezcla[0]} a {e.mezcla[1]}</span> : ''}</> : 'Escribe el gramaje para ver la talla'}</span>
                  <span>
                    {e?.perdida > 0 && <span style={{ color: '#b45309', marginRight: 8 }}>{nombreBonito(e.mejorE)} paga ${e.mejorP.toFixed(2)}</span>}
                    <b style={{ color: '#15803d', fontSize: 13 }}>{e?.valor ? usd(e.valor) : ''}</b>
                    {movil && <button onClick={() => quitarL(i)} style={{ border: 0, background: 'none', color: '#94a3b8', marginLeft: 8, fontSize: 12, cursor: 'pointer' }}>Quitar</button>}
                  </span>
                </div>
              </div>
            )
          })}
          <button onClick={() => setHoja(h => ({ ...h, lineas: [...h.lineas, { p: '', lbs: '', gr: h.lineas.at(-1)?.gr || '', emp: h.lineas.at(-1)?.emp || '', pres: h.lineas.at(-1)?.pres || 'Entero' }] }))}
            style={{ width: '100%', border: `1.5px dashed #c7d3e0`, background: 'transparent', color: AZUL, borderRadius: 12, padding: 11, fontWeight: 700, fontSize: 13, cursor: 'pointer', marginBottom: 16 }}>+ Agregar otra piscina</button>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f6f8fb', borderRadius: 12, padding: '12px 14px', marginBottom: 16 }}>
            <div><div style={{ fontSize: 11, color: GRIS, fontWeight: 600 }}>Total</div><div style={{ fontSize: 20, fontWeight: 800, color: NAVY }}>{miles(total)} lbs</div></div>
            <div style={{ textAlign: 'right' }}><div style={{ fontSize: 11, color: GRIS, fontWeight: 600 }}>Valor estimado</div><div style={{ fontSize: 20, fontWeight: 800, color: '#15803d' }}>{usd(valor)}</div></div>
          </div>
          <div style={{ fontSize: 11, color: GRIS, marginBottom: 10 }}>Para borrar una piscina, quítala con la ✕ (o deja las libras vacías) y guarda.</div>
          {!hoja.nueva && (prog[`${hoja.diaOrig}|${hoja.finca}`] || []).length > 0 && (
            !hoja.borrar
              ? <button onClick={() => setHoja(h => ({ ...h, borrar: true }))} style={{ border: 0, background: 'none', color: '#b91c1c', fontSize: 13, cursor: 'pointer', padding: '0 0 12px' }}>Borrar esta pesca completa…</button>
              : <div style={{ background: '#FDECEC', borderRadius: 12, padding: 12, marginBottom: 12 }}>
                  <div style={{ fontSize: 13, color: '#8A1F1F', marginBottom: 10 }}>Se borra la pesca de {f.nombre} del {fCorta(hoja.diaOrig)}: {(prog[`${hoja.diaOrig}|${hoja.finca}`] || []).length} piscinas, {miles(totLineas(prog[`${hoja.diaOrig}|${hoja.finca}`]))} lbs.</div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => setHoja(h => ({ ...h, borrar: false }))} style={{ flex: 1, border: `1px solid ${LINEA}`, background: '#fff', color: TINTA, borderRadius: 10, padding: 10, fontSize: 13, cursor: 'pointer' }}>Cancelar</button>
                    <button disabled={guardando} onClick={borrarPesca} style={{ flex: 1, border: 0, background: '#b91c1c', color: '#fff', borderRadius: 10, padding: 10, fontSize: 13, cursor: 'pointer' }}>Sí, borrar</button>
                  </div>
                </div>
          )}
          <button disabled={guardando} onClick={guardarHoja} style={{ width: '100%', border: 0, background: guardando ? '#94a3b8' : AZUL, color: '#fff', borderRadius: 12, padding: 14, fontWeight: 700, fontSize: 15, cursor: guardando ? 'default' : 'pointer' }}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    )
  }

  // ---------- REAL ----------
  function real() {
    const diasR = diasV.filter(d => d <= HOY)
    const celda = (d, f) => {
      const k = `${d}|${f.id}`, pg = totLineas(lin(d, f.id)), g = (guias[k] || []).filter(x => !fEmps.length || fEmps.includes(x.emp))
      const env = g.reduce((a, x) => a + x.env, 0)
      return { k, pg, env, n: g.length, pct: pg ? env / pg : 0 }
    }
    let tPg = 0, tEnv = 0, tN = 0
    diasR.forEach(d => fincasV.forEach(f => { const c = celda(d, f); tPg += c.pg; tEnv += c.env; tN += c.n }))
    const kpi = (l, v, s, color) => <div><div style={{ fontSize: 11, color: GRIS }}>{l}</div><div style={{ fontSize: movil ? 16 : 18, color: color || TINTA }}>{v}</div>{s && <div style={{ fontSize: 11, color: GRIS }}>{s}</div>}</div>
    const resumenR = (
      <div style={{ display: 'grid', gridTemplateColumns: movil ? '1fr 1fr' : 'repeat(3, auto) 1fr', gap: movil ? 14 : 36, alignItems: 'start', padding: '4px 2px 14px' }}>
        {kpi('Programado a hoy', miles(tPg) + ' lbs')}
        {kpi('Enviado en guías', miles(tEnv) + ' lbs', `${tN} guías`)}
        {kpi('Cumplimiento', tPg ? Math.round(tEnv / tPg * 100) + '%' : '—', 'enviado ÷ programado', colorPct(tPg ? tEnv / tPg : 0))}
      </div>
    )
    const barra = c => (
      <div style={{ position: 'relative', height: 6, background: '#eef2f6', borderRadius: 99, marginTop: 6 }}>
        <div style={{ position: 'absolute', inset: 0, width: `${Math.min(100, c.pg ? c.env / c.pg * 100 : 0)}%`, background: colorPct(c.pct), opacity: .55, borderRadius: 99 }} />
      </div>
    )
    if (!diasR.length) return <div style={{ color: GRIS, fontSize: 14, padding: '30px 0', textAlign: 'center' }}>Este aguaje todavía no empieza.</div>
    if (movil) {
      const d = diasR.includes(dia) ? dia : diasR[diasR.length - 1]
      return (
        <div>
          {resumenR}
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', margin: '0 -16px 12px', padding: '0 16px 6px' }}>
            {diasR.map(x => { const s = x === d; return <button key={x} onClick={() => setDia(x)} style={{ flex: '0 0 58px', border: s ? 0 : `1px solid ${LINEA}`, background: s ? NAVY : '#fff', color: s ? '#fff' : TINTA, borderRadius: 14, padding: '8px 0', cursor: 'pointer' }}><div style={{ fontSize: 11, color: s ? '#9EC5EA' : GRIS }}>{x === HOY ? 'Hoy' : cap(dSem(x))}</div><div style={{ fontSize: 18 }}>{dNum(x)}</div></button> })}
          </div>
          {fincasV.map(f => ({ f, c: celda(d, f) })).filter(({ c }) => c.pg || c.n).map(({ f, c }) => (
            <button key={c.k} onClick={() => setHojaR(c.k)} style={{ width: '100%', textAlign: 'left', background: '#fff', border: `1px solid ${LINEA}`, borderRadius: 14, padding: 14, marginBottom: 10, cursor: 'pointer', display: 'block' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ fontSize: 15, color: TINTA }}>{f.nombre}</span><span style={{ fontSize: 15, color: c.env ? colorPct(c.pct) : GRIS }}>{c.env ? (c.pg ? Math.round(c.pct * 100) + '%' : 'sin programa') : 'sin guía'}</span></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', fontSize: 12, color: GRIS, marginTop: 6 }}>
                <span>Prog.<br /><span style={{ color: TINTA, fontSize: 13 }}>{miles(c.pg)}</span></span>
                <span>Enviado<br /><span style={{ color: TINTA, fontSize: 13 }}>{c.env ? miles(c.env) : '—'}</span></span>
              </div>
              {barra(c)}
            </button>
          ))}
        </div>
      )
    }
    const th = { padding: '8px 10px', fontSize: 11, fontWeight: 600, color: TINTA, borderBottom: `1px solid ${LINEA}`, background: '#fafbfd', position: 'sticky', top: 0, zIndex: 2, whiteSpace: 'nowrap', textAlign: 'left' }
    return (
      <div>
        {resumenR}
        <div style={{ background: '#fff', border: `1px solid ${LINEA}`, borderRadius: 16, overflow: 'hidden' }}>
          <div style={{ overflow: 'auto', maxHeight: '70vh' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed', minWidth: 100 + fincasV.length * 180 + 120 }}>
              <colgroup><col style={{ width: 100 }} />{fincasV.map(f => <col key={f.id} />)}<col style={{ width: 120 }} /></colgroup>
              <thead><tr>
                <th style={{ ...th, left: 0, zIndex: 3, paddingLeft: 12 }}>Día</th>
                {fincasV.map(f => <th key={f.id} style={th}>{f.nombre}</th>)}
                <th style={{ ...th, textAlign: 'right', paddingRight: 12 }}>Total día</th>
              </tr></thead>
              <tbody>
                {diasR.map(d => {
                  const cs = fincasV.map(f => celda(d, f)), pg = cs.reduce((a, c) => a + c.pg, 0), env = cs.reduce((a, c) => a + c.env, 0), hoy = d === HOY
                  return (
                    <tr key={d} style={{ background: hoy ? '#f3f8fe' : '#fff' }}>
                      <td style={{ position: 'sticky', left: 0, zIndex: 1, background: hoy ? CIELO : '#fff', padding: '0 12px', borderBottom: `1px solid ${LINEA}`, whiteSpace: 'nowrap', boxShadow: hoy ? `inset 3px 0 0 ${AZUL}` : 'none' }}>{diaLbl(d, hoy)}</td>
                      {cs.map(c => (
                        <td key={c.k} style={{ padding: '4px 5px', borderBottom: `1px solid ${LINEA}`, borderLeft: `1px solid ${LINEA}`, verticalAlign: 'top' }}>
                          {(c.pg || c.n) ? (
                            <button onClick={() => setHojaR(c.k)} className="celda" style={{ width: '100%', textAlign: 'left', border: `1px solid ${LINEA}`, borderRadius: 8, background: '#fff', padding: '6px 8px', cursor: 'pointer', display: 'block' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                                <span style={{ fontSize: 13, color: c.env ? TINTA : GRIS }}>{c.env ? miles(c.env) : 'sin guía'}</span>
                                <span style={{ fontSize: 11, fontWeight: 600, color: c.env && c.pg ? colorPct(c.pct) : GRIS }}>{c.env && c.pg ? Math.round(c.pct * 100) + '%' : c.env ? 'sin prog.' : ''}</span>
                              </div>
                              {barra(c)}
                              <div style={{ fontSize: 10, color: GRIS, marginTop: 4, whiteSpace: 'nowrap' }}>prog. {miles(c.pg)}</div>
                            </button>
                          ) : null}
                        </td>
                      ))}
                      <td style={{ padding: '0 12px', borderBottom: `1px solid ${LINEA}`, textAlign: 'right', fontSize: 13 }}>
                        <div style={{ color: TINTA }}>{env ? miles(env) : '—'}</div>
                        <div style={{ fontSize: 10, color: GRIS }}>de {miles(pg)}</div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 16, padding: '10px 14px', borderTop: `1px solid ${LINEA}`, fontSize: 11, color: GRIS, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 26, height: 6, background: '#eef2f6', borderRadius: 99, position: 'relative', display: 'inline-block' }}><span style={{ position: 'absolute', inset: 0, width: '70%', background: '#15803d', opacity: .55, borderRadius: 99 }} /></span>enviado sobre programado</span>
            <span><span style={{ color: '#15803d' }}>●</span> 95% o más</span><span><span style={{ color: '#b45309' }}>●</span> 85–94%</span><span><span style={{ color: '#b91c1c' }}>●</span> menos de 85%</span>
            <span style={{ flex: 1 }} /><span>Lo enviado sale solo de las guías de CostaLogistics (fecha del despacho).</span>
          </div>
        </div>
      </div>
    )
  }

  function panelReal() {
    if (!hojaR) return null
    const [d, fId] = hojaR.split('|'), f = fincas.find(x => x.id === fId), lsProg = prog[hojaR] || [], gs = guias[hojaR] || []
    const tEnv = gs.reduce((a, x) => a + x.env, 0), tPg = totLineas(lsProg)
    const pgDe = p => totLineas(lsProg.filter(y => y.p === p))
    const thR = { fontSize: 11, color: GRIS, fontWeight: 500, padding: '6px 8px', textAlign: 'center', borderBottom: `1px solid ${LINEA}` }
    const tdR = { fontSize: 13, color: TINTA, padding: '8px', textAlign: 'center', borderBottom: `1px solid ${LINEA}` }
    return (
      <div onClick={() => setHojaR(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(2,40,71,.35)', zIndex: 20, display: 'flex', alignItems: movil ? 'flex-end' : 'center', justifyContent: 'center' }}>
        <div onClick={e => e.stopPropagation()} style={{ background: '#fff', width: movil ? '100%' : 760, maxHeight: '92vh', overflowY: 'auto', borderRadius: movil ? '22px 22px 0 0' : 20, padding: movil ? 18 : 24, boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <div><div style={{ fontSize: 18, color: TINTA }}>{f.nombre}</div><div style={{ fontSize: 12, color: GRIS }}>{cap(dSem(d))} {dNum(d)} {dMes(d)} · guías de CostaLogistics</div></div>
            <button onClick={() => setHojaR(null)} aria-label="Cerrar" style={{ border: 0, background: '#f1f5f9', width: 32, height: 32, borderRadius: 99, fontSize: 16, cursor: 'pointer', color: GRIS }}>✕</button>
          </div>
          {gs.length === 0 ? <div style={{ color: GRIS, fontSize: 13, padding: '20px 0' }}>Todavía no hay guías de esta finca este día. Aparecen solas cuando Logística crea la guía.</div> : (
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
              <thead><tr><th style={{ ...thR, textAlign: 'left' }}>Guía</th><th style={thR}>Piscina</th>{!movil && <th style={thR}>Empacadora</th>}<th style={thR}>Programado</th><th style={thR}>Enviado (guía)</th><th style={thR}>%</th></tr></thead>
              <tbody>
                {gs.map((x, i) => { const pg = pgDe(x.p); return (
                  <tr key={i}>
                    <td style={{ ...tdR, textAlign: 'left' }}>{x.n}</td>
                    <td style={tdR}>{x.p ? 'P' + x.p : '—'}</td>
                    {!movil && <td style={tdR}><Chip emp={x.emp} /></td>}
                    <td style={{ ...tdR, color: GRIS }}>{pg ? miles(pg) : '—'}</td>
                    <td style={tdR}>{miles(x.env)}</td>
                    <td style={{ ...tdR, color: pg ? colorPct(x.env / pg) : GRIS }}>{pg ? Math.round(x.env / pg * 100) + '%' : '—'}</td>
                  </tr>
                ) })}
              </tbody>
            </table>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', background: '#f6f8fb', borderRadius: 12, padding: '12px 14px', margin: '14px 0' }}>
            <div><div style={{ fontSize: 11, color: GRIS }}>Programado</div><div style={{ fontSize: 16, color: TINTA }}>{miles(tPg)}</div></div>
            <div><div style={{ fontSize: 11, color: GRIS }}>Enviado</div><div style={{ fontSize: 16, color: TINTA }}>{miles(tEnv)}</div></div>
            <div style={{ textAlign: 'right' }}><div style={{ fontSize: 11, color: GRIS }}>Enviado − programado</div><div style={{ fontSize: 16, color: tEnv && tPg ? colorPct(tEnv / tPg) : GRIS }}>{tEnv ? (tEnv - tPg > 0 ? '+' : '') + miles(tEnv - tPg) : '—'}</div></div>
          </div>
          {lsProg.length > 0 && <div style={{ fontSize: 12, color: GRIS }}>Programado: {lsProg.map(l => `P${l.p} ${miles(num(l.lbs))}`).join(' · ')}</div>}
        </div>
      </div>
    )
  }

  // ---------- PRECIOS ----------
  function precios() {
    const vista = editP || pre
    const lbsTalla = {}
    DIAS.forEach(d => fincas.forEach(f => (prog[`${d}|${f.id}`] || []).forEach(l => { const e = estimar(l, pre); if (e) { const k = `${e.pres}|${e.talla}`; lbsTalla[k] = (lbsTalla[k] || 0) + num(l.lbs) } })))
    const tallasDe = tipo => TALLAS[tipo].filter(t => editP || Object.keys(vista[`${tipo}|${t}`] || {}).length || lbsTalla[`${tipo}|${t}`] || ['20/30', '30/40', '40/50', '50/60', '60/70', '16/21', '21/26', '26/30', '31/36', '36/40', '41/50'].includes(t))
    const promDe = r => { const v = Object.values(r || {}).map(num).filter(Boolean); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0 }
    const setP = (key, e, val) => setEditP(p => ({ ...p, [key]: { ...(p[key] || {}), [e]: val } }))
    const guardarPrecios = async () => {
      setGuardando(true)
      const cambios = [], borrar = []
      Object.keys(TALLAS).forEach(tipo => TALLAS[tipo].forEach(t => EMPS.forEach(e => {
        const k = `${tipo}|${t}`, antes = pre[k]?.[e], ahora = editP[k]?.[e]
        const v = ahora === '' || ahora == null ? null : Number(String(ahora).replace(',', '.'))
        if (v == null && antes != null) borrar.push({ tipo: tipo.toLowerCase(), talla: t, empacadora: e })
        else if (v != null && !isNaN(v) && v !== antes) cambios.push({ pesca_aguaje_id: agId, aguaje_id: ag.realId, empacadora: e, tipo: tipo.toLowerCase(), talla: t, precio: v, updated_at: new Date().toISOString() })
      })))
      const errores = []
      if (cambios.length) { const { error: er } = await supabaseCL.from('pesca_precio').upsert(cambios, { onConflict: 'pesca_aguaje_id,empacadora,tipo,talla' }); if (er) errores.push(er.message) }
      for (const b of borrar) { const { error: er } = await supabaseCL.from('pesca_precio').delete().eq('pesca_aguaje_id', agId).eq('empacadora', b.empacadora).eq('tipo', b.tipo).eq('talla', b.talla); if (er) errores.push(er.message) }
      const { data } = await todo(() => supabaseCL.from('pesca_precio').select('*').order('id'))
      if (data) setPreciosDB(data)
      setGuardando(false)
      if (errores.length) { avisar('No se guardaron todos los precios: ' + errores[0]); return }
      setEditP(null)
      avisar(`Precios del aguaje ${ag.n} guardados`)
    }
    const copiarAnterior = () => {
      if (!agAnt) return
      setEditP(p => { const c = { ...p }; Object.entries(preAnt).forEach(([k, r]) => { c[k] = { ...(c[k] || {}) }; Object.entries(r).forEach(([e, v]) => { if (c[k][e] == null || c[k][e] === '') c[k][e] = v }) }); return c })
      setEmpsExtra(x => [...new Set([...x, ...Object.values(preAnt).flatMap(r => Object.keys(r))])])
    }
    const sepB = `1px solid ${LINEA}`
    const th = { padding: movil ? '10px 8px' : '12px 12px', fontSize: 11, color: GRIS, fontWeight: 500, textAlign: 'center', borderBottom: sepB, borderLeft: sepB, whiteSpace: 'nowrap', background: '#fff' }
    const td = { padding: movil ? '8px' : '9px 12px', borderBottom: sepB, borderLeft: sepB, textAlign: 'center', fontSize: 14, color: TINTA, whiteSpace: 'nowrap' }
    const boton = { border: `1px solid ${LINEA}`, background: '#fff', color: TINTA, borderRadius: 8, padding: '7px 12px', fontSize: 12, cursor: 'pointer' }
    return (
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={{ fontSize: 12, color: editP ? AZUL : GRIS }}>{editP ? 'Editando: escribe el precio en cada casilla. Déjala vacía si esa empacadora no compra la talla.' : <>Precio por libra · aguaje {ag.n} · <span style={{ color: '#15803d' }}>Mejor precio de cada talla</span></>}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={() => setNuevaEmp({ nombre: '' })} style={boton}>+ Empacadora</button>
            {editP ? <>
              {agAnt && <button onClick={copiarAnterior} style={boton}>Copiar del aguaje {agAnt.n}</button>}
              <button onClick={() => setEditP(null)} style={boton}>Cancelar</button>
              <button disabled={guardando} onClick={guardarPrecios} style={{ ...boton, background: NAVY, color: '#fff', border: 0, padding: '7px 16px' }}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            </> : <button onClick={() => setEditP(JSON.parse(JSON.stringify(pre)))} style={{ ...boton, background: NAVY, color: '#fff', border: 0, padding: '7px 16px' }}>Editar precios</button>}
          </div>
        </div>
        {!EMPS.length && !editP ? <div style={{ background: '#fff', border: sepB, borderRadius: 16, padding: 30, textAlign: 'center', color: GRIS, fontSize: 14 }}>Este aguaje todavía no tiene precios. Toca «Editar precios»{agAnt ? ` y luego «Copiar del aguaje ${agAnt.n}»` : ''}.</div> : (
          <div style={{ background: '#fff', border: editP ? `1.5px solid ${AZUL}` : sepB, borderRadius: 16, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%' }}>
                <thead>
                  <tr>
                    <th style={{ ...th, textAlign: 'left', borderLeft: 0, position: 'sticky', left: 0, zIndex: 2 }}>Talla</th>
                    {!movil && <th style={th}>Gramos</th>}
                    {movil && <th style={th}>Prom.</th>}
                    {EMPS.map(e => { const [bg, fg] = colorEmp(e); return <th key={e} style={{ ...th, background: bg, color: fg, fontWeight: 500, fontSize: 12 }}>{nombreBonito(e)}</th> })}
                    {!movil && <th style={th}>Promedio</th>}
                    {!movil && agAnt && <th style={th} title={`Cuánto subió o bajó el promedio comparado con el aguaje ${agAnt.n}`}>Diferencia vs aguaje {agAnt.n}</th>}
                    {!movil && <th style={th}>Programado</th>}
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(TALLAS).map(tipo => [
                    <tr key={tipo}><td colSpan={EMPS.length + 6} style={{ padding: movil ? '14px 8px 6px' : '16px 14px 6px', fontSize: 11, color: GRIS, letterSpacing: '.08em', textTransform: 'uppercase', borderBottom: sepB, background: '#fafbfd' }}>{tipo}</td></tr>,
                    ...tallasDe(tipo).map(t => {
                      const key = `${tipo}|${t}`, r = vista[key] || {}, vals = EMPS.map(e => num(r[e])).filter(Boolean), mejor = Math.max(0, ...vals), prom = promDe(pre[key])
                      const ant = promDe(preAnt[key]), dif = prom && ant ? prom - ant : 0, lbs = lbsTalla[key] || 0
                      return (
                        <tr key={key} className="filaP">
                          <td style={{ ...td, textAlign: 'left', borderLeft: 0, position: 'sticky', left: 0, background: '#fff', fontWeight: 500 }}>{t}{movil && <div style={{ fontSize: 10, color: GRIS, fontWeight: 400 }}>{rangoGramos(tipo, t)}</div>}</td>
                          {!movil && <td style={{ ...td, color: GRIS, fontSize: 12 }}>{rangoGramos(tipo, t)}</td>}
                          {movil && <td style={{ ...td, color: GRIS }}>{prom ? prom.toFixed(2) : '—'}</td>}
                          {EMPS.map(e => {
                            const v = r[e], top = !!num(v) && num(v) === mejor && vals.length > 1
                            const txt = v == null ? '' : typeof v === 'number' ? v.toFixed(2) : v
                            return (
                              <td key={e} style={{ ...td, padding: editP ? '4px 8px' : td.padding }}>
                                {editP
                                  ? <input value={txt} placeholder="—" inputMode="decimal" onChange={ev => setP(key, e, ev.target.value)} style={{ width: movil ? 56 : 70, textAlign: 'center', border: `1px solid ${LINEA}`, background: '#f8fafc', color: TINTA, borderRadius: 8, padding: '6px 4px', fontSize: 14, outline: 'none', fontFamily: 'inherit' }} />
                                  : <span style={{ color: top ? '#15803d' : v == null ? '#cbd5e1' : TINTA, fontWeight: top ? 600 : 400 }}>{txt || '—'}</span>}
                              </td>
                            )
                          })}
                          {!movil && <td style={{ ...td, fontWeight: 500 }}>{prom ? '$' + prom.toFixed(2) : '—'}</td>}
                          {!movil && agAnt && <td style={{ ...td, fontSize: 12, color: dif > 0.004 ? '#15803d' : dif < -0.004 ? '#b45309' : GRIS }}>{!prom || !ant ? '—' : Math.abs(dif) < 0.005 ? '$0.00' : `${dif > 0 ? '+' : '−'}$${Math.abs(dif).toFixed(2)}`}</td>}
                          {!movil && <td style={{ ...td, fontSize: 12, color: lbs ? TINTA : '#cbd5e1' }}>{lbs ? miles(lbs) + ' lbs' : '—'}</td>}
                        </tr>
                      )
                    }),
                  ])}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div style={{ fontSize: 11, color: GRIS, marginTop: 8 }}>El verde es el mejor precio de cada talla. Los gramos salen de la fórmula: entero = 1000 ÷ camarones por kilo; cola = 454 ÷ (colas por libra × 0,65).</div>
      </div>
    )
  }

  // ---------- Empacadora nueva ----------
  function formNuevaEmp() {
    if (nuevaEmp == null) return null
    const nombre = nuevaEmp.nombre.trim().toUpperCase(), repetida = EMPS.includes(nombre)
    const ok = nombre.length > 1 && !repetida
    const [bg, fg] = colorEmp(nombre)
    const crear = () => {
      setEmpsExtra(x => [...x, nombre])
      if (nuevaEmp.linea != null && hoja) setHoja(h => ({ ...h, lineas: h.lineas.map((l, j) => j === nuevaEmp.linea ? { ...l, emp: nombre } : l) }))
      if (sub === 'precios' && !editP) setEditP(JSON.parse(JSON.stringify(pre)))
      setNuevaEmp(null)
    }
    return (
      <div onClick={() => setNuevaEmp(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(2,40,71,.35)', zIndex: 25, display: 'flex', alignItems: movil ? 'flex-end' : 'center', justifyContent: 'center' }}>
        <div onClick={e => e.stopPropagation()} style={{ background: '#fff', width: movil ? '100%' : 420, borderRadius: movil ? '22px 22px 0 0' : 20, padding: movil ? 18 : 24, boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <div style={{ fontSize: 18, fontWeight: 500, color: TINTA }}>Nueva empacadora</div>
            <button onClick={() => setNuevaEmp(null)} aria-label="Cerrar" style={{ border: 0, background: '#f1f5f9', width: 32, height: 32, borderRadius: 99, fontSize: 16, cursor: 'pointer', color: GRIS }}>✕</button>
          </div>
          <div style={{ fontSize: 12, color: GRIS, marginBottom: 14 }}>Aparece como columna en Precios, en la lista al anotar una pesca y en los filtros. Queda guardada cuando le pones un precio o la usas en una pesca.</div>
          <input autoFocus value={nuevaEmp.nombre} placeholder="Nombre, ej: Songa" onChange={e => setNuevaEmp(n => ({ ...n, nombre: e.target.value }))} onKeyDown={e => e.key === 'Enter' && ok && crear()}
            style={{ width: '100%', boxSizing: 'border-box', border: `1.5px solid ${LINEA}`, borderRadius: 10, padding: 12, fontSize: 15, color: TINTA, fontFamily: 'inherit', marginBottom: 8 }} />
          {repetida && <div style={{ color: '#b91c1c', fontSize: 12, marginBottom: 8 }}>Ya existe una empacadora con ese nombre.</div>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: GRIS, margin: '6px 0 12px' }}>Así se verá: <span style={{ background: bg, color: fg, fontSize: 12, padding: '4px 12px', borderRadius: 99 }}>{nombre ? nombreBonito(nombre) : '—'}</span></div>
          <button disabled={!ok} onClick={crear} style={{ width: '100%', border: 0, background: ok ? AZUL : '#cbd5e1', color: '#fff', borderRadius: 12, padding: 13, fontSize: 15, cursor: ok ? 'pointer' : 'default' }}>Agregar empacadora</button>
        </div>
      </div>
    )
  }

  // ---------- Resumen ----------
  function resumenAnio() {
    if (!resumen || resumen.anio !== ag.anio) return <div style={{ color: GRIS, padding: 30 }}>Cargando resumen…</div>
    const anio = ag.anio
    const delAnio = aguajes.filter(a => a.anio === anio)
    const filas = delAnio.map(a => ({
      n: a.n, cerrado: a.fin < HOY, prog: a.lbs,
      env: resumen.env.filter(g => a.realId && g.aguaje_id === a.realId && fincas.some(f => f.id === g.finca_id)).reduce((s, g) => s + num(g.lbs), 0),
      excel: num(resumen.hist.find(h => h.anio === anio && h.aguaje === a.n)?.recibido) || null,
      e25: num(resumen.hist.find(h => h.anio === anio - 1 && h.aguaje === a.n)?.recibido) || null,
    })).filter(f => f.prog || f.env || f.excel)
    const preciosN = preciosDB.filter(p => p.precio != null).map(p => ({ ...p, n: delAnio.find(a => a.id === p.pesca_aguaje_id)?.n })).filter(p => p.n)
    return <ResumenPesca movil={movil} anio={anio} filas={filas} precios={preciosN} anual={resumen.anual} />
  }

  return (
    <div style={{ background: '#f4f7fb', minHeight: '100vh', padding: movil ? '14px 16px 40px' : '18px 28px 40px', fontFamily: "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif", boxSizing: 'border-box' }}>
      <style>{'.celda:hover{border-color:#0D6CB0 !important}.filaP:hover td{background:#fafcfe !important}.vacia:hover{border-color:#cbd5e1 !important}@media print{.no-print{display:none !important}.tabla-pesca{max-height:none !important;overflow:visible !important}body{background:#fff}}'}</style>
      <div style={{ maxWidth: 1600, margin: '0 auto' }}>
        <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <button onClick={() => navigate('/')} style={{ border: 0, background: 'transparent', color: GRIS, fontSize: 13, cursor: 'pointer', padding: 0 }}>← Volver</button>
          <span style={{ fontSize: 11, color: '#a16207', background: '#FEF9C3', borderRadius: 99, padding: '3px 10px' }}>En prueba · solo lo ven 3 personas</span>
        </div>
        {cabecera}
        {nav}
        {(sub === 'programa' || sub === 'real') && barraFiltros}
        {sub === 'programa' && (movil ? programaMovil() : tabla())}
        {sub === 'precios' && precios()}
        {sub === 'real' && real()}
        {sub === 'resumen' && resumenAnio()}
      </div>
      {editor()}
      {formNuevaEmp()}
      {formAguaje()}
      {panelReal()}
      {aviso && (
        <div style={{ position: 'fixed', bottom: 22, left: '50%', transform: 'translateX(-50%)', background: TINTA, color: '#fff', borderRadius: 12, padding: '11px 16px', fontSize: 13, display: 'flex', gap: 16, alignItems: 'center', zIndex: 30, boxShadow: '0 10px 30px rgba(0,0,0,.2)', maxWidth: '92vw' }}>
          {aviso.texto}
          {aviso.deshacer && <button onClick={() => { aviso.deshacer(); setAviso(null) }} style={{ border: 0, background: 'transparent', color: '#9EC5EA', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>Deshacer</button>}
        </div>
      )}
    </div>
  )
}
