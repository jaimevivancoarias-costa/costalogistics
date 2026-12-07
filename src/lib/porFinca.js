// Reconstruye lo capturado por finca al reabrir un transportista, sin cambiar lo que no se tocó.
const entero = v => parseInt(v) || 0

const binsPorFinca = guias => guias.reduce((o, g) => {
  if (g.finca_id) o[g.finca_id] = (o[g.finca_id] || 0) + entero(g.bins)
  return o
}, {})

// Cable automático: 4 por bin. Escribir plástico lo deja en 0; pulsar "Auto" lo pide de nuevo (pedido).
// Lo escrito a mano siempre se respeta.
export const cableAuto = (bins, plastico, pedido) => !pedido && entero(plastico) > 0 ? 0 : entero(bins) * 4

const autoDe = (m, bins, mult, plastico) => m.auto === 'sacos' ? entero(bins) * mult : cableAuto(bins, plastico)

// Fría (22) o Caliente (23) no se guarda como campo: se deduce de los sacos guardados.
export function multiplicadorGuardado(filas, transportista, guias) {
  const bins = binsPorFinca(guias)
  const pares = filas?.length
    ? filas.filter(r => !r.sacos_hielo_usado_manual).map(r => [r.sacos_hielo_usado, bins[r.finca_id]])
    : [[transportista?.sacos_hielo, transportista?.bins_total]]
  const veces = m => pares.filter(([s, b]) => entero(b) > 0 && entero(s) === entero(b) * m).length
  return veces(22) > veces(23) ? 22 : 23
}

export function valoresPorFinca({ filas, transportista, guias, multiplicador, DEV, DAN, USADO }) {
  const bins = binsPorFinca(guias)
  const ids = Object.keys(bins)
  const o = {}
  const poner = (finca, key, valor) => { o[finca] = { ...(o[finca] || {}), [key]: valor } }
  const principal = guias.map(g => g.finca_id).find(Boolean) || filas?.[0]?.finca_id
  const soloDelTotal = (key, total) => {
    const suma = Object.values(o).reduce((s, f) => s + entero(f[key]), 0)
    if (principal && suma === 0 && entero(total) > 0) poner(principal, key, String(total))
  }

  ;(filas || []).forEach(r => {
    o[r.finca_id] = o[r.finca_id] || {}
    ;[...DEV, ...DAN].forEach(m => { if (r[m.col]) poner(r.finca_id, m.key, String(r[m.col])) })
    USADO.forEach(m => {
      if (!m.auto) { if (r[m.col]) poner(r.finca_id, m.key, String(r[m.col])); return }
      if (r[m.col] === null || r[m.col] === undefined) return
      poner(r.finca_id, m.key, String(r[m.col]))
      if (m.auto === 'cable' && !r[m.mcol] && entero(r.sellos_plastico_usado) > 0 && entero(r[m.col]) > 0 && entero(r[m.col]) === cableAuto(bins[r.finca_id])) {
        poner(r.finca_id, 'uCableP', true)
        return
      }
      // Si lo guardado no coincide con el cálculo, se respeta como manual.
      if (r[m.mcol] || entero(r[m.col]) !== autoDe(m, bins[r.finca_id], multiplicador, r.sellos_plastico_usado)) poner(r.finca_id, m.mkey, true)
    })
  })

  // Datos antiguos que solo quedaron en el total del transportista.
  ;[...DEV, ...DAN].forEach(m => soloDelTotal(m.key, transportista?.[m.col]))
  USADO.filter(m => !m.auto).forEach(m => soloDelTotal(m.key, transportista?.[m.tcol]))

  if (!filas?.length && principal) {
    USADO.filter(m => m.auto).forEach(m => {
      const total = transportista?.[m.tcol]
      if (total === null || total === undefined) return
      const calculado = ids.reduce((s, id) => s + autoDe(m, bins[id], multiplicador, o[id]?.uPlast), 0)
      if (entero(total) === calculado) return
      ;[...new Set([principal, ...ids])].forEach(id => {
        poner(id, m.key, id === principal ? String(total) : '0')
        poner(id, m.mkey, true)
      })
    })
  }
  return o
}
