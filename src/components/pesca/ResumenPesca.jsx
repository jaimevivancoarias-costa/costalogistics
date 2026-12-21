import { useState } from 'react'
import { NAVY, AZUL, TINTA, GRIS, LINEA, TALLAS, miles, colorPct, nombreBonito, num } from '../../lib/pesca'

const signo = (n, f) => (n >= 0 ? '+' : '−') + f(Math.abs(n))
const usd2 = n => n == null ? '—' : '$' + n.toFixed(2)
const caja = { background: '#fff', border: `1px solid ${LINEA}`, borderRadius: 16, padding: 18, marginBottom: 16 }
const tit = { fontSize: 14, color: TINTA, marginBottom: 2 }
const subt = { fontSize: 12, color: GRIS, marginBottom: 14 }
const th = { padding: '8px 10px', fontSize: 11, fontWeight: 600, color: TINTA, borderBottom: `1px solid ${LINEA}`, background: '#fafbfd', textAlign: 'center', whiteSpace: 'nowrap' }
const td = { padding: '8px 10px', fontSize: 13, color: TINTA, borderBottom: `1px solid ${LINEA}`, textAlign: 'center', whiteSpace: 'nowrap' }
const sep = { borderLeft: `1px solid ${LINEA}` }
const prom = xs => { const v = xs.map(num).filter(Boolean); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }

