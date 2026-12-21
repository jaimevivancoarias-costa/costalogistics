// Placa de un carro en un despacho.
// Los choferes rotan entre unidades, así que cada carro del despacho puede
// guardar su propia placa (despacho_transportistas.placa_despacho).
// Si está vacía, se usa la placa de la ficha del transportista (como antes).

export function placaDe(dt) {
  return dt?.placa_despacho || dt?.transportistas?.placa || ''
}

// Lo que se guarda en placa_despacho: null si está vacía o es igual a la de la ficha.
export function placaParaGuardar(texto, placaFicha) {
  const p = (texto || '').trim().toUpperCase()
  if (!p) return null
  return p === (placaFicha || '').trim().toUpperCase() ? null : p
}
