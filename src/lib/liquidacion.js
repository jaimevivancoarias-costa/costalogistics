// Fórmula única del pago al transportista y reglas para no perder datos al editar.
const n = v => parseFloat(v) || 0

// Pago = bruto − descuentos. El viático se resta (ya se entregó al chofer).
export function calcularLiquidacion(r) {
  const tarifa = n(r.tarifa_bin)
  const bruto = n(r.bins_transportados) * tarifa + n(r.standby) + n(r.trasbordo) + n(r.bins_adicionales) * tarifa
  const descuentos = n(r.bins_no_devueltos) * n(r.tarifa_bin_devuelto) + n(r.viatico) + n(r.descuento_kavetas)
  return { bruto, descuentos, total: bruto - descuentos }
}

// Desde 10 bins, una tarifa vacía o en 0 se llena con la normal. Con menos, se escribe a mano.
export function tarifaPorDefecto(tarifa, bins, normal = 28.84) {
  return n(tarifa) === 0 && n(bins) >= 10 ? normal : tarifa
}

// Viaje de menos de 10 bins guardado en $0: no hubo pago al carro.
export function sinPagoMenorDe10(liq, bins = liq.bins_transportados) {
  return n(liq.total_pagar) === 0 && n(liq.bins_transportados) < 10 && n(bins) < 10
}

// Cambios a la liquidación al editar un transportista, o null si no se debe tocar.
export function recalcularPorBins(liq, binsAntes, binsAhora) {
  if (n(binsAntes) === n(binsAhora)) return null      // no cambiaron los bins
  if (n(liq.tarifa_bin) > 100) return null            // carga antigua de Excel: la tarifa guarda un total
  if (sinPagoMenorDe10(liq, binsAhora)) return null
  const { descuentos, total } = calcularLiquidacion({
    ...liq,
    bins_transportados: binsAhora,
    tarifa_bin: liq.tarifa_bin ?? 28.84,
    tarifa_bin_devuelto: liq.tarifa_bin_devuelto ?? 5,
  })
  return { bins_transportados: binsAhora, total_pagar: total, total_descuentos: descuentos }
}

// Libras de la finca principal al abrir la edición. Si no se guardaron, son el total menos las demás fincas.
export function librasFincaPrincipal(d) {
  if (d.finca_principal_lbs != null) return d.finca_principal_lbs
  const otras = d.fincas_adicionales || []
  if (!otras.length) return ''
  const resto = n(d.lbs_programadas) - otras.reduce((s, f) => s + n(f.lbs_programadas), 0)
  return resto > 0 ? resto : ''
}

export const sumaLibras = fincas => fincas.reduce((s, f) => s + n(f.lbs_programadas), 0)
