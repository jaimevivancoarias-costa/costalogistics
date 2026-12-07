// Reglas de ingreso y costo terrestre. Son las mismas de la Liquidación del cliente, para que los reportes cuadren.
const n = v => parseFloat(v) || 0

// Logística del cliente: no se cobra. Camión "Externo": solo su tarifa propia (sin tarifa = $0, solo registro).
export function tarifaDelCamion(dt, tarifaCliente) {
  if (dt?.es_logistica_cliente) return 0
  if (dt?.externo) return n(dt.tarifa_externa)
  return tarifaCliente
}

// Ingreso terrestre de un despacho = flete guía por guía + stand by cobrado al cliente.
export function ingresoTerrestre({ guias, dts, liqs, tarifa }) {
  const porId = Object.fromEntries(dts.map(dt => [dt.id, dt]))
  const flete = guias.reduce((s, g) => s + n(g.lbs_recibidas) * tarifaDelCamion(porId[g.despacho_transportista_id], tarifa), 0)
  const standby = dts
    .filter(dt => dt.tipo === 'terrestre' && !dt.es_logistica_cliente)
    .reduce((s, dt) => s + n(dt.standby_cliente ?? liqs.find(l => l.transportista_id === dt.transportista_id)?.standby), 0)
  return flete + standby
}

// El viático se descuenta del pago porque ya se entregó, pero igual es costo.
export const costoTransporte = l => n(l.total_pagar) + n(l.viatico)
