import { useState, useEffect } from 'react'
import { supabaseCL } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { exigir } from '../lib/guardado'

// Pestaña «Fincas» de Base de datos: ver, agregar, editar, activar/desactivar,
// piscinas y unir fincas repetidas. Zona vacía = finca externa (sin piscinas).
const ZONAS = [['Jambeli', 'Jambelí'], ['Puna', 'Puna'], ['', 'Externa']]
const GRUPOS = [['Jambeli', 'Jambelí', '#E6F1FB', '#0C447C'], ['Puna', 'Puna', '#EAF3DE', '#27500A'], ['', 'Externas', '#f3f4f6', '#374151']]
// Para detectar repetidas: sin mayúsculas, tildes ni espacios de más.
const normal = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`

const inp = { width: '100%', padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: '8px', fontSize: '13px', background: '#fff', color: '#111827', boxSizing: 'border-box' }
const lbl = { display: 'block', fontSize: '11px', color: '#6b7280', marginBottom: '4px', fontWeight: '500' }
const btnAzul = { background: '#0D6CB0', color: '#fff', border: 'none', padding: '9px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: '500' }
const btnGris = { background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '9px 16px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }
const btnMini = { background: 'none', border: '1px solid #d1d5db', color: '#6b7280', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }

export default function CatalogoFincas({ soloLectura = false }) {
  const { perfil } = useAuth()
  // La base solo deja escribir fincas a jefe y supervisor.
  const puedeEditar = !soloLectura && (perfil?.super_admin || ['jefe', 'supervisor'].includes(perfil?.rol))
  const [fincas, setFincas] = useState([])
  const [resumen, setResumen] = useState(null)        // { finca_id: { piscinas, guias, despachos } } o null si no se pudo leer
  const [loading, setLoading] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const [verInactivas, setVerInactivas] = useState(false)
  const [nueva, setNueva] = useState(null)             // { nombre, zona } al agregar
  const [editando, setEditando] = useState(null)       // { id, nombre, zona }
  const [piscinas, setPiscinas] = useState([])
  const [numeroNuevo, setNumeroNuevo] = useState('')
  const [uniendo, setUniendo] = useState(null)         // { origen, destino }
  const [saving, setSaving] = useState(false)

  useEffect(() => { cargar() }, [])

  async function cargar() {
    setLoading(true)
    const [f, r] = await Promise.all([
      supabaseCL.from('fincas').select('*').order('nombre'),
      supabaseCL.rpc('fincas_resumen'),
    ])
    setFincas(f.data || [])
    setResumen(r.error ? null : Object.fromEntries((r.data || []).map(x => [x.finca_id, x])))
    setLoading(false)
  }

  const datos = id => resumen?.[id] || { piscinas: 0, guias: 0, despachos: 0 }
  const nombreRepetido = (nombre, exceptoId) => fincas.find(f => f.id !== exceptoId && normal(f.nombre) === normal(nombre))

  // Corre una acción de guardado: bloquea el botón, avisa si falla y recarga.
  async function correr(accion) {
    setSaving(true)
    try { await accion(); await cargar() } catch (e) { alert(e.message) }
    setSaving(false)
  }
  // Un permiso que falla no da error: no cambia ninguna fila. Aquí se comprueba.
  const cambiar = async (consulta, que) => {
    const filas = await exigir(consulta.select('id'), que)
    if (!filas?.length) throw new Error(`${que}: no se pudo guardar (revisa tu permiso)`)
  }

  function guardarNueva() {
    const nombre = nueva.nombre.trim()
    if (!nombre) { alert('Escribe el nombre de la finca'); return }
    const igual = nombreRepetido(nombre)
    if (igual) { alert(`Ya existe «${igual.nombre}»${igual.activa ? '' : ' (inactiva)'}. ${igual.activa ? 'Usa esa.' : 'Actívala en vez de crear otra.'}`); return }
    correr(async () => {
      await exigir(supabaseCL.from('fincas').insert({ nombre, zona: nueva.zona || null, activa: true }).select('id'), 'Finca')
      setNueva(null)
    })
  }

  async function abrirEditar(f) {
    setUniendo(null); setNumeroNuevo('')
    setEditando({ id: f.id, nombre: f.nombre, zona: f.zona || '' })
    const { data } = await supabaseCL.from('piscinas').select('*').eq('finca_id', f.id).order('numero')
    setPiscinas(data || [])
  }

  function guardarEdicion(f) {
    const nombre = editando.nombre.trim()
    const zona = editando.zona || null
    if (!nombre) { alert('Escribe el nombre de la finca'); return }
    const igual = nombreRepetido(nombre, f.id)
    if (igual) { alert(`Ya existe «${igual.nombre}»${igual.activa ? '' : ' (inactiva)'}. Si son la misma, usa «Unir».`); return }
    const d = datos(f.id)
    if (!zona && d.piscinas > 0) { alert('Esta finca tiene piscinas; una finca externa no lleva piscinas.'); return }
    if (zona !== (f.zona || null) && d.guias > 0 &&
      !confirm(`«${f.nombre}» tiene ${plural(d.guias, 'guía', 'guías')}.\n\nSi cambias su zona, también cambia el marítimo de aguajes anteriores (Jambelí lo cobra CostaMarket, Puna lo cobra Pacific).\n\n¿Continuar?`)) return
    correr(async () => {
      await cambiar(supabaseCL.from('fincas').update({ nombre, zona }).eq('id', f.id), 'Finca')
      setEditando(null)
    })
  }

  const alternarActiva = f => correr(() => cambiar(supabaseCL.from('fincas').update({ activa: !f.activa }).eq('id', f.id), 'Finca'))

  function agregarPiscina(f) {
    const numero = numeroNuevo.trim()
    if (!numero) return
    if (piscinas.some(p => normal(p.numero) === normal(numero))) { alert(`La piscina ${numero} ya existe en esta finca`); return }
    correr(async () => {
      await exigir(supabaseCL.from('piscinas').insert({ finca_id: f.id, numero, activa: true }).select('id'), 'Piscina')
      setNumeroNuevo('')
      const { data } = await supabaseCL.from('piscinas').select('*').eq('finca_id', f.id).order('numero')
      setPiscinas(data || [])
    })
  }
  function alternarPiscina(f, p) {
    correr(async () => {
      await cambiar(supabaseCL.from('piscinas').update({ activa: !p.activa }).eq('id', p.id), 'Piscina')
      const { data } = await supabaseCL.from('piscinas').select('*').eq('finca_id', f.id).order('numero')
      setPiscinas(data || [])
    })
  }

  function unir(origen) {
    const destino = fincas.find(x => x.id === uniendo.destino)
    correr(async () => {
      const { error } = await supabaseCL.rpc('unir_fincas', { p_origen: origen.id, p_destino: destino.id })
      if (error) throw new Error(error.message)
      setUniendo(null)
    })
  }

  const visibles = fincas.filter(f => (verInactivas || f.activa) && normal(f.nombre).includes(normal(busqueda)))
  const inactivas = fincas.filter(f => !f.activa).length

  function fila(f) {
    const d = datos(f.id)
    const abierta = editando?.id === f.id
    const alUnir = uniendo?.origen === f.id
    const destinoUnir = alUnir && fincas.find(x => x.id === uniendo.destino)
    const posiblesDestinos = fincas.filter(x => x.id !== f.id && x.activa)
    return (
      <div key={f.id} style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '10px', marginBottom: '6px', opacity: f.activa ? 1 : 0.55 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '10px 14px', flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontWeight: '600', fontSize: '14px', color: '#0B1E33' }}>{f.nombre}</span>
            {!f.activa && <span style={{ marginLeft: 8, background: '#f3f4f6', color: '#6b7280', fontSize: '10px', padding: '2px 8px', borderRadius: '20px' }}>Inactiva</span>}
            <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '2px' }}>
              {resumen ? [f.zona ? plural(d.piscinas, 'piscina', 'piscinas') : null, plural(d.guias, 'guía', 'guías'), plural(d.despachos, 'despacho', 'despachos')].filter(Boolean).join(' · ') : ''}
            </div>
          </div>
          {puedeEditar && (
            <div style={{ display: 'flex', gap: '6px' }}>
              <button style={btnMini} onClick={() => abierta ? setEditando(null) : abrirEditar(f)}>{abierta ? 'Cerrar' : 'Editar'}</button>
              <button style={btnMini} disabled={saving} onClick={() => alternarActiva(f)}>{f.activa ? 'Desactivar' : 'Activar'}</button>
              {resumen && d.piscinas === 0 && posiblesDestinos.length > 0 && (
                <button style={btnMini} onClick={() => { setEditando(null); setUniendo(alUnir ? null : { origen: f.id, destino: '' }) }}>{alUnir ? 'Cancelar' : 'Unir con otra…'}</button>
              )}
            </div>
          )}
        </div>

        {abierta && (
          <div style={{ borderTop: '0.5px solid #e5e7eb', padding: '14px', background: '#f9fafb', borderRadius: '0 0 10px 10px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px', marginBottom: '8px' }}>
              <div><label style={lbl}>Nombre *</label><input style={inp} value={editando.nombre} onChange={e => setEditando(v => ({ ...v, nombre: e.target.value }))} /></div>
              <div>
                <label style={lbl}>Zona</label>
                <select style={inp} value={editando.zona} onChange={e => setEditando(v => ({ ...v, zona: e.target.value }))}>
                  {ZONAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            </div>
            {d.guias > 0 && <div style={{ fontSize: '11px', color: '#6b7280', marginBottom: '10px' }}>Si cambias el nombre, se verá igual en los reportes anteriores. Si cambias la zona, te pido confirmar.</div>}
            {editando.zona && (
              <div style={{ marginBottom: '12px' }}>
                <label style={lbl}>Piscinas</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                  {piscinas.length === 0 && <span style={{ fontSize: '12px', color: '#9ca3af' }}>Sin piscinas</span>}
                  {piscinas.map(p => (
                    <button key={p.id} disabled={saving} onClick={() => alternarPiscina(f, p)} title={p.activa ? 'Toca para desactivar' : 'Toca para activar'}
                      style={{ border: '1px solid #bae6fd', background: p.activa ? '#E6F1FB' : '#f3f4f6', color: p.activa ? '#0C447C' : '#9ca3af', textDecoration: p.activa ? 'none' : 'line-through', borderRadius: '20px', padding: '3px 12px', fontSize: '12px', cursor: 'pointer' }}>P.{p.numero}</button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '6px', maxWidth: '260px' }}>
                  <input style={inp} value={numeroNuevo} onChange={e => setNumeroNuevo(e.target.value)} onKeyDown={e => e.key === 'Enter' && agregarPiscina(f)} placeholder="N.º de piscina" />
                  <button style={{ ...btnMini, whiteSpace: 'nowrap' }} disabled={saving} onClick={() => agregarPiscina(f)}>+ Agregar</button>
                </div>
              </div>
            )}
            {!editando.zona && <div style={{ fontSize: '11px', color: '#6b7280', marginBottom: '12px' }}>Las fincas externas no llevan piscinas.</div>}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button style={{ ...btnAzul, background: saving ? '#93c5fd' : '#0D6CB0' }} disabled={saving} onClick={() => guardarEdicion(f)}>{saving ? 'Guardando...' : 'Guardar'}</button>
              <button style={btnGris} onClick={() => setEditando(null)}>Cancelar</button>
            </div>
          </div>
        )}

        {alUnir && (
          <div style={{ borderTop: '0.5px solid #e5e7eb', padding: '14px', background: '#fffbeb', borderRadius: '0 0 10px 10px' }}>
            <label style={lbl}>Unir «{f.nombre}» con la finca…</label>
            <select style={{ ...inp, maxWidth: '320px', marginBottom: '10px' }} value={uniendo.destino} onChange={e => setUniendo(u => ({ ...u, destino: e.target.value }))}>
              <option value="">Elige la finca que se queda</option>
              {posiblesDestinos.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
            {destinoUnir && (
              <div style={{ fontSize: '12px', color: '#78350f', marginBottom: '10px' }}>
                Se pasan {plural(d.guias, 'guía', 'guías')} y {plural(d.despachos, 'despacho', 'despachos')} de «{f.nombre}» a «{destinoUnir.nombre}». «{f.nombre}» queda inactiva. Si algo falla, no se mueve nada.
              </div>
            )}
            <button style={{ ...btnAzul, background: !destinoUnir || saving ? '#93c5fd' : '#0D6CB0' }} disabled={!destinoUnir || saving} onClick={() => unir(f)}>{saving ? 'Uniendo...' : 'Unir fincas'}</button>
          </div>
        )}
      </div>
    )
  }

  if (loading) return <div style={{ color: '#9ca3af', fontSize: '13px', padding: '20px' }}>Cargando fincas...</div>

  return (
    <div>
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input style={{ ...inp, width: '240px' }} value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar finca..." />
          {inactivas > 0 && (
            <label style={{ fontSize: '12px', color: '#6b7280', display: 'flex', gap: '6px', alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={verInactivas} onChange={e => setVerInactivas(e.target.checked)} /> Ver inactivas ({inactivas})
            </label>
          )}
        </div>
        {puedeEditar && <button onClick={() => { setEditando(null); setUniendo(null); setNueva({ nombre: '', zona: 'Jambeli' }) }} style={{ ...btnAzul, padding: '7px 14px', fontSize: '12px' }}>+ Nueva finca</button>}
      </div>

      {nueva && (
        <div style={{ background: '#fff', border: '0.5px solid #e5e7eb', borderRadius: '12px', padding: '16px', marginBottom: '16px' }}>
          <div style={{ fontSize: '12px', fontWeight: '600', color: '#022847', marginBottom: '14px', textTransform: 'uppercase' }}>Nueva finca</div>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px', marginBottom: '12px' }}>
            <div><label style={lbl}>Nombre *</label><input style={inp} value={nueva.nombre} onChange={e => setNueva(v => ({ ...v, nombre: e.target.value }))} placeholder="ej. Agrimingold" autoFocus /></div>
            <div>
              <label style={lbl}>Zona</label>
              <select style={inp} value={nueva.zona} onChange={e => setNueva(v => ({ ...v, zona: e.target.value }))}>
                {ZONAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button style={{ ...btnAzul, background: saving ? '#93c5fd' : '#0D6CB0' }} disabled={saving} onClick={guardarNueva}>{saving ? 'Guardando...' : 'Guardar'}</button>
            <button style={btnGris} onClick={() => setNueva(null)}>Cancelar</button>
          </div>
        </div>
      )}

      {GRUPOS.map(([zona, titulo, bg, color]) => {
        const lista = visibles.filter(f => (f.zona || '') === zona)
        if (!lista.length) return null
        return (
          <div key={zona || 'ext'} style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
              <span style={{ background: bg, color, fontSize: '11px', padding: '3px 10px', borderRadius: '20px', fontWeight: '600' }}>{titulo}</span>
              <span style={{ fontSize: '11px', color: '#9ca3af' }}>{plural(lista.length, 'finca', 'fincas')}</span>
            </div>
            {lista.map(fila)}
          </div>
        )
      })}
      {visibles.length === 0 && <div style={{ fontSize: '13px', color: '#9ca3af', fontStyle: 'italic' }}>No hay fincas que coincidan.</div>}
    </div>
  )
}
