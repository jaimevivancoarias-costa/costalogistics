// Guardar sin perder datos: primero se escribe lo nuevo y solo después se borra lo anterior.
// Supabase no lanza errores ni avisa cuando un permiso impide borrar; aquí sí se comprueba.

export async function exigir(consulta, que) {
  const { data, error } = await consulta
  if (error) throw new Error(`${que}: ${error.message}`)
  return data
}

export async function borrarIds(db, tabla, ids, que) {
  if (!ids.length) return
  const borradas = await exigir(db.from(tabla).delete().in('id', ids).select('id'), que)
  if ((borradas || []).length < ids.length) throw new Error(`${que}: no se pudo borrar lo anterior (revisa tu permiso)`)
}

// Inserta filasNuevas y borra idsViejos. Si algo falla, queda lo anterior.
export async function reemplazar(db, tabla, idsViejos, filasNuevas, que) {
  const creadas = filasNuevas.length ? await exigir(db.from(tabla).insert(filasNuevas).select('id'), que) : []
  try {
    await borrarIds(db, tabla, idsViejos, que)
  } catch (e) {
    if (creadas?.length) await db.from(tabla).delete().in('id', creadas.map(r => r.id))
    throw e
  }
  return creadas
}

export const avisoNoGuardado = e =>
  `No se guardó todo.\n${e.message}\n\nRevisa tu conexión y vuelve a guardar. No cierres este formulario.`
