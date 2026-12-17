// Mide cuánto tarda en salir el primer fragmento de Punto (y la respuesta completa), con y sin la defensa de precios
// (PUNTO_VALIDAR_MONTOS). Llama al mismo handler que /api/punto, así que usa los proveedores reales.
// Uso: node --env-file=.env scripts/medir-latencia-punto.mjs [--veces=8]
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

process.env.NETLIFY_DEV = 'true'
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { default: handler } = await import(pathToFileURL(path.join(raiz, 'netlify/functions/punto.mts')).href)
const veces = Number(process.argv.find((a) => a.startsWith('--veces='))?.split('=')[1] ?? 8)
const PREGUNTAS = ['¿Cuánto sale una landing page?', 'Tengo una peluquería y quiero que me encuentren en Google', '¿Qué incluye el plan Estándar de mantenimiento?']

async function medir(q) {
  const t0 = performance.now()
  const r = await handler(
    new Request('http://local/api/punto', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://scdev.com.ar' }, body: JSON.stringify({ mensajes: [{ role: 'user', content: q }] }) }),
    { ip: 'medir-latencia' },
  )
  if (r.status !== 200) return null
  let primero = null, texto = '', buf = ''
  const lector = r.body.getReader(), dec = new TextDecoder()
  for (;;) {
    const { value, done } = await lector.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
      if (!l.startsWith('data: {')) continue
      const ev = JSON.parse(l.slice(6))
      if (ev.delta && primero === null) primero = performance.now() - t0
      texto += ev.delta ?? ''
      if (ev.reemplazar) texto = '[REEMPLAZADA] ' + ev.reemplazar
    }
  }
  return { primero, total: performance.now() - t0, prov: r.headers.get('x-punto-proveedor'), texto }
}
const mediana = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]
const res = { true: { p: [], t: [] }, false: { p: [], t: [] } }
let reemplazadas = 0
for (let i = 0; i < veces; i++) {
  for (const modo of ['false', 'true']) { // alternados, para que la carga del proveedor afecte a los dos por igual
    process.env.PUNTO_VALIDAR_MONTOS = modo
    const m = await medir(PREGUNTAS[i % PREGUNTAS.length])
    if (!m || m.primero === null) continue
    if (m.texto.startsWith('[REEMPLAZADA]')) reemplazadas++
    res[modo].p.push(m.primero); res[modo].t.push(m.total)
    await new Promise((s) => setTimeout(s, 700))
  }
}
const f = (n) => `${Math.round(n)} ms`
for (const [modo, nombre] of [['false', 'sin defensa'], ['true', 'con defensa']])
  console.log(`${nombre.padEnd(12)} n=${res[modo].p.length}  primer fragmento: mediana ${f(mediana(res[modo].p))} (mín ${f(Math.min(...res[modo].p))}, máx ${f(Math.max(...res[modo].p))})  respuesta completa: mediana ${f(mediana(res[modo].t))}`)
console.log(`respuestas reemplazadas por la defensa: ${reemplazadas}`)
