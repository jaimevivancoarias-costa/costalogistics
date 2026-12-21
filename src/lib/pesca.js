// Programa de pesca: colores, fechas, tallas y precios (sin datos de clientes: todo sale de la base)
import { useEffect, useState } from 'react'
import { supabaseCL } from './supabase'

export const NAVY = '#022847', AZUL = '#0D6CB0', CIELO = '#E8F2FB', TINTA = '#0B1E33', GRIS = '#64748b', LINEA = '#e8edf3'

// Fincas propias de CostaMarket (mismas de Producción). F ARIAS del Excel = SEVILLA.
export const FINCAS_PROPIAS = ['LIMONVER', 'AUSTROMAR', 'NUTRIFEED', 'MAREXPORT', 'REYMAR', 'PACIMAR', 'OCEANAZUL', 'OCEANMARKET', 'AGRIMARINE', 'SEVILLA', 'LANGISA']

export const hoyISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) }
export const sumar = (f, n) => { const d = new Date(f + 'T12:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
export const diasDe = (ini, fin) => { const r = []; for (let d = ini; d <= fin; d = sumar(d, 1)) r.push(d); return r }
export const num = v => Number(v) || 0
export const miles = n => Math.round(n || 0).toLocaleString('es-EC')
export const usd = n => '$' + Math.round(n || 0).toLocaleString('es-EC')
export const dSem = d => new Date(d + 'T12:00').toLocaleDateString('es-EC', { weekday: 'short' }).replace('.', '')
export const dNum = d => new Date(d + 'T12:00').getDate()
export const dMes = d => new Date(d + 'T12:00').toLocaleDateString('es-EC', { month: 'short' }).replace('.', '')
export const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : ''
export const fCorta = f => f ? `${dNum(f)} ${dMes(f)}` : ''
export const nombreBonito = e => (e || '').toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase())
export const colorPct = p => p >= 0.95 ? '#15803d' : p >= 0.85 ? '#b45309' : '#b91c1c'

// Color fijo por empacadora: las más usadas tienen su propio color (todos distintos); el resto sale del nombre
const COLORES = {
  'EXPOTUNA': ['#DCEBFB', '#0C447C'], 'PROMARISCO': ['#FFF1B8', '#7A5B00'], 'PRORIOSA': ['#DDF3D3', '#2F5D0E'],
  'STA PRISCILA': ['#FDE3C8', '#7A4508'], 'CEPROMAR': ['#D3F1EC', '#0F5E55'], 'PACIFIC SEAFOOD': ['#FBDDEE', '#7D1F5C'],
  'OMARSA': ['#E6E0FA', '#3C3489'], 'CEAEXPORT': ['#FBDADA', '#8A1F1F'], 'PCC': ['#D6F0FA', '#075985'],
  'MAR ECUADOR': ['#ECF5C9', '#4D5B0B'], 'PROPEMAR': ['#EFE2D6', '#5C3A1E'], 'AQUAGOLD': ['#F8EBC7', '#6B4E00'],
  'BGR': ['#E2E8F0', '#334155'], 'LAMAR': ['#FCE1E4', '#9F1239'], 'ECUAMARISCO': ['#E0E7FF', '#3730A3'],
}
const PALETA = Object.values(COLORES)
export const colorEmp = e => { if (!e) return ['#f1f5f9', '#64748b']; if (COLORES[e]) return COLORES[e]; let h = 7; for (const c of e) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETA[h % PALETA.length] }

// Tallas. Entero: camarones por kilo = 1000 ÷ gramos. Cola: colas por libra = 454 ÷ (gramos × 0,65).
export const RENDIMIENTO_COLA = 0.65
export const TALLAS = { Entero: ['10/20', '20/30', '30/40', '40/50', '50/60', '60/70', '70/80'], Cola: ['U15', '16/21', '21/26', '26/30', '31/36', '36/40', '41/50', '51/60', '61/70'] }
export const RANGOS = {
  Entero: [[10, 20, '10/20'], [20, 30, '20/30'], [30, 40, '30/40'], [40, 50, '40/50'], [50, 60, '50/60'], [60, 70, '60/70'], [70, 80, '70/80'], [80, 100, '80/100'], [100, 120, '100/120']],
  Cola: [[0, 16, 'U15'], [16, 21, '16/21'], [21, 26, '21/26'], [26, 31, '26/30'], [31, 36, '31/36'], [36, 41, '36/40'], [41, 51, '41/50'], [51, 61, '51/60'], [61, 71, '61/70'], [71, 91, '71/90']],
}
export const gramosDe = gr => { const n = String(gr ?? '').split(/[-–a/]/).map(x => parseFloat(x.replace(',', '.'))).filter(x => x > 0); return n.length ? { min: Math.min(...n), max: Math.max(...n), prom: n.reduce((a, b) => a + b, 0) / n.length } : null }
export const conteo = (g, pres) => pres === 'Cola' ? 454 / (g * RENDIMIENTO_COLA) : 1000 / g
export const tallaDe = (g, pres) => { const c = conteo(g, pres); return (RANGOS[pres].find(([lo, hi]) => c >= lo && c < hi) || [, , c < 20 ? 'Más grande' : 'Más pequeña'])[2] }
export const rangoGramos = (tipo, t) => { const r = RANGOS[tipo].find(x => x[2] === t); if (!r) return ''; const g = c => tipo === 'Cola' ? 454 / (c * RENDIMIENTO_COLA) : 1000 / c; return r[0] === 0 ? `más de ${Math.round(g(r[1]))} g` : `${Math.round(g(r[0]))}–${Math.round(g(r[1]))} g` }

// precios = { 'Entero|30/40': { EXPOTUNA: 3.5, ... } }
export function estimar(l, precios) {
  const g = gramosDe(l?.gr); if (!g) return null
  const pres = l.pres || 'Entero', talla = tallaDe(g.prom, pres)
  const mezcla = tallaDe(g.min, pres) !== tallaDe(g.max, pres) ? [tallaDe(g.max, pres), tallaDe(g.min, pres)] : null
  const fila = precios[`${pres}|${talla}`] || {}
  const precio = l.emp ? num(fila[l.emp]) || null : null
  let mejorP = 0, mejorE = null
  Object.entries(fila).forEach(([e, p]) => { if (num(p) > mejorP) { mejorP = num(p); mejorE = e } })
  const lbs = num(l.lbs)
  return { pres, talla, mezcla, g, precio, valor: precio ? precio * lbs : null, mejorP, mejorE, perdida: precio && mejorP > precio ? (mejorP - precio) * lbs : 0 }
}

export function useMovil() {
  const [m, setM] = useState(window.innerWidth < 760)
  useEffect(() => { const f = () => setM(window.innerWidth < 760); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  return m
}

// Trae todas las filas (Supabase entrega máximo 1000 por consulta)
export async function todo(consulta) {
  const r = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await consulta().range(i, i + 999)
    if (error) return { data: null, error }
    r.push(...data)
    if (data.length < 1000) return { data: r, error: null }
  }
}

// Quién puede ver el Programa de pesca: lo decide la base (función pesca_acceso), no el navegador
let accesoCache = null
export function usePescaAcceso(userId) {
  const [ok, setOk] = useState(accesoCache?.id === userId ? accesoCache.ok : null)
  useEffect(() => {
    if (!userId) { setOk(false); return }
    if (accesoCache?.id === userId) { setOk(accesoCache.ok); return }
    supabaseCL.rpc('pesca_acceso').then(({ data }) => { accesoCache = { id: userId, ok: data === true }; setOk(data === true) })
  }, [userId])
  return ok
}