// filas: [{ n, prog, env, excel, e25 }] — prog = programa en la app, env = guías de CostaLogistics,
// excel = recibido según el Excel 2026, e25 = recibido 2025 (Excel)
export default function ResumenPesca({ movil, anio, filas, precios, anual }) {
  const [tip, setTip] = useState(null)
  const [empP, setEmpP] = useState('')
  const cerr = filas.filter(f => f.cerrado && f.prog)
  const totP = cerr.reduce((s, f) => s + f.prog, 0), totE = cerr.reduce((s, f) => s + f.env, 0)
  const con25 = filas.filter(f => f.excel && f.e25), t26 = con25.reduce((s, f) => s + f.excel, 0), t25 = con25.reduce((s, f) => s + f.e25, 0)
  const crec = t25 ? t26 / t25 - 1 : 0
  const maxP = Math.max(1, ...filas.map(f => Math.max(f.prog, f.env)))
  const max2 = Math.max(1, ...filas.flatMap(f => [f.excel || 0, f.e25 || 0]))
  const H = movil ? 120 : 160
  const burbuja = (lineas, n) => (
    <div style={{ position: 'absolute', top: -6, left: n <= 2 ? 0 : n >= filas.length - 1 ? 'auto' : '50%', right: n >= filas.length - 1 ? 0 : 'auto', transform: n <= 2 || n >= filas.length - 1 ? 'none' : 'translateX(-50%)', background: NAVY, color: '#fff', borderRadius: 10, padding: '8px 10px', fontSize: 11, whiteSpace: 'nowrap', zIndex: 5, boxShadow: '0 6px 18px rgba(2,40,71,.25)', pointerEvents: 'none', textAlign: 'left' }}>
      {lineas.map(([l, v, c], i) => <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, ...(i === 0 ? { color: '#9EC5EA', marginBottom: 3 } : {}) }}><span>{l}</span><span style={{ color: c || '#fff' }}>{v}</span></div>)}
    </div>
  )
  const kpi = (l, v, sub, color) => (
    <div><div style={{ fontSize: 11, color: GRIS }}>{l}</div><div style={{ fontSize: movil ? 17 : 20, color: color || TINTA }}>{v}</div>{sub && <div style={{ fontSize: 11, color: GRIS }}>{sub}</div>}</div>
  )

  // Precios: promedio del año por empacadora (2026 sale de los precios por aguaje; 2025 del Excel)
  const empsRes = [...new Set([...precios.map(p => p.empacadora), ...anual.filter(a => a.empacadora !== 'TODAS').map(a => a.empacadora)])].sort()
  const preAnio = (a, tipo, t) => {
    const tp = tipo.toLowerCase()
    if (a === anio) return prom(precios.filter(p => p.tipo === tp && p.talla === t && (!empP || p.empacadora === empP)).map(p => p.precio))
    const r = anual.find(x => x.anio === a && x.tipo === tp && x.talla === t && x.empacadora === (empP || 'TODAS'))
    return r ? num(r.precio) : null
  }
  const aguajesP = filas.map(f => f.n)
  const prAg = (n, tipo, t) => prom(precios.filter(p => p.n === n && p.tipo === tipo.toLowerCase() && p.talla === t && (!empP || p.empacadora === empP)).map(p => p.precio))
  const tallasCon = tipo => TALLAS[tipo].filter(t => aguajesP.some(n => prAg(n, tipo, t) != null))

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: movil ? '1fr 1fr' : 'repeat(5, auto) 1fr', gap: movil ? 14 : 40, padding: '4px 2px 18px' }}>
        {kpi(`Programado ${anio}`, miles(totP) + ' lbs', `${cerr.length} aguajes cerrados`)}
        {kpi(`Enviado ${anio}`, miles(totE) + ' lbs', 'guías de CostaLogistics')}
        {kpi('Diferencia', signo(totE - totP, miles) + ' lbs', null, totE - totP >= 0 ? '#15803d' : '#b91c1c')}
        {kpi('Cumplimiento', totP ? Math.round(totE / totP * 100) + '%' : '—', 'enviado ÷ programado', colorPct(totP ? totE / totP : 0))}
        {kpi(`vs ${anio - 1}`, t25 ? signo(crec * 100, x => x.toFixed(1)) + '%' : '—', `recibido según Excel: ${miles(t26)} vs ${miles(t25)}`, crec >= 0 ? '#15803d' : '#b91c1c')}
      </div>

      <div style={caja}>
        <div style={tit}>Programado vs enviado por aguaje · {anio}</div>
        <div style={subt}>La barra clara es lo programado; la de color, lo enviado en guías de CostaLogistics. Pasa el mouse (o toca en el celular) para ver los números.</div>
        <div style={{ overflowX: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: movil ? 6 : 10, minWidth: filas.length * (movil ? 22 : 30), height: H + 44, paddingTop: 10 }}>
            {filas.map(f => { const p = f.prog ? f.env / f.prog : 0; return (
              <div key={f.n} onMouseEnter={() => setTip({ g: 1, n: f.n })} onMouseLeave={() => setTip(null)} onClick={() => setTip({ g: 1, n: f.n })} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignSelf: 'stretch', alignItems: 'center', gap: 4, position: 'relative', cursor: 'pointer' }}>
                {tip?.g === 1 && tip.n === f.n && burbuja([[`Aguaje ${f.n}`, ''], ['Programado', miles(f.prog) + ' lbs'], ['Enviado', miles(f.env) + ' lbs'], ['Diferencia', signo(f.env - f.prog, miles)], ['Cumplimiento', f.prog ? Math.round(p * 100) + '%' : '—']], f.n)}
                <div style={{ fontSize: 10, color: f.prog ? colorPct(p) : GRIS }}>{f.prog ? Math.round(p * 100) : ''}</div>
                <div style={{ position: 'relative', width: '100%', maxWidth: 26, height: Math.max(f.prog, f.env) / maxP * H, background: tip?.g === 1 && tip.n === f.n ? '#d5dfeb' : '#e9eef5', borderRadius: 5 }}>
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${Math.min(100, f.env / Math.max(f.prog, f.env, 1) * 100)}%`, background: colorPct(p), opacity: .6, borderRadius: 5 }} />
                </div>
                <div style={{ fontSize: 10, color: GRIS }}>{f.n}</div>
              </div>
            ) })}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 16, fontSize: 11, color: GRIS, marginTop: 10, flexWrap: 'wrap' }}>
          <span>Número arriba = % de cumplimiento · abajo = aguaje</span>
          <span><span style={{ color: '#15803d' }}>●</span> 95% o más</span><span><span style={{ color: '#b45309' }}>●</span> 85–94%</span><span><span style={{ color: '#b91c1c' }}>●</span> menos de 85%</span>
        </div>
      </div>

      <div style={caja}>
        <div style={tit}>{anio} contra {anio - 1} · por aguaje</div>
        <div style={subt}>Libras recibidas según el Excel (así los dos años se miden igual). Gris = {anio - 1}, azul = {anio}.</div>
        <div style={{ overflowX: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: movil ? 8 : 10, minWidth: filas.length * (movil ? 30 : 40), height: H + 50, paddingTop: 10 }}>
            {filas.map(f => { const g = f.excel && f.e25 ? f.excel / f.e25 - 1 : null, on = tip?.g === 2 && tip.n === f.n; return (
              <div key={f.n} onMouseEnter={() => setTip({ g: 2, n: f.n })} onMouseLeave={() => setTip(null)} onClick={() => setTip({ g: 2, n: f.n })} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignSelf: 'stretch', alignItems: 'center', gap: 4, position: 'relative', cursor: 'pointer' }}>
                {on && burbuja([[`Aguaje ${f.n}`, ''], [String(anio - 1), f.e25 ? miles(f.e25) + ' lbs' : '—'], [String(anio), f.excel ? miles(f.excel) + ' lbs' : '—'], ['Diferencia', g == null ? '—' : signo(f.excel - f.e25, miles)], [`vs ${anio - 1}`, g == null ? '—' : signo(g * 100, v => v.toFixed(1)) + '%', g >= 0 ? '#86efac' : '#fca5a5']], f.n)}
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: H, opacity: tip?.g === 2 && !on ? .5 : 1 }}>
                  <div style={{ width: movil ? 8 : 11, height: (f.e25 || 0) / max2 * H, background: '#cfd8e3', borderRadius: 3 }} />
                  <div style={{ width: movil ? 8 : 11, height: (f.excel || 0) / max2 * H, background: AZUL, opacity: .75, borderRadius: 3 }} />
                </div>
                <div style={{ fontSize: 10, color: g == null ? GRIS : g >= 0 ? '#15803d' : '#b91c1c' }}>{g == null ? '' : signo(g * 100, v => Math.round(v))}</div>
                <div style={{ fontSize: 10, color: GRIS }}>{f.n}</div>
              </div>
            ) })}
          </div>
        </div>
        <div style={{ fontSize: 11, color: GRIS, marginTop: 10 }}>Número de color = % contra el mismo aguaje de {anio - 1} · abajo = aguaje</div>
      </div>

      <div style={caja}>
        <div style={tit}>Detalle por aguaje · {anio}</div>
        <div style={subt}>Comparamos lo que dicen las guías de CostaLogistics con lo que dice el Excel. Si la diferencia es grande, faltan guías o están en otra finca o aguaje.</div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>
              <th style={{ ...th, textAlign: 'left' }}>Aguaje</th><th style={{ ...th, ...sep }}>Programado</th><th style={{ ...th, ...sep }}>Enviado (guías)</th><th style={{ ...th, ...sep }}>Cumplimiento</th>
              <th style={{ ...th, ...sep }}>Recibido (Excel)</th><th style={{ ...th, ...sep }}>Guías − Excel</th><th style={{ ...th, ...sep }}>Recibido {anio - 1}</th><th style={{ ...th, ...sep }}>vs {anio - 1}</th>
            </tr></thead>
            <tbody>
              {filas.map(f => { const p = f.prog ? f.env / f.prog : 0, dx = f.excel ? f.env - f.excel : null, g = f.excel && f.e25 ? f.excel / f.e25 - 1 : null; return (
                <tr key={f.n} className="filaP">
                  <td style={{ ...td, textAlign: 'left' }}>Aguaje {f.n}{!f.cerrado && <span style={{ fontSize: 10, color: GRIS }}> · en curso</span>}</td>
                  <td style={{ ...td, ...sep, color: GRIS }}>{f.prog ? miles(f.prog) : '—'}</td>
                  <td style={{ ...td, ...sep }}>{f.env ? miles(f.env) : '—'}</td>
                  <td style={{ ...td, ...sep }}>
                    {f.prog ? <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
                      {!movil && <div style={{ width: 60, height: 5, background: '#eef2f6', borderRadius: 99 }}><div style={{ width: `${Math.min(100, p * 100)}%`, height: '100%', background: colorPct(p), opacity: .6, borderRadius: 99 }} /></div>}
                      <span style={{ color: colorPct(p), minWidth: 34 }}>{Math.round(p * 100)}%</span>
                    </div> : '—'}
                  </td>
                  <td style={{ ...td, ...sep, color: GRIS }}>{f.excel ? miles(f.excel) : '—'}</td>
                  <td style={{ ...td, ...sep, color: dx == null ? GRIS : Math.abs(dx) <= f.excel * 0.03 ? '#15803d' : '#b45309' }}>{dx == null ? '—' : signo(dx, miles)}</td>
                  <td style={{ ...td, ...sep, color: GRIS }}>{f.e25 ? miles(f.e25) : '—'}</td>
                  <td style={{ ...td, ...sep, color: g == null ? GRIS : g >= 0 ? '#15803d' : '#b91c1c' }}>{g == null ? '—' : signo(g * 100, v => v.toFixed(1)) + '%'}</td>
                </tr>
              ) })}
              <tr>
                <td style={{ ...td, textAlign: 'left', fontWeight: 600 }}>Cerrados</td>
                <td style={{ ...td, ...sep, fontWeight: 600 }}>{miles(totP)}</td>
                <td style={{ ...td, ...sep, fontWeight: 600 }}>{miles(totE)}</td>
                <td style={{ ...td, ...sep, fontWeight: 600, color: colorPct(totP ? totE / totP : 0) }}>{totP ? Math.round(totE / totP * 100) + '%' : '—'}</td>
                <td style={{ ...td, ...sep, fontWeight: 600 }}>{miles(cerr.reduce((s, f) => s + (f.excel || 0), 0))}</td>
                <td style={{ ...td, ...sep, fontWeight: 600 }}>{signo(totE - cerr.reduce((s, f) => s + (f.excel || 0), 0), miles)}</td>
                <td style={{ ...td, ...sep, fontWeight: 600, color: GRIS }}>{miles(t25)}</td>
                <td style={{ ...td, ...sep, fontWeight: 600, color: crec >= 0 ? '#15803d' : '#b91c1c' }}>{t25 ? signo(crec * 100, v => v.toFixed(1)) + '%' : '—'}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 11, color: GRIS, marginTop: 8 }}>«vs {anio - 1}» compara lo recibido según el Excel en los dos años. Verde en «Guías − Excel» = se parecen (3% o menos).</div>
      </div>

      <div style={{ ...caja }}>
        <div style={tit}>Precios</div>
        <div style={subt}>{empP ? `Solo ${nombreBonito(empP)}.` : 'Promedio de todas las empacadoras.'}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {['', ...empsRes].map(e => { const s = empP === e; return (
            <button key={e || 'todas'} onClick={() => setEmpP(e)} style={{ border: `1px solid ${s ? NAVY : LINEA}`, background: s ? NAVY : '#fff', color: s ? '#fff' : TINTA, borderRadius: 99, padding: '5px 11px', fontSize: 12, cursor: 'pointer' }}>{e ? nombreBonito(e) : 'Todas'}</button>
          ) })}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: movil ? 'minmax(0, 1fr)' : 'minmax(0, 4fr) minmax(0, 8fr)', gap: 16 }}>
        <div style={{ ...caja, marginBottom: movil ? 16 : 0 }}>
          <div style={tit}>Precio promedio del año</div>
          <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: 10 }}>
            <thead><tr><th style={{ ...th, textAlign: 'left' }}>Talla</th><th style={{ ...th, ...sep }}>{anio - 1}</th><th style={{ ...th, ...sep }}>{anio}</th><th style={{ ...th, ...sep }}>Diferencia</th></tr></thead>
            <tbody>
              {Object.entries(TALLAS).map(([tipo, tallas]) => [
                <tr key={tipo}><td colSpan={4} style={{ ...td, textAlign: 'left', fontSize: 11, color: GRIS, background: '#fafbfd' }}>{tipo}</td></tr>,
                ...tallas.map(t => { const a = preAnio(anio - 1, tipo, t), b = preAnio(anio, tipo, t); if (a == null && b == null) return null; return (
                  <tr key={tipo + t} className="filaP">
                    <td style={{ ...td, textAlign: 'left' }}>{t}</td>
                    <td style={{ ...td, ...sep, color: GRIS }}>{usd2(a)}</td>
                    <td style={{ ...td, ...sep }}>{usd2(b)}</td>
                    <td style={{ ...td, ...sep, color: a == null || b == null ? GRIS : b - a >= 0 ? '#15803d' : '#b91c1c' }}>{a == null || b == null ? '—' : signo(b - a, x => '$' + x.toFixed(2))}</td>
                  </tr>
                ) }),
              ])}
            </tbody>
          </table>
        </div>
        <div style={{ ...caja, marginBottom: 0 }}>
          <div style={tit}>Precio promedio por aguaje · {anio}</div>
          <div style={subt}>Cómo se movió el precio de cada talla aguaje por aguaje.</div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={{ ...th, textAlign: 'left', position: 'sticky', left: 0, zIndex: 1 }}>Talla</th>{aguajesP.map(n => <th key={n} style={{ ...th, ...sep }}>{n}</th>)}</tr></thead>
              <tbody>
                {Object.keys(TALLAS).map(tipo => [
                  <tr key={tipo}><td colSpan={aguajesP.length + 1} style={{ ...td, textAlign: 'left', fontSize: 11, color: GRIS, background: '#fafbfd' }}>{tipo}</td></tr>,
                  ...tallasCon(tipo).map(t => { const v = aguajesP.map(n => prAg(n, tipo, t)); return (
                    <tr key={tipo + t} className="filaP">
                      <td style={{ ...td, textAlign: 'left', position: 'sticky', left: 0, background: '#fff' }}>{t}</td>
                      {v.map((x, k) => { const ant = v.slice(0, k).reverse().find(y => y != null), d = x != null && ant != null ? x - ant : 0; return <td key={k} style={{ ...td, ...sep, fontSize: 12, color: d > 0.004 ? '#15803d' : d < -0.004 ? '#b91c1c' : TINTA }}>{x == null ? '—' : x.toFixed(2)}</td> })}
                    </tr>
                  ) }),
                ])}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 11, color: GRIS, marginTop: 10 }}><span style={{ color: '#15803d' }}>Verde</span> = subió contra el aguaje anterior con precio · <span style={{ color: '#b91c1c' }}>rojo</span> = bajó</div>
        </div>
      </div>
    </div>
  )
}
